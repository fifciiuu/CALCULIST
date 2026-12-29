import { describe, expect, it } from 'vitest';
import type { WeaponId } from '../src/core/combat/combat_types.ts';
import { SeededRng } from '../src/core/rng.ts';
import { getActionTotalDurationMs } from '../src/core/timing/action_schema.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, BIOMES } from '../src/data/biomes.ts';
import { getWeaponById } from '../src/data/weapons.ts';
import { renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import { BattleChoreographer } from '../src/presentation/battle/choreographer.ts';
import { computeBacklashFloaterY, spawnDamageFloater } from '../src/presentation/battle/combat_fx_emitters.ts';
import {
  type AnatomyViolation,
  EXPRESSIVE_SWING_SHOULDER_RANGE_RAD,
  EXPRESSIVE_SWING_WRIST_CAP_RAD,
  clampAnatomyPose,
  wrapAngleRad,
} from '../src/presentation/physics/anatomy_constraints.ts';
import { solveContactShadow } from '../src/presentation/physics/footwork_solver.ts';
import { WEAPON_PHYSICS_PROFILES } from '../src/presentation/physics/physics_types.ts';
import { sampleAnimClip } from '../src/presentation/render/anim_clip.ts';
import {
  BLOOD_MAX_LIFE_MS,
  BloodSprayPool,
  isBloodEnabledWeapon,
  resolveBloodDropPlan,
  resolveBloodPaletteHex,
} from '../src/presentation/render/blood_fx.ts';
import {
  SWORD_BACKLASH_CLIP,
  SWORD_CRIT_CLASH_START_MS,
  SWORD_CRIT_CLIP,
  SWORD_GRAZE_CLIP,
  SWORD_IDLE_ANGLE_RAD,
  SWORD_IDLE_CLIP,
  SWORD_NORMAL_CLIP,
  SWORD_VICTORY_DURATION_MS,
  SWORD_VICTORY_FLOURISH_CLIP,
  SWORD_VICTORY_PLANT_X,
  SWORD_VICTORY_PLANT_Y,
  SWORD_WHIFF_CLIP,
} from '../src/presentation/render/clips/sword_clips.ts';
import { DualBufferCompositor, FLOOR_Y, RENDER_SCALE, hexToAbgr, toPx } from '../src/presentation/render/compositor.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import { ARCHETYPE_SPECS, type SkeletonArchetypeId } from '../src/presentation/render/skeletons.ts';
import {
  HAFT_DARK_HEX,
  HAFT_LIT_HEX,
  SWORD_GRIP_RAIL_BOUNDS,
  getWeaponTipWorld,
  renderDroppedMeleeWeapon,
  renderMeleeWeapon,
  renderPinnedWorldWeapon,
} from '../src/presentation/render/weapon_renderer.ts';

function stepChoreo(
  clock: MasterClock,
  choreo: BattleChoreographer,
  durationMs: number,
  stepMs = 10,
  nowRef = { now: 1000 },
  onStep?: (snap: ReturnType<BattleChoreographer['getSnapshot']>, hitstop: boolean) => void,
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

function getSwordBladeWorldAngle(snap: ReturnType<BattleChoreographer['getSnapshot']>): number {
  const hand = snap.attacker.frame.sockets.hand_main;
  const localHand = snap.attacker.facing === 1 ? hand.angleRad : Math.PI - hand.angleRad;
  return localHand - 0.55 + snap.attacker.aimElevationRad + snap.attacker.swingAngleOffsetRad;
}

describe('Pass 2B-POLISH-1b — Rigid Steel, Longer 2H Grip, Vom Tag Idle & Glow-Swap Parity', () => {
  it('keeps rendered steel 100% rigid with 1.5-2px crossguard separation, 10-12px 2H grip/pommel behind hand_main, and 0 handle ahead', () => {
    expect(SWORD_GRIP_RAIL_BOUNDS.gripMaxX).toBe(0);
    expect(SWORD_GRIP_RAIL_BOUNDS.gripMinX).toBeLessThanOrEqual(-8);
    expect(SWORD_GRIP_RAIL_BOUNDS.guardMinX).toBeGreaterThanOrEqual(1.5);
    expect(SWORD_GRIP_RAIL_BOUNDS.bladeMinX).toBeGreaterThan(SWORD_GRIP_RAIL_BOUNDS.guardMinX);

    const measureRigidSword = (state: 'profile' | 'horizontal_forehand' | 'diagonal_forehand') => {
      const comp = new DualBufferCompositor({ createCanvas: null });
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const choreo = new BattleChoreographer({ clock, pools: createRenderPools(), attackerWeapon: 'sword' });
      const snap = choreo.getSnapshot();
      const hand = snap.attacker.frame.sockets.hand_main;
      const zeroOffset = -(hand.angleRad - 0.55);

      comp.clear('#000000');
      const bg = comp.colorPixels[0] ?? 0;
      const haftDark = hexToAbgr(HAFT_DARK_HEX);
      const haftLit = hexToAbgr(HAFT_LIT_HEX);
      renderMeleeWeapon(comp, {
        weaponId: 'sword',
        sockets: snap.attacker.frame.sockets,
        frame: snap.attacker.frame,
        facing: 1,
        biomeRimHex: '#a3b3cc',
        slot: 'equipped',
        perspectiveState: state,
        customOriginX: 160,
        customOriginY: 160,
        swingAngleOffsetRad: zeroOffset,
        aimElevationRad: 0,
      });

      const ox = toPx(160);
      let minX = Number.POSITIVE_INFINITY;
      let maxX = 0;
      let handleAhead = 0;
      for (let y = 0; y < comp.height; y += 1) {
        for (let x = 0; x < comp.width; x += 1) {
          const px = comp.colorPixels[y * comp.width + x] ?? 0;
          if (px === bg) continue;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if ((px === haftDark || px === haftLit) && x > ox + 1) handleAhead += 1;
        }
      }
      return { behindPx: (ox - minX) / RENDER_SCALE, forwardPx: (maxX - ox) / RENDER_SCALE, handleAhead };
    };

    const profile = measureRigidSword('profile');
    const horiz = measureRigidSword('horizontal_forehand');
    const diag = measureRigidSword('diagonal_forehand');

    expect(profile.behindPx).toBeGreaterThanOrEqual(10);
    expect(profile.behindPx).toBeLessThanOrEqual(12);
    expect(profile.handleAhead).toBe(0);
    expect(horiz.handleAhead).toBe(0);
    expect(Math.abs(profile.forwardPx - horiz.forwardPx)).toBeLessThanOrEqual(2);
    expect(Math.abs(profile.forwardPx - diag.forwardPx)).toBeLessThanOrEqual(2);

    const guardComp = new DualBufferCompositor({ createCanvas: null });
    guardComp.clear('#ffffff');
    const idleChoreo = new BattleChoreographer({ clock: new MasterClock({ initialPhase: 'ACTION_CINEMATIC' }), pools: createRenderPools(), attackerWeapon: 'sword' });
    const idleSnap = idleChoreo.getSnapshot();
    const hm = idleSnap.attacker.frame.sockets.hand_main;
    renderMeleeWeapon(guardComp, {
      weaponId: 'sword', sockets: idleSnap.attacker.frame.sockets, frame: idleSnap.attacker.frame, facing: 1,
      biomeRimHex: '#a3b3cc', slot: 'equipped', perspectiveState: 'profile',
      swingAngleOffsetRad: idleSnap.attacker.swingAngleOffsetRad, aimElevationRad: 0,
    });
    const ang = getSwordBladeWorldAngle(idleSnap);
    const [inkAbgr, litAbgr, midAbgr] = [hexToAbgr('#08070d'), hexToAbgr('#e6edf7'), hexToAbgr('#9aa5ba')];
    for (const side of [-1, 1] as const) {
      let brightCount = 0;
      let inkCount = 0;
      for (let v = 2.0; v <= 6.2; v += 0.5) {
        for (let u = 1.5; u <= 6.4; u += 0.5) {
          const lx = u * Math.cos(ang) - side * v * Math.sin(ang);
          const ly = u * Math.sin(ang) + side * v * Math.cos(ang);
          const px = guardComp.colorPixels[toPx(hm.y + ly) * guardComp.width + toPx(hm.x + lx)] ?? 0;
          if (px === litAbgr || px === midAbgr) brightCount += 1;
          if (px === inkAbgr) inkCount += 1;
        }
      }
      expect(brightCount).toBeGreaterThanOrEqual(2);
      expect(inkCount).toBeGreaterThanOrEqual(4);
    }
  });

  it('holds true -135 deg forward-hands Vom Tag idle clear of helmet/plume, VIOL 0, and <0.5px/<0.02rad Glow-Swap', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'sword' });
    choreo.setPhysicsTelemetryEnabled(true);

    const snap = choreo.getSnapshot();
    const hm = snap.attacker.frame.sockets.hand_main;
    const ho = snap.attacker.frame.sockets.hand_off;
    const torso = snap.attacker.frame.sockets.torso;
    const head = snap.attacker.frame.sockets.head;
    const handSep = Math.hypot(hm.x - ho.x, hm.y - ho.y);
    expect(handSep).toBeGreaterThanOrEqual(6.0);
    expect(hm.x).toBeGreaterThan(torso.x + 5.5);
    expect(ho.x).toBeGreaterThan(hm.x + 4.0);
    expect(SWORD_IDLE_ANGLE_RAD).toBeGreaterThanOrEqual(-2.5);
    expect(SWORD_IDLE_ANGLE_RAD).toBeLessThanOrEqual(-2.3);

    stepChoreo(clock, choreo, 680, 12, { now: 1000 }, (s) => {
      expect(choreo.getPhysicsTelemetry().violations).toHaveLength(0);
      const ang = getSwordBladeWorldAngle(s);
      expect(ang).toBeGreaterThanOrEqual(-2.5);
      expect(ang).toBeLessThanOrEqual(-2.3);
      const hand = s.attacker.frame.sockets.hand_main;
      const tip = getWeaponTipWorld('sword', hand.x, hand.y, ang, 1, s.attacker.perspectiveState);
      expect(tip.y).toBeLessThanOrEqual(ARENA_FLOOR_Y - 2);
      expect(tip.x).toBeLessThan(s.attacker.frame.sockets.head.x - 8);
      const tVisor = (head.x + 2.2 - hand.x) / Math.cos(ang);
      const bladeYAtVisor = hand.y + tVisor * Math.sin(ang);
      expect(bladeYAtVisor).toBeGreaterThan(head.y + 4.5);
    });

    for (const [fromW, toW] of [
      ['axe', 'sword'],
      ['sword', 'greatsword'],
      ['bow', 'sword'],
    ] as const) {
      const sClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const sChoreo = new BattleChoreographer({ clock: sClock, pools: createRenderPools(), attackerWeapon: fromW });
      sChoreo.playEquipSwap(toW, true, 'standard');
      let preSnap: ReturnType<BattleChoreographer['getSnapshot']> | null = null;
      let postSnap: ReturnType<BattleChoreographer['getSnapshot']> | null = null;
      stepChoreo(sClock, sChoreo, 700, 10, { now: 1000 }, (s) => {
        if (s.equipSwapRunning) preSnap = s;
        else if (preSnap && !postSnap) postSnap = s;
      });
      expect(preSnap).not.toBeNull();
      expect(postSnap).not.toBeNull();
      const preH = preSnap!.attacker.frame.sockets.hand_main;
      const postH = postSnap!.attacker.frame.sockets.hand_main;
      expect(Math.hypot(postH.x - preH.x, postH.y - preH.y)).toBeLessThan(0.5);
      expect(Math.abs(postSnap!.attacker.swingAngleOffsetRad - preSnap!.attacker.swingAngleOffsetRad)).toBeLessThan(0.02);
    }
  });
});

describe('Pass 2B-POLISH-1b — Dense 4ms Zero-Violation Sweep, Standing Pommel-Plant Flourish & Backlash', () => {
  it('reports strictly 0 violations at dense 4ms steps across all 7 Sword clips (0.42 rad cap intact)', () => {
    expect(WEAPON_PHYSICS_PROFILES.sword.wristLockCapRad).toBe(0.42);

    const cases: readonly { readonly lane: 'desktop' | 'portrait'; readonly targetArch: SkeletonArchetypeId; readonly scale: number; readonly verdict: 'Normal' | 'Crit' | 'Graze' | 'Whiff' | 'Backlash'; readonly durationMs: number }[] = [
      { lane: 'desktop', targetArch: 'Humanoid', scale: 1.0, verdict: 'Normal', durationMs: SWORD_NORMAL_CLIP.durationMs + 40 },
      { lane: 'desktop', targetArch: 'Humanoid', scale: 1.0, verdict: 'Crit', durationMs: SWORD_CRIT_CLIP.durationMs + 420 },
      { lane: 'desktop', targetArch: 'Humanoid', scale: 1.5, verdict: 'Crit', durationMs: SWORD_CRIT_CLIP.durationMs + 420 },
      { lane: 'desktop', targetArch: 'Humanoid', scale: 1.0, verdict: 'Graze', durationMs: SWORD_GRAZE_CLIP.durationMs + 40 },
      { lane: 'desktop', targetArch: 'Humanoid', scale: 1.0, verdict: 'Whiff', durationMs: SWORD_WHIFF_CLIP.durationMs + 40 },
      { lane: 'desktop', targetArch: 'Humanoid', scale: 1.0, verdict: 'Backlash', durationMs: SWORD_BACKLASH_CLIP.durationMs + 140 },
      { lane: 'desktop', targetArch: 'ColossalPinnacle', scale: 1.0, verdict: 'Crit', durationMs: SWORD_CRIT_CLIP.durationMs + 420 },
      { lane: 'portrait', targetArch: 'ColossalPinnacle', scale: 1.0, verdict: 'Crit', durationMs: SWORD_CRIT_CLIP.durationMs + 420 },
    ];
    for (const c of cases) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const choreo = new BattleChoreographer({ clock, pools: createRenderPools(), attackerWeapon: 'sword', defenderArchetype: c.targetArch, lanePreset: c.lane });
      choreo.setPhysicsTelemetryEnabled(true);
      choreo.setPhysicsTuningScales({ whipLagScale: c.scale, overshootScale: c.scale });
      choreo.playMeleeAction({ weaponId: 'sword', verdict: c.verdict, targetHp: 400, targetMaxHp: 400 });
      let violationCount = 0;
      stepChoreo(clock, choreo, c.durationMs, 4, { now: 1000 }, (snap) => {
        violationCount += choreo.getPhysicsTelemetry().violations.length;
        const hand = snap.attacker.frame.sockets.hand_main;
        const tip = getWeaponTipWorld('sword', hand.x, hand.y, getSwordBladeWorldAngle(snap), 1, snap.attacker.perspectiveState);
        expect(tip.y).toBeLessThanOrEqual(ARENA_FLOOR_Y - 2 + 0.5);
      });
      expect(violationCount).toBe(0);
    }

    const vicClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const vicChoreo = new BattleChoreographer({ clock: vicClock, pools: createRenderPools(), attackerWeapon: 'sword' });
    vicChoreo.setPhysicsTelemetryEnabled(true);
    vicChoreo.playVictoryFlourish();
    let vicViolations = 0;
    stepChoreo(vicClock, vicChoreo, SWORD_VICTORY_DURATION_MS + 40, 4, { now: 1000 }, () => {
      vicViolations += vicChoreo.getPhysicsTelemetry().violations.length;
    });
    expect(vicViolations).toBe(0);
  }, 15000);

  it('enforces expressiveSwing active-swing envelope and zero 0 deg poking holds on Normal, Crit Hits 1-3, and Whiff', () => {
    expect(EXPRESSIVE_SWING_SHOULDER_RANGE_RAD).toEqual([-3.05, 2.45]);
    expect(EXPRESSIVE_SWING_WRIST_CAP_RAD).toBe(1.15);
    const okExp: AnatomyViolation[] = [];
    expect(clampAnatomyPose('Humanoid', 'sword', { shoulderRad: -2.95, elbowFlexRad: 0.6, torsoPitchRad: 0.2, leadForearmAxisRad: 0, weaponAngleRad: 1.05, expressiveSwing: true }, okExp).violated).toBe(false);
    expect(okExp).toHaveLength(0);
    const badExp: AnatomyViolation[] = [];
    expect(clampAnatomyPose('Humanoid', 'sword', { shoulderRad: -3.3, elbowFlexRad: 0.6, torsoPitchRad: 0.2, leadForearmAxisRad: 0, weaponAngleRad: 1.35, expressiveSwing: true }, badExp).violated).toBe(true);
    expect(badExp.map((v) => v.joint)).toEqual(['shoulder', 'wrist']);

    const normalFt = sampleAnimClip(SWORD_NORMAL_CLIP, 700);
    expect(normalFt.expressiveSwing).toBe(true);
    expect(normalFt.weaponAngleRad).toBeGreaterThanOrEqual(0.48);
    expect(normalFt.weaponAngleRad).toBeLessThanOrEqual(0.66);
    expect(sampleAnimClip(SWORD_IDLE_CLIP, 200).expressiveSwing).toBe(false);

    const whiffFt = sampleAnimClip(SWORD_WHIFF_CLIP, 560);
    expect(whiffFt.weaponAngleRad).toBeGreaterThanOrEqual(0.48);
    expect(whiffFt.weaponAngleRad).toBeLessThanOrEqual(0.68);

    const critH1Ft = sampleAnimClip(SWORD_CRIT_CLIP, 650);
    expect(critH1Ft.weaponAngleRad).toBeGreaterThanOrEqual(0.48);
    expect(critH1Ft.weaponAngleRad).toBeLessThanOrEqual(0.66);
    const critH2Windup = sampleAnimClip(SWORD_CRIT_CLIP, 920);
    expect(critH2Windup.weaponAngleRad).toBeGreaterThanOrEqual(1.95);
    const critH2Ft = sampleAnimClip(SWORD_CRIT_CLIP, 1410);
    expect(critH2Ft.weaponAngleRad).toBeLessThanOrEqual(-1.8);

    const critH3Coil = sampleAnimClip(SWORD_CRIT_CLIP, 1680);
    expect(Math.cos(critH3Coil.weaponAngleRad)).toBeLessThanOrEqual(-0.75);
    expect(critH3Coil.weaponPivotLocalX).toBeLessThan(-8);
    const critH3Ft = sampleAnimClip(SWORD_CRIT_CLIP, 1980);
    expect(Math.abs(wrapAngleRad(critH3Ft.weaponAngleRad))).toBeGreaterThanOrEqual(1.8);
  });

  it('locks shoulder-carry across 0-80% of dashMs with zero premature forward swing on Normal, Crit, Graze, and Whiff', () => {
    for (const verdict of ['Normal', 'Crit', 'Graze', 'Whiff'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const choreo = new BattleChoreographer({ clock, pools: createRenderPools(), attackerWeapon: 'sword' });
      const script = choreo.playMeleeAction({ weaponId: 'sword', verdict, targetHp: 400, targetMaxHp: 400 });
      const dashStart = script.windupMs;
      const dash80 = script.windupMs + script.dashMs * 0.8;
      let minDashAng = Number.POSITIVE_INFINITY;
      let maxDashAng = Number.NEGATIVE_INFINITY;
      let samples = 0;

      stepChoreo(clock, choreo, dash80 + 30, 8, { now: 1000 }, (snap) => {
        if (snap.actionElapsedMs >= dashStart && snap.actionElapsedMs <= dash80) {
          const ang = getSwordBladeWorldAngle(snap);
          if (ang < minDashAng) minDashAng = ang;
          if (ang > maxDashAng) maxDashAng = ang;
          samples += 1;
        }
      });

      expect(samples).toBeGreaterThanOrEqual(10);
      expect(maxDashAng).toBeLessThanOrEqual(-2.3);
      expect(minDashAng).toBeGreaterThanOrEqual(-2.5);
      expect(maxDashAng - minDashAng).toBeLessThanOrEqual(0.12);
    }
  });

  it('paces Sword Crit at ~3.0-3.2s with 0 windup sparks, >=220ms blade-on-guard grinding clash, and Hit 2 shatter', () => {
    const critScript = getWeaponById('sword').critScript;
    const totalRealMs =
      getActionTotalDurationMs(critScript) + critScript.hits.reduce((s, h) => s + h.freezeMs, 0);
    expect(totalRealMs).toBeGreaterThanOrEqual(3000);
    expect(totalRealMs).toBeLessThanOrEqual(3200);
    expect(critScript.hits).toHaveLength(3);
    expect(critScript.hits.reduce((s, h) => s + h.dmgWeight, 0)).toBeCloseTo(1.0, 6);

    const hit2AbsMs = critScript.windupMs + critScript.dashMs + critScript.hits[1]!.t;
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'sword' });
    choreo.playMeleeAction({ weaponId: 'sword', verdict: 'Crit', targetHp: 400, targetMaxHp: 400 });

    let windupCueSparks = false;
    let firstGrindMs = Number.POSITIVE_INFINITY;
    let lastPreShatterGrindMs = 0;
    let sawGuardShatterNearHit2 = false;
    let sawContactSparksInPool = false;

    stepChoreo(clock, choreo, totalRealMs + 120, 8, { now: 1000 }, (snap, hitstop) => {
      if (hitstop || !snap.actionRunning) return;
      const t = snap.actionElapsedMs;
      if (t >= 680 && t <= 950 && snap.activeDefenderCue?.emitsRawSparks) {
        windupCueSparks = true;
      }
      if (t >= SWORD_CRIT_CLASH_START_MS && t < hit2AbsMs && snap.activeDefenderCue?.emitsRawSparks) {
        if (t < firstGrindMs) firstGrindMs = t;
        if (t > lastPreShatterGrindMs) lastPreShatterGrindMs = t;
        if (pools.combatFxPool.getActiveCount() > 0) sawContactSparksInPool = true;
      }
      if (Math.abs(t - hit2AbsMs) <= 45 && snap.activeDefenderCue?.guardBroken) {
        sawGuardShatterNearHit2 = true;
      }
    });

    expect(windupCueSparks).toBe(false);
    expect(lastPreShatterGrindMs - firstGrindMs).toBeGreaterThanOrEqual(220);
    expect(sawContactSparksInPool).toBe(true);
    expect(sawGuardShatterNearHit2).toBe(true);
  });

  it('plays zero-snap 2.7s 1H Blood-Flick -> Continuous 180 deg Spin -> Exact Standing Pommel-Plant flourish', () => {
    expect(SWORD_VICTORY_DURATION_MS).toBe(2700);
    const flickSample = sampleAnimClip(SWORD_VICTORY_FLOURISH_CLIP, 440);
    expect(flickSample.gripOffDist).toBeNull();
    expect(flickSample.offHandLocalX).not.toBeNull();

    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'sword' });
    choreo.playVictoryFlourish();

    let sawPinnedSentinel = false;
    let plantSubFloorPx = 0;
    let maxStepAngleRad = 0;
    let maxHandoffPosDelta = 0;
    let maxHandoffAngleDelta = 0;
    let prevAngle: number | null = null;
    let prevOrigin: { readonly x: number; readonly y: number } | null = null;
    let prevPinned = false;
    const comp = new DualBufferCompositor({ createCanvas: null });

    stepChoreo(clock, choreo, SWORD_VICTORY_DURATION_MS + 60, 16, { now: 1000 }, (snap) => {
      if (!snap.victoryFlourishRunning) return;
      const pinned = snap.pinnedWorldWeapon;
      const hand = snap.attacker.frame.sockets.hand_main;
      const curOrigin = pinned ? { x: pinned.worldX, y: pinned.worldY } : { x: hand.x, y: hand.y };
      const curAngle = pinned ? pinned.angleRad : getSwordBladeWorldAngle(snap);

      if (snap.victoryFlourishElapsedMs >= 650 && snap.victoryFlourishElapsedMs <= 1280) {
        const tip = getWeaponTipWorld('sword', curOrigin.x, curOrigin.y, curAngle, 1, 'profile');
        expect(tip.y).toBeLessThanOrEqual(ARENA_FLOOR_Y - 2 + 0.25);
      }

      if (prevAngle !== null && prevOrigin !== null && snap.victoryFlourishElapsedMs >= 640) {
        const dAng = Math.abs(curAngle - prevAngle);
        if (dAng > maxStepAngleRad) maxStepAngleRad = dAng;
        const isPinned = pinned !== null;
        if (isPinned !== prevPinned) {
          const dPos = Math.hypot(curOrigin.x - prevOrigin.x, curOrigin.y - prevOrigin.y);
          if (dPos > maxHandoffPosDelta) maxHandoffPosDelta = dPos;
          if (dAng > maxHandoffAngleDelta) maxHandoffAngleDelta = dAng;
        }
      }
      prevAngle = curAngle;
      prevOrigin = curOrigin;
      prevPinned = pinned !== null;

      if (pinned && snap.victoryFlourishElapsedMs >= 1500 && snap.victoryFlourishElapsedMs <= 2100) {
        sawPinnedSentinel = true;
        expect(pinned.buriedDepthPx).toBe(0);
        expect(pinned.angleRad).toBeCloseTo(Math.PI * 0.5, 4);
        const tip = getWeaponTipWorld('sword', pinned.worldX, pinned.worldY, pinned.angleRad, pinned.facing, 'profile');
        expect(Math.abs(tip.y - ARENA_FLOOR_Y)).toBeLessThanOrEqual(1.0);

        comp.clear('#000000');
        const bg = comp.colorPixels[0] ?? 0;
        renderPinnedWorldWeapon(comp, {
          weaponId: 'sword',
          worldX: pinned.worldX,
          worldY: pinned.worldY,
          angleRad: pinned.angleRad,
          facing: pinned.facing,
          biomeRimHex: '#a3b3cc',
          allowFloorBurial: true,
          floorY: FLOOR_Y,
        });
        for (let y = toPx(FLOOR_Y) + 1; y < comp.height; y += 1) {
          for (let x = 0; x < comp.width; x += 1) {
            if ((comp.colorPixels[y * comp.width + x] ?? 0) !== bg) plantSubFloorPx += 1;
          }
        }
      }
    });

    expect(SWORD_VICTORY_PLANT_X).toBeGreaterThan(6);
    expect(SWORD_VICTORY_PLANT_Y).toBeCloseTo(-25.5, 3);
    expect(sawPinnedSentinel).toBe(true);
    expect(plantSubFloorPx).toBe(0);
    expect(maxStepAngleRad).toBeLessThan(0.35);
    expect(maxHandoffPosDelta).toBeLessThan(1.0);
    expect(maxHandoffAngleDelta).toBeLessThan(0.02);

    const flStart = SWORD_VICTORY_FLOURISH_CLIP.keyframes[0]!;
    const flEnd = SWORD_VICTORY_FLOURISH_CLIP.keyframes[SWORD_VICTORY_FLOURISH_CLIP.keyframes.length - 1]!;
    const idleStart = SWORD_IDLE_CLIP.keyframes[0]!;
    expect(flStart.weaponAngleRad).toBe(idleStart.weaponAngleRad);
    expect(flEnd.weaponAngleRad).toBe(idleStart.weaponAngleRad);
  });

  it('executes forward-chop snag Backlash with hilt sparks, rootOffsetX === 0, and floater above Hero helmet', () => {
    for (const kf of SWORD_BACKLASH_CLIP.keyframes) expect(kf.rootOffsetX).toBe(0);
    const swingSample = sampleAnimClip(SWORD_BACKLASH_CLIP, 215);
    const snagSample = sampleAnimClip(SWORD_BACKLASH_CLIP, 255);
    expect(swingSample.torsoLeanRad).toBeGreaterThan(0.2);
    expect(snagSample.torsoLeanRad).toBeLessThan(-0.15);
    expect(swingSample.weaponAngleRad - snagSample.weaponAngleRad).toBeGreaterThan(0.8);

    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'sword' });
    choreo.playMeleeAction({ weaponId: 'sword', verdict: 'Backlash', totalDamage: 18 });

    let backlashFloaterY: number | null = null;
    let heroHeadY = 0;
    let hiltSparkCount = 0;
    stepChoreo(clock, choreo, 900, 10, { now: 1000 }, (snap) => {
      expect(snap.attacker.x).toBe(snap.attacker.homeX);
      if (backlashFloaterY === null && pools.floaterPool.getActiveCount() > 0) {
        const hand = snap.attacker.frame.sockets.hand_main;
        heroHeadY = snap.attacker.frame.sockets.head.y;
        pools.floaterPool.forEachActive((f) => {
          if (f.text === '-18') backlashFloaterY = f.y;
        });
        pools.combatFxPool.forEachActive((fx) => {
          if (Math.hypot(fx.x - hand.x, fx.y - hand.y) <= 14) hiltSparkCount += 1;
        });
      }
    });

    expect(hiltSparkCount).toBeGreaterThanOrEqual(8);
    expect(backlashFloaterY).not.toBeNull();
    expect(backlashFloaterY!).toBeLessThanOrEqual(heroHeadY - 10);
    expect(computeBacklashFloaterY(choreo.getAttackerRig())).toBeLessThanOrEqual(
      choreo.getAttackerRig().getSockets().head.y - 18,
    );
  });
});

describe('Pass 2B-POLISH-1b — Global Wound Blood-Spray System (blood_fx.ts)', () => {
  it('enforces weapon gating, outcome gating, monotonic severity scaling, Clockwork oil palette, colorBuf-only rendering, and <= 550ms fade', () => {
    const disabled: readonly WeaponId[] = ['wand', 'tome', 'astral_orb'];
    const enabled: readonly WeaponId[] = ['sword', 'axe', 'greatsword', 'spear', 'gauntlets', 'bow', 'throwing_daggers'];
    for (const w of disabled) expect(isBloodEnabledWeapon(w)).toBe(false);
    for (const w of enabled) expect(isBloodEnabledWeapon(w)).toBe(true);

    const grazePlan = resolveBloodDropPlan('sword', 'Graze', 1.0, true);
    const setupPlan = resolveBloodDropPlan('sword', 'Crit', 0.25, false);
    const normalPlan = resolveBloodDropPlan('sword', 'Normal', 1.0, true);
    const finisherPlan = resolveBloodDropPlan('sword', 'Crit', 0.55, true);
    expect(finisherPlan.dropletCount).toBeGreaterThan(normalPlan.dropletCount);
    expect(normalPlan.dropletCount).toBeGreaterThan(setupPlan.dropletCount);
    expect(setupPlan.dropletCount).toBeGreaterThan(grazePlan.dropletCount);
    expect(grazePlan.dropletCount).toBeGreaterThanOrEqual(2);

    const gauntNormal = resolveBloodDropPlan('gauntlets', 'Normal', 1.0, true);
    const gauntCrit = resolveBloodDropPlan('gauntlets', 'Crit', 0.5, true);
    expect(gauntNormal.dropletCount).toBeLessThan(normalPlan.dropletCount);
    expect(gauntCrit.dropletCount).toBeGreaterThan(gauntNormal.dropletCount);

    const pool = new BloodSprayPool();
    const rng = new SeededRng(0xbeef1234);

    for (const w of disabled) {
      expect(pool.spawnSpray(rng, { weaponId: w, verdict: 'Crit', targetArchetype: 'Humanoid', dmgWeight: 0.7, isFinalHit: true, originX: 350, originY: 195, dirX: 1 })).toBe(0);
    }
    expect(pool.spawnSpray(rng, { weaponId: 'sword', verdict: 'Whiff', targetArchetype: 'Humanoid', dmgWeight: 1, isFinalHit: true, originX: 350, originY: 195, dirX: 1 })).toBe(0);
    expect(pool.spawnSpray(rng, { weaponId: 'sword', verdict: 'Crit', targetArchetype: 'Humanoid', dmgWeight: 0.6, isFinalHit: true, originX: 350, originY: 195, dirX: 1, dodged: true })).toBe(0);
    expect(pool.spawnSpray(rng, { weaponId: 'sword', verdict: 'Normal', targetArchetype: 'Humanoid', dmgWeight: 1, isFinalHit: true, originX: 350, originY: 195, dirX: 1, blocked: true })).toBe(0);
    expect(pool.getActiveCount()).toBe(0);

    const spawned = pool.spawnSpray(rng, { weaponId: 'sword', verdict: 'Crit', targetArchetype: 'Humanoid', dmgWeight: 0.55, isFinalHit: true, originX: 350, originY: 195, dirX: 1 });
    expect(spawned).toBeGreaterThanOrEqual(12);
    expect(spawned).toBeLessThanOrEqual(16);

    const comp = new DualBufferCompositor({ createCanvas: null });
    comp.clear('#000000');
    pool.render(comp);
    expect(comp.colorPixels.some((p) => p !== hexToAbgr('#000000'))).toBe(true);
    expect(comp.lightPixels.every((v) => v === 0)).toBe(true);

    for (let ms = 0; ms < BLOOD_MAX_LIFE_MS + 40; ms += 16) {
      pool.step(16, false);
      pool.forEachActive((d) => {
        expect(d.y).toBeLessThanOrEqual(ARENA_FLOOR_Y);
        expect(d.maxLifeMs).toBeLessThanOrEqual(BLOOD_MAX_LIFE_MS);
      });
    }
    expect(pool.getActiveCount()).toBe(0);

    const clockworkPalette = resolveBloodPaletteHex('ClockworkConstruct');
    expect(clockworkPalette).toContain('#1c1917');
    expect(clockworkPalette).not.toContain('#dc2626');
    pool.spawnSpray(rng, { weaponId: 'sword', verdict: 'Normal', targetArchetype: 'ClockworkConstruct', dmgWeight: 1, isFinalHit: true, originX: 350, originY: 195, dirX: 1 });
    pool.forEachActive((d) => {
      expect(clockworkPalette).toContain(d.colorHex);
    });

    const dodgeClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const dodgePools = createRenderPools();
    const dodgeChoreo = new BattleChoreographer({ clock: dodgeClock, pools: dodgePools, attackerWeapon: 'sword' });
    dodgeChoreo.playMeleeAction({ weaponId: 'sword', verdict: 'Crit', forceDodge: true });
    let dodgePeakBlood = 0;
    stepChoreo(dodgeClock, dodgeChoreo, 2900, 12, { now: 1000 }, () => {
      if (dodgePools.bloodPool.getActiveCount() > dodgePeakBlood) dodgePeakBlood = dodgePools.bloodPool.getActiveCount();
    });
    expect(dodgePeakBlood).toBe(0);

    const wandClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const wandPools = createRenderPools();
    const wandChoreo = new BattleChoreographer({ clock: wandClock, pools: wandPools, attackerWeapon: 'wand' });
    wandChoreo.playMeleeAction({ weaponId: 'wand', verdict: 'Crit' });
    let wandPeakBlood = 0;
    stepChoreo(wandClock, wandChoreo, 2600, 12, { now: 1000 }, () => {
      if (wandPools.bloodPool.getActiveCount() > wandPeakBlood) wandPeakBlood = wandPools.bloodPool.getActiveCount();
    });
    expect(wandPeakBlood).toBe(0);
  });
});

describe('Pass 2B-POLISH-1b — Retained Shared Combat Polish (Stagger, Whiff, Dead Props & Caster Shadow)', () => {
  it('preserves -14/+14/0 multi-hit stagger, 10-24px Melee Whiff standoff, floored dead weapons, and widened FloatingCaster shadow', () => {
    const pools = createRenderPools();
    spawnDamageFloater(pools, 340, 170, 17, 'Crit', 0, 3, false);
    spawnDamageFloater(pools, 340, 170, 20, 'Crit', 1, 3, false);
    spawnDamageFloater(pools, 340, 170, 44, 'Crit', 2, 3, false);
    const pts: { readonly text: string; readonly x: number; readonly y: number }[] = [];
    pools.floaterPool.forEachActive((f) => pts.push({ text: f.text, x: f.x, y: f.y }));
    const f0 = pts.find((s) => s.text === '17')!;
    const f1 = pts.find((s) => s.text === '20')!;
    const f2 = pts.find((s) => s.text === '44!')!;
    expect(Math.abs(f1.x - f0.x)).toBeGreaterThanOrEqual(10);
    expect(f2.y).toBeLessThanOrEqual(f1.y - 8);

    for (const arch of ['Humanoid', 'ColossalPinnacle'] as const) {
      const nChoreo = new BattleChoreographer({ clock: new MasterClock({ initialPhase: 'ACTION_CINEMATIC' }), pools: createRenderPools(), attackerWeapon: 'sword', defenderArchetype: arch });
      nChoreo.playMeleeAction({ weaponId: 'sword', verdict: 'Normal' });
      const wChoreo = new BattleChoreographer({ clock: new MasterClock({ initialPhase: 'ACTION_CINEMATIC' }), pools: createRenderPools(), attackerWeapon: 'sword', defenderArchetype: arch });
      wChoreo.playMeleeAction({ weaponId: 'sword', verdict: 'Whiff' });
      const gap = nChoreo.getDashX() - wChoreo.getDashX();
      expect(gap).toBeGreaterThanOrEqual(10);
      expect(gap).toBeLessThanOrEqual(24);
    }

    const hoverShadow = solveContactShadow('FloatingCaster', 0, 0, ARCHETYPE_SPECS.FloatingCaster.shadowRxPx, ARCHETYPE_SPECS.FloatingCaster.shadowRyPx, 0, 0);
    const deadShadow = solveContactShadow('FloatingCaster', 0, 0, ARCHETYPE_SPECS.FloatingCaster.shadowRxPx, ARCHETYPE_SPECS.FloatingCaster.shadowRyPx, 1, 0);
    expect(deadShadow.radiusX).toBeGreaterThan(hoverShadow.radiusX * 1.75);

    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const dPools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools: dPools, attackerWeapon: 'sword', defenderArchetype: 'HeavyBrute' });
    choreo.playMeleeAction({ weaponId: 'sword', verdict: 'Normal', forceLethal: true, targetHp: 30, targetMaxHp: 180 });
    stepChoreo(clock, choreo, 2500, 12, { now: 1000 });
    const snap = choreo.getSnapshot();
    const dw = snap.defender.droppedWeapon!;
    expect(dw.settled).toBe(true);
    expect(dw.bounceCount).toBe(1);
    const comp = new DualBufferCompositor({ createCanvas: null });
    comp.clear('#000000');
    const bg = comp.colorPixels[0] ?? 0;
    renderDroppedMeleeWeapon(comp, dw.weaponId as 'sword' | 'axe', dw.x, dw.y, dw.angleRad, dw.facing, '#a3b3cc');
    let subFloor = 0;
    for (let y = toPx(FLOOR_Y) + 1; y < comp.height; y += 1) {
      for (let x = 0; x < comp.width; x += 1) {
        if ((comp.colorPixels[y * comp.width + x] ?? 0) !== bg) subFloor += 1;
      }
    }
    expect(subFloor).toBe(0);
    renderBattleScene(comp, snap, { biome: BIOMES[0]!, pools: dPools });
  });
});
