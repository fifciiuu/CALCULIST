import { describe, expect, it } from 'vitest';
import { WEAPON_IDS, type WeaponId } from '../src/core/combat/combat_types.ts';
import { getActionTotalDurationMs, getHitAbsoluteTimeMs, validateActionScript } from '../src/core/timing/action_schema.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, BIOMES } from '../src/data/biomes.ts';
import { SPEAR_HERESY_CRIT, WEAPON_ACTION_REGISTRY, getWeaponById } from '../src/data/weapons.ts';
import {
  DEV_LAB_FRAME_STEP_MS,
  DEV_LAB_HOTKEY_BINDINGS,
  advanceDevLabScrubClock,
  computeBackwardFrameTargetMs,
  dispatchDevLabKeyDown,
} from '../src/dev/dev_lab_controls.ts';
import { renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import { DESKTOP_ENEMY_X, DESKTOP_HERO_X, PORTRAIT_ENEMY_X, PORTRAIT_HERO_X } from '../src/presentation/battle/camera.ts';
import { BattleChoreographer } from '../src/presentation/battle/choreographer.ts';
import { getArenaRightBound } from '../src/presentation/battle/dodge_death.ts';
import { resolveActionScriptAndClip } from '../src/presentation/battle/heresy_crit_runtime.ts';
import {
  SPEAR_HERESY_CATCH_DIP_PEAK_PX,
  SPEAR_HERESY_HANG_MS,
  SPEAR_HERESY_PIN_DWELL_MS,
  SPEAR_HERESY_SKID_DURATION_MS,
  SPEAR_HERESY_SKID_TARGET_DESKTOP_PX,
  SPEAR_HERESY_SKID_TARGET_PORTRAIT_PX,
  computeSpearHeresyPinGeometry,
  sampleSpearHeresyCatchDipPx,
  sampleStylizedJavelinFlight,
  solveStylizedJavelinFlightParams,
} from '../src/presentation/battle/spear_heresy_runtime.ts';
import type { AnatomyViolation } from '../src/presentation/physics/anatomy_constraints.ts';
import { FLOOR_IMPALEMENT_MIN_DWELL_MS, RUNWAY_EDGE_MARGIN_PX } from '../src/presentation/physics/physics_types.ts';
import { sampleAnimClip } from '../src/presentation/render/anim_clip.ts';
import { getSafeCeilingY } from '../src/presentation/render/clips/clip_contracts.ts';
import { DEFAULT_WEAPON_CLIP_REGISTRY, applyWeaponActionClipPlayback } from '../src/presentation/render/clips/clip_registry.ts';
import { SPEAR_CRIT_CLIP } from '../src/presentation/render/clips/spear_clips.ts';
import {
  SPEAR_HERESY_BACKHOP_END_MS,
  SPEAR_HERESY_BACKHOP_START_MS,
  SPEAR_HERESY_CATCH_DIP_END_MS,
  SPEAR_HERESY_CATCH_DIP_PEAK_MS,
  SPEAR_HERESY_CRIT_CLIP,
  SPEAR_HERESY_DURATION_MS,
  SPEAR_HERESY_FLIGHT_DURATION_MS,
  SPEAR_HERESY_GLINT_END_MS,
  SPEAR_HERESY_GLINT_START_MS,
  SPEAR_HERESY_GUARD_START_MS,
  SPEAR_HERESY_HIT3_ABS_MS,
  SPEAR_HERESY_HIT4_ABS_MS,
  SPEAR_HERESY_PREFIX_END_MS,
  SPEAR_HERESY_RECALL_DURATION_MS,
  SPEAR_HERESY_RECALL_END_MS,
  SPEAR_HERESY_RECALL_MID_MS,
  SPEAR_HERESY_RECALL_START_MS,
  SPEAR_HERESY_SCRAMBLE_START_MS,
  SPEAR_HERESY_SWEEP_CHAMBER_MS,
  SPEAR_HERESY_THROW_RELEASE_MS,
} from '../src/presentation/render/clips/spear_heresy_clip.ts';
import { DualBufferCompositor, INTERNAL_FLOOR_Y, hexToAbgr, toPx } from '../src/presentation/render/compositor.ts';
import { renderEclipseWarpStrips } from '../src/presentation/render/heresy_warp.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import { ARCHETYPE_SPECS, SKELETON_ARCHETYPE_IDS, SkeletonRig } from '../src/presentation/render/skeletons.ts';
import { renderSpearHeresyFx } from '../src/presentation/render/spear_heresy_fx.ts';
import {
  computePolearmShaftAxis,
  computeSpearHorizontalSweepAxis,
  getWeaponTipWorld,
} from '../src/presentation/render/weapon_renderer.ts';

function createStepper(clock: MasterClock, choreo: BattleChoreographer) {
  let now = 1000;
  clock.step(now);
  return (
    durationMs: number,
    stepMs = 8,
    onTick?: (snap: ReturnType<BattleChoreographer['getSnapshot']>, hitstop: boolean) => void,
  ) => {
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

describe('Pass 2B-H4b — 1. Registration, Prefix Law & Delayed Rise Pacing', () => {
  it('registers spear_heresy_crit (4 hits 0.14/0.14/0.22/0.50) matching spear_crit Hits 1-2 verbatim, keeps 2B-H5..H10 in fallback, and delays defender rise', () => {
    expect(WEAPON_ACTION_REGISTRY.get('spear_heresy_crit')).toBe(SPEAR_HERESY_CRIT);
    expect(getWeaponById('spear').heresyCritScript).toBe(SPEAR_HERESY_CRIT);
    expect(validateActionScript(SPEAR_HERESY_CRIT).valid).toBe(true);

    const stdSpear = getWeaponById('spear').critScript;
    expect(stdSpear.hits.map((h) => h.dmgWeight)).toEqual([0.2, 0.2, 0.6]);
    expect(SPEAR_HERESY_CRIT.windupMs).toBe(stdSpear.windupMs);
    expect(SPEAR_HERESY_CRIT.dashMs).toBe(stdSpear.dashMs);
    expect(SPEAR_HERESY_CRIT.hits.map((h) => h.dmgWeight)).toEqual([0.14, 0.14, 0.22, 0.5]);
    expect(Math.abs(SPEAR_HERESY_CRIT.hits.reduce((s, h) => s + h.dmgWeight, 0) - 1.0)).toBeLessThanOrEqual(1e-6);

    for (let i = 0; i < 2; i += 1) {
      expect(SPEAR_HERESY_CRIT.hits[i]!.t).toBe(stdSpear.hits[i]!.t);
      expect(getHitAbsoluteTimeMs(SPEAR_HERESY_CRIT, i)).toBe(getHitAbsoluteTimeMs(stdSpear, i));
    }
    expect(getHitAbsoluteTimeMs(SPEAR_HERESY_CRIT, 2)).toBe(SPEAR_HERESY_HIT3_ABS_MS);
    expect(getHitAbsoluteTimeMs(SPEAR_HERESY_CRIT, 3)).toBe(SPEAR_HERESY_HIT4_ABS_MS);
    expect(SPEAR_HERESY_CRIT.hits[3]!.freezeMs).toBe(260);
    expect(SPEAR_HERESY_FLIGHT_DURATION_MS).toBeGreaterThanOrEqual(440);
    expect(SPEAR_HERESY_FLIGHT_DURATION_MS).toBeLessThanOrEqual(560);
    expect(SPEAR_HERESY_SCRAMBLE_START_MS).toBeGreaterThanOrEqual(SPEAR_HERESY_HIT3_ABS_MS + SPEAR_HERESY_SKID_DURATION_MS + 400);

    const simMs = getActionTotalDurationMs(SPEAR_HERESY_CRIT);
    expect(simMs).toBe(SPEAR_HERESY_DURATION_MS);
    expect(DEFAULT_WEAPON_CLIP_REGISTRY.getClip('spear', 'heresy_crit')).toBe(SPEAR_HERESY_CRIT_CLIP);
    expect(SPEAR_HERESY_CRIT_CLIP.durationMs).toBe(simMs);
    expect(SPEAR_HERESY_PIN_DWELL_MS).toBeGreaterThanOrEqual(FLOOR_IMPALEMENT_MIN_DWELL_MS);
    expect(SPEAR_HERESY_HANG_MS).toBe(60);

    const stdPrefix = SPEAR_CRIT_CLIP.keyframes.filter((kf) => kf.tMs <= SPEAR_HERESY_PREFIX_END_MS);
    const heresyPrefix = SPEAR_HERESY_CRIT_CLIP.keyframes.filter((kf) => kf.tMs <= SPEAR_HERESY_PREFIX_END_MS);
    expect(heresyPrefix).toEqual(stdPrefix);

    for (const weaponId of WEAPON_IDS as readonly WeaponId[]) {
      const res = resolveActionScriptAndClip(weaponId, 'Crit', 'heresy', DEFAULT_WEAPON_CLIP_REGISTRY);
      const isBespoke = weaponId === 'sword' || weaponId === 'axe' || weaponId === 'greatsword' || weaponId === 'spear' || weaponId === 'gauntlets' || weaponId === 'wand' || weaponId === 'tome' || weaponId === 'bow' || weaponId === 'throwing_daggers' || weaponId === 'astral_orb';
      expect(res.isBespokeHeresyCrit, weaponId).toBe(isBespoke);
      expect(res.clipSlot, weaponId).toBe(isBespoke ? 'heresy_crit' : 'crit');
    }
  });
});

describe('Pass 2B-H4b — 2. Hit 3 Horizontal Broadside Sweep & Zero-Snap 1H Upward Javelin Windup', () => {
  it('sweeps the physical spear wide across Hit 3, achieves 4ms VIOL 0, zero-snap 2H->1H transition, detached off-hand sighting & upward launch angle', () => {
    const rig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: DESKTOP_HERO_X, floorY: ARENA_FLOOR_Y, facing: 1 });

    let minSweepTipX = Infinity;
    let maxSweepTipX = -Infinity;
    let minSweepVx = Infinity;
    let maxSweepVx = -Infinity;

    for (const aimRad of [0, -0.1, -0.22]) {
      let prevMainX = 0;
      let prevMainY = 0;
      let prevOffX = 0;
      let prevOffY = 0;
      let prevAng = 0;
      let hasPrev = false;

      for (let t = 0; t <= SPEAR_HERESY_DURATION_MS; t += 4) {
        const viols: AnatomyViolation[] = [];
        const res = applyWeaponActionClipPlayback(
          rig, 'spear', 'heresy_crit', t, 0, 0, DEFAULT_WEAPON_CLIP_REGISTRY, aimRad, 1, 1, viols,
        );
        expect(viols, `aim=${aimRad} t=${t}ms viols: ${JSON.stringify(viols)}`).toHaveLength(0);
        expect(res.violations ?? [], `aim=${aimRad} t=${t}ms`).toHaveLength(0);

        const frame = rig.getSolvedFrame();
        const hand = frame.sockets.hand_main;
        const off = frame.sockets.hand_off;
        const gripShift = frame.weaponGripShiftPx ?? 0;
        expect(Number.isFinite(hand.x) && Number.isFinite(hand.y)).toBe(true);
        expect(Number.isFinite(off.x) && Number.isFinite(off.y)).toBe(true);

        let curAng = res.weaponAngleRad;
        let tipX = hand.x;
        let tipY = hand.y;
        if (frame.singleHandWeapon) {
          const tip = getWeaponTipWorld('spear', hand.x, hand.y, res.weaponAngleRad, 1, res.perspectiveState, gripShift);
          tipX = tip.x;
          tipY = tip.y;
        } else if (res.perspectiveState === 'horizontal_forehand') {
          const hAxis = computeSpearHorizontalSweepAxis(hand, off, 1);
          const reach = 45 - gripShift;
          curAng = hAxis.angleRad;
          tipX = hand.x + hAxis.vx * reach;
          tipY = hand.y + hAxis.vy * reach;
          if (aimRad === 0 && t >= SPEAR_HERESY_SWEEP_CHAMBER_MS - 12 && t <= SPEAR_HERESY_HIT3_ABS_MS + 12) {
            minSweepTipX = Math.min(minSweepTipX, tipX);
            maxSweepTipX = Math.max(maxSweepTipX, tipX);
            minSweepVx = Math.min(minSweepVx, hAxis.vx);
            maxSweepVx = Math.max(maxSweepVx, hAxis.vx);
          }
        } else {
          const axis = computePolearmShaftAxis(hand, off, 1);
          curAng = axis.angleRad;
          const tip = getWeaponTipWorld('spear', hand.x, hand.y, axis.angleRad, 1, res.perspectiveState, gripShift);
          tipX = tip.x;
          tipY = tip.y;
        }

        if (t < SPEAR_HERESY_THROW_RELEASE_MS || t >= SPEAR_HERESY_RECALL_MID_MS) {
          expect(Number.isFinite(tipX) && Number.isFinite(tipY)).toBe(true);
          expect(tipY, `aim=${aimRad} t=${t}ms tipY`).toBeLessThanOrEqual(ARENA_FLOOR_Y - 2 + 0.5);
        }

        // Zero-snap check across back-hop landing into 1H upward javelin draw (1650..2180ms at 16ms intervals)
        if (t >= 1650 && t <= 2180 && t % 16 === 0) {
          if (hasPrev) {
            const dMain = Math.hypot(hand.x - prevMainX, hand.y - prevMainY);
            const dOff = Math.hypot(off.x - prevOffX, off.y - prevOffY);
            const dAng = Math.abs(curAng - prevAng);
            expect(dMain, `aim=${aimRad} t=${t}ms hand_main 16ms delta`).toBeLessThanOrEqual(3.8);
            expect(dOff, `aim=${aimRad} t=${t}ms hand_off 16ms delta`).toBeLessThanOrEqual(3.8);
            expect(dAng, `aim=${aimRad} t=${t}ms weaponAngle 16ms delta`).toBeLessThanOrEqual(0.08);
          }
          prevMainX = hand.x; prevMainY = hand.y; prevOffX = off.x; prevOffY = off.y; prevAng = curAng; hasPrev = true;
        } else if (t < 1650) {
          hasPrev = false;
        }
      }
    }

    expect(minSweepVx, 'Hit 3 rear-flank chamber').toBeLessThanOrEqual(-0.85);
    expect(maxSweepVx, 'Hit 3 full lead sweep').toBeGreaterThanOrEqual(0.85);
    expect(maxSweepTipX - minSweepTipX, 'Hit 3 wide horizontal tip sweep span').toBeGreaterThanOrEqual(70);

    // Inspect 1H javelin cock & release: single-hand hold, detached forward sighting hand_off, upward launch angle
    for (const checkMs of [SPEAR_HERESY_GLINT_START_MS + 100, SPEAR_HERESY_GLINT_END_MS - 40, SPEAR_HERESY_THROW_RELEASE_MS]) {
      const sample = sampleAnimClip(SPEAR_HERESY_CRIT_CLIP, checkMs);
      expect(sample.singleHandWeapon, `t=${checkMs}ms singleHandWeapon`).toBe(true);
      expect(sample.gripOffDist, `t=${checkMs}ms gripOffDist null`).toBeNull();
      const res = applyWeaponActionClipPlayback(rig, 'spear', 'heresy_crit', checkMs, 0, 0, DEFAULT_WEAPON_CLIP_REGISTRY, 0);
      expect(res.weaponAngleRad, `t=${checkMs}ms upward javelin angle <= -0.35`).toBeLessThanOrEqual(-0.35);
      expect(res.weaponAngleRad, `t=${checkMs}ms upward javelin angle >= -0.62`).toBeGreaterThanOrEqual(-0.62);

      if (checkMs < SPEAR_HERESY_THROW_RELEASE_MS) {
        const frame = rig.getSolvedFrame();
        const hand = frame.sockets.hand_main;
        const off = frame.sockets.hand_off;
        expect(frame.singleHandWeapon).toBe(true);
        expect(off.x, 'hand_off pointing forward downrange').toBeGreaterThan(DESKTOP_HERO_X + 10);
        const ca = Math.cos(res.weaponAngleRad);
        const sa = Math.sin(res.weaponAngleRad);
        const perpDist = Math.abs((off.x - hand.x) * (-sa) + (off.y - hand.y) * ca);
        expect(perpDist, 'hand_off detached cleanly off raised shaft').toBeGreaterThanOrEqual(10);
      }
    }
  });
});

describe('Pass 2B-H4b — 3. Stylized Hang-Then-Accelerate Javelin Flight & 0 Sub-Floor Pixels', () => {
  it('climbs cleanly below safeCeilingY, slows at apex hang then accelerates > 1.8x in downward dive, arrives exact on Hit 4, and emits 0 sub-floor pixels', () => {
    const bgHex = '#100e18';
    const bgAbgr = hexToAbgr(bgHex);

    for (const preset of ['desktop', 'portrait'] as const) {
      const heroX = preset === 'portrait' ? PORTRAIT_HERO_X : DESKTOP_HERO_X;
      const defX = preset === 'portrait' ? PORTRAIT_ENEMY_X + 18 : DESKTOP_ENEMY_X + 36;
      const safeCeil = getSafeCeilingY(preset);

      for (const arch of SKELETON_ARCHETYPE_IDS) {
        const geom = computeSpearHeresyPinGeometry(arch, defX, preset);
        const params = solveStylizedJavelinFlightParams({
          startX: heroX + 14, startY: ARENA_FLOOR_Y - 34,
          targetX: geom.torsoTargetX, targetY: geom.torsoTargetY,
          flightMs: SPEAR_HERESY_FLIGHT_DURATION_MS, lanePreset: preset,
        });

        let minY = Infinity;
        let prevAng = -Infinity;
        for (let ms = 0; ms <= SPEAR_HERESY_FLIGHT_DURATION_MS; ms += 10) {
          const s = sampleStylizedJavelinFlight(params, ms);
          expect(Number.isFinite(s.x) && Number.isFinite(s.y) && Number.isFinite(s.angleRad)).toBe(true);
          expect(s.y, `${preset}/${arch} ms=${ms} below safeCeilingY`).toBeGreaterThanOrEqual(safeCeil + 16);
          if (s.y < minY) minY = s.y;
          expect(s.angleRad, `${preset}/${arch} ms=${ms} smooth pitch-over`).toBeGreaterThanOrEqual(prevAng - 1e-6);
          prevAng = s.angleRad;
        }
        const launch = sampleStylizedJavelinFlight(params, 0);
        const apexHang = sampleStylizedJavelinFlight(params, SPEAR_HERESY_FLIGHT_DURATION_MS * 0.56);
        const dive = sampleStylizedJavelinFlight(params, SPEAR_HERESY_FLIGHT_DURATION_MS * 0.92);
        const end = sampleStylizedJavelinFlight(params, SPEAR_HERESY_FLIGHT_DURATION_MS);

        expect(launch.angleRad, `${preset}/${arch} upward launch angle`).toBeLessThanOrEqual(-0.35);
        expect(dive.speedPxS, `${preset}/${arch} explosive dive > 1.8x apex hang`).toBeGreaterThan(apexHang.speedPxS * 1.8);
        expect(dive.angleRad, `${preset}/${arch} downward meteor pitch`).toBeGreaterThan(0.45);
        expect(Math.hypot(end.x - geom.torsoTargetX, end.y - geom.torsoTargetY), `${preset}/${arch} exact Hit 4 arrival`).toBeLessThan(0.05);
        expect(minY, `${preset}/${arch} clear arc above launch`).toBeLessThan(ARENA_FLOOR_Y - 58);

        const comp = new DualBufferCompositor({ preset, createCanvas: null });
        comp.clear(bgHex);
        renderSpearHeresyFx(comp, {
          active: true, mode: 'flight', x: dive.x, y: dive.y,
          prevX: dive.x - 14, prevY: dive.y - 10, prev2X: dive.x - 28, prev2Y: dive.y - 20,
          angleRad: dive.angleRad, prevAngleRad: dive.angleRad - 0.05, prev2AngleRad: dive.angleRad - 0.1,
          twangAngleRad: 0, twangIntensity: 0, motionBlurStreakPx: dive.motionBlurStreakPx,
          flightProgress: dive.progress, hangGlowIntensity: 0.4, diveIntensity: dive.diveIntensity,
          entryX: geom.entryX, floorY: ARENA_FLOOR_Y, slitHalfWidthPx: 4, showBurialSlit: false,
          shaftOpacity: 1, shaftLengthScale: 1, tier: 'heresy', simTimeMs: 3120, seed: 0x59a4, biomeRimHex: '#8fa6c2',
        });
        expect(countSubFloorPixels(comp, bgAbgr), `${preset}/${arch} flight sub-floor`).toEqual({ color: 0, light: 0 });

        comp.clear(bgHex);
        renderSpearHeresyFx(comp, {
          active: true, mode: 'pinned', x: geom.torsoTargetX, y: geom.torsoTargetY,
          prevX: geom.torsoTargetX, prevY: geom.torsoTargetY, prev2X: geom.torsoTargetX, prev2Y: geom.torsoTargetY,
          angleRad: geom.pinAngleRad, prevAngleRad: geom.pinAngleRad, prev2AngleRad: geom.pinAngleRad,
          twangAngleRad: 0.14, twangIntensity: 0.85, motionBlurStreakPx: 0, flightProgress: 1,
          hangGlowIntensity: 0, diveIntensity: 0,
          entryX: geom.entryX, floorY: ARENA_FLOOR_Y, slitHalfWidthPx: 4, showBurialSlit: true,
          shaftOpacity: 1, shaftLengthScale: geom.shaftLengthScale, tier: 'arch_heresy',
          simTimeMs: 3260, seed: 0x59a4, biomeRimHex: '#8fa6c2',
        });
        expect(countSubFloorPixels(comp, bgAbgr), `${preset}/${arch} burial sub-floor`).toEqual({ color: 0, light: 0 });
        expect(comp.countLitPixels(), `${preset}/${arch} pinned crimson rim`).toBeGreaterThan(15);
      }
    }
  });
});

describe('Pass 2B-H4b — 4. Grounded Arch-Back Limp-Arm Impale, Recall & Plop Across All 5 Skeletons (Desktop & Portrait)', () => {
  for (const preset of ['desktop', 'portrait'] as const) {
    it(`keeps feet grounded (liftPx === 0), arches torso back with limp arms & tremor <= 0.6px, dwells >= 500ms, recalls in 110ms & plops backward on ${preset}`, () => {
      const homeHeroX = preset === 'portrait' ? PORTRAIT_HERO_X : DESKTOP_HERO_X;
      const homeEnemyX = preset === 'portrait' ? PORTRAIT_ENEMY_X : DESKTOP_ENEMY_X;
      const rightBound = getArenaRightBound(preset);

      for (const arch of SKELETON_ARCHETYPE_IDS) {
        const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
        const pools = createRenderPools();
        const choreo = new BattleChoreographer({
          clock, pools, attackerWeapon: 'spear', defenderArchetype: arch, lanePreset: preset,
        });
        choreo.setHeresyTier('heresy');
        const step = createStepper(clock, choreo);
        choreo.playMeleeAction({ weaponId: 'spear', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });

        let maxHit3SkidX = homeEnemyX;
        let sawBackHopAirLift = false;
        let sawBackHopFlip = false;
        let sawSightGlintAtHome = false;
        let sawScrambleRise = false;
        let sawDesperateGuard = false;
        let sawSilverDomeOrGhosts = false;
        let sawWeaponlessInFlight = false;
        let sawWeaponlessInDwell = false;
        let firstPinMs = -1;
        let lastPinMs = -1;
        let maxAbsTwangRad = 0;
        let peakPinLiftPx = 0;
        let maxPinTremorPx = 0;
        let sawArchBackLimpArms = false;
        let sawDualAnchorRecall = false;
        let slitClearedPostRecall = true;
        let peakCatchDipPx = 0;
        let landedAfterPlop = false;
        let sawBurialEntryInBounds = true;

        step(6100, 8, (snap) => {
          const t = snap.actionElapsedMs;
          if (!snap.actionRunning) return;

          if (t >= SPEAR_HERESY_HIT3_ABS_MS + 16 && t <= SPEAR_HERESY_SCRAMBLE_START_MS) {
            if (snap.defender.x > maxHit3SkidX) maxHit3SkidX = snap.defender.x;
          }
          if (t >= SPEAR_HERESY_BACKHOP_START_MS + 40 && t <= SPEAR_HERESY_BACKHOP_END_MS - 40) {
            if (snap.attacker.airborneLiftPx > 3) sawBackHopAirLift = true;
            if (snap.attacker.facing !== 1) sawBackHopFlip = true;
          }
          if (t >= SPEAR_HERESY_GLINT_START_MS + 30 && t <= SPEAR_HERESY_GLINT_END_MS - 30) {
            if (snap.activeGlint !== null && Math.abs(snap.attacker.x - homeHeroX) < 1) sawSightGlintAtHome = true;
          }
          if (t >= SPEAR_HERESY_SCRAMBLE_START_MS + 20 && t < SPEAR_HERESY_GUARD_START_MS - 16) {
            if (snap.activeDefenderCue?.kind === 'scramble_rise') sawScrambleRise = true;
          }
          if (t >= SPEAR_HERESY_GUARD_START_MS + 20 && t < SPEAR_HERESY_HIT4_ABS_MS - 12) {
            if (snap.activeDefenderCue?.kind === 'desperate_guard_break') {
              sawDesperateGuard = true;
              if (snap.activeDefenderCue.emitsSilverDome || snap.activeDefenderCue.emitsSilverGhosts) sawSilverDomeOrGhosts = true;
            }
          }
          if (t >= SPEAR_HERESY_THROW_RELEASE_MS + 16 && t < SPEAR_HERESY_HIT4_ABS_MS - 12) {
            if (snap.attacker.weaponId === null && snap.spearHeresy?.mode === 'flight') sawWeaponlessInFlight = true;
          }
          if (t >= SPEAR_HERESY_HIT4_ABS_MS + 16 && t < SPEAR_HERESY_RECALL_MID_MS - 8) {
            if (snap.attacker.weaponId === null) sawWeaponlessInDwell = true;
            if (snap.spearHeresy?.active && (snap.spearHeresy.mode === 'pinned' || snap.spearHeresy.mode === 'dissolving')) {
              if (firstPinMs < 0) firstPinMs = t;
              lastPinMs = t;
              maxAbsTwangRad = Math.max(maxAbsTwangRad, Math.abs(snap.spearHeresy.twangAngleRad));
              if (snap.spearHeresy.entryX > rightBound - RUNWAY_EDGE_MARGIN_PX) sawBurialEntryInBounds = false;
            }
            if (snap.defender.airborneLiftPx > peakPinLiftPx) peakPinLiftPx = snap.defender.airborneLiftPx;
            const p = snap.defender.frame.pose;
            if (p.torsoLeanRad <= -0.28 && p.frontShoulderRad <= -0.45 && p.backShoulderRad <= 0.3) sawArchBackLimpArms = true;
            if (snap.activeDefenderCue?.kind === 'air_flail_catch') {
              maxPinTremorPx = Math.max(maxPinTremorPx, snap.activeDefenderCue.tremorPx);
              if (snap.activeDefenderCue.emitsSilverDome || snap.activeDefenderCue.emitsSilverGhosts) sawSilverDomeOrGhosts = true;
            }
          }
          if (t >= SPEAR_HERESY_RECALL_START_MS + 16 && t < SPEAR_HERESY_RECALL_END_MS - 12) {
            if (snap.eclipseWarp?.active && snap.eclipseWarp.kind === 'return' && snap.eclipseWarp.secondaryAnchor !== undefined) {
              sawDualAnchorRecall = true;
            }
          }
          if (t >= SPEAR_HERESY_RECALL_MID_MS + 8 && snap.spearHeresy?.showBurialSlit) slitClearedPostRecall = false;
          if (t >= SPEAR_HERESY_RECALL_MID_MS && t <= SPEAR_HERESY_CATCH_DIP_END_MS) {
            peakCatchDipPx = Math.max(peakCatchDipPx, snap.attacker.catchDipPx ?? 0);
          }
          if (t >= SPEAR_HERESY_RECALL_MID_MS + SPEAR_HERESY_HANG_MS + 150 && snap.defender.airborneLiftPx === 0 && snap.defender.collapseProgress > 0.15) {
            landedAfterPlop = true;
          }
        });

        const endSnap = choreo.getSnapshot();
        const defHalfW = ARCHETYPE_SPECS[arch].hurtboxHalfWidthPx;
        const expectedSkid = preset === 'portrait'
          ? SPEAR_HERESY_SKID_TARGET_PORTRAIT_PX[arch]
          : SPEAR_HERESY_SKID_TARGET_DESKTOP_PX[arch];
        expect(maxHit3SkidX - homeEnemyX, `${preset}/${arch} Hit-3 skid`).toBeGreaterThanOrEqual(expectedSkid - 2.5);
        expect(maxHit3SkidX, `${preset}/${arch} runway clamp`).toBeLessThanOrEqual(rightBound - defHalfW - RUNWAY_EDGE_MARGIN_PX);
        expect(sawBackHopAirLift, `${preset}/${arch} back-hop arc`).toBe(true);
        expect(sawBackHopFlip, `${preset}/${arch} 0 sprite flip`).toBe(false);
        expect(sawSightGlintAtHome, `${preset}/${arch} home javelin glint`).toBe(true);
        expect(sawScrambleRise, `${preset}/${arch} scramble_rise`).toBe(true);
        expect(sawDesperateGuard, `${preset}/${arch} desperate_guard_break`).toBe(true);
        expect(sawSilverDomeOrGhosts, `${preset}/${arch} 0 silver dome/ghosts`).toBe(false);
        expect(sawWeaponlessInFlight, `${preset}/${arch} weaponless flight`).toBe(true);
        expect(sawWeaponlessInDwell, `${preset}/${arch} weaponless dwell`).toBe(true);
        expect(lastPinMs - firstPinMs, `${preset}/${arch} >= 500ms floor pin dwell`).toBeGreaterThanOrEqual(FLOOR_IMPALEMENT_MIN_DWELL_MS);
        expect(maxAbsTwangRad, `${preset}/${arch} damped shaft twang`).toBeGreaterThan(0.05);
        expect(sawBurialEntryInBounds, `${preset}/${arch} burial entry inside viewport`).toBe(true);
        expect(peakPinLiftPx, `${preset}/${arch} strictly grounded liftPx === 0`).toBe(0);
        expect(sawArchBackLimpArms, `${preset}/${arch} arched back + limp hanging arms`).toBe(true);
        expect(maxPinTremorPx, `${preset}/${arch} restrained tremor <= 0.6px`).toBeLessThanOrEqual(0.6);
        expect(sawDualAnchorRecall, `${preset}/${arch} dual-anchor recall`).toBe(true);
        expect(slitClearedPostRecall, `${preset}/${arch} burial slit cleared`).toBe(true);
        expect(peakCatchDipPx, `${preset}/${arch} 5-6px catchDipPx`).toBeGreaterThanOrEqual(5.0);
        expect(peakCatchDipPx, `${preset}/${arch} <= 6px catchDipPx`).toBeLessThanOrEqual(6.0);
        expect(landedAfterPlop, `${preset}/${arch} backward plop on ARENA_FLOOR_Y`).toBe(true);
        expect(endSnap.attacker.x, `${preset}/${arch} Hero home`).toBeCloseTo(homeHeroX, 1);
        expect(endSnap.attacker.weaponId, `${preset}/${arch} Spear returned`).toBe('spear');
        expect(endSnap.triggeredGates).toHaveLength(4);

        step(1200, 8);
        expect(choreo.getSnapshot().defender.x, `${preset}/${arch} defender walked home`).toBeCloseTo(homeEnemyX, 1);
      }
    });
  }

  it('renders 0 connecting-line pixels across the open lane during dual-anchor 110ms recall and hits 5.5px peak catchDipPx', () => {
    expect(sampleSpearHeresyCatchDipPx(SPEAR_HERESY_RECALL_MID_MS - 1)).toBe(0);
    expect(sampleSpearHeresyCatchDipPx(SPEAR_HERESY_CATCH_DIP_PEAK_MS)).toBeCloseTo(SPEAR_HERESY_CATCH_DIP_PEAK_PX, 2);
    expect(sampleSpearHeresyCatchDipPx(SPEAR_HERESY_CATCH_DIP_END_MS + 1)).toBe(0);

    const bgHex = '#100e18';
    const bgAbgr = hexToAbgr(bgHex);
    const comp = new DualBufferCompositor({ preset: 'desktop', createCanvas: null });
    comp.clear(bgHex);
    renderEclipseWarpStrips(comp, {
      active: true, kind: 'return', phase: 'vertical_shred', progress: 0.25, elapsedMs: 28,
      durationMs: SPEAR_HERESY_RECALL_DURATION_MS, originX: 124, originY: 198, destX: 124, destY: 198,
      bodyWidthPx: 14, bodyHeightPx: 26, facing: 1, tier: 'heresy', seed: 0x59ec,
      fighterAlpha: 1, isShredded: false, threadVisible: false,
      secondaryAnchor: { originX: 418, originY: ARENA_FLOOR_Y, destX: 418, destY: ARENA_FLOOR_Y },
    });

    let palmPixels = 0; let lanePixels = 0; let pinPixels = 0;
    for (let ly = 0; ly < comp.height; ly += 1) {
      const row = ly * comp.width;
      for (let lx = 0; lx < comp.width; lx += 1) {
        if ((comp.colorPixels[row + lx] ?? 0) === bgAbgr) continue;
        if (lx >= toPx(100) && lx <= toPx(148)) palmPixels += 1;
        else if (lx >= toPx(170) && lx <= toPx(370)) lanePixels += 1;
        else if (lx >= toPx(394) && lx <= toPx(444)) pinPixels += 1;
      }
    }
    expect(palmPixels).toBeGreaterThan(20);
    expect(pinPixels).toBeGreaterThan(20);
    expect(lanePixels).toBe(0);
    expect(countSubFloorPixels(comp, bgAbgr)).toEqual({ color: 0, light: 0 });
  });
});

describe('Pass 2B-H4b — 5. Undodgeable Parity, Layer 4 Flash, [L] Lethal, Pending Surrender & #devlab ←/→ Frame Stepper', () => {
  it('enforces undodgeable Spear Heresy Crit, Layer 4 #ffffff flash, [L] lethal hold-off collapse & [S] pendingSurrender', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'spear' });
    choreo.setHeresyTier('heresy');
    const step = createStepper(clock, choreo);
    choreo.playMeleeAction({ weaponId: 'spear', verdict: 'Crit', forceDodge: true, targetHp: 500, targetMaxHp: 500 });

    let sawWhiteFlash = false;
    let maxDodgeGhosts = 0;
    step(6100, 8, (snap) => {
      if (snap.defender.hitFlashHex === '#ffffff') sawWhiteFlash = true;
      if (snap.defender.dodgeGhosts.length > maxDodgeGhosts) maxDodgeGhosts = snap.defender.dodgeGhosts.length;
    });
    expect(maxDodgeGhosts).toBe(0);
    expect(choreo.getSnapshot().dodgeStepCount).toBe(0);
    expect(choreo.getSnapshot().triggeredGates.every((g) => !g.dodged)).toBe(true);
    expect(sawWhiteFlash).toBe(true);

    choreo.setHeresyTier('none');
    choreo.playMeleeAction({ weaponId: 'spear', verdict: 'Crit', forceDodge: true, targetHp: 500, targetMaxHp: 500 });
    step(3000, 8);
    expect(choreo.getSnapshot().dodgeStepCount).toBeGreaterThan(0);

    choreo.setHeresyTier('heresy');
    choreo.playMeleeAction({ weaponId: 'spear', verdict: 'Crit', forceLethal: true, targetHp: 120, targetMaxHp: 180 });
    let hpZeroOnSkewer = false;
    let collapsedPremature = false;
    step(6200, 8, (snap) => {
      const t = snap.actionElapsedMs;
      if (snap.actionRunning && t >= SPEAR_HERESY_HIT4_ABS_MS + 16 && t < SPEAR_HERESY_RECALL_MID_MS - 16) {
        if (snap.defenderHp === 0) hpZeroOnSkewer = true;
        if (snap.deathBeat !== 'none' || snap.defender.isFallen) collapsedPremature = true;
      }
    });
    const deadSnap = choreo.getSnapshot();
    expect(hpZeroOnSkewer).toBe(true);
    expect(collapsedPremature).toBe(false);
    expect(deadSnap.deathBeat).toBe('flat');
    expect(deadSnap.defender.collapseProgress).toBe(1);
    const deadX = deadSnap.defender.x;
    step(1400, 8);
    expect(choreo.getSnapshot().defender.x).toBeCloseTo(deadX, 1);

    choreo.setHeresyTier('arch_heresy');
    choreo.playMeleeAction({ weaponId: 'spear', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });
    step(3250, 8);
    expect(choreo.requestSurrender()).toBe('queued');
    step(3600, 8);
    const surrSnap = choreo.getSnapshot();
    expect(surrSnap.actionRunning).toBe(false);
    expect(surrSnap.surrenderRunning).toBe(true);
    expect(surrSnap.attacker.x).toBeCloseTo(DESKTOP_HERO_X, 1);
  });

  it('wires #devlab ArrowLeft (-1F) and ArrowRight (+1F) with 0 hotkey collisions, clamped >= 0ms backward scrub & deterministic parity', () => {
    const codes = DEV_LAB_HOTKEY_BINDINGS.map(([code]) => code);
    expect(new Set(codes).size).toBe(codes.length);
    expect(codes).toContain('ArrowLeft');
    expect(codes).toContain('ArrowRight');
    expect(codes).not.toContain('Period');

    let backCount = 0;
    let fwdCount = 0;
    let preventCount = 0;
    const noop = (): void => {};
    const actions = {
      onSelectWeapon: noop, onSelectVerdict: noop, onToggleDodge: noop, onToggleLethal: noop,
      onCycleHeresy: noop, onPlayWarp: noop, onPlayVictory: noop, onRequestSurrender: noop,
      onSwapEquip: noop, onToggleHolster: noop, onTogglePause: noop, onToggleSlowMo: noop,
      onStepBackFrame: () => { backCount += 1; }, onStepForwardFrame: () => { fwdCount += 1; },
      onTogglePortrait: noop, onTogglePhysicsHud: noop, onToggleAmbientPhysics: noop, onToggleRail: noop,
    };

    const mkEvt = (code: string, target: EventTarget | null = null) => ({
      code, ctrlKey: false, metaKey: false, altKey: false, target,
      preventDefault: () => { preventCount += 1; },
    });
    expect(dispatchDevLabKeyDown(mkEvt('ArrowLeft'), actions)).toBe(true);
    expect(dispatchDevLabKeyDown(mkEvt('ArrowRight'), actions)).toBe(true);
    expect(dispatchDevLabKeyDown(mkEvt('Period'), actions)).toBe(false);
    expect(dispatchDevLabKeyDown(mkEvt('ArrowLeft', { tagName: 'INPUT' } as unknown as EventTarget), actions)).toBe(false);
    expect(backCount).toBe(1);
    expect(fwdCount).toBe(1);
    expect(preventCount).toBe(2);

    expect(computeBackwardFrameTargetMs(0)).toBe(0);
    expect(computeBackwardFrameTargetMs(10)).toBe(0);
    expect(computeBackwardFrameTargetMs(250)).toBeCloseTo(250 - DEV_LAB_FRAME_STEP_MS, 4);

    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'spear' });
    choreo.setHeresyTier('heresy');
    choreo.playMeleeAction({ weaponId: 'spear', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });
    let now = advanceDevLabScrubClock(clock, choreo, 2200, 1000);
    const tFwd = choreo.getSnapshot().actionElapsedMs;
    expect(tFwd).toBeCloseTo(2200, 0);

    const backTarget = computeBackwardFrameTargetMs(tFwd);
    choreo.playMeleeAction({ weaponId: 'spear', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });
    now = advanceDevLabScrubClock(clock, choreo, backTarget, now);
    const tBack = choreo.getSnapshot().actionElapsedMs;
    expect(tBack).toBeLessThan(tFwd);
    expect(tFwd - tBack).toBeCloseTo(DEV_LAB_FRAME_STEP_MS, 0);

    const biome = BIOMES[0]!;
    const comp = new DualBufferCompositor({ preset: 'desktop', createCanvas: null });
    comp.clear(biome.palette.skyTop);
    renderBattleScene(comp, choreo.getSnapshot(), { biome, pools });
    expect(comp.countLitPixels()).toBeGreaterThan(0);
  });
});
