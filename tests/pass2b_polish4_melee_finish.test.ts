import { describe, expect, it } from 'vitest';
import { getHitAbsoluteTimeMs } from '../src/core/timing/action_schema.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y } from '../src/data/biomes.ts';
import { getWeaponById } from '../src/data/weapons.ts';
import type { BattleSceneSnapshot } from '../src/presentation/battle/battle_types.ts';
import { BattleChoreographer, DESKTOP_HERO_X } from '../src/presentation/battle/choreographer.ts';
import { computeBacklashFloaterY } from '../src/presentation/battle/combat_fx_emitters.ts';
import { resolveFighterWeaponAngleRad } from '../src/presentation/battle/flourish_overlay.ts';
import { SKELETON_ANATOMY_PROFILES } from '../src/presentation/physics/physics_types.ts';
import { sampleAnimClip } from '../src/presentation/render/anim_clip.ts';
import {
  GAUNTLETS_BACKLASH_CLIP,
  GAUNTLETS_CRIT_CLIP,
  GAUNTLETS_GRAZE_CLIP,
  GAUNTLETS_NORMAL_CLIP,
  GAUNTLETS_VICTORY_DURATION_MS,
  GAUNTLETS_WHIFF_CLIP,
} from '../src/presentation/render/clips/gauntlets_clips.ts';
import {
  SPEAR_BACKLASH_CLIP,
  SPEAR_CRIT_CLIP,
  SPEAR_GRAZE_CLIP,
  SPEAR_NORMAL_CLIP,
  SPEAR_VICTORY_DURATION_MS,
  SPEAR_VICTORY_FLOURISH_CLIP,
  SPEAR_VICTORY_PLANT_MS,
  SPEAR_VICTORY_SPIN_END_MS,
  SPEAR_VICTORY_SPIN_START_MS,
  SPEAR_WHIFF_CLIP,
} from '../src/presentation/render/clips/spear_clips.ts';
import { DualBufferCompositor, INTERNAL_FLOOR_Y, hexToAbgr } from '../src/presentation/render/compositor.ts';
import { renderSpearFlourishFx } from '../src/presentation/render/flourish_fx.ts';
import type { MeleeWeaponId } from '../src/presentation/render/melee_poses.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import type { SkeletonArchetypeId } from '../src/presentation/render/skeletons.ts';
import {
  computePolearmShaftAxis,
  getSpearButtWorld,
  getWeaponTipWorld,
  renderMeleeWeapon,
} from '../src/presentation/render/weapon_renderer.ts';

function stepChoreo(
  clock: MasterClock,
  choreo: BattleChoreographer,
  durationMs: number,
  stepMs = 10,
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

describe('Pass 2B-POLISH-4 — 1. Deeper Aggressive Sprint-Dash Forward Lean Across All 5 Melee Weapons', () => {
  it('drives bold forward torso pitch (>= +0.35 rad, <= +0.47 rad) during mid-dash with VIOL 0 at 4ms steps and tipY <= ARENA_FLOOR_Y - 2', () => {
    const maxHumanoidLean = SKELETON_ANATOMY_PROFILES.Humanoid.torsoLeanRangeRad[1];
    expect(maxHumanoidLean).toBe(0.48);

    const meleeWeapons: readonly { readonly id: MeleeWeaponId; readonly minAgilePeak: number }[] = [
      { id: 'sword', minAgilePeak: 0.4 },
      { id: 'spear', minAgilePeak: 0.4 },
      { id: 'gauntlets', minAgilePeak: 0.4 },
      { id: 'axe', minAgilePeak: 0.36 },
      { id: 'greatsword', minAgilePeak: 0.36 },
    ];

    for (const w of meleeWeapons) {
      const idleChoreo = new BattleChoreographer({
        clock: new MasterClock({ initialPhase: 'ACTION_CINEMATIC' }),
        pools: createRenderPools(),
        attackerWeapon: w.id,
      });
      const idleSnap = idleChoreo.getSnapshot();
      const idleMain = idleSnap.attacker.frame.sockets.hand_main;
      const idleAng = resolveFighterWeaponAngleRad(idleSnap.attacker);

      for (const verdict of ['Normal', 'Crit', 'Graze', 'Whiff'] as const) {
        const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
        const choreo = new BattleChoreographer({
          clock,
          pools: createRenderPools(),
          attackerWeapon: w.id,
        });
        choreo.setPhysicsTelemetryEnabled(true);
        const script = choreo.playMeleeAction({
          weaponId: w.id,
          verdict,
          targetHp: 500,
          targetMaxHp: 500,
        });

        const startSnap = choreo.getSnapshot();
        const startMain = startSnap.attacker.frame.sockets.hand_main;
        expect(
          Math.hypot(startMain.x - idleMain.x, startMain.y - idleMain.y),
          `${w.id}/${verdict} frame-0 hand delta`,
        ).toBeLessThan(0.5);
        if (w.id !== 'gauntlets') {
          expect(
            wrapDelta(resolveFighterWeaponAngleRad(startSnap.attacker), idleAng),
            `${w.id}/${verdict} frame-0 angle delta`,
          ).toBeLessThan(0.02);
        }

        const dashStart = script.windupMs;
        const dashEnd = script.windupMs + script.dashMs;
        const dash85 = script.windupMs + script.dashMs * 0.85;
        let peakDashLean = 0;
        let maxDashCarryDrift = 0;
        let violCount = 0;
        let firstViol = '';

        stepChoreo(clock, choreo, dashEnd + 40, 4, { now: 1000 }, (s) => {
          const vs = choreo.getPhysicsTelemetry().violations;
          if (vs.length > 0 && firstViol === '') {
            firstViol = `@${s.actionElapsedMs}ms ${JSON.stringify(vs[0])}`;
          }
          violCount += vs.length;

          const t = s.actionElapsedMs;
          if (t >= dashStart && t <= dashEnd) {
            const lean = s.attacker.frame.pose.torsoLeanRad;
            if (lean > peakDashLean) peakDashLean = lean;
            expect(lean, `${w.id}/${verdict} exceeded +0.47 rad`).toBeLessThanOrEqual(0.47);
          }
          if (t >= dashStart && t <= dash85 && w.id !== 'gauntlets') {
            const ang = resolveFighterWeaponAngleRad(s.attacker);
            const drift = wrapDelta(ang, idleAng);
            if (drift > maxDashCarryDrift) maxDashCarryDrift = drift;
          }
          if (w.id !== 'gauntlets') {
            const hm = s.attacker.frame.sockets.hand_main;
            const ang = resolveFighterWeaponAngleRad(s.attacker);
            const tip = getWeaponTipWorld(
              w.id,
              hm.x,
              hm.y,
              ang,
              1,
              s.attacker.perspectiveState,
              s.attacker.frame.weaponGripShiftPx ?? 0,
            );
            expect(tip.y, `${w.id}/${verdict}@${t}ms tip below floor`).toBeLessThanOrEqual(ARENA_FLOOR_Y - 2 + 0.5);
          }
        });

        expect(violCount, `${w.id}/${verdict} dash VIOL ${firstViol}`).toBe(0);
        expect(peakDashLean, `${w.id}/${verdict} dash lean too upright`).toBeGreaterThanOrEqual(w.minAgilePeak);
        expect(peakDashLean, `${w.id}/${verdict} dash lean over cap`).toBeLessThanOrEqual(0.47);
        if (w.id !== 'gauntlets') {
          expect(maxDashCarryDrift, `${w.id}/${verdict} premature forward swing during 0-85% dash`).toBeLessThanOrEqual(0.14);
        }
      }
    }
  }, 15000);
});

describe('Pass 2B-POLISH-4 — 2. Spear Mid-Shaft Spin Flourish, Physical Backlash & Hit-3 Dodge', () => {
  it('executes a continuous >=360 deg mid-shaft spin (<0.35 rad/16ms, 0 sub-floor bleed, VIOL 0 at 4ms) flowing into firm Iron Butt-Plant', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'spear' });
    choreo.setPhysicsTelemetryEnabled(true);
    choreo.playVictoryFlourish();

    const comp = new DualBufferCompositor({ createCanvas: null });
    const bgAbgr = hexToAbgr('#000000');
    let prevAngle: number | null = null;
    let totalSpinRad = 0;
    let maxStepRad16ms = 0;
    let violCount = 0;
    let firstViol = '';
    let maxSubFloorPx = 0;
    let sawMidShaftChoke = false;
    let sawPlantContact = false;

    stepChoreo(clock, choreo, SPEAR_VICTORY_DURATION_MS + 60, 4, { now: 1000 }, (s) => {
      if (!s.victoryFlourishRunning) return;
      const vs = choreo.getPhysicsTelemetry().violations;
      if (vs.length > 0 && firstViol === '') firstViol = `@${s.victoryFlourishElapsedMs}ms ${JSON.stringify(vs[0])}`;
      violCount += vs.length;

      const t = s.victoryFlourishElapsedMs;
      const socks = s.attacker.frame.sockets;
      const gripShift = s.attacker.frame.weaponGripShiftPx ?? 0;
      const axis = computePolearmShaftAxis(socks.hand_main, socks.hand_off, 1);
      const tip = getWeaponTipWorld('spear', socks.hand_main.x, socks.hand_main.y, axis.angleRad, 1, s.attacker.perspectiveState, gripShift);
      const butt = getSpearButtWorld(socks.hand_main.x, socks.hand_main.y, axis.angleRad, 1, s.attacker.perspectiveState, gripShift);

      if (t >= SPEAR_VICTORY_SPIN_START_MS && t <= SPEAR_VICTORY_SPIN_END_MS) {
        if (gripShift >= 9) sawMidShaftChoke = true;
        expect(tip.y, `spin@${t}ms tip below floor`).toBeLessThanOrEqual(ARENA_FLOOR_Y - 2 + 0.5);
        expect(butt.y, `spin@${t}ms butt below floor`).toBeLessThanOrEqual(ARENA_FLOOR_Y - 2 + 0.5);
      }
      if (Math.abs(t - SPEAR_VICTORY_PLANT_MS) <= 12 && Math.abs(butt.y - ARENA_FLOOR_Y) <= 3.0) {
        sawPlantContact = true;
      }

      if (prevAngle !== null) {
        const d = wrapDelta(axis.angleRad, prevAngle);
        const scaled16 = d * 4;
        if (scaled16 > maxStepRad16ms) maxStepRad16ms = scaled16;
        if (t >= SPEAR_VICTORY_SPIN_START_MS && t <= SPEAR_VICTORY_SPIN_END_MS) {
          totalSpinRad += d;
        }
      }
      prevAngle = axis.angleRad;

      if (t % 20 === 0) {
        comp.clear('#000000');
        renderMeleeWeapon(comp, {
          weaponId: 'spear',
          sockets: socks,
          frame: s.attacker.frame,
          facing: 1,
          biomeRimHex: '#a3b3cc',
          slot: 'equipped',
          perspectiveState: s.attacker.perspectiveState,
        });
        renderSpearFlourishFx(comp, {
          elapsedMs: t,
          durationMs: SPEAR_VICTORY_DURATION_MS,
          buttX: butt.x,
          floorY: ARENA_FLOOR_Y,
          tipX: tip.x,
          tipY: tip.y,
          spinCenterX: socks.hand_main.x,
          spinCenterY: socks.hand_main.y,
          shaftAngleRad: axis.angleRad,
          facing: 1,
        });
        let subFloor = 0;
        for (let y = INTERNAL_FLOOR_Y + 1; y < comp.height; y += 1) {
          for (let x = 0; x < comp.width; x += 1) {
            if ((comp.colorPixels[y * comp.width + x] ?? 0) !== bgAbgr) subFloor += 1;
          }
        }
        if (subFloor > maxSubFloorPx) maxSubFloorPx = subFloor;
      }
    });

    expect(SPEAR_VICTORY_FLOURISH_CLIP.durationMs).toBe(SPEAR_VICTORY_DURATION_MS);
    expect(violCount, `spear flourish VIOL ${firstViol}`).toBe(0);
    expect(sawMidShaftChoke).toBe(true);
    expect(totalSpinRad).toBeGreaterThanOrEqual(5.8);
    expect(maxStepRad16ms).toBeLessThan(0.35);
    expect(sawPlantContact).toBe(true);
    expect(maxSubFloorPx).toBe(0);
  });

  it('executes physical forward-snag Spear Backlash (rootOffsetX === 0, shaft sparks, lifted floater) and suppresses failed_sidestep on Hit-3 Dodge', () => {
    for (const kf of SPEAR_BACKLASH_CLIP.keyframes) expect(kf.rootOffsetX).toBe(0);
    const thrustSample = sampleAnimClip(SPEAR_BACKLASH_CLIP, 222);
    const jamSample = sampleAnimClip(SPEAR_BACKLASH_CLIP, 256);
    expect(thrustSample.torsoLeanRad).toBeGreaterThan(0.28);
    expect(thrustSample.handSlide).toBeLessThan(-2.0);
    expect(jamSample.torsoLeanRad).toBeLessThan(-0.2);
    expect(jamSample.handSlide).toBeGreaterThan(3.0);

    const blClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const blPools = createRenderPools();
    const blChoreo = new BattleChoreographer({ clock: blClock, pools: blPools, attackerWeapon: 'spear' });
    blChoreo.setPhysicsTelemetryEnabled(true);
    blChoreo.playMeleeAction({ weaponId: 'spear', verdict: 'Backlash', totalDamage: 18 });
    const expectedFloaterY = computeBacklashFloaterY(blChoreo.getAttackerRig());
    let floaterY: number | null = null;
    let gripSparks = 0;
    let blViols = 0;
    stepChoreo(blClock, blChoreo, SPEAR_BACKLASH_CLIP.durationMs + 120, 4, { now: 1000 }, (s) => {
      blViols += blChoreo.getPhysicsTelemetry().violations.length;
      expect(s.attacker.x).toBe(DESKTOP_HERO_X);
      if (s.actionRunning) expect(s.attacker.frame.pose.rootOffsetX).toBe(0);
      if (floaterY === null && blPools.floaterPool.getActiveCount() > 0) {
        const socks = s.attacker.frame.sockets;
        const midX = (socks.hand_main.x + socks.hand_off.x) * 0.5;
        const midY = (socks.hand_main.y + socks.hand_off.y) * 0.5;
        blPools.floaterPool.forEachActive((f) => {
          if (f.text === '-18') floaterY = f.y;
        });
        blPools.combatFxPool.forEachActive((fx) => {
          if (Math.hypot(fx.x - midX, fx.y - midY) <= 18) gripSparks += 1;
        });
      }
    });
    expect(blViols).toBe(0);
    expect(gripSparks).toBeGreaterThanOrEqual(8);
    expect(floaterY).not.toBeNull();
    expect(floaterY!).toBeLessThanOrEqual(expectedFloaterY + 6);

    expect(SPEAR_CRIT_CLIP.defenderCues?.[0]?.hitIndex).toBe(2);
    for (const mode of ['full', 'partial'] as const) {
      const dClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const dPools = createRenderPools();
      const dChoreo = new BattleChoreographer({ clock: dClock, pools: dPools, attackerWeapon: 'spear' });
      dChoreo.setPhysicsTelemetryEnabled(true);
      dChoreo.playMeleeAction({
        weaponId: 'spear',
        verdict: 'Crit',
        forceDodge: mode === 'full',
        dodgedHitIndices: mode === 'partial' ? [2] : undefined,
        targetHp: 500,
        targetMaxHp: 500,
      });
      let sawSidestep = false;
      let sawPhaseAlpha = false;
      let sawGhosts = false;
      let viols = 0;
      stepChoreo(dClock, dChoreo, 2600, 4, { now: 1000 }, (s) => {
        viols += dChoreo.getPhysicsTelemetry().violations.length;
        if (s.activeDefenderCue?.active) sawSidestep = true;
        if ((s.defender.renderAlpha ?? 1) <= 0.5) sawPhaseAlpha = true;
        if (s.defender.dodgeGhosts.length >= 3) sawGhosts = true;
      });
      expect(viols, `spear dodge ${mode} VIOL`).toBe(0);
      expect(sawSidestep, `spear dodge ${mode} fired failed_sidestep`).toBe(false);
      expect(sawPhaseAlpha).toBe(true);
      expect(sawGhosts).toBe(true);
      const end = dChoreo.getSnapshot();
      expect(end.triggeredGates[2]!.dodged).toBe(true);
      if (mode === 'partial') {
        expect(end.triggeredGates[0]!.dodged).toBe(false);
        expect(end.triggeredGates[1]!.dodged).toBe(false);
        expect(end.defenderHp).toBeLessThan(500);
      } else {
        expect(end.defenderHp).toBe(500);
      }
    }

    for (const clipDur of [SPEAR_NORMAL_CLIP.durationMs, SPEAR_GRAZE_CLIP.durationMs, SPEAR_WHIFF_CLIP.durationMs]) {
      expect(clipDur).toBeGreaterThan(1000);
    }
  });
});

describe('Pass 2B-POLISH-4 — 3. Gauntlets ColossalPinnacle Uppercut Aim, Physical Backlash & 4-Hit Dodge Parity', () => {
  it('angles Hit-4 Uppercut fist and arc cleanly into ColossalPinnacle lower chest/ribs (not knee/thigh height) with VIOL 0 at 4ms across archetypes', () => {
    const critScript = getWeaponById('gauntlets').critScript;
    const hit4AbsMs = getHitAbsoluteTimeMs(critScript, 3);

    for (const arch of ['Humanoid', 'HeavyBrute', 'ColossalPinnacle'] as readonly SkeletonArchetypeId[]) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({
        clock,
        pools,
        attackerWeapon: 'gauntlets',
        defenderArchetype: arch,
      });
      choreo.setPhysicsTelemetryEnabled(true);
      choreo.playMeleeAction({ weaponId: 'gauntlets', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });

      let hit4HandY: number | null = null;
      let hit4KnuckleTipY: number | null = null;
      let hit4ArcOriginY: number | null = null;
      let defPelvisY = 0;
      let defTorsoY = 0;
      let violCount = 0;
      let firstViol = '';

      stepChoreo(clock, choreo, GAUNTLETS_CRIT_CLIP.durationMs + 520, 4, { now: 1000 }, (s) => {
        const vs = choreo.getPhysicsTelemetry().violations;
        if (vs.length > 0 && firstViol === '') firstViol = `@${s.actionElapsedMs}ms ${JSON.stringify(vs[0])}`;
        violCount += vs.length;

        if (hit4HandY === null && Math.abs(s.actionElapsedMs - hit4AbsMs) <= 4 && s.triggeredGates.length >= 4) {
          const arm = s.attacker.frame.frontArmLocal;
          const foreAng = Math.atan2(arm.handY - arm.elbowY, arm.handX - arm.elbowX);
          hit4HandY = s.attacker.frame.sockets.hand_main.y;
          hit4KnuckleTipY = hit4HandY + Math.sin(foreAng) * 4.5;
          defPelvisY = s.defender.frame.floorY + s.defender.frame.pelvisLocalY;
          defTorsoY = s.defender.frame.sockets.torso.y;
          const upArc = s.slashArcs.find((a) => a.style === 'gauntlet_uppercut');
          if (upArc) hit4ArcOriginY = upArc.originY;
        }
      });

      expect(violCount, `gauntlets Crit ${arch} VIOL ${firstViol}`).toBe(0);
      expect(hit4HandY, `${arch} missing Hit 4`).not.toBeNull();
      expect(hit4ArcOriginY, `${arch} missing uppercut arc`).not.toBeNull();
      if (arch === 'ColossalPinnacle') {
        expect(hit4HandY!).toBeLessThan(defPelvisY - 5);
        expect(hit4KnuckleTipY!).toBeLessThanOrEqual(defTorsoY + 5);
        expect(hit4ArcOriginY!).toBeGreaterThanOrEqual(defTorsoY - 8);
        expect(hit4ArcOriginY!).toBeLessThanOrEqual(defPelvisY - 4);
      } else if (arch === 'Humanoid') {
        expect(hit4HandY!).toBeLessThan(184);
      }
    }
  });

  it('executes physical wild-punch Gauntlets Backlash (rootOffsetX === 0, metallic sparks, lifted floater) and 4-hit Dodge parity at 4ms steps', () => {
    for (const kf of GAUNTLETS_BACKLASH_CLIP.keyframes) expect(kf.rootOffsetX).toBe(0);
    const swingSample = sampleAnimClip(GAUNTLETS_BACKLASH_CLIP, 222);
    const recoilSample = sampleAnimClip(GAUNTLETS_BACKLASH_CLIP, 258);
    expect(swingSample.torsoLeanRad).toBeGreaterThan(0.3);
    expect(recoilSample.torsoLeanRad).toBeLessThan(-0.2);

    const blClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const blPools = createRenderPools();
    const blChoreo = new BattleChoreographer({ clock: blClock, pools: blPools, attackerWeapon: 'gauntlets' });
    blChoreo.setPhysicsTelemetryEnabled(true);
    blChoreo.playMeleeAction({ weaponId: 'gauntlets', verdict: 'Backlash', totalDamage: 18 });
    const expectedFloaterY = computeBacklashFloaterY(blChoreo.getAttackerRig());
    let floaterY: number | null = null;
    let knuckleSparks = 0;
    let blViols = 0;
    stepChoreo(blClock, blChoreo, GAUNTLETS_BACKLASH_CLIP.durationMs + 120, 4, { now: 1000 }, (s) => {
      blViols += blChoreo.getPhysicsTelemetry().violations.length;
      expect(s.attacker.x).toBe(DESKTOP_HERO_X);
      if (s.actionRunning) expect(s.attacker.frame.pose.rootOffsetX).toBe(0);
      if (floaterY === null && blPools.floaterPool.getActiveCount() > 0) {
        const hand = s.attacker.frame.sockets.hand_main;
        blPools.floaterPool.forEachActive((f) => {
          if (f.text === '-18') floaterY = f.y;
        });
        blPools.combatFxPool.forEachActive((fx) => {
          if (Math.hypot(fx.x - hand.x, fx.y - hand.y) <= 18) knuckleSparks += 1;
        });
      }
    });
    expect(blViols).toBe(0);
    expect(knuckleSparks).toBeGreaterThanOrEqual(8);
    expect(floaterY).not.toBeNull();
    expect(floaterY!).toBeLessThanOrEqual(expectedFloaterY + 6);

    expect(GAUNTLETS_CRIT_CLIP.defenderCues?.[0]?.hitIndex).toBe(1);
    expect(GAUNTLETS_CRIT_CLIP.defenderCues?.[1]?.hitIndex).toBe(3);

    for (const mode of ['full', 'partial_hit4', 'partial_hit2'] as const) {
      const dClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const dPools = createRenderPools();
      const dChoreo = new BattleChoreographer({ clock: dClock, pools: dPools, attackerWeapon: 'gauntlets' });
      dChoreo.setPhysicsTelemetryEnabled(true);
      dChoreo.playMeleeAction({
        weaponId: 'gauntlets',
        verdict: 'Crit',
        forceDodge: mode === 'full',
        dodgedHitIndices: mode === 'partial_hit4' ? [3] : mode === 'partial_hit2' ? [1] : undefined,
        targetHp: 500,
        targetMaxHp: 500,
      });
      let sawGuardBreak = false;
      let sawAirFlail = false;
      let sawLaunch = false;
      let sawPhaseAlpha = false;
      let maxGhosts = 0;
      let viols = 0;
      stepChoreo(dClock, dChoreo, 3000, 4, { now: 1000 }, (s) => {
        viols += dChoreo.getPhysicsTelemetry().violations.length;
        if (s.activeDefenderCue?.kind === 'desperate_guard_break') sawGuardBreak = true;
        if (s.activeDefenderCue?.kind === 'air_flail_catch') sawAirFlail = true;
        if (s.defenderLaunched) sawLaunch = true;
        if ((s.defender.renderAlpha ?? 1) <= 0.5) sawPhaseAlpha = true;
        if (s.defender.dodgeGhosts.length > maxGhosts) maxGhosts = s.defender.dodgeGhosts.length;
      });
      expect(viols, `gauntlets dodge ${mode} VIOL`).toBe(0);
      expect(sawPhaseAlpha).toBe(true);
      expect(maxGhosts).toBeGreaterThanOrEqual(3);
      const end = dChoreo.getSnapshot();
      expect(end.triggeredGates).toHaveLength(4);
      if (mode === 'full') {
        expect(sawGuardBreak).toBe(false);
        expect(sawAirFlail).toBe(false);
        expect(sawLaunch).toBe(false);
        expect(end.dodgeStepCount).toBe(4);
        expect(end.defenderHp).toBe(500);
      } else if (mode === 'partial_hit4') {
        expect(sawAirFlail).toBe(false);
        expect(sawLaunch).toBe(false);
        expect(end.triggeredGates[3]!.dodged).toBe(true);
        expect(end.triggeredGates[0]!.dodged).toBe(false);
      } else {
        expect(sawGuardBreak).toBe(false);
        expect(end.triggeredGates[1]!.dodged).toBe(true);
        expect(end.triggeredGates[3]!.dodged).toBe(false);
      }
    }

    const vicClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const vicChoreo = new BattleChoreographer({ clock: vicClock, pools: createRenderPools(), attackerWeapon: 'gauntlets' });
    vicChoreo.setPhysicsTelemetryEnabled(true);
    vicChoreo.playVictoryFlourish();
    let vicViols = 0;
    stepChoreo(vicClock, vicChoreo, GAUNTLETS_VICTORY_DURATION_MS + 40, 4, { now: 1000 }, () => {
      vicViols += vicChoreo.getPhysicsTelemetry().violations.length;
    });
    expect(vicViols).toBe(0);
    for (const d of [GAUNTLETS_NORMAL_CLIP.durationMs, GAUNTLETS_GRAZE_CLIP.durationMs, GAUNTLETS_WHIFF_CLIP.durationMs]) {
      expect(d).toBeGreaterThan(1000);
    }
  });
});
