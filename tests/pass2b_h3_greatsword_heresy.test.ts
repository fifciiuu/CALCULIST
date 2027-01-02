import { describe, expect, it } from 'vitest';
import { WEAPON_IDS, type WeaponId } from '../src/core/combat/combat_types.ts';
import { getActionTotalDurationMs, getHitAbsoluteTimeMs, validateActionScript } from '../src/core/timing/action_schema.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, BIOMES } from '../src/data/biomes.ts';
import { GREATSWORD_HERESY_CRIT, WEAPON_ACTION_REGISTRY, getWeaponById } from '../src/data/weapons.ts';
import { renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import { DESKTOP_ENEMY_X, DESKTOP_HERO_X, PORTRAIT_ENEMY_X, PORTRAIT_HERO_X } from '../src/presentation/battle/camera.ts';
import { BattleChoreographer } from '../src/presentation/battle/choreographer.ts';
import { getArenaRightBound } from '../src/presentation/battle/dodge_death.ts';
import {
  GREATSWORD_HERESY_MIN_STEPBACK_DESKTOP_PX,
  GREATSWORD_HERESY_MIN_STEPBACK_PORTRAIT_PX,
  GREATSWORD_HERESY_SKID_TARGET_DESKTOP_PX,
  GREATSWORD_HERESY_SKID_TARGET_PORTRAIT_PX,
  GREATSWORD_HERESY_WAVE_DURATION_MS,
  type GreatswordHeresySkipSample,
  computeGreatswordHeresySkidPlan,
  sampleGreatswordHeresySkipSkid,
} from '../src/presentation/battle/greatsword_heresy_runtime.ts';
import { resolveActionScriptAndClip } from '../src/presentation/battle/heresy_crit_runtime.ts';
import type { AnatomyViolation } from '../src/presentation/physics/anatomy_constraints.ts';
import { RUNWAY_EDGE_MARGIN_PX } from '../src/presentation/physics/physics_types.ts';
import { DEFAULT_WEAPON_CLIP_REGISTRY, applyWeaponActionClipPlayback } from '../src/presentation/render/clips/clip_registry.ts';
import { GREATSWORD_CRIT_CLIP } from '../src/presentation/render/clips/greatsword_clips.ts';
import {
  GREATSWORD_HERESY_BRACE_START_MS,
  GREATSWORD_HERESY_CRIT_CLIP,
  GREATSWORD_HERESY_DURATION_MS,
  GREATSWORD_HERESY_GLINT_END_MS,
  GREATSWORD_HERESY_GLINT_START_MS,
  GREATSWORD_HERESY_HIT2_ABS_MS,
  GREATSWORD_HERESY_HIT3_ABS_MS,
  GREATSWORD_HERESY_PREFIX_END_MS,
  GREATSWORD_HERESY_RETREAT_END_MS,
  GREATSWORD_HERESY_RETREAT_START_MS,
  GREATSWORD_HERESY_SCRAMBLE_START_MS,
  GREATSWORD_HERESY_STEPBACK_END_MS,
  GREATSWORD_HERESY_STEPBACK_START_MS,
  GREATSWORD_HERESY_WAVE_LAUNCH_MS,
} from '../src/presentation/render/clips/greatsword_heresy_clip.ts';
import { DualBufferCompositor, INTERNAL_FLOOR_Y, RENDER_SCALE, hexToAbgr, snapPx, toPx } from '../src/presentation/render/compositor.ts';
import {
  renderGreatswordCrescentWave,
  resolveGreatswordCrescentMetrics,
} from '../src/presentation/render/greatsword_heresy_fx.ts';
import { OBSIDIAN_CRIMSON_ABGR } from '../src/presentation/render/heresy_vfx.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import { ARCHETYPE_SPECS, SKELETON_ARCHETYPE_IDS, SkeletonRig } from '../src/presentation/render/skeletons.ts';
import { computeTwoHandPommelAxis, getWeaponTipWorld } from '../src/presentation/render/weapon_renderer.ts';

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

describe('Pass 2B-H3 — 1. Greatsword Heresy Registration & Universal Heresy Prefix Law', () => {
  it('registers greatsword_heresy_crit (3 hits 0.20/0.35/0.45, ~4.8-5.6s real) and matches greatsword_crit Hits 1-2 verbatim while keeping 2B-H4..H10 in fallback', () => {
    const regScript = WEAPON_ACTION_REGISTRY.get('greatsword_heresy_crit');
    expect(regScript).toBeDefined();
    expect(regScript).toBe(GREATSWORD_HERESY_CRIT);
    expect(getWeaponById('greatsword').heresyCritScript).toBe(GREATSWORD_HERESY_CRIT);
    expect(validateActionScript(GREATSWORD_HERESY_CRIT).valid).toBe(true);

    const stdGs = getWeaponById('greatsword').critScript;
    expect(stdGs.id).toBe('greatsword_crit');
    expect(stdGs.hits).toHaveLength(2);
    expect(stdGs.hits.map((h) => h.dmgWeight)).toEqual([0.3, 0.7]);

    expect(GREATSWORD_HERESY_CRIT.windupMs).toBe(stdGs.windupMs);
    expect(GREATSWORD_HERESY_CRIT.dashMs).toBe(stdGs.dashMs);
    expect(GREATSWORD_HERESY_CRIT.hits).toHaveLength(3);
    expect(GREATSWORD_HERESY_CRIT.hits.map((h) => h.dmgWeight)).toEqual([0.2, 0.35, 0.45]);
    const weightSum = GREATSWORD_HERESY_CRIT.hits.reduce((s, h) => s + h.dmgWeight, 0);
    expect(Math.abs(weightSum - 1.0)).toBeLessThanOrEqual(1e-6);

    for (let i = 0; i < 2; i += 1) {
      expect(GREATSWORD_HERESY_CRIT.hits[i]!.t, `Hit ${i + 1} rel t`).toBe(stdGs.hits[i]!.t);
      expect(getHitAbsoluteTimeMs(GREATSWORD_HERESY_CRIT, i), `Hit ${i + 1} abs t`).toBe(getHitAbsoluteTimeMs(stdGs, i));
    }
    expect(getHitAbsoluteTimeMs(GREATSWORD_HERESY_CRIT, 1)).toBe(GREATSWORD_HERESY_HIT2_ABS_MS);
    expect(getHitAbsoluteTimeMs(GREATSWORD_HERESY_CRIT, 2)).toBe(GREATSWORD_HERESY_HIT3_ABS_MS);
    expect(GREATSWORD_HERESY_CRIT.hits[2]!.freezeMs).toBe(260);

    const simMs = getActionTotalDurationMs(GREATSWORD_HERESY_CRIT);
    const freezeMs = GREATSWORD_HERESY_CRIT.hits.reduce((s, h) => s + h.freezeMs, 0);
    const realMs = simMs + freezeMs;
    expect(simMs).toBe(GREATSWORD_HERESY_DURATION_MS);
    expect(realMs).toBeGreaterThanOrEqual(4800);
    expect(realMs).toBeLessThanOrEqual(5600);

    const clip = DEFAULT_WEAPON_CLIP_REGISTRY.getClip('greatsword', 'heresy_crit');
    expect(clip).toBe(GREATSWORD_HERESY_CRIT_CLIP);
    expect(clip?.durationMs).toBe(simMs);

    const stdPrefix = GREATSWORD_CRIT_CLIP.keyframes.filter((kf) => kf.tMs <= GREATSWORD_HERESY_PREFIX_END_MS);
    const heresyPrefix = GREATSWORD_HERESY_CRIT_CLIP.keyframes.filter((kf) => kf.tMs <= GREATSWORD_HERESY_PREFIX_END_MS);
    expect(heresyPrefix).toEqual(stdPrefix);

    for (const weaponId of WEAPON_IDS as readonly WeaponId[]) {
      const res = resolveActionScriptAndClip(weaponId, 'Crit', 'heresy', DEFAULT_WEAPON_CLIP_REGISTRY);
      if (weaponId === 'sword' || weaponId === 'axe' || weaponId === 'greatsword' || weaponId === 'spear' || weaponId === 'gauntlets' || weaponId === 'wand' || weaponId === 'tome' || weaponId === 'bow' || weaponId === 'throwing_daggers' || weaponId === 'astral_orb') {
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

describe('Pass 2B-H3 — 2. Full 4ms VIOL 0 Sweep, Forehand Continuity, Floor Clearance & 0 Sub-Floor Pixels', () => {
  it('enforces VIOL 0 (<= 0.22 rad), 0 oscillation spikes, tipY <= ARENA_FLOOR_Y - 2 outside burial, 0 NaN, and 0 sub-floor pixels on crescent wave', () => {
    const rig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: 290, floorY: ARENA_FLOOR_Y, facing: 1 });
    let prevAngle: number | null = null;
    for (let t = 0; t <= GREATSWORD_HERESY_DURATION_MS; t += 4) {
      const viols: AnatomyViolation[] = [];
      const res = applyWeaponActionClipPlayback(rig, 'greatsword', 'heresy_crit', t, 0, 0, DEFAULT_WEAPON_CLIP_REGISTRY, 0, 1, 1, viols);
      expect(viols, `t=${t}ms viols: ${JSON.stringify(viols)}`).toHaveLength(0);
      expect(res.violations ?? [], `t=${t}ms`).toHaveLength(0);

      const frame = rig.getSolvedFrame();
      const hand = frame.sockets.hand_main;
      const off = frame.sockets.hand_off;
      expect(Number.isFinite(hand.x) && Number.isFinite(hand.y)).toBe(true);
      expect(Number.isFinite(off.x) && Number.isFinite(off.y)).toBe(true);

      const axis = computeTwoHandPommelAxis(hand, off, 1);
      const tip = getWeaponTipWorld('greatsword', hand.x, hand.y, axis.angleRad, 1, res.perspectiveState);
      expect(Number.isFinite(tip.x) && Number.isFinite(tip.y)).toBe(true);
      if (res.sample && !res.sample.allowFloorBurial) {
        expect(tip.y, `t=${t}ms tipY outside burial`).toBeLessThanOrEqual(ARENA_FLOOR_Y - 2 + 0.5);
      }
      if (prevAngle !== null) {
        let dAng = axis.angleRad - prevAngle;
        while (dAng > Math.PI) dAng -= Math.PI * 2;
        while (dAng < -Math.PI) dAng += Math.PI * 2;
        expect(Math.abs(dAng), `t=${t}ms angle jump`).toBeLessThan(0.28);
      }
      prevAngle = axis.angleRad;
    }

    const bgHex = '#100e18';
    const bgAbgr = hexToAbgr(bgHex);
    for (const preset of ['desktop', 'portrait'] as const) {
      for (const arch of SKELETON_ARCHETYPE_IDS) {
        const comp = new DualBufferCompositor({ preset, createCanvas: null });
        comp.clear(bgHex);
        const m = resolveGreatswordCrescentMetrics(arch, ARENA_FLOOR_Y);
        const headX = preset === 'portrait' ? 320 : 356;
        renderGreatswordCrescentWave(comp, {
          active: true,
          headX,
          centerY: m.centerY,
          halfHeightPx: m.halfHeightPx,
          facing: 1,
          progress: 0.22,
          impactProgress: 0.17,
          tier: 'heresy',
          simTimeMs: 2965,
          seed: 0x65a3,
        });
        const sub = countSubFloorPixels(comp, bgAbgr);
        expect(sub.color, `${preset}/${arch} sub-floor color`).toBe(0);
        expect(sub.light, `${preset}/${arch} sub-floor light`).toBe(0);
        expect(comp.countLitPixels(), `${preset}/${arch} outer lightBuf rim`).toBeGreaterThan(20);

        const midY = toPx(m.centerY) - comp.bufferOriginY;
        const headPx = toPx(headX) - comp.bufferOriginX;
        const corePx = snapPx(headPx - 4.8 * RENDER_SCALE);
        let voidHits = 0;
        for (let dx = -2; dx <= 2; dx += 1) {
          const idx = midY * comp.width + (corePx + dx);
          if ((comp.colorPixels[idx] ?? 0) === OBSIDIAN_CRIMSON_ABGR.voidCore) {
            voidHits += 1;
            expect(comp.lightPixels[idx] ?? 0, `${preset}/${arch} void core unwashed`).toBe(0);
          }
        }
        expect(voidHits, `${preset}/${arch} void core pixels present`).toBeGreaterThan(0);

        const topBarPx = comp.height <= 300 ? 31 : 40;
        let topClipColor = 0;
        for (let ly = 0; ly < topBarPx; ly += 1) {
          const row = ly * comp.width;
          for (let lx = 0; lx < comp.width; lx += 1) {
            if ((comp.colorPixels[row + lx] ?? 0) !== bgAbgr) topClipColor += 1;
          }
        }
        expect(topClipColor, `${preset}/${arch} top cinema bar clear`).toBe(0);
      }
    }
  });
});

describe('Pass 2B-H3 — 3. The False Relief Invariants Across All 5 Skeletons (Desktop & Portrait)', () => {
  for (const preset of ['desktop', 'portrait'] as const) {
    it(`executes Hit-2 burial -> pry-out -> IK step-back -> scramble_rise -> shield_eyes_brace -> Hit-3 crescent -> skip-skid -> grounded retreat across all 5 skeletons on ${preset}`, () => {
      const homeHeroX = preset === 'portrait' ? PORTRAIT_HERO_X : DESKTOP_HERO_X;
      const homeEnemyX = preset === 'portrait' ? PORTRAIT_ENEMY_X : DESKTOP_ENEMY_X;
      const rightBound = getArenaRightBound(preset);

      for (const arch of SKELETON_ARCHETYPE_IDS) {
        const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
        const pools = createRenderPools();
        const choreo = new BattleChoreographer({
          clock,
          pools,
          attackerWeapon: 'greatsword',
          defenderArchetype: arch,
          lanePreset: preset,
        });
        choreo.setHeresyTier('heresy');
        const step = createStepper(clock, choreo);
        choreo.playMeleeAction({ weaponId: 'greatsword', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });

        let sawHit2Burial = false;
        let slitClearedPostPry = true;
        let stepBackSawIkLift = false;
        let sawGlintAtStandoff = false;
        let minStandoffHeroX = Number.POSITIVE_INFINITY;
        let sawScrambleRise = false;
        let scrambleCollapsePeak = 0;
        let scrambleCollapseMin = 1;
        let sawShieldEyesBrace = false;
        let sawSilverDomeOrGhosts = false;
        let hit3TipGapPx = Number.POSITIVE_INFINITY;
        let sawCrescentAtHit3 = false;
        let crescentHeadAtHit3 = 0;
        let defenderAtHit3 = homeEnemyX;
        let maxDefenderLiftPostHit3 = 0;
        let maxDefenderXPostHit3 = homeEnemyX;
        let sawRetreatIkLift = false;
        let maxHeroRetreatAirLift = 0;

        step(5600, 8, (snap) => {
          const t = snap.actionElapsedMs;
          if (!snap.actionRunning) return;
          if (t >= GREATSWORD_HERESY_HIT2_ABS_MS + 30 && t <= 2040 && snap.floorBurial?.active) {
            sawHit2Burial = true;
          }
          if (t >= 2240 && snap.floorBurial?.active) {
            slitClearedPostPry = false;
          }
          if (t >= GREATSWORD_HERESY_STEPBACK_START_MS + 20 && t <= GREATSWORD_HERESY_STEPBACK_END_MS - 20) {
            const fl = snap.attacker.frame.frontLegLocal;
            const bl = snap.attacker.frame.backLegLocal;
            if (Math.min(fl.ankleY, bl.ankleY) < -3.2) stepBackSawIkLift = true;
          }
          if (t >= GREATSWORD_HERESY_GLINT_START_MS + 30 && t <= GREATSWORD_HERESY_GLINT_END_MS - 30) {
            if (snap.activeGlint !== null) sawGlintAtStandoff = true;
            if (snap.attacker.x < minStandoffHeroX) minStandoffHeroX = snap.attacker.x;
          }
          if (t >= GREATSWORD_HERESY_SCRAMBLE_START_MS + 20 && t <= GREATSWORD_HERESY_BRACE_START_MS - 20) {
            if (snap.activeDefenderCue?.kind === 'scramble_rise') {
              sawScrambleRise = true;
              const c = snap.defender.collapseProgress;
              if (c > scrambleCollapsePeak) scrambleCollapsePeak = c;
              if (c < scrambleCollapseMin) scrambleCollapseMin = c;
            }
          }
          if (t >= GREATSWORD_HERESY_BRACE_START_MS + 20 && t <= GREATSWORD_HERESY_HIT3_ABS_MS - 12) {
            if (snap.activeDefenderCue?.kind === 'shield_eyes_brace') {
              sawShieldEyesBrace = true;
              if (snap.activeDefenderCue.emitsSilverDome || snap.activeDefenderCue.emitsSilverGhosts) {
                sawSilverDomeOrGhosts = true;
              }
            }
          }
          if (t >= GREATSWORD_HERESY_WAVE_LAUNCH_MS && t <= GREATSWORD_HERESY_HIT3_ABS_MS + 40) {
            const s = snap.attacker.frame.sockets;
            const axis = computeTwoHandPommelAxis(s.hand_main, s.hand_off, 1);
            const tip = getWeaponTipWorld('greatsword', s.hand_main.x, s.hand_main.y, axis.angleRad, 1, snap.attacker.perspectiveState);
            const defLeft = snap.defender.frame.sockets.hurtbox.x;
            const gap = defLeft - tip.x;
            if (gap < hit3TipGapPx) hit3TipGapPx = gap;
          }
          if (Math.abs(t - GREATSWORD_HERESY_HIT3_ABS_MS) <= 10 && snap.greatswordCrescent?.active) {
            sawCrescentAtHit3 = true;
            crescentHeadAtHit3 = snap.greatswordCrescent.headX;
            defenderAtHit3 = snap.defender.x;
          }
          if (t >= GREATSWORD_HERESY_HIT3_ABS_MS + 8) {
            if (snap.defender.airborneLiftPx > maxDefenderLiftPostHit3) {
              maxDefenderLiftPostHit3 = snap.defender.airborneLiftPx;
            }
            if (snap.defender.x > maxDefenderXPostHit3) {
              maxDefenderXPostHit3 = snap.defender.x;
            }
          }
          if (t >= GREATSWORD_HERESY_RETREAT_START_MS + 20 && t <= GREATSWORD_HERESY_RETREAT_END_MS - 20) {
            if (snap.attacker.airborneLiftPx > maxHeroRetreatAirLift) {
              maxHeroRetreatAirLift = snap.attacker.airborneLiftPx;
            }
            const fl = snap.attacker.frame.frontLegLocal;
            const bl = snap.attacker.frame.backLegLocal;
            if (Math.min(fl.ankleY, bl.ankleY) < -3.2) sawRetreatIkLift = true;
          }
        });

        const endSnap = choreo.getSnapshot();
        const minStepBack = preset === 'portrait'
          ? GREATSWORD_HERESY_MIN_STEPBACK_PORTRAIT_PX
          : GREATSWORD_HERESY_MIN_STEPBACK_DESKTOP_PX;
        expect(sawHit2Burial, `${preset}/${arch} Hit-2 burial`).toBe(true);
        expect(slitClearedPostPry, `${preset}/${arch} slit cleared`).toBe(true);
        expect(stepBackSawIkLift, `${preset}/${arch} step-back Leg IK`).toBe(true);
        expect(sawGlintAtStandoff, `${preset}/${arch} standoff glint`).toBe(true);
        expect(minStandoffHeroX, `${preset}/${arch} step-back dist`).toBeLessThanOrEqual(endSnap.dashX - minStepBack + 0.5);
        expect(sawScrambleRise, `${preset}/${arch} scramble_rise`).toBe(true);
        expect(scrambleCollapsePeak - scrambleCollapseMin, `${preset}/${arch} rose out of pancake`).toBeGreaterThan(0.08);
        expect(sawShieldEyesBrace, `${preset}/${arch} shield_eyes_brace`).toBe(true);
        expect(sawSilverDomeOrGhosts, `${preset}/${arch} zero silver dome/ghosts`).toBe(false);
        expect(hit3TipGapPx, `${preset}/${arch} zero-contact standoff gap`).toBeGreaterThan(6);
        expect(sawCrescentAtHit3, `${preset}/${arch} crescent active on Hit 3`).toBe(true);
        expect(Math.abs(crescentHeadAtHit3 - defenderAtHit3), `${preset}/${arch} crescent aligned at Hit 3`).toBeLessThan(12);

        const defHalfW = ARCHETYPE_SPECS[arch].hurtboxHalfWidthPx;
        const maxSafeX = rightBound - defHalfW - RUNWAY_EDGE_MARGIN_PX + 0.5;
        expect(maxDefenderXPostHit3, `${preset}/${arch} runway clamp`).toBeLessThanOrEqual(maxSafeX);

        const targetSkid = preset === 'portrait'
          ? GREATSWORD_HERESY_SKID_TARGET_PORTRAIT_PX[arch]
          : GREATSWORD_HERESY_SKID_TARGET_DESKTOP_PX[arch];
        const expectedSkid = Math.min(targetSkid, rightBound - homeEnemyX - defHalfW - RUNWAY_EDGE_MARGIN_PX);
        expect(maxDefenderXPostHit3 - homeEnemyX, `${preset}/${arch} skid distance`).toBeGreaterThanOrEqual(expectedSkid - 2.5);
        if (arch === 'Humanoid' || arch === 'ClockworkConstruct' || arch === 'FloatingCaster') {
          expect(maxDefenderLiftPostHit3, `${preset}/${arch} airborne skip lift`).toBeGreaterThan(5.5);
        } else {
          expect(maxDefenderLiftPostHit3, `${preset}/${arch} grounded skid`).toBe(0);
        }

        expect(maxHeroRetreatAirLift, `${preset}/${arch} zero back-hop lift`).toBe(0);
        expect(sawRetreatIkLift, `${preset}/${arch} grounded two-step IK`).toBe(true);
        expect(endSnap.attacker.x, `${preset}/${arch} returned home`).toBeCloseTo(homeHeroX, 1);
        expect(endSnap.greatswordCrescent, `${preset}/${arch} zero persistent crescent decal`).toBeNull();
        expect(endSnap.triggeredGates).toHaveLength(3);

        step(1200, 8);
        expect(choreo.getSnapshot().defender.x, `${preset}/${arch} defender walked home`).toBeCloseTo(homeEnemyX, 1);
      }
    });
  }

  it('guarantees strictly monotonic skip-bounce + easeOutExpo skid with zero invisible wall bounce', () => {
    const scratch: GreatswordHeresySkipSample = { offsetX: 0, liftPx: 0, progress: 0, phase: 'settled' };
    for (const arch of SKELETON_ARCHETYPE_IDS) {
      const plan = computeGreatswordHeresySkidPlan({
        archetype: arch,
        lanePreset: 'desktop',
        startX: DESKTOP_ENEMY_X,
        defenderWeapon: null,
      });
      let prevX = -1;
      for (let t = 0; t <= plan.durationMs + 20; t += 4) {
        const s = sampleGreatswordHeresySkipSkid(plan, t, scratch);
        expect(s.offsetX, `${arch} t=${t}ms monotonic`).toBeGreaterThanOrEqual(prevX - 1e-6);
        expect(s.offsetX, `${arch} t=${t}ms runway clamp`).toBeLessThanOrEqual(plan.availableRunwayPx + 1e-6);
        prevX = s.offsetX;
      }
    }
  });
});

describe('Pass 2B-H3 — 4. Undodgeable Parity, Layer 4 Flash, [L] Lethal Stop Collapse & Pending Surrender', () => {
  it('enforces undodgeable Greatsword Heresy Crit ([D] ON -> 0 ghosts) while Standard greatsword_crit remains dodgeable and keeps Layer 4 #ffffff flash', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'greatsword' });
    choreo.setHeresyTier('heresy');
    const step = createStepper(clock, choreo);
    choreo.playMeleeAction({ weaponId: 'greatsword', verdict: 'Crit', forceDodge: true, targetHp: 500, targetMaxHp: 500 });

    let sawWhiteFlash = false;
    let maxDodgeGhosts = 0;
    step(5600, 8, (snap) => {
      if (snap.defender.hitFlashHex === '#ffffff') sawWhiteFlash = true;
      if (snap.defender.dodgeGhosts.length > maxDodgeGhosts) maxDodgeGhosts = snap.defender.dodgeGhosts.length;
    });
    const hSnap = choreo.getSnapshot();
    expect(maxDodgeGhosts).toBe(0);
    expect(hSnap.dodgeStepCount).toBe(0);
    expect(hSnap.triggeredGates.every((g) => !g.dodged)).toBe(true);
    expect(sawWhiteFlash).toBe(true);

    choreo.setHeresyTier('none');
    choreo.playMeleeAction({ weaponId: 'greatsword', verdict: 'Crit', forceDodge: true, targetHp: 500, targetMaxHp: 500 });
    step(4000, 8);
    const stdSnap = choreo.getSnapshot();
    expect(stdSnap.dodgeStepCount).toBeGreaterThan(0);
    expect(stdSnap.triggeredGates.every((g) => g.dodged)).toBe(true);
  });

  it('collapses defender cleanly where they skidded to a stop on [L] Lethal with 0 jog back', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'greatsword', defenderArchetype: 'Humanoid' });
    choreo.setHeresyTier('heresy');
    const step = createStepper(clock, choreo);
    choreo.playMeleeAction({ weaponId: 'greatsword', verdict: 'Crit', forceLethal: true, targetHp: 120, targetMaxHp: 180 });

    step(6200, 8);
    const snap = choreo.getSnapshot();
    expect(snap.defenderHp).toBe(0);
    expect(snap.deathBeat).toBe('flat');
    expect(snap.defender.collapseProgress).toBe(1);
    expect(snap.defender.x).toBeGreaterThanOrEqual(DESKTOP_ENEMY_X + 62);
    expect(snap.attacker.x).toBeCloseTo(DESKTOP_HERO_X, 1);

    const deadX = snap.defender.x;
    step(1500, 8);
    expect(choreo.getSnapshot().defender.x).toBeCloseTo(deadX, 1);
  });

  it('queues mid-combo [S] pendingSurrender cleanly until grounded two-step retreat finishes home', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'greatsword' });
    choreo.setHeresyTier('arch_heresy');
    const step = createStepper(clock, choreo);
    choreo.playMeleeAction({ weaponId: 'greatsword', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });

    step(2700, 8);
    expect(choreo.requestSurrender()).toBe('queued');
    expect(choreo.isPendingSurrender()).toBe(true);
    expect(choreo.isSurrenderRunning()).toBe(false);

    step(1600, 8);
    expect(choreo.isPendingSurrender()).toBe(true);

    step(1600, 8);
    const snap = choreo.getSnapshot();
    expect(snap.actionRunning).toBe(false);
    expect(snap.surrenderRunning).toBe(true);
    expect(snap.attacker.x).toBeCloseTo(DESKTOP_HERO_X, 1);
  });

  it('renders full Greatsword Heresy battle scenes across burial, standoff glint, crescent impact, dissipation, and retreat with 0 errors', () => {
    const biome = BIOMES[0]!;
    const comp = new DualBufferCompositor({ preset: 'desktop', createCanvas: null });
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'greatsword' });
    choreo.setHeresyTier('arch_heresy');
    const step = createStepper(clock, choreo);
    choreo.playMeleeAction({ weaponId: 'greatsword', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });
    for (const targetMs of [
      GREATSWORD_HERESY_HIT2_ABS_MS + 100,
      GREATSWORD_HERESY_GLINT_START_MS + 120,
      GREATSWORD_HERESY_HIT3_ABS_MS + 4,
      GREATSWORD_HERESY_WAVE_LAUNCH_MS + GREATSWORD_HERESY_WAVE_DURATION_MS - 60,
      GREATSWORD_HERESY_RETREAT_START_MS + 350,
    ]) {
      const curr = choreo.getSnapshot().actionElapsedMs;
      if (targetMs > curr) step(targetMs - curr + 280, 8);
      comp.clear(biome.palette.skyTop);
      renderBattleScene(comp, choreo.getSnapshot(), { biome, pools });
      expect(comp.countLitPixels()).toBeGreaterThan(0);
    }
  });
});
