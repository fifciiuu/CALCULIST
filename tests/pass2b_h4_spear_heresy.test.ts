import { describe, expect, it } from 'vitest';
import { WEAPON_IDS, type WeaponId } from '../src/core/combat/combat_types.ts';
import { getActionTotalDurationMs, getHitAbsoluteTimeMs, validateActionScript } from '../src/core/timing/action_schema.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, BIOMES } from '../src/data/biomes.ts';
import { SPEAR_HERESY_CRIT, WEAPON_ACTION_REGISTRY, getWeaponById } from '../src/data/weapons.ts';
import { renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import { DESKTOP_ENEMY_X, DESKTOP_HERO_X, PORTRAIT_ENEMY_X, PORTRAIT_HERO_X } from '../src/presentation/battle/camera.ts';
import { BattleChoreographer } from '../src/presentation/battle/choreographer.ts';
import { getArenaRightBound } from '../src/presentation/battle/dodge_death.ts';
import { resolveActionScriptAndClip } from '../src/presentation/battle/heresy_crit_runtime.ts';
import {
  SPEAR_HERESY_CATCH_DIP_PEAK_PX,
  SPEAR_HERESY_HANG_MS,
  SPEAR_HERESY_PIN_DWELL_MS,
  SPEAR_HERESY_SKID_TARGET_DESKTOP_PX,
  SPEAR_HERESY_SKID_TARGET_PORTRAIT_PX,
  computeSpearHeresyPinGeometry,
  sampleSpearHeresyCatchDipPx,
} from '../src/presentation/battle/spear_heresy_runtime.ts';
import type { AnatomyViolation } from '../src/presentation/physics/anatomy_constraints.ts';
import { FLOOR_IMPALEMENT_MIN_DWELL_MS, RUNWAY_EDGE_MARGIN_PX } from '../src/presentation/physics/physics_types.ts';
import { DEFAULT_WEAPON_CLIP_REGISTRY, applyWeaponActionClipPlayback } from '../src/presentation/render/clips/clip_registry.ts';
import { SPEAR_CRIT_CLIP } from '../src/presentation/render/clips/spear_clips.ts';
import {
  SPEAR_HERESY_BACKHOP_END_MS,
  SPEAR_HERESY_BACKHOP_START_MS,
  SPEAR_HERESY_CATCH_DIP_END_MS,
  SPEAR_HERESY_CATCH_DIP_PEAK_MS,
  SPEAR_HERESY_CRIT_CLIP,
  SPEAR_HERESY_DURATION_MS,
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
  SPEAR_HERESY_THROW_RELEASE_MS,
} from '../src/presentation/render/clips/spear_heresy_clip.ts';
import { DualBufferCompositor, INTERNAL_FLOOR_Y, hexToAbgr, toPx } from '../src/presentation/render/compositor.ts';
import { renderEclipseWarpStrips } from '../src/presentation/render/heresy_warp.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import { ARCHETYPE_SPECS, SKELETON_ARCHETYPE_IDS, SkeletonRig } from '../src/presentation/render/skeletons.ts';
import { renderSpearHeresyFx } from '../src/presentation/render/spear_heresy_fx.ts';
import { computePolearmShaftAxis, getWeaponTipWorld } from '../src/presentation/render/weapon_renderer.ts';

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

describe('Pass 2B-H4 — 1. Spear Heresy Registration & Universal Heresy Prefix Law', () => {
  it('registers spear_heresy_crit (4 hits 0.14/0.14/0.22/0.50, ~5.4-5.8s real) matching spear_crit Hits 1-2 verbatim and keeps 2B-H5..H10 in fallback', () => {
    const regScript = WEAPON_ACTION_REGISTRY.get('spear_heresy_crit');
    expect(regScript).toBeDefined();
    expect(regScript).toBe(SPEAR_HERESY_CRIT);
    expect(getWeaponById('spear').heresyCritScript).toBe(SPEAR_HERESY_CRIT);
    expect(validateActionScript(SPEAR_HERESY_CRIT).valid).toBe(true);

    const stdSpear = getWeaponById('spear').critScript;
    expect(stdSpear.id).toBe('spear_crit');
    expect(stdSpear.hits).toHaveLength(3);
    expect(stdSpear.hits.map((h) => h.dmgWeight)).toEqual([0.2, 0.2, 0.6]);

    expect(SPEAR_HERESY_CRIT.windupMs).toBe(stdSpear.windupMs);
    expect(SPEAR_HERESY_CRIT.dashMs).toBe(stdSpear.dashMs);
    expect(SPEAR_HERESY_CRIT.hits).toHaveLength(4);
    expect(SPEAR_HERESY_CRIT.hits.map((h) => h.dmgWeight)).toEqual([0.14, 0.14, 0.22, 0.5]);
    const weightSum = SPEAR_HERESY_CRIT.hits.reduce((s, h) => s + h.dmgWeight, 0);
    expect(Math.abs(weightSum - 1.0)).toBeLessThanOrEqual(1e-6);

    for (let i = 0; i < 2; i += 1) {
      expect(SPEAR_HERESY_CRIT.hits[i]!.t, `Hit ${i + 1} rel t`).toBe(stdSpear.hits[i]!.t);
      expect(getHitAbsoluteTimeMs(SPEAR_HERESY_CRIT, i), `Hit ${i + 1} abs t`).toBe(getHitAbsoluteTimeMs(stdSpear, i));
    }
    expect(getHitAbsoluteTimeMs(SPEAR_HERESY_CRIT, 2)).toBe(SPEAR_HERESY_HIT3_ABS_MS);
    expect(getHitAbsoluteTimeMs(SPEAR_HERESY_CRIT, 3)).toBe(SPEAR_HERESY_HIT4_ABS_MS);
    expect(SPEAR_HERESY_CRIT.hits[3]!.freezeMs).toBe(260);

    const simMs = getActionTotalDurationMs(SPEAR_HERESY_CRIT);
    const freezeMs = SPEAR_HERESY_CRIT.hits.reduce((s, h) => s + h.freezeMs, 0);
    const realMs = simMs + freezeMs;
    expect(simMs).toBe(SPEAR_HERESY_DURATION_MS);
    expect(realMs).toBeGreaterThanOrEqual(5400);
    expect(realMs).toBeLessThanOrEqual(5800);

    const clip = DEFAULT_WEAPON_CLIP_REGISTRY.getClip('spear', 'heresy_crit');
    expect(clip).toBe(SPEAR_HERESY_CRIT_CLIP);
    expect(clip?.durationMs).toBe(simMs);
    expect(SPEAR_HERESY_PIN_DWELL_MS).toBeGreaterThanOrEqual(FLOOR_IMPALEMENT_MIN_DWELL_MS);
    expect(SPEAR_HERESY_HANG_MS).toBe(60);

    const stdPrefix = SPEAR_CRIT_CLIP.keyframes.filter((kf) => kf.tMs <= SPEAR_HERESY_PREFIX_END_MS);
    const heresyPrefix = SPEAR_HERESY_CRIT_CLIP.keyframes.filter((kf) => kf.tMs <= SPEAR_HERESY_PREFIX_END_MS);
    expect(heresyPrefix).toEqual(stdPrefix);

    for (const weaponId of WEAPON_IDS as readonly WeaponId[]) {
      const res = resolveActionScriptAndClip(weaponId, 'Crit', 'heresy', DEFAULT_WEAPON_CLIP_REGISTRY);
      if (weaponId === 'sword' || weaponId === 'axe' || weaponId === 'greatsword' || weaponId === 'spear') {
        expect(res.isBespokeHeresyCrit, `${weaponId} bespoke`).toBe(true);
        expect(res.clipSlot).toBe('heresy_crit');
        expect(res.script.id).toBe(`${weaponId}_heresy_crit`);
      } else {
        expect(res.isBespokeHeresyCrit, `${weaponId} fallback`).toBe(false);
        expect(res.clipSlot).toBe('crit');
        expect(res.script.id).toBe(getWeaponById(weaponId).critScript.id);
      }
    }
  });
});

describe('Pass 2B-H4 — 2. Full 4ms VIOL 0 Sweep (<= 0.22 rad), Floor Clearance & 0 Sub-Floor Pixels', () => {
  it('enforces VIOL 0 across 4ms sweep (incl. boss aim), tipY <= ARENA_FLOOR_Y - 2, 0 NaN, and 0 sub-floor pixels during flight and floor burial', () => {
    const rig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: DESKTOP_HERO_X, floorY: ARENA_FLOOR_Y, facing: 1 });
    for (const aimRad of [0, -0.1, -0.22]) {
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
        expect(Number.isFinite(hand.x) && Number.isFinite(hand.y)).toBe(true);
        expect(Number.isFinite(off.x) && Number.isFinite(off.y)).toBe(true);

        if (t < SPEAR_HERESY_THROW_RELEASE_MS || t >= SPEAR_HERESY_RECALL_MID_MS) {
          const axis = computePolearmShaftAxis(hand, off, 1);
          const gripShift = frame.weaponGripShiftPx ?? 0;
          const tip = getWeaponTipWorld('spear', hand.x, hand.y, axis.angleRad, 1, res.perspectiveState, gripShift);
          expect(Number.isFinite(tip.x) && Number.isFinite(tip.y)).toBe(true);
          expect(tip.y, `aim=${aimRad} t=${t}ms tipY`).toBeLessThanOrEqual(ARENA_FLOOR_Y - 2 + 0.5);
        }
      }
    }

    const bgHex = '#100e18';
    const bgAbgr = hexToAbgr(bgHex);
    for (const preset of ['desktop', 'portrait'] as const) {
      for (const arch of SKELETON_ARCHETYPE_IDS) {
        const comp = new DualBufferCompositor({ preset, createCanvas: null });
        const defX = preset === 'portrait' ? PORTRAIT_ENEMY_X + 18 : DESKTOP_ENEMY_X + 36;
        const geom = computeSpearHeresyPinGeometry(arch, defX, preset);

        comp.clear(bgHex);
        renderSpearHeresyFx(comp, {
          active: true, mode: 'flight', x: (DESKTOP_HERO_X + defX) * 0.5, y: 158,
          prevX: (DESKTOP_HERO_X + defX) * 0.5 - 16, prevY: 152, angleRad: 0.32,
          twangAngleRad: 0, twangIntensity: 0, motionBlurStreakPx: 11, flightProgress: 0.55,
          entryX: geom.entryX, floorY: ARENA_FLOOR_Y, slitHalfWidthPx: 4, showBurialSlit: false,
          shaftOpacity: 1, shaftLengthScale: 1, tier: 'heresy', simTimeMs: 2650, seed: 0x59a4, biomeRimHex: '#8fa6c2',
        });
        const flightSub = countSubFloorPixels(comp, bgAbgr);
        expect(flightSub.color, `${preset}/${arch} flight sub-floor color`).toBe(0);
        expect(flightSub.light, `${preset}/${arch} flight sub-floor light`).toBe(0);

        comp.clear(bgHex);
        renderSpearHeresyFx(comp, {
          active: true, mode: 'pinned', x: geom.torsoTargetX, y: geom.torsoTargetY,
          prevX: geom.torsoTargetX, prevY: geom.torsoTargetY, angleRad: geom.pinAngleRad,
          twangAngleRad: 0.14, twangIntensity: 0.85, motionBlurStreakPx: 0, flightProgress: 1,
          entryX: geom.entryX, floorY: ARENA_FLOOR_Y, slitHalfWidthPx: 4, showBurialSlit: true,
          shaftOpacity: 1, shaftLengthScale: geom.shaftLengthScale, tier: 'arch_heresy',
          simTimeMs: 2820, seed: 0x59a4, biomeRimHex: '#8fa6c2',
        });
        const pinSub = countSubFloorPixels(comp, bgAbgr);
        expect(pinSub.color, `${preset}/${arch} burial sub-floor color`).toBe(0);
        expect(pinSub.light, `${preset}/${arch} burial sub-floor light`).toBe(0);
        expect(comp.countLitPixels(), `${preset}/${arch} pinned crimson rim`).toBeGreaterThan(15);
      }
    }
  });
});

describe('Pass 2B-H4 — 3. Javelin Pin, Dual-Anchor Recall & Gravity Plop Across All 5 Skeletons (Desktop & Portrait)', () => {
  for (const preset of ['desktop', 'portrait'] as const) {
    it(`executes Hit-3 flat-back skid, back-hop home, weaponless flight, >= 500ms floor pin + twang, dual-anchor 110ms recall (0 lane line, catchDipPx 5-6px) & 60ms-hang plop on ${preset}`, () => {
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
        let sawAirFlailCatch = false;
        let sawDualAnchorRecall = false;
        let slitClearedPostRecall = true;
        let peakCatchDipPx = 0;
        let hangStartLiftPx = -1;
        let hangEndLiftPx = -1;
        let landedAfterPlop = false;
        let sawBurialEntryInBounds = true;

        step(5800, 8, (snap) => {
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
              if (snap.activeDefenderCue.emitsSilverDome || snap.activeDefenderCue.emitsSilverGhosts) {
                sawSilverDomeOrGhosts = true;
              }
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
            if (snap.activeDefenderCue?.kind === 'air_flail_catch') {
              sawAirFlailCatch = true;
              if (snap.activeDefenderCue.emitsSilverDome || snap.activeDefenderCue.emitsSilverGhosts) sawSilverDomeOrGhosts = true;
            }
          }
          if (t >= SPEAR_HERESY_RECALL_START_MS + 16 && t < SPEAR_HERESY_RECALL_END_MS - 12) {
            if (snap.eclipseWarp?.active && snap.eclipseWarp.kind === 'return' && snap.eclipseWarp.secondaryAnchor !== undefined) {
              sawDualAnchorRecall = true;
            }
          }
          if (t >= SPEAR_HERESY_RECALL_MID_MS + 8) {
            if (snap.spearHeresy?.showBurialSlit) slitClearedPostRecall = false;
          }
          if (t >= SPEAR_HERESY_RECALL_MID_MS && t <= SPEAR_HERESY_CATCH_DIP_END_MS) {
            peakCatchDipPx = Math.max(peakCatchDipPx, snap.attacker.catchDipPx ?? 0);
          }
          if (t >= SPEAR_HERESY_RECALL_MID_MS + 8 && t <= SPEAR_HERESY_RECALL_MID_MS + 24 && hangStartLiftPx < 0) {
            hangStartLiftPx = snap.defender.airborneLiftPx;
          }
          if (t >= SPEAR_HERESY_RECALL_MID_MS + SPEAR_HERESY_HANG_MS - 16 && t <= SPEAR_HERESY_RECALL_MID_MS + SPEAR_HERESY_HANG_MS - 2) {
            hangEndLiftPx = snap.defender.airborneLiftPx;
          }
          if (t >= SPEAR_HERESY_RECALL_MID_MS + SPEAR_HERESY_HANG_MS + 120 && snap.defender.airborneLiftPx === 0 && snap.defender.collapseProgress > 0.15) {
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
        expect(sawAirFlailCatch, `${preset}/${arch} pin cue`).toBe(true);

        if (arch === 'Humanoid' || arch === 'ClockworkConstruct' || arch === 'FloatingCaster') {
          expect(peakPinLiftPx, `${preset}/${arch} airborne dangle 8-14px`).toBeGreaterThanOrEqual(8);
          expect(peakPinLiftPx, `${preset}/${arch} airborne dangle <= 14px`).toBeLessThanOrEqual(14.5);
          expect(hangStartLiftPx, `${preset}/${arch} hang suspended`).toBeGreaterThanOrEqual(8);
          expect(Math.abs(hangEndLiftPx - hangStartLiftPx), `${preset}/${arch} 60ms hang held`).toBeLessThan(0.5);
        } else {
          expect(peakPinLiftPx, `${preset}/${arch} grounded boss pin`).toBe(0);
        }

        expect(sawDualAnchorRecall, `${preset}/${arch} dual-anchor recall`).toBe(true);
        expect(slitClearedPostRecall, `${preset}/${arch} burial slit cleared`).toBe(true);
        expect(peakCatchDipPx, `${preset}/${arch} 5-6px catchDipPx`).toBeGreaterThanOrEqual(5.0);
        expect(peakCatchDipPx, `${preset}/${arch} <= 6px catchDipPx`).toBeLessThanOrEqual(6.0);
        expect(landedAfterPlop, `${preset}/${arch} plopped flat on ARENA_FLOOR_Y`).toBe(true);
        expect(endSnap.attacker.x, `${preset}/${arch} Hero home`).toBeCloseTo(homeHeroX, 1);
        expect(endSnap.attacker.weaponId, `${preset}/${arch} Spear returned`).toBe('spear');
        expect(endSnap.triggeredGates).toHaveLength(4);

        step(1200, 8);
        expect(choreo.getSnapshot().defender.x, `${preset}/${arch} defender walked home`).toBeCloseTo(homeEnemyX, 1);
      }
    });
  }

  it('renders 0 connecting-line pixels across the open lane during dual-anchor 110ms eclipse_warp_strips recall and hits 5.5px peak catchDipPx', () => {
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

    const palmMinPx = toPx(100);
    const palmMaxPx = toPx(148);
    const laneMinPx = toPx(170);
    const laneMaxPx = toPx(370);
    const pinMinPx = toPx(394);
    const pinMaxPx = toPx(444);
    let palmPixels = 0;
    let lanePixels = 0;
    let pinPixels = 0;
    for (let ly = 0; ly < comp.height; ly += 1) {
      const row = ly * comp.width;
      for (let lx = 0; lx < comp.width; lx += 1) {
        if ((comp.colorPixels[row + lx] ?? 0) === bgAbgr) continue;
        if (lx >= palmMinPx && lx <= palmMaxPx) palmPixels += 1;
        else if (lx >= laneMinPx && lx <= laneMaxPx) lanePixels += 1;
        else if (lx >= pinMinPx && lx <= pinMaxPx) pinPixels += 1;
      }
    }
    expect(palmPixels).toBeGreaterThan(20);
    expect(pinPixels).toBeGreaterThan(20);
    expect(lanePixels).toBe(0);
    expect(countSubFloorPixels(comp, bgAbgr)).toEqual({ color: 0, light: 0 });
  });
});

describe('Pass 2B-H4 — 4. Undodgeable Parity, Layer 4 Flash, [L] Lethal Hold-Off Collapse & Pending Surrender', () => {
  it('enforces undodgeable Spear Heresy Crit ([D] ON -> 0 ghosts) while Standard spear_crit remains dodgeable and preserves Layer 4 #ffffff flash', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'spear' });
    choreo.setHeresyTier('heresy');
    const step = createStepper(clock, choreo);
    choreo.playMeleeAction({ weaponId: 'spear', verdict: 'Crit', forceDodge: true, targetHp: 500, targetMaxHp: 500 });

    let sawWhiteFlash = false;
    let maxDodgeGhosts = 0;
    step(5800, 8, (snap) => {
      if (snap.defender.hitFlashHex === '#ffffff') sawWhiteFlash = true;
      if (snap.defender.dodgeGhosts.length > maxDodgeGhosts) maxDodgeGhosts = snap.defender.dodgeGhosts.length;
    });
    const hSnap = choreo.getSnapshot();
    expect(maxDodgeGhosts).toBe(0);
    expect(hSnap.dodgeStepCount).toBe(0);
    expect(hSnap.triggeredGates.every((g) => !g.dodged)).toBe(true);
    expect(sawWhiteFlash).toBe(true);

    choreo.setHeresyTier('none');
    choreo.playMeleeAction({ weaponId: 'spear', verdict: 'Crit', forceDodge: true, targetHp: 500, targetMaxHp: 500 });
    step(3000, 8);
    const stdSnap = choreo.getSnapshot();
    expect(stdSnap.dodgeStepCount).toBeGreaterThan(0);
    expect(stdSnap.triggeredGates.every((g) => g.dodged)).toBe(true);
  });

  it('holds [L] Lethal death collapse cleanly until Gravity Plop lands (0 mid-air collapse) and stays dead-flat with 0 jog back', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'spear', defenderArchetype: 'Humanoid' });
    choreo.setHeresyTier('heresy');
    const step = createStepper(clock, choreo);
    choreo.playMeleeAction({ weaponId: 'spear', verdict: 'Crit', forceLethal: true, targetHp: 120, targetMaxHp: 180 });

    let hpZeroOnSkewer = false;
    let collapsedMidAir = false;
    step(5900, 8, (snap) => {
      const t = snap.actionElapsedMs;
      if (snap.actionRunning && t >= SPEAR_HERESY_HIT4_ABS_MS + 16 && t < SPEAR_HERESY_RECALL_MID_MS - 16) {
        if (snap.defenderHp === 0) hpZeroOnSkewer = true;
        if (snap.deathBeat !== 'none' || snap.defender.isFallen) collapsedMidAir = true;
      }
    });

    const snap = choreo.getSnapshot();
    expect(hpZeroOnSkewer).toBe(true);
    expect(collapsedMidAir).toBe(false);
    expect(snap.defenderHp).toBe(0);
    expect(snap.deathBeat).toBe('flat');
    expect(snap.defender.collapseProgress).toBe(1);
    expect(snap.defender.x).toBeGreaterThanOrEqual(DESKTOP_ENEMY_X + 39);
    expect(snap.attacker.x).toBeCloseTo(DESKTOP_HERO_X, 1);

    const deadX = snap.defender.x;
    step(1500, 8);
    expect(choreo.getSnapshot().defender.x).toBeCloseTo(deadX, 1);
    expect(choreo.getSnapshot().defender.collapseProgress).toBe(1);
  });

  it('queues mid-combo [S] pendingSurrender cleanly until post-recall Spear guard settle at heroHomeX', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'spear' });
    choreo.setHeresyTier('arch_heresy');
    const step = createStepper(clock, choreo);
    choreo.playMeleeAction({ weaponId: 'spear', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });

    step(2850, 8);
    expect(choreo.requestSurrender()).toBe('queued');
    expect(choreo.isPendingSurrender()).toBe(true);
    expect(choreo.isSurrenderRunning()).toBe(false);

    step(1600, 8);
    expect(choreo.isPendingSurrender()).toBe(true);

    step(1800, 8);
    const snap = choreo.getSnapshot();
    expect(snap.actionRunning).toBe(false);
    expect(snap.surrenderRunning).toBe(true);
    expect(snap.attacker.weaponId).toBe('spear');
    expect(snap.attacker.x).toBeCloseTo(DESKTOP_HERO_X, 1);
  });

  it('renders full Spear Heresy battle scenes across broadside sweep, flight, floor pin, dual-anchor recall, and plop with 0 errors', () => {
    const biome = BIOMES[0]!;
    const comp = new DualBufferCompositor({ preset: 'desktop', createCanvas: null });
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'spear' });
    choreo.setHeresyTier('arch_heresy');
    const step = createStepper(clock, choreo);
    choreo.playMeleeAction({ weaponId: 'spear', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });
    for (const targetMs of [
      SPEAR_HERESY_HIT3_ABS_MS + 4,
      SPEAR_HERESY_GLINT_START_MS + 140,
      SPEAR_HERESY_THROW_RELEASE_MS + 80,
      SPEAR_HERESY_HIT4_ABS_MS + 120,
      SPEAR_HERESY_RECALL_START_MS + 28,
      SPEAR_HERESY_CATCH_DIP_PEAK_MS + 4,
    ]) {
      const curr = choreo.getSnapshot().actionElapsedMs;
      if (targetMs > curr) step(targetMs - curr + 300, 8);
      comp.clear(biome.palette.skyTop);
      renderBattleScene(comp, choreo.getSnapshot(), { biome, pools });
      expect(comp.countLitPixels()).toBeGreaterThan(0);
    }
  });
});
