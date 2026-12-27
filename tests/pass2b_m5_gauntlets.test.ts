import { describe, expect, it } from 'vitest';
import { getActionTotalDurationMs, getHitAbsoluteTimeMs } from '../src/core/timing/action_schema.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, BIOMES } from '../src/data/biomes.ts';
import { getWeaponById } from '../src/data/weapons.ts';
import { renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import { BattleChoreographer, DESKTOP_HERO_X } from '../src/presentation/battle/choreographer.ts';
import { solveGauntletVerticalLaunchParams } from '../src/presentation/battle/choreographer_fx.ts';
import {
  type AnatomyViolation,
  GAUNTLETS_HUMANOID_MIN_ELBOW_FLEX_RAD,
} from '../src/presentation/physics/anatomy_constraints.ts';
import { solveContactShadow } from '../src/presentation/physics/footwork_solver.ts';
import {
  DESCENT_GRAVITY_MULT,
  DESCENT_MASS_EXPONENT,
  HEROIC_GRAVITY_PX_S2,
  REFERENCE_MASS_KG,
  WEAPON_PHYSICS_PROFILES,
} from '../src/presentation/physics/physics_types.ts';
import { sampleAnimClip } from '../src/presentation/render/anim_clip.ts';
import { getSafeCeilingY } from '../src/presentation/render/clips/clip_contracts.ts';
import {
  DEFAULT_WEAPON_CLIP_REGISTRY,
  applySampledClipToRig,
} from '../src/presentation/render/clips/clip_registry.ts';
import {
  GAUNTLETS_BACKLASH_CLIP,
  GAUNTLETS_CRIT_CLIP,
  GAUNTLETS_GRAZE_CLIP,
  GAUNTLETS_IDLE_CLIP,
  GAUNTLETS_NORMAL_CLIP,
  GAUNTLETS_VICTORY_DURATION_MS,
  GAUNTLETS_VICTORY_FLOURISH_CLIP,
  GAUNTLETS_VICTORY_SLAM_MS,
  GAUNTLETS_WHIFF_CLIP,
} from '../src/presentation/render/clips/gauntlets_clips.ts';
import {
  DualBufferCompositor,
  INK_CONTOUR_HEX,
  hexToAbgr,
  unpackRgba,
} from '../src/presentation/render/compositor.ts';
import {
  GAUNTLET_CHEST_SLAM_IMPACT_MS,
  GAUNTLET_CHEST_SLAM_SPARK_COUNT,
  GAUNTLET_NORMAL_CONE_PALETTE,
  renderGauntletFlourishFx,
  renderGauntletKnuckleCone,
  renderGauntletUppercutArc,
  sampleGauntletChestSlamSparks,
} from '../src/presentation/render/gauntlet_fx.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import {
  SkeletonRig,
  type SkeletonArchetypeId,
} from '../src/presentation/render/skeletons.ts';
import { renderMeleeWeapon } from '../src/presentation/render/weapon_renderer.ts';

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

describe('Pass 2B-M5 — Gauntlets Clip Registration, Timing & Silhouette', () => {
  it('registers all 7 Gauntlets clips, locks 4-hit Crit (sum === 1.0, ~2.7s) and >= 1800ms Victory Flourish', () => {
    const slots = ['idle', 'normal', 'crit', 'graze', 'whiff', 'backlash', 'victory_flourish'] as const;
    for (const slot of slots) {
      expect(DEFAULT_WEAPON_CLIP_REGISTRY.hasClip('gauntlets', slot)).toBe(true);
    }

    expect([
      GAUNTLETS_IDLE_CLIP,
      GAUNTLETS_NORMAL_CLIP,
      GAUNTLETS_CRIT_CLIP,
      GAUNTLETS_GRAZE_CLIP,
      GAUNTLETS_WHIFF_CLIP,
      GAUNTLETS_BACKLASH_CLIP,
      GAUNTLETS_VICTORY_FLOURISH_CLIP,
    ]).toHaveLength(7);

    expect(GAUNTLETS_VICTORY_DURATION_MS).toBeGreaterThanOrEqual(1800);
    expect(DEFAULT_WEAPON_CLIP_REGISTRY.getVictoryFlourishDurationMs('gauntlets')).toBe(1850);

    const def = getWeaponById('gauntlets');
    expect(def.normalScript.hits).toHaveLength(1);
    const normTotal = getActionTotalDurationMs(def.normalScript);
    expect(normTotal).toBeGreaterThanOrEqual(1250);
    expect(normTotal).toBeLessThanOrEqual(1350);

    const crit = def.critScript;
    expect(crit.hits).toHaveLength(4);
    const sum = crit.hits.reduce((acc, h) => acc + h.dmgWeight, 0);
    expect(Math.abs(sum - 1.0)).toBeLessThanOrEqual(1e-6);
    expect(crit.hits[3]!.vfxId).toBe('gauntlet_uppercut');
    expect(crit.hits[3]!.freezeMs).toBe(220);
    expect(crit.hits[3]!.t - crit.hits[2]!.t).toBeGreaterThanOrEqual(390);

    const critRealMs = getActionTotalDurationMs(crit) + crit.hits.reduce((s, h) => s + h.freezeMs, 0);
    expect(critRealMs).toBeGreaterThanOrEqual(2620);
    expect(critRealMs).toBeLessThanOrEqual(2800);
    expect(WEAPON_PHYSICS_PROFILES.gauntlets.wristLockCapRad).toBe(0.35);
    expect(GAUNTLETS_HUMANOID_MIN_ELBOW_FLEX_RAD).toBe(0.05);
  });

  it('hides inactive Gauntlets cleanly from back_holster and enforces 4-layer Normal vs HERO_OVERDRIVE palettes', () => {
    const comp = new DualBufferCompositor({ createCanvas: null });
    const rig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: DESKTOP_HERO_X, floorY: ARENA_FLOOR_Y, facing: 1 });
    comp.clear('#000000');
    renderMeleeWeapon(comp, {
      weaponId: 'gauntlets',
      sockets: rig.getSockets(),
      frame: rig.getSolvedFrame(),
      facing: 1,
      biomeRimHex: '#a3b3cc',
      slot: 'back_holster',
      perspectiveState: 'holstered',
    });
    const bg = hexToAbgr('#000000');
    let holsterPixels = 0;
    for (let i = 0; i < comp.colorPixels.length; i += 1) {
      if ((comp.colorPixels[i] ?? 0) !== bg) holsterPixels += 1;
    }
    expect(holsterPixels).toBe(0);

    comp.clear('#000000');
    renderGauntletKnuckleCone(comp, {
      originX: 200,
      originY: 185,
      facing: 1,
      aimElevationRad: 0,
      progress: 0.15,
      isCrit: false,
    });
    let normalConePixels = 0;
    let normalCyanPixels = 0;
    let normalInkPixels = 0;
    const inkAbgr = hexToAbgr(INK_CONTOUR_HEX);
    for (let i = 0; i < comp.colorPixels.length; i += 1) {
      const px = comp.colorPixels[i] ?? 0;
      if (px === bg) continue;
      normalConePixels += 1;
      if (px === inkAbgr) normalInkPixels += 1;
      const [r, g, b] = unpackRgba(px);
      if (b > r + 40 && g > r + 20) normalCyanPixels += 1;
    }
    expect(normalConePixels).toBeGreaterThan(40);
    expect(normalInkPixels).toBeGreaterThan(8);
    expect(normalCyanPixels).toBe(0);
    expect(GAUNTLET_NORMAL_CONE_PALETTE.umberHex).toBe('#4a2d20');

    comp.clear('#000000');
    renderGauntletUppercutArc(comp, {
      originX: 260,
      originY: 184,
      facing: 1,
      aimElevationRad: 0,
      progress: 0.2,
      radiusPx: 28,
    });
    let uppercutPixels = 0;
    for (let i = 0; i < comp.colorPixels.length; i += 1) {
      if ((comp.colorPixels[i] ?? 0) !== bg) uppercutPixels += 1;
    }
    expect(uppercutPixels).toBeGreaterThan(90);
  });
});

describe('Pass 2B-M5 — AnatomyProfile Zero-Violations, 0.05 rad Extension, Law 2 & Backlash', () => {
  it('produces 0 AnatomyProfile violations across all 7 clips while unlocking 0.05-0.12 rad punch elbow extension', () => {
    const clips = [
      GAUNTLETS_IDLE_CLIP,
      GAUNTLETS_NORMAL_CLIP,
      GAUNTLETS_CRIT_CLIP,
      GAUNTLETS_GRAZE_CLIP,
      GAUNTLETS_WHIFF_CLIP,
      GAUNTLETS_BACKLASH_CLIP,
      GAUNTLETS_VICTORY_FLOURISH_CLIP,
    ] as const;

    const rig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: DESKTOP_HERO_X, floorY: ARENA_FLOOR_Y, facing: 1 });
    const violations: AnatomyViolation[] = [];
    let minNormalFrontElbow = Number.POSITIVE_INFINITY;
    let minCritBackElbow = Number.POSITIVE_INFINITY;

    for (const clip of clips) {
      for (let t = 0; t <= clip.durationMs; t += 5) {
        const sample = sampleAnimClip(clip, t);
        const before = violations.length;
        applySampledClipToRig(rig, 'gauntlets', sample, 0, 0, 0, 0, 0, violations);
        expect(violations.length, `${clip.id} @ ${t}ms violated anatomy`).toBe(before);

        const frame = rig.getSolvedFrame();
        const frontEl = frame.frontArmLocal.foreAngleRad - frame.frontArmLocal.upperAngleRad;
        const backEl = frame.backArmLocal.foreAngleRad - frame.backArmLocal.upperAngleRad;
        if (clip.id === 'gauntlets_normal') minNormalFrontElbow = Math.min(minNormalFrontElbow, frontEl);
        if (clip.id === 'gauntlets_crit') minCritBackElbow = Math.min(minCritBackElbow, backEl);
      }
    }

    expect(violations).toHaveLength(0);
    expect(minNormalFrontElbow).toBeGreaterThanOrEqual(0.05);
    expect(minNormalFrontElbow).toBeLessThanOrEqual(0.12);
    expect(minCritBackElbow).toBeGreaterThanOrEqual(0.05);
    expect(minCritBackElbow).toBeLessThanOrEqual(0.12);
  });

  it('upholds Law 2 dash-to-windup continuity (<= 0.35 rad/16ms), back-hop facing === 1, and Backlash rootOffsetX === 0', () => {
    for (const verdict of ['Normal', 'Crit'] as const) {
      const def = getWeaponById('gauntlets');
      const script = verdict === 'Crit' ? def.critScript : def.normalScript;
      const clip = verdict === 'Crit' ? GAUNTLETS_CRIT_CLIP : GAUNTLETS_NORMAL_CLIP;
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
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'gauntlets' });
      choreo.playMeleeAction({ weaponId: 'gauntlets', verdict, targetHp: 400, targetMaxHp: 400 });
      let flippedFacing = false;
      stepChoreo(clock, choreo, 3000, 10, { now: 1000 }, (snap) => {
        if (snap.attacker.facing !== 1) flippedFacing = true;
      });
      expect(flippedFacing).toBe(false);
    }

    for (const kf of GAUNTLETS_BACKLASH_CLIP.keyframes) {
      expect(kf.rootOffsetX).toBe(0);
    }

    const blClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const blPools = createRenderPools();
    const blChoreo = new BattleChoreographer({ clock: blClock, pools: blPools, attackerWeapon: 'gauntlets' });
    blChoreo.playMeleeAction({ weaponId: 'gauntlets', verdict: 'Backlash', targetHp: 200, targetMaxHp: 200 });
    stepChoreo(blClock, blChoreo, 1000, 10, { now: 1000 }, (snap) => {
      if (snap.actionRunning) expect(snap.attacker.frame.pose.rootOffsetX).toBe(0);
      expect(snap.attacker.frame.rootX).toBe(DESKTOP_HERO_X);
    });
  });
});

describe('Pass 2B-M5 — Micro-Step-In, High-Shell Guard-Split, Vertical Launch & air_flail_catch', () => {
  it('steps forward +4px/punch with >= 6px torso buffer and drives high-shell desperate_guard_break split open on Hit 2', () => {
    const def = getWeaponById('gauntlets');
    const hit1Abs = getHitAbsoluteTimeMs(def.critScript, 0);
    const hit2Abs = getHitAbsoluteTimeMs(def.critScript, 1);
    const hit3Abs = getHitAbsoluteTimeMs(def.critScript, 2);

    const x1 = sampleAnimClip(GAUNTLETS_CRIT_CLIP, hit1Abs).rootOffsetX;
    const x2 = sampleAnimClip(GAUNTLETS_CRIT_CLIP, hit2Abs).rootOffsetX;
    const x3 = sampleAnimClip(GAUNTLETS_CRIT_CLIP, hit3Abs).rootOffsetX;
    expect(x2 - x1).toBeCloseTo(4.0, 2);
    expect(x3 - x2).toBeCloseTo(4.0, 2);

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
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'gauntlets', defenderArchetype: arch });
      choreo.playMeleeAction({ weaponId: 'gauntlets', verdict: 'Crit', targetHp: 500, targetMaxHp: 500 });

      let sawHighShellGuard = false;
      let sawGuardBroken = false;
      let sawForwardDoubleOver = false;
      let sawSilverDome = false;
      let minTorsoBuffer = Number.POSITIVE_INFINITY;

      stepChoreo(clock, choreo, 2200, 10, { now: 1000 }, (snap) => {
        if (snap.actionRunning) {
          const heroChestX = snap.attacker.frame.sockets.torso.x + 5;
          const defFrontX = snap.defender.frame.sockets.hurtbox.x;
          minTorsoBuffer = Math.min(minTorsoBuffer, defFrontX - heroChestX);
        }
        if (snap.activeDefenderCue?.kind === 'desperate_guard_break') {
          sawHighShellGuard = true;
          if (snap.activeDefenderCue.emitsSilverDome) sawSilverDome = true;
          if (snap.activeDefenderCue.guardBroken) {
            sawGuardBroken = true;
            if (snap.defender.frame.pose.torsoLeanRad > 0.14) sawForwardDoubleOver = true;
          }
        }
      });

      expect(sawHighShellGuard, `${arch} missed desperate_guard_break`).toBe(true);
      expect(sawGuardBroken, `${arch} never broke high-shell guard on Hit 2`).toBe(true);
      expect(sawForwardDoubleOver, `${arch} did not double forward on Hit 2 body split`).toBe(true);
      expect(sawSilverDome).toBe(false);
      expect(minTorsoBuffer, `${arch} violated 6px torso buffer`).toBeGreaterThanOrEqual(6);
    }
  });

  it('launches strictly vertically with archetype scaling, 0.55x apex stall + air_flail_catch, anvil gravity, shrinking shadow, Lethal grounded_flat, and 4th-hit Dodge suppression', () => {
    const humanParams = solveGauntletVerticalLaunchParams('Humanoid', 87);
    expect(humanParams.peakHeightPx).toBeCloseTo(18, 1);
    expect(humanParams.gDescent).toBeCloseTo(
      DESCENT_GRAVITY_MULT * HEROIC_GRAVITY_PX_S2 * Math.pow(87 / REFERENCE_MASS_KG, DESCENT_MASS_EXPONENT),
      3,
    );

    const expectedPeaks: Readonly<Record<SkeletonArchetypeId, number>> = {
      Humanoid: 18,
      FloatingCaster: 18,
      ClockworkConstruct: 18,
      HeavyBrute: 11,
      ColossalPinnacle: 4,
    };

    for (const arch of ['Humanoid', 'FloatingCaster', 'ClockworkConstruct', 'HeavyBrute', 'ColossalPinnacle'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'gauntlets', defenderArchetype: arch });
      const homeX = choreo.getSnapshot().defender.homeX;
      choreo.playMeleeAction({ weaponId: 'gauntlets', verdict: 'Crit', targetHp: 500, targetMaxHp: 500 });

      let maxLift = 0;
      let sawAirFlail = false;
      let minHeadY = Number.POSITIVE_INFINITY;
      stepChoreo(clock, choreo, 3600, 10, { now: 1000 }, (snap) => {
        expect(snap.defender.x).toBe(homeX);
        if (snap.defender.airborneLiftPx > maxLift) maxLift = snap.defender.airborneLiftPx;
        if (snap.activeDefenderCue?.kind === 'air_flail_catch') sawAirFlail = true;
        minHeadY = Math.min(minHeadY, snap.defender.frame.sockets.head.y);
      });

      expect(Math.abs(maxLift - expectedPeaks[arch])).toBeLessThanOrEqual(1.6);
      expect(sawAirFlail, `${arch} missed live air_flail_catch cue`).toBe(true);
      expect(minHeadY).toBeGreaterThan(getSafeCeilingY('portrait'));
      expect(choreo.getSnapshot().defender.airborneLiftPx).toBe(0);
      expect(choreo.getSnapshot().defender.collapseProgress).toBe(0);
    }

    const groundShadow = solveContactShadow('Humanoid', 0, 0, 11, 3);
    const apexShadow = solveContactShadow('Humanoid', 18, 0, 11, 3);
    expect(apexShadow.floorY).toBe(ARENA_FLOOR_Y);
    expect(apexShadow.radiusX).toBeLessThan(groundShadow.radiusX);

    const lethalClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const lethalPools = createRenderPools();
    const lethalChoreo = new BattleChoreographer({ clock: lethalClock, pools: lethalPools, attackerWeapon: 'gauntlets' });
    lethalChoreo.playMeleeAction({ weaponId: 'gauntlets', verdict: 'Crit', forceLethal: true, targetHp: 40, targetMaxHp: 200 });
    let sawReelAfterLanding = false;
    let sawLandedCollapse = false;
    stepChoreo(lethalClock, lethalChoreo, 3800, 10, { now: 1000 }, (snap) => {
      if (snap.deathBeat === 'flat') sawLandedCollapse = true;
      if (snap.deathBeat === 'reel' || snap.deathBeat === 'kneel_hang') sawReelAfterLanding = true;
    });
    expect(sawLandedCollapse).toBe(true);
    expect(sawReelAfterLanding).toBe(false);
    expect(lethalChoreo.getSnapshot().defender.isFallen).toBe(true);
    expect(lethalChoreo.getSnapshot().defender.collapseProgress).toBe(1);

    const dodgeClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const dodgePools = createRenderPools();
    const dodgeChoreo = new BattleChoreographer({ clock: dodgeClock, pools: dodgePools, attackerWeapon: 'gauntlets' });
    dodgeChoreo.playMeleeAction({ weaponId: 'gauntlets', verdict: 'Crit', forceDodge: true, targetHp: 240, targetMaxHp: 240 });
    let sawLaunchOnDodge = false;
    let sawAirFlailOnDodge = false;
    let maxDodgeGhosts = 0;
    stepChoreo(dodgeClock, dodgeChoreo, 3400, 10, { now: 1000 }, (snap) => {
      if (snap.defenderLaunched) sawLaunchOnDodge = true;
      if (snap.activeDefenderCue?.kind === 'air_flail_catch') sawAirFlailOnDodge = true;
      maxDodgeGhosts = Math.max(maxDodgeGhosts, snap.defender.dodgeGhosts.length);
    });
    expect(sawLaunchOnDodge).toBe(false);
    expect(sawAirFlailOnDodge).toBe(false);
    expect(maxDodgeGhosts).toBeGreaterThanOrEqual(3);
    expect(dodgeChoreo.getSnapshot().dodgeStepCount).toBe(4);
    expect(dodgeChoreo.getSnapshot().lastDodgePoseKind).toBe('dodge_weave');
  });
});

describe('Pass 2B-M5 — ColossalPinnacle Upward Aim/Graze & Chest Knuckle-Slam Flourish', () => {
  it('angles punches cleanly upward at ColossalPinnacle without jumping, keeps 0 violations, and skims front armor on Graze', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'gauntlets', defenderArchetype: 'ColossalPinnacle' });
    choreo.setPhysicsTelemetryEnabled(true);
    const script = choreo.playMeleeAction({ weaponId: 'gauntlets', verdict: 'Normal', targetHp: 500, targetMaxHp: 500 });
    const hitAbs = getHitAbsoluteTimeMs(script, 0);

    let maxAirborne = 0;
    let impactForeAngle = 0;
    let totalViolations = 0;
    stepChoreo(clock, choreo, hitAbs + 100, 10, { now: 1000 }, (snap) => {
      if (snap.actionElapsedMs >= script.windupMs + script.dashMs && snap.actionElapsedMs <= hitAbs + 30) {
        maxAirborne = Math.max(maxAirborne, snap.attacker.frame.airborneLiftPx);
        totalViolations += choreo.getPhysicsTelemetry().violations.length;
      }
      if (snap.triggeredGates.length === 1 && impactForeAngle === 0) {
        const arm = snap.attacker.frame.frontArmLocal;
        impactForeAngle = Math.atan2(arm.handY - arm.elbowY, arm.handX - arm.elbowX);
      }
    });
    expect(maxAirborne).toBe(0);
    expect(impactForeAngle).toBeLessThan(-0.18);
    expect(totalViolations).toBe(0);

    const gClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const gPools = createRenderPools();
    const gChoreo = new BattleChoreographer({ clock: gClock, pools: gPools, attackerWeapon: 'gauntlets', defenderArchetype: 'ColossalPinnacle' });
    const defFrontX = gChoreo.getDefenderRig().getSockets().hurtbox.x;
    const gScript = gChoreo.playMeleeAction({ weaponId: 'gauntlets', verdict: 'Graze', targetHp: 500, targetMaxHp: 500 });
    let grazeTipErr = Number.POSITIVE_INFINITY;
    let grazeFreeze = -1;
    stepChoreo(gClock, gChoreo, getHitAbsoluteTimeMs(gScript, 0) + 40, 5, { now: 1000 }, (snap) => {
      if (snap.triggeredGates.length === 1 && !Number.isFinite(grazeTipErr)) {
        grazeFreeze = snap.triggeredGates[0]!.freezeMs;
        const knuckleTipX = snap.attacker.frame.sockets.hand_main.x + 4.5;
        grazeTipErr = Math.abs(knuckleTipX - defFrontX);
      }
    });
    expect(grazeFreeze).toBe(0);
    expect(grazeTipErr).toBeLessThanOrEqual(7.5);
  });

  it('emits 10-14 high-contrast #08070d-backed warm-ivory/amber sparks + center lightBuf flash during 1.85s Chest Knuckle-Slam Flourish', () => {
    const sparks = sampleGauntletChestSlamSparks({
      elapsedMs: GAUNTLET_CHEST_SLAM_IMPACT_MS + 70,
      durationMs: GAUNTLETS_VICTORY_DURATION_MS,
      clashCenterX: DESKTOP_HERO_X + 4,
      clashCenterY: ARENA_FLOOR_Y - 24,
      leadKnuckleX: DESKTOP_HERO_X + 6,
      leadKnuckleY: ARENA_FLOOR_Y - 24,
      facing: 1,
    });
    expect(GAUNTLET_CHEST_SLAM_SPARK_COUNT).toBeGreaterThanOrEqual(10);
    expect(GAUNTLET_CHEST_SLAM_SPARK_COUNT).toBeLessThanOrEqual(14);
    expect(sparks).toHaveLength(GAUNTLET_CHEST_SLAM_SPARK_COUNT);
    for (const sp of sparks) {
      expect(sp.backingHex).toBe(INK_CONTOUR_HEX);
      expect(['#fef3c7', '#f59e0b', '#fbbf24']).toContain(sp.colorHex);
    }

    const comp = new DualBufferCompositor({ createCanvas: null });
    comp.clear('#14111c');
    renderGauntletFlourishFx(comp, {
      elapsedMs: GAUNTLETS_VICTORY_SLAM_MS + 40,
      durationMs: GAUNTLETS_VICTORY_DURATION_MS,
      clashCenterX: 120,
      clashCenterY: 192,
      leadKnuckleX: 122,
      leadKnuckleY: 192,
      facing: 1,
    });
    const inkAbgr = hexToAbgr(INK_CONTOUR_HEX);
    let inkBackedCount = 0;
    let brightSparkCount = 0;
    let lightPixels = 0;
    for (let i = 0; i < comp.colorPixels.length; i += 1) {
      const px = comp.colorPixels[i] ?? 0;
      if (px === inkAbgr) inkBackedCount += 1;
      const [r, g] = unpackRgba(px);
      if (r >= 240 && g >= 150) brightSparkCount += 1;
      if ((comp.lightPixels[i] ?? 0) !== 0) lightPixels += 1;
    }
    expect(inkBackedCount).toBeGreaterThan(15);
    expect(brightSparkCount).toBeGreaterThan(15);
    expect(lightPixels).toBeGreaterThan(25);

    const clock = new MasterClock({ initialPhase: 'VICTORY_FLOURISH' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'gauntlets' });
    choreo.playVictoryFlourish();
    stepChoreo(clock, choreo, GAUNTLETS_VICTORY_SLAM_MS + 30, 10, { now: 1000 });
    renderBattleScene(comp, choreo.getSnapshot(), { biome: BIOMES[0]!, pools });
    expect(choreo.getSnapshot().victoryFlourishDurationMs).toBe(1850);
  });
});
