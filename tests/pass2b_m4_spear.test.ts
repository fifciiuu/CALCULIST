import { describe, expect, it } from 'vitest';
import { getActionTotalDurationMs, getHitAbsoluteTimeMs } from '../src/core/timing/action_schema.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, BIOMES } from '../src/data/biomes.ts';
import { getWeaponById } from '../src/data/weapons.ts';
import { renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import { BattleChoreographer, DESKTOP_HERO_X } from '../src/presentation/battle/choreographer.ts';
import type { AnatomyViolation } from '../src/presentation/physics/anatomy_constraints.ts';
import { WEAPON_PHYSICS_PROFILES } from '../src/presentation/physics/physics_types.ts';
import { sampleAnimClip } from '../src/presentation/render/anim_clip.ts';
import {
  DEFAULT_WEAPON_CLIP_REGISTRY,
  applySampledClipToRig,
} from '../src/presentation/render/clips/clip_registry.ts';
import {
  SPEAR_BACKLASH_CLIP,
  SPEAR_CRIT_CLIP,
  SPEAR_CRIT_HIT1_LOW_ANGLE_RAD,
  SPEAR_CRIT_HIT2_HIGH_ANGLE_RAD,
  SPEAR_CRIT_HIT3_IMPALE_ANGLE_RAD,
  SPEAR_CRIT_SIDESTEP_DURATION_MS,
  SPEAR_GRAZE_CLIP,
  SPEAR_IDLE_CLIP,
  SPEAR_NORMAL_CLIP,
  SPEAR_NORMAL_THRUST_ANGLE_RAD,
  SPEAR_VICTORY_DURATION_MS,
  SPEAR_VICTORY_FLOURISH_CLIP,
  SPEAR_VICTORY_PLANT_MS,
  SPEAR_WHIFF_CLIP,
} from '../src/presentation/render/clips/spear_clips.ts';
import { DualBufferCompositor, hexToAbgr, toPx } from '../src/presentation/render/compositor.ts';
import {
  SPEAR_BUTT_PLANT_IMPACT_MS,
  SPEAR_LEAF_GLINT_START_MS,
  renderSpearFlourishFx,
  sampleSpearButtPlantDust,
} from '../src/presentation/render/flourish_fx.ts';
import { solveWeaponGripHands } from '../src/presentation/render/ik_solver.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import {
  ARCHETYPE_SPECS,
  SkeletonRig,
  type SkeletonArchetypeId,
} from '../src/presentation/render/skeletons.ts';
import {
  renderSpearThrustFx,
  resolveSpearThrustFxGeometry,
} from '../src/presentation/render/thrust_fx.ts';
import {
  type OffhandPropSpec,
  SPEAR_GRIP_RAIL_BOUNDS,
  computePolearmShaftAxis,
  getSpearButtWorld,
  getWeaponTipWorld,
  renderMeleeWeapon,
  renderOffhandPropSocket,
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

function getSpearRenderedAxis(snap: ReturnType<BattleChoreographer['getSnapshot']>): {
  readonly angleRad: number;
  readonly gripLenPx: number;
} {
  const s = snap.attacker.frame.sockets;
  const axis = computePolearmShaftAxis(s.hand_main, s.hand_off, snap.attacker.facing);
  return { angleRad: axis.angleRad, gripLenPx: axis.gripLenPx };
}

function countPixelsBelowFloor(comp: DualBufferCompositor, floorY: number, bgHex: string): number {
  const bg = hexToAbgr(bgHex);
  const startY = toPx(floorY) + 1;
  let count = 0;
  for (let y = startY; y < comp.height; y += 1) {
    for (let x = 0; x < comp.width; x += 1) {
      if ((comp.colorPixels[y * comp.width + x] ?? 0) !== bg) count += 1;
    }
  }
  return count;
}

describe('Pass 2B-M4 — Spear Clip Registration, Pacing & Polearm Profile', () => {
  it('registers all 7 Spear clips, locks 3-hit Crit (0.20/0.20/0.60, ~2.45s) and >= 1800ms Victory Flourish', () => {
    const slots = ['idle', 'normal', 'crit', 'graze', 'whiff', 'backlash', 'victory_flourish'] as const;
    for (const slot of slots) {
      expect(DEFAULT_WEAPON_CLIP_REGISTRY.hasClip('spear', slot)).toBe(true);
    }

    expect([
      SPEAR_IDLE_CLIP,
      SPEAR_NORMAL_CLIP,
      SPEAR_CRIT_CLIP,
      SPEAR_GRAZE_CLIP,
      SPEAR_WHIFF_CLIP,
      SPEAR_BACKLASH_CLIP,
      SPEAR_VICTORY_FLOURISH_CLIP,
    ]).toHaveLength(7);

    expect(SPEAR_VICTORY_DURATION_MS).toBeGreaterThanOrEqual(1800);
    expect(DEFAULT_WEAPON_CLIP_REGISTRY.getVictoryFlourishDurationMs('spear')).toBe(SPEAR_VICTORY_DURATION_MS);

    const def = getWeaponById('spear');
    expect(def.normalScript.hits).toHaveLength(1);
    const normalTotal = getActionTotalDurationMs(def.normalScript);
    expect(normalTotal).toBeGreaterThanOrEqual(1300);
    expect(normalTotal).toBeLessThanOrEqual(1420);

    const crit = def.critScript;
    expect(crit.hits).toHaveLength(3);
    expect(crit.hits[0]!.dmgWeight).toBeCloseTo(0.2, 6);
    expect(crit.hits[1]!.dmgWeight).toBeCloseTo(0.2, 6);
    expect(crit.hits[2]!.dmgWeight).toBeCloseTo(0.6, 6);
    const sum = crit.hits[0]!.dmgWeight + crit.hits[1]!.dmgWeight + crit.hits[2]!.dmgWeight;
    expect(Math.abs(sum - 1.0)).toBeLessThanOrEqual(1e-6);
    expect(crit.hits[1]!.t - crit.hits[0]!.t).toBe(160);
    expect(crit.hits[2]!.t - crit.hits[1]!.t).toBeGreaterThanOrEqual(380);
    expect(crit.hits[2]!.freezeMs).toBe(220);

    const critRealMs = getActionTotalDurationMs(crit) + crit.hits.reduce((s, h) => s + h.freezeMs, 0);
    expect(critRealMs).toBeGreaterThanOrEqual(2400);
    expect(critRealMs).toBeLessThanOrEqual(2520);
    expect(WEAPON_PHYSICS_PROFILES.spear.wristLockCapRad).toBe(0.22);
  });
});

describe('Pass 2B-M4 — Law 1 Polearm Grip Rail, <= 0.22 rad Wrist-Lock & Floor Clearance', () => {
  it('slides hand_off along mid-forward shaft via handSlide, clamps hand_main on rear shaft, and mirrors on facing === -1', () => {
    expect(SPEAR_GRIP_RAIL_BOUNDS.buttMinX).toBeLessThan(SPEAR_GRIP_RAIL_BOUNDS.buttMaxX);
    expect(SPEAR_GRIP_RAIL_BOUNDS.mainGripX).toBe(0);
    expect(SPEAR_GRIP_RAIL_BOUNDS.offGuideMinX).toBeGreaterThan(0);
    expect(SPEAR_GRIP_RAIL_BOUNDS.crossLugMinX).toBeGreaterThan(SPEAR_GRIP_RAIL_BOUNDS.offGuideMaxX);
    expect(SPEAR_GRIP_RAIL_BOUNDS.bladeMinX).toBeGreaterThan(SPEAR_GRIP_RAIL_BOUNDS.crossLugMinX);

    const spec = ARCHETYPE_SPECS.Humanoid;
    const frontSh = { x: -4.8, y: -26.8 };
    const backSh = { x: 4.3, y: -26.8 };
    const gripRear = solveWeaponGripHands({
      weaponPivot: { x: DESKTOP_HERO_X + 2, y: ARENA_FLOOR_Y - 21 },
      weaponAngleRad: -0.04,
      gripMainDist: 0,
      gripOffDist: 11,
      handSlide: 4.0,
      facing: 1,
      rootX: DESKTOP_HERO_X,
      floorY: ARENA_FLOOR_Y,
      frontShoulderLocal: frontSh,
      backShoulderLocal: backSh,
      spec,
      weaponId: 'spear',
      bladeLengthPx: 46,
    });
    const gripThrust = solveWeaponGripHands({
      weaponPivot: { x: DESKTOP_HERO_X + 2, y: ARENA_FLOOR_Y - 21 },
      weaponAngleRad: -0.04,
      gripMainDist: 0,
      gripOffDist: 11,
      handSlide: -3.0,
      facing: 1,
      rootX: DESKTOP_HERO_X,
      floorY: ARENA_FLOOR_Y,
      frontShoulderLocal: frontSh,
      backShoulderLocal: backSh,
      spec,
      weaponId: 'spear',
      bladeLengthPx: 46,
    });

    expect(gripRear.mainTargetWorld.x).toBeCloseTo(gripThrust.mainTargetWorld.x, 5);
    expect(gripRear.offTargetWorld!.x - gripThrust.offTargetWorld!.x).toBeGreaterThan(6.5);

    const rigLeft = new SkeletonRig({ archetypeId: 'Humanoid', rootX: 300, floorY: ARENA_FLOOR_Y, facing: -1 });
    applySampledClipToRig(rigLeft, 'spear', sampleAnimClip(SPEAR_IDLE_CLIP, 0), 0, 0);
    const leftSocks = rigLeft.getSockets();
    const leftAxis = computePolearmShaftAxis(leftSocks.hand_main, leftSocks.hand_off, -1);
    expect(leftSocks.hand_off.x).toBeLessThan(leftSocks.hand_main.x);
    expect(leftAxis.angleRad).toBeCloseTo(-0.26, 1);

    const comp = new DualBufferCompositor({ createCanvas: null });
    comp.clear('#000000');
    renderMeleeWeapon(comp, {
      weaponId: 'spear',
      sockets: leftSocks,
      frame: rigLeft.getSolvedFrame(),
      facing: -1,
      biomeRimHex: '#a3b3cc',
      slot: 'equipped',
    });
    expect(countPixelsBelowFloor(comp, ARENA_FLOOR_Y, '#000000')).toBe(0);
  });

  it('enforces <= 0.22 rad wrist-lock (0 AnatomyProfile violations) and tipY <= ARENA_FLOOR_Y - 2 across all 7 Spear clips', () => {
    const clips = [
      SPEAR_IDLE_CLIP,
      SPEAR_NORMAL_CLIP,
      SPEAR_CRIT_CLIP,
      SPEAR_GRAZE_CLIP,
      SPEAR_WHIFF_CLIP,
      SPEAR_BACKLASH_CLIP,
      SPEAR_VICTORY_FLOURISH_CLIP,
    ] as const;

    const rig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: DESKTOP_HERO_X, floorY: ARENA_FLOOR_Y, facing: 1 });
    const violations: AnatomyViolation[] = [];

    for (const clip of clips) {
      for (let t = 0; t <= clip.durationMs; t += 5) {
        const sample = sampleAnimClip(clip, t);
        const beforeCount = violations.length;
        applySampledClipToRig(rig, 'spear', sample, 0, 0, 0, 0, 0, violations);
        expect(violations.length, `${clip.id} @ ${t}ms violated anatomy`).toBe(beforeCount);

        const socks = rig.getSockets();
        const gripShift = rig.getSolvedFrame().weaponGripShiftPx ?? 0;
        const axis = computePolearmShaftAxis(socks.hand_main, socks.hand_off, 1);
        const tip = getWeaponTipWorld('spear', socks.hand_main.x, socks.hand_main.y, axis.angleRad, 1, sample.perspectiveState, gripShift);
        expect(tip.y, `${clip.id} @ ${t}ms tip below floor`).toBeLessThanOrEqual(ARENA_FLOOR_Y - 2);
        expect(Number.isFinite(axis.angleRad)).toBe(true);
      }
    }
    expect(violations).toHaveLength(0);
  });
});

describe('Pass 2B-M4 — Single-Axis Thrust Integrity & Blade-Locked FX Snap-Off', () => {
  it('holds |angle(t) - angle(impact)| <= 0.14 rad throughout cock-to-impact across Normal, Crit Hits 1-3, Graze, and Whiff', () => {
    const checks = [
      { clip: SPEAR_NORMAL_CLIP, startMs: 390, impactMs: 510, expectedRad: SPEAR_NORMAL_THRUST_ANGLE_RAD },
      { clip: SPEAR_CRIT_CLIP, startMs: 380, impactMs: 490, expectedRad: SPEAR_CRIT_HIT1_LOW_ANGLE_RAD },
      { clip: SPEAR_CRIT_CLIP, startMs: 604, impactMs: 650, expectedRad: SPEAR_CRIT_HIT2_HIGH_ANGLE_RAD },
      { clip: SPEAR_CRIT_CLIP, startMs: 825, impactMs: 1110, expectedRad: SPEAR_CRIT_HIT3_IMPALE_ANGLE_RAD },
      { clip: SPEAR_GRAZE_CLIP, startMs: 350, impactMs: 460, expectedRad: SPEAR_NORMAL_THRUST_ANGLE_RAD },
      { clip: SPEAR_WHIFF_CLIP, startMs: 325, impactMs: 438, expectedRad: SPEAR_NORMAL_THRUST_ANGLE_RAD },
    ] as const;

    const rig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: DESKTOP_HERO_X, floorY: ARENA_FLOOR_Y, facing: 1 });
    for (const chk of checks) {
      const impSample = sampleAnimClip(chk.clip, chk.impactMs);
      applySampledClipToRig(rig, 'spear', impSample, 0, 0);
      const impSocks = rig.getSockets();
      const impAxis = computePolearmShaftAxis(impSocks.hand_main, impSocks.hand_off, 1).angleRad;
      expect(Math.abs(impAxis - chk.expectedRad)).toBeLessThanOrEqual(0.06);

      for (let t = chk.startMs; t <= chk.impactMs; t += 5) {
        const s = sampleAnimClip(chk.clip, t);
        applySampledClipToRig(rig, 'spear', s, 0, 0);
        const socks = rig.getSockets();
        const ang = computePolearmShaftAxis(socks.hand_main, socks.hand_off, 1).angleRad;
        expect(Math.abs(ang - impAxis), `${chk.clip.id} @ ${t}ms drifted off single axis`).toBeLessThanOrEqual(0.14);
      }
    }
  });

  it('aligns blade-locked needle cone + 2 sonic rings to shaft axis and snaps FX off strictly before retraction', () => {
    const geom = resolveSpearThrustFxGeometry({
      originX: 250,
      originY: 185,
      facing: 1,
      axisAngleRad: -0.3,
      progress: 0.35,
      isImpale: true,
      isCrit: true,
    });
    expect(geom.rings).toHaveLength(2);
    expect(geom.rings[0].radiusPerpAxis).toBeGreaterThan(geom.rings[1].radiusPerpAxis);
    expect(geom.tipY).toBeLessThan(geom.tailY);

    const comp = new DualBufferCompositor({ createCanvas: null });
    comp.clear('#000000');
    renderSpearThrustFx(comp, {
      originX: 250,
      originY: 185,
      facing: 1,
      axisAngleRad: -0.3,
      progress: 0.2,
      isImpale: true,
      isCrit: true,
    });
    const bg = hexToAbgr('#000000');
    let lit = 0;
    for (let i = 0; i < comp.colorPixels.length; i += 1) {
      if ((comp.colorPixels[i] ?? 0) !== bg) lit += 1;
    }
    expect(lit).toBeGreaterThan(80);

    for (const verdict of ['Normal', 'Crit'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'spear' });
      choreo.playMeleeAction({ weaponId: 'spear', verdict, targetHp: 400, targetMaxHp: 400 });

      let sawThrustArc = false;
      let sawArcDuringRetract = false;
      stepChoreo(clock, choreo, 2700, 10, { now: 1000 }, (snap) => {
        const hasSpearArc = snap.slashArcs.some((a) => a.style === 'spear_thrust' || a.style === 'spear_impale');
        if (hasSpearArc) {
          sawThrustArc = true;
          const clip = verdict === 'Crit' ? SPEAR_CRIT_CLIP : SPEAR_NORMAL_CLIP;
          const sampled = sampleAnimClip(clip, snap.actionElapsedMs);
          if (!sampled.trailActive) sawArcDuringRetract = true;
        }
      });
      expect(sawThrustArc).toBe(true);
      expect(sawArcDuringRetract).toBe(false);
    }
  });
});

describe('Pass 2B-M4 — Law 2 Continuity, Backlash 0-Drift & Coiled Back-Hop', () => {
  it('upholds <= 0.35 rad/16ms across 65-100% of dashMs, facing === 1 on back-hop, and rootOffsetX === 0 on Backlash', () => {
    for (const verdict of ['Normal', 'Crit'] as const) {
      const def = getWeaponById('spear');
      const script = verdict === 'Crit' ? def.critScript : def.normalScript;
      const clip = verdict === 'Crit' ? SPEAR_CRIT_CLIP : SPEAR_NORMAL_CLIP;
      const startMs = script.windupMs + script.dashMs * 0.65;
      const endMs = script.windupMs + script.dashMs;
      let prevAng = sampleAnimClip(clip, startMs).weaponAngleRad;
      for (let t = startMs + 16; t <= endMs; t += 16) {
        const curAng = sampleAnimClip(clip, t).weaponAngleRad;
        expect(Math.abs(curAng - prevAng)).toBeLessThanOrEqual(0.35);
        prevAng = curAng;
      }

      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'spear' });
      choreo.playMeleeAction({ weaponId: 'spear', verdict, targetHp: 400, targetMaxHp: 400 });
      let flippedFacing = false;
      stepChoreo(clock, choreo, 2700, 10, { now: 1000 }, (snap) => {
        if (snap.attacker.facing !== 1) flippedFacing = true;
      });
      expect(flippedFacing).toBe(false);
    }

    for (const kf of SPEAR_BACKLASH_CLIP.keyframes) {
      expect(kf.rootOffsetX).toBe(0);
    }

    const blClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const blPools = createRenderPools();
    const blChoreo = new BattleChoreographer({ clock: blClock, pools: blPools, attackerWeapon: 'spear' });
    blChoreo.playMeleeAction({ weaponId: 'spear', verdict: 'Backlash', targetHp: 200, targetMaxHp: 200 });
    stepChoreo(blClock, blChoreo, 1000, 10, { now: 1000 }, (snap) => {
      if (snap.actionRunning) {
        expect(snap.attacker.frame.pose.rootOffsetX).toBe(0);
      }
      expect(snap.attacker.frame.rootX).toBe(DESKTOP_HERO_X);
    });
  });
});

describe('Pass 2B-M4 — Live failed_sidestep, Impale Skid, Upward Boss Aim, Flourish & Update 1.1 Seam', () => {
  it('drives live failed_sidestep (0 silver ghosts, -8..-12px lean across 5 skeletons) and +28px Desktop / +14px Portrait impale skid', () => {
    const archetypes: readonly SkeletonArchetypeId[] = [
      'Humanoid',
      'HeavyBrute',
      'FloatingCaster',
      'ClockworkConstruct',
      'ColossalPinnacle',
    ];

    for (const arch of archetypes) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'spear', defenderArchetype: arch });
      choreo.playMeleeAction({ weaponId: 'spear', verdict: 'Crit', targetHp: 500, targetMaxHp: 500 });

      let sawSidestep = false;
      let sawSilverGhosts = false;
      let sawSilverDome = false;
      let minLocalLean = 0;

      stepChoreo(clock, choreo, 2800, 10, { now: 1000 }, (snap) => {
        if (snap.activeDefenderCue?.kind === 'failed_sidestep') {
          sawSidestep = true;
          if (snap.activeDefenderCue.emitsSilverGhosts || snap.defender.dodgeGhosts.length > 0) sawSilverGhosts = true;
          if (snap.activeDefenderCue.emitsSilverDome) sawSilverDome = true;
          minLocalLean = Math.min(minLocalLean, snap.defender.frame.pose.rootOffsetX);
        }
      });

      expect(sawSidestep, `${arch} missed failed_sidestep`).toBe(true);
      expect(sawSilverGhosts).toBe(false);
      expect(sawSilverDome).toBe(false);
      expect(minLocalLean).toBeLessThanOrEqual(-7.5);
      expect(minLocalLean).toBeGreaterThanOrEqual(-12.5);
      expect(SPEAR_CRIT_SIDESTEP_DURATION_MS).toBe(120);
    }

    const desktopClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const desktopPools = createRenderPools();
    const desktopChoreo = new BattleChoreographer({ clock: desktopClock, pools: desktopPools, attackerWeapon: 'spear', lanePreset: 'desktop' });
    desktopChoreo.playMeleeAction({ weaponId: 'spear', verdict: 'Crit', targetHp: 400, targetMaxHp: 400 });
    stepChoreo(desktopClock, desktopChoreo, 2900, 10, { now: 1000 });
    expect(desktopChoreo.getSnapshot().defenderSkidDistancePx).toBeGreaterThanOrEqual(26);
    expect(desktopChoreo.getSnapshot().defenderSkidDistancePx).toBeLessThanOrEqual(30);

    const portraitClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const portraitPools = createRenderPools();
    const portraitChoreo = new BattleChoreographer({ clock: portraitClock, pools: portraitPools, attackerWeapon: 'spear', lanePreset: 'portrait' });
    portraitChoreo.playMeleeAction({ weaponId: 'spear', verdict: 'Crit', targetHp: 400, targetMaxHp: 400 });
    stepChoreo(portraitClock, portraitChoreo, 2900, 10, { now: 1000 });
    expect(portraitChoreo.getSnapshot().defenderSkidDistancePx).toBeGreaterThanOrEqual(12.5);
    expect(portraitChoreo.getSnapshot().defenderSkidDistancePx).toBeLessThanOrEqual(15.5);
  });

  it('angles Spear cleanly upward (/) toward ColossalPinnacle without jumping, keeps 0 violations, and connects Graze', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'spear', defenderArchetype: 'ColossalPinnacle' });
    choreo.setPhysicsTelemetryEnabled(true);
    const script = choreo.playMeleeAction({ weaponId: 'spear', verdict: 'Normal', targetHp: 500, targetMaxHp: 500 });
    const hitAbsMs = getHitAbsoluteTimeMs(script, 0);

    let impactAxisRad = 0;
    let maxAirborneDuringActive = 0;
    let totalViolations = 0;

    stepChoreo(clock, choreo, hitAbsMs + 140, 10, { now: 1000 }, (snap) => {
      if (snap.actionElapsedMs >= script.windupMs + script.dashMs && snap.actionElapsedMs <= hitAbsMs + 40) {
        maxAirborneDuringActive = Math.max(maxAirborneDuringActive, snap.attacker.frame.airborneLiftPx);
        totalViolations += choreo.getPhysicsTelemetry().violations.length;
      }
      if (snap.triggeredGates.length === 1 && impactAxisRad === 0) {
        impactAxisRad = getSpearRenderedAxis(snap).angleRad;
      }
    });

    expect(impactAxisRad).toBeLessThan(-0.2);
    expect(maxAirborneDuringActive).toBe(0);
    expect(totalViolations).toBe(0);

    const gClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const gPools = createRenderPools();
    const gChoreo = new BattleChoreographer({ clock: gClock, pools: gPools, attackerWeapon: 'spear', defenderArchetype: 'ColossalPinnacle' });
    const defFrontX = gChoreo.getDefenderRig().getSockets().hurtbox.x;
    const gScript = gChoreo.playMeleeAction({ weaponId: 'spear', verdict: 'Graze', targetHp: 500, targetMaxHp: 500 });
    let grazeTipErr = Number.POSITIVE_INFINITY;
    stepChoreo(gClock, gChoreo, getHitAbsoluteTimeMs(gScript, 0) + 40, 5, { now: 1000 }, (snap) => {
      if (snap.triggeredGates.length === 1 && !Number.isFinite(grazeTipErr)) {
        const s = snap.attacker.frame.sockets;
        const axis = computePolearmShaftAxis(s.hand_main, s.hand_off, 1);
        const tip = getWeaponTipWorld('spear', s.hand_main.x, s.hand_main.y, axis.angleRad, 1, snap.attacker.perspectiveState);
        grazeTipErr = Math.abs(tip.x - defFrontX);
      }
    });
    expect(grazeTipErr).toBeLessThanOrEqual(6.5);
  });

  it('plants Iron Butt-Cap cleanly ON ARENA_FLOOR_Y during Victory Flourish with dust + skyward tip glint and validates Update 1.1 offhandProp seam', () => {
    const clock = new MasterClock({ initialPhase: 'VICTORY_FLOURISH' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'spear' });
    choreo.playVictoryFlourish();

    const comp = new DualBufferCompositor({ createCanvas: null });
    let sawPlantContact = false;
    let sawSkywardTip = false;
    let maxSubFloorPixels = 0;

    stepChoreo(clock, choreo, SPEAR_VICTORY_DURATION_MS + 60, 20, { now: 1000 }, (snap) => {
      if (!snap.victoryFlourishRunning) return;
      const s = snap.attacker.frame.sockets;
      const gripShift = snap.attacker.frame.weaponGripShiftPx ?? 0;
      const axis = computePolearmShaftAxis(s.hand_main, s.hand_off, 1);
      const butt = getSpearButtWorld(s.hand_main.x, s.hand_main.y, axis.angleRad, 1, snap.attacker.perspectiveState, gripShift);
      const tip = getWeaponTipWorld('spear', s.hand_main.x, s.hand_main.y, axis.angleRad, 1, snap.attacker.perspectiveState, gripShift);
      if (Math.abs(snap.victoryFlourishElapsedMs - SPEAR_VICTORY_PLANT_MS) <= 30) {
        if (Math.abs(butt.y - ARENA_FLOOR_Y) <= 3.0) sawPlantContact = true;
        if (tip.y < ARENA_FLOOR_Y - 55) sawSkywardTip = true;
      }
      comp.clear('#000000');
      renderMeleeWeapon(comp, {
        weaponId: 'spear',
        sockets: s,
        frame: snap.attacker.frame,
        facing: 1,
        biomeRimHex: '#a3b3cc',
        slot: 'equipped',
        perspectiveState: snap.attacker.perspectiveState,
      });
      maxSubFloorPixels = Math.max(maxSubFloorPixels, countPixelsBelowFloor(comp, ARENA_FLOOR_Y, '#000000'));
    });

    expect(sawPlantContact).toBe(true);
    expect(sawSkywardTip).toBe(true);
    expect(maxSubFloorPixels).toBe(0);

    const dust = sampleSpearButtPlantDust({
      elapsedMs: SPEAR_BUTT_PLANT_IMPACT_MS + 100,
      durationMs: SPEAR_VICTORY_DURATION_MS,
      buttX: DESKTOP_HERO_X + 4,
      floorY: ARENA_FLOOR_Y,
      tipX: DESKTOP_HERO_X + 6,
      tipY: ARENA_FLOOR_Y - 70,
      facing: 1,
    });
    expect(dust.length).toBeGreaterThanOrEqual(8);
    for (const d of dust) expect(d.y).toBeLessThanOrEqual(ARENA_FLOOR_Y);

    comp.clear('#000000');
    renderSpearFlourishFx(comp, {
      elapsedMs: SPEAR_LEAF_GLINT_START_MS + 180,
      durationMs: SPEAR_VICTORY_DURATION_MS,
      buttX: DESKTOP_HERO_X + 4,
      floorY: ARENA_FLOOR_Y,
      tipX: DESKTOP_HERO_X + 6,
      tipY: ARENA_FLOOR_Y - 70,
      facing: 1,
    });
    expect(countPixelsBelowFloor(comp, ARENA_FLOOR_Y, '#000000')).toBe(0);

    renderBattleScene(comp, choreo.getSnapshot(), { biome: BIOMES[0]!, pools });

    const rig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: DESKTOP_HERO_X, floorY: ARENA_FLOOR_Y, facing: 1 });
    const socks = rig.getSockets();
    let offhandCalls = 0;
    let holsterCalls = 0;
    const handProp: OffhandPropSpec = {
      id: 'test_buckler_seam',
      slot: 'hand_off',
      render: () => { offhandCalls += 1; },
    };
    const holsterProp: OffhandPropSpec = {
      id: 'test_holster_seam',
      slot: 'back_holster',
      render: () => { holsterCalls += 1; },
    };

    expect(renderOffhandPropSocket(comp, null, socks, 1, '#a3b3cc', 'hand_off')).toBe(false);
    expect(renderOffhandPropSocket(comp, handProp, socks, 1, '#a3b3cc', 'hand_off')).toBe(true);
    expect(renderOffhandPropSocket(comp, holsterProp, socks, 1, '#a3b3cc', 'back_holster')).toBe(true);
    expect(offhandCalls).toBe(1);
    expect(holsterCalls).toBe(1);

    renderMeleeWeapon(comp, {
      weaponId: 'spear',
      sockets: socks,
      frame: rig.getSolvedFrame(),
      facing: 1,
      biomeRimHex: '#a3b3cc',
      slot: 'equipped',
      offhandProp: handProp,
    });
    expect(offhandCalls).toBe(1);

    renderMeleeWeapon(comp, {
      weaponId: 'sword',
      sockets: socks,
      frame: rig.getSolvedFrame(),
      facing: 1,
      biomeRimHex: '#a3b3cc',
      slot: 'back_holster',
      offhandProp: holsterProp,
    });
    expect(holsterCalls).toBe(2);
  });
});
