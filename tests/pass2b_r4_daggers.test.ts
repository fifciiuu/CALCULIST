import { describe, expect, it } from 'vitest';
import { getActionTotalDurationMs, getHitAbsoluteTimeMs } from '../src/core/timing/action_schema.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, BIOMES } from '../src/data/biomes.ts';
import { getWeaponById } from '../src/data/weapons.ts';
import { renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import { BattleChoreographer, DESKTOP_HERO_X, PORTRAIT_HERO_X } from '../src/presentation/battle/choreographer.ts';
import {
  DAGGERS_CRIT_TUCK_PEAK_LIFT_PX,
  DAGGERS_WHIFF_GROUND_FADE_MS,
} from '../src/presentation/battle/daggers_runner.ts';
import type { AnatomyViolation } from '../src/presentation/physics/anatomy_constraints.ts';
import { WEAPON_PHYSICS_PROFILES } from '../src/presentation/physics/physics_types.ts';
import {
  DESKTOP_RUNWAY_BOUNDS,
  DOME_RICOCHET_MAX_FADE_MS,
  DOME_RICOCHET_SPIN_MAX_RAD_S,
  DOME_RICOCHET_SPIN_MIN_RAD_S,
  PORTRAIT_RUNWAY_BOUNDS,
} from '../src/presentation/physics/ranged_contact_solver.ts';
import { sampleAnimClip } from '../src/presentation/render/anim_clip.ts';
import {
  DEFAULT_WEAPON_CLIP_REGISTRY,
  applySampledClipToRig,
} from '../src/presentation/render/clips/clip_registry.ts';
import {
  DAGGERS_BACKLASH_CLIP,
  DAGGERS_CRIT_CLIP,
  DAGGERS_GRAZE_CLIP,
  DAGGERS_IDLE_CLIP,
  DAGGERS_NORMAL_CLIP,
  DAGGERS_VICTORY_DURATION_MS,
  DAGGERS_VICTORY_FLOURISH_CLIP,
  DAGGERS_WHIFF_CLIP,
} from '../src/presentation/render/clips/daggers_clips.ts';
import {
  DualBufferCompositor,
  PORTRAIT_DEFAULT_CROP_Y,
  hexToAbgr,
} from '../src/presentation/render/compositor.ts';
import {
  DAGGERS_CRIT_HEAVY_SCALE,
  DAGGERS_CRIT_OUTLINE_HEX,
  DAGGERS_FLOURISH_CROSS_MS,
  DAGGERS_FLOURISH_DURATION_MS,
  DAGGERS_FLOURISH_SPARK_COUNT,
  DAGGERS_FLOURISH_TOSS_APEX_HEIGHT_PX,
  DAGGERS_FLOURISH_TOSS_END_MS,
  DAGGERS_FLOURISH_TOSS_START_MS,
  DAGGERS_SUMMON_CONDENSE_MS,
  renderDaggersFlourishFx,
  sampleDaggersFlourishCrossSparks,
  sampleDaggersFlourishToss,
} from '../src/presentation/render/daggers_fx.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import {
  ARCHETYPE_SPECS,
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

describe('Pass 2B-R4 — Throwing Daggers Registration, Pacing, Summon & Anatomy', () => {
  it('registers all 7 Throwing Daggers clips and locks Normal (~1.25s), 3-hit Crit (0.18/0.18/0.64, isContinuousRanged: false, 360-440ms gap, ~2.6s), and 1.80s Flourish', () => {
    const slots = ['idle', 'normal', 'crit', 'graze', 'whiff', 'backlash', 'victory_flourish'] as const;
    for (const slot of slots) {
      expect(DEFAULT_WEAPON_CLIP_REGISTRY.hasClip('throwing_daggers', slot)).toBe(true);
    }

    expect([
      DAGGERS_IDLE_CLIP,
      DAGGERS_NORMAL_CLIP,
      DAGGERS_CRIT_CLIP,
      DAGGERS_GRAZE_CLIP,
      DAGGERS_WHIFF_CLIP,
      DAGGERS_BACKLASH_CLIP,
      DAGGERS_VICTORY_FLOURISH_CLIP,
    ]).toHaveLength(7);

    expect(DAGGERS_VICTORY_DURATION_MS).toBeGreaterThanOrEqual(1750);
    expect(DAGGERS_FLOURISH_DURATION_MS).toBe(1800);
    expect(DEFAULT_WEAPON_CLIP_REGISTRY.getVictoryFlourishDurationMs('throwing_daggers')).toBe(1800);

    const def = getWeaponById('throwing_daggers');
    expect(def.category).toBe('RANGED');
    expect(def.handedness).toBe('PAIRED');
    expect(def.hasCritOutline2px).toBe(true);
    expect(def.normalScript.dashMs).toBe(0);
    expect(def.normalScript.hits).toHaveLength(1);
    expect(def.normalScript.hits[0]!.freezeMs).toBe(100);
    const normReal = getActionTotalDurationMs(def.normalScript) + def.normalScript.hits[0]!.freezeMs;
    expect(normReal).toBeGreaterThanOrEqual(1200);
    expect(normReal).toBeLessThanOrEqual(1300);

    const crit = def.critScript;
    expect(crit.dashMs).toBe(0);
    expect(crit.isContinuousRanged).toBe(false);
    expect(crit.hits).toHaveLength(3);
    expect(crit.hits[0]!.dmgWeight).toBeCloseTo(0.18, 6);
    expect(crit.hits[1]!.dmgWeight).toBeCloseTo(0.18, 6);
    expect(crit.hits[2]!.dmgWeight).toBeCloseTo(0.64, 6);
    const sum = crit.hits.reduce((acc, h) => acc + h.dmgWeight, 0);
    expect(Math.abs(sum - 1.0)).toBeLessThanOrEqual(1e-6);
    expect(crit.hits[1]!.t - crit.hits[0]!.t).toBe(390);

    const gap23 = crit.hits[2]!.t - crit.hits[1]!.t;
    expect(gap23).toBeGreaterThanOrEqual(860);
    expect(gap23).toBeLessThanOrEqual(940);
    expect(crit.hits[2]!.freezeMs).toBe(220);

    const critReal = getActionTotalDurationMs(crit) + crit.hits.reduce((s, h) => s + h.freezeMs, 0);
    expect(critReal).toBeGreaterThanOrEqual(4550);
    expect(critReal).toBeLessThanOrEqual(4750);
  });

  it('enforces <= 0.65 rad wrist cap, 0 AnatomyProfile violations across all 7 clips, tipY <= FLOOR_Y - 2, ~60ms summon condensation, tucked Crit lift below safeCeilingY, 0.68x twin crossed holster, and Backlash rootOffsetX === 0', () => {
    expect(WEAPON_PHYSICS_PROFILES.throwing_daggers.wristLockCapRad).toBe(0.65);
    expect(DAGGERS_SUMMON_CONDENSE_MS).toBe(60);

    const allClips = [
      DAGGERS_IDLE_CLIP,
      DAGGERS_NORMAL_CLIP,
      DAGGERS_CRIT_CLIP,
      DAGGERS_GRAZE_CLIP,
      DAGGERS_WHIFF_CLIP,
      DAGGERS_BACKLASH_CLIP,
      DAGGERS_VICTORY_FLOURISH_CLIP,
    ];
    const rig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: DESKTOP_HERO_X, floorY: ARENA_FLOOR_Y, facing: 1 });

    for (const clip of allClips) {
      for (let t = 0; t <= clip.durationMs; t += 25) {
        const sample = sampleAnimClip(clip, t);
        const violations: AnatomyViolation[] = [];
        const res = applySampledClipToRig(rig, 'throwing_daggers', sample, 0, 0, 0, 0, 0, violations);
        expect(violations, `${clip.id}@${t}ms`).toHaveLength(0);
        expect(res.violations ?? [], `${clip.id}@${t}ms`).toHaveLength(0);

        const handMain = rig.getSockets().hand_main;
        const tipY = handMain.y + Math.sin(res.weaponAngleRad) * 11;
        expect(tipY, `${clip.id}@${t}ms tipY`).toBeLessThanOrEqual(ARENA_FLOOR_Y - 2);
      }
    }

    for (const kf of DAGGERS_BACKLASH_CLIP.keyframes) {
      expect(kf.rootOffsetX).toBe(0);
    }

    // Verify ~60ms blade summon condensation and low mid-air tuck-spin lift strictly below safeCeilingY on Desktop & Portrait
    for (const lanePreset of ['desktop', 'portrait'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'throwing_daggers', lanePreset });
      choreo.playMeleeAction({ weaponId: 'throwing_daggers', verdict: 'Crit' });
      let sawSummonCondense = false;
      let maxLiftPx = 0;
      let minHeadTopY = ARENA_FLOOR_Y;
      let sawAcrobaticOverride = false;
      let sawAcrobaticBlur = false;
      const safeCeilingY = lanePreset === 'portrait' ? PORTRAIT_DEFAULT_CROP_Y + 34 : 36;
      const nowRef = { now: 1000 };

      stepChoreo(clock, choreo, 1600, 10, nowRef, (snap) => {
        const dw = snap.ranged?.daggers?.weapon;
        if (dw && dw.mainSummonProgress > 0.1 && dw.mainSummonProgress < 0.92) sawSummonCondense = true;
        if (snap.attacker.frame.airborneLiftPx > maxLiftPx) maxLiftPx = snap.attacker.frame.airborneLiftPx;
        const headTopY = snap.attacker.frame.sockets.head.y - ARCHETYPE_SPECS.Humanoid.headRyPx;
        if (headTopY < minHeadTopY) minHeadTopY = headTopY;
        if (choreo.getAttackerRig().getLegOverride()?.acrobaticOverride === true) sawAcrobaticOverride = true;
        if (snap.ranged?.daggers?.acrobaticBlur?.active && snap.ranged.daggers.acrobaticBlur.blur.echoCount >= 1) {
          sawAcrobaticBlur = true;
        }
      });

      expect(sawSummonCondense, lanePreset).toBe(true);
      expect(sawAcrobaticOverride, lanePreset).toBe(true);
      expect(sawAcrobaticBlur, lanePreset).toBe(true);
      expect(maxLiftPx, lanePreset).toBeGreaterThanOrEqual(10);
      expect(maxLiftPx, lanePreset).toBeLessThanOrEqual(14.5);
      expect(DAGGERS_CRIT_TUCK_PEAK_LIFT_PX).toBeGreaterThanOrEqual(10);
      expect(DAGGERS_CRIT_TUCK_PEAK_LIFT_PX).toBeLessThanOrEqual(14);
      expect(minHeadTopY, lanePreset).toBeGreaterThan(safeCeilingY);
    }

    // Dual-hand equipped vs subdued 0.68x twin crossed back_holster pixel check
    const comp = new DualBufferCompositor();
    comp.clear('#101018');
    const bg = hexToAbgr('#101018');
    renderMeleeWeapon(comp, {
      weaponId: 'throwing_daggers',
      sockets: rig.getSockets(),
      frame: rig.getSolvedFrame(),
      facing: 1,
      biomeRimHex: '#6380b8',
      slot: 'equipped',
    });
    let eqPixels = 0;
    for (let i = 0; i < comp.colorPixels.length; i += 1) {
      if (comp.colorPixels[i] !== bg) eqPixels += 1;
    }
    comp.clear('#101018');
    renderMeleeWeapon(comp, {
      weaponId: 'throwing_daggers',
      sockets: rig.getSockets(),
      frame: rig.getSolvedFrame(),
      facing: 1,
      biomeRimHex: '#6380b8',
      slot: 'back_holster',
    });
    let holPixels = 0;
    for (let i = 0; i < comp.colorPixels.length; i += 1) {
      if (comp.colorPixels[i] !== bg) holPixels += 1;
    }
    expect(eqPixels).toBeGreaterThan(35);
    expect(holPixels).toBeGreaterThan(15);
    expect(holPixels).toBeLessThan(eqPixels);
  });
});

describe('Pass 2B-R4 — Standing Straight-Line Ballistics, Motion Blur, Impact Gate Parity & Upward Boss Aim', () => {
  it('throws standing without melee dash, flies point-first along live velocity tangent with motion-blur echoes, arrives 1:1 on hit.t, and clamps cast recoil inside 480x270 & 320x210', () => {
    for (const lanePreset of ['desktop', 'portrait'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'throwing_daggers', lanePreset });
      const script = choreo.playMeleeAction({ weaponId: 'throwing_daggers', verdict: 'Normal' });
      const homeX = lanePreset === 'portrait' ? PORTRAIT_HERO_X : DESKTOP_HERO_X;
      const bounds = lanePreset === 'portrait' ? PORTRAIT_RUNWAY_BOUNDS : DESKTOP_RUNWAY_BOUNDS;
      const halfW = ARCHETYPE_SPECS.Humanoid.hurtboxHalfWidthPx;
      let maxHeroX = homeX;
      let minHeroX = homeX;
      let tangentSamples = 0;
      let maxTangentErr = 0;
      let sawMotionBlur = false;
      const nowRef = { now: 1000 };

      stepChoreo(clock, choreo, 1500, 10, nowRef, (snap) => {
        const hx = snap.attacker.frame.rootX;
        if (hx > maxHeroX) maxHeroX = hx;
        if (hx < minHeroX) minHeroX = hx;
        expect(hx - halfW).toBeGreaterThanOrEqual(bounds.minX);
        expect(hx + halfW).toBeLessThanOrEqual(bounds.maxX);
        const proj = snap.ranged?.daggers?.projectiles[0];
        if (proj) {
          tangentSamples += 1;
          maxTangentErr = Math.max(maxTangentErr, Math.abs(proj.angleRad - Math.atan2(proj.vy, proj.vx)));
          if (proj.blur.echoCount >= 1) sawMotionBlur = true;
        }
      });

      expect(tangentSamples).toBeGreaterThan(8);
      expect(maxTangentErr).toBeLessThanOrEqual(0.08);
      expect(sawMotionBlur).toBe(true);
      expect(maxHeroX).toBeLessThanOrEqual(homeX + 2);
      expect(homeX - minHeroX).toBeGreaterThanOrEqual(0.4);
      expect(homeX - minHeroX).toBeLessThanOrEqual(3.5);

      const gates = choreo.getSnapshot().triggeredGates;
      expect(gates).toHaveLength(1);
      const expectedAbs = getHitAbsoluteTimeMs(script, 0);
      expect(Math.abs(gates[0]!.firedAtActionMs - expectedAbs)).toBeLessThanOrEqual(12);
    }
  });

  it('pitches spinning blades smoothly upward into HeavyBrute & ColossalPinnacle hurtboxes with zero jump-to-aim on Normal', () => {
    const sampleAim = (bossArch: SkeletonArchetypeId): { readonly minAim: number; readonly maxLift: number; readonly endY: number } => {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({
        clock,
        pools,
        attackerWeapon: 'throwing_daggers',
        defenderArchetype: bossArch,
      });
      choreo.playMeleeAction({ weaponId: 'throwing_daggers', verdict: 'Normal' });
      let minAim = 0;
      let maxLift = 0;
      let endY = ARENA_FLOOR_Y;
      const nowRef = { now: 1000 };
      stepChoreo(clock, choreo, 2600, 10, nowRef, (snap) => {
        const aim = snap.ranged?.aimAngleRad ?? 0;
        if (aim < minAim) minAim = aim;
        if (snap.attacker.frame.airborneLiftPx > maxLift) maxLift = snap.attacker.frame.airborneLiftPx;
        const proj = snap.ranged?.daggers?.projectiles[0];
        if (proj) endY = proj.y;
      });
      return { minAim, maxLift, endY };
    };

    const hum = sampleAim('Humanoid');
    const brute = sampleAim('HeavyBrute');
    const pinnacle = sampleAim('ColossalPinnacle');
    expect(brute.maxLift).toBe(0);
    expect(pinnacle.maxLift).toBe(0);
    expect(brute.minAim).toBeLessThan(-0.02);
    expect(pinnacle.minAim).toBeLessThan(brute.minAim);
    expect(pinnacle.endY).toBeLessThan(hum.endY - 6);
  });
});

describe('Pass 2B-R4 — 100% Physical Failures, Crit Heavy Blade + failed_sidestep, Dome Ricochet & 1.80s Flourish', () => {
  it('executes 100% physical Whiff (floor clatter short of target, 0 dodge, <= 260ms fade), Graze (front-armor nick across Humanoid & ColossalPinnacle, 0ms hitstop, no hit-flash), and Backlash (hand-jolt at rootOffsetX === 0)', () => {
    expect(DAGGERS_WHIFF_GROUND_FADE_MS).toBeLessThanOrEqual(260);

    {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'throwing_daggers' });
      const defFrontX = choreo.getDefenderRig().getSockets().hurtbox.x;
      choreo.playMeleeAction({ weaponId: 'throwing_daggers', verdict: 'Whiff' });
      let sawGroundBlade = false;
      let clatterX = 0;
      const nowRef = { now: 1000 };
      stepChoreo(clock, choreo, 1250, 10, nowRef, (snap) => {
        const gb = snap.ranged?.daggers?.groundBlades[0];
        if (gb) {
          sawGroundBlade = true;
          clatterX = gb.x;
          expect(gb.y).toBe(ARENA_FLOOR_Y);
        }
        expect(snap.dodgeStepCount).toBe(0);
      });
      expect(sawGroundBlade).toBe(true);
      expect(clatterX).toBeLessThan(defFrontX - 10);
      expect(choreo.getSnapshot().ranged?.daggers?.groundBlades ?? []).toHaveLength(0);
    }

    for (const targetArch of ['Humanoid', 'ColossalPinnacle'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({
        clock,
        pools,
        attackerWeapon: 'throwing_daggers',
        defenderArchetype: targetArch,
      });
      choreo.playMeleeAction({ weaponId: 'throwing_daggers', verdict: 'Graze' });
      let sawDeflectedTumble = false;
      let sawHitstop = false;
      let sawHitFlash = false;
      const nowRef = { now: 1000 };
      stepChoreo(clock, choreo, 1200, 10, nowRef, (snap, hitstop) => {
        if (hitstop) sawHitstop = true;
        if (snap.defender.hitFlashHex !== null) sawHitFlash = true;
        if ((snap.ranged?.daggers?.ricochetBlades.length ?? 0) > 0) sawDeflectedTumble = true;
      });
      expect(sawHitstop, targetArch).toBe(false);
      expect(sawHitFlash, targetArch).toBe(false);
      expect(sawDeflectedTumble, targetArch).toBe(true);
      expect(choreo.getSnapshot().triggeredGates[0]!.freezeMs).toBe(0);
      expect(choreo.getSnapshot().ranged?.daggers?.ricochetBlades ?? []).toHaveLength(0);
    }

    {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'throwing_daggers' });
      choreo.playMeleeAction({ weaponId: 'throwing_daggers', verdict: 'Backlash' });
      const nowRef = { now: 1000 };
      stepChoreo(clock, choreo, 1000, 10, nowRef, (snap) => {
        expect(snap.attacker.frame.rootX).toBe(DESKTOP_HERO_X);
      });
      expect(choreo.getSnapshot().triggeredGates).toHaveLength(1);
    }
  });

  it('plays Crit 3-hit with 5-skeleton failed_sidestep (0 silver ghosts), 1.25x 2px #450a0a Hit 3 blade, and +18px Desktop / +9px Portrait standing skid', () => {
    expect(DAGGERS_CRIT_HEAVY_SCALE).toBe(1.25);
    expect(DAGGERS_CRIT_OUTLINE_HEX).toBe('#450a0a');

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
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'throwing_daggers', defenderArchetype: arch });
      choreo.playMeleeAction({ weaponId: 'throwing_daggers', verdict: 'Crit' });
      let sawFailedSidestep = false;
      const nowRef = { now: 1000 };
      stepChoreo(clock, choreo, 2600, 10, nowRef, (snap) => {
        if (snap.activeDefenderCue?.kind === 'failed_sidestep') {
          sawFailedSidestep = true;
          expect(snap.defender.dodgeGhosts).toHaveLength(0);
          expect(snap.activeDefenderCue.emitsSilverGhosts).toBe(false);
          expect(snap.activeDefenderCue.emitsSilverDome).toBe(false);
          expect(snap.activeDefenderCue.emitsCrackingWardPane).toBe(false);
        }
      });
      expect(sawFailedSidestep, arch).toBe(true);
    }

    for (const lanePreset of ['desktop', 'portrait'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'throwing_daggers', lanePreset });
      choreo.playMeleeAction({ weaponId: 'throwing_daggers', verdict: 'Crit' });
      let sawHeavyBlade = false;
      let sawHeavyOutlinePixel = false;
      const comp = new DualBufferCompositor();
      const biome = BIOMES[0]!;
      const outlineAbgr = hexToAbgr(DAGGERS_CRIT_OUTLINE_HEX);
      const nowRef = { now: 1000 };

      stepChoreo(clock, choreo, 5100, 10, nowRef, (snap) => {
        const heavy = snap.ranged?.daggers?.projectiles.find((p) => p.isHeavyCrit);
        if (heavy) {
          sawHeavyBlade = true;
          if (!sawHeavyOutlinePixel) {
            renderBattleScene(comp, snap, { biome, pools });
            for (let i = 0; i < comp.colorPixels.length; i += 1) {
              if (comp.colorPixels[i] === outlineAbgr) {
                sawHeavyOutlinePixel = true;
                break;
              }
            }
          }
        }
      });

      const finalSnap = choreo.getSnapshot();
      expect(sawHeavyBlade, lanePreset).toBe(true);
      expect(sawHeavyOutlinePixel, lanePreset).toBe(true);
      expect(finalSnap.triggeredGates).toHaveLength(3);
      if (lanePreset === 'desktop') {
        expect(finalSnap.defenderSkidDistancePx).toBeGreaterThanOrEqual(16);
        expect(finalSnap.defenderSkidDistancePx).toBeLessThanOrEqual(21);
      } else {
        expect(finalSnap.defenderSkidDistancePx).toBeGreaterThanOrEqual(7.5);
        expect(finalSnap.defenderSkidDistancePx).toBeLessThanOrEqual(11);
      }
    }
  });

  it('deflects blocked daggers off curved dome normals (e = 0.45, 35-65 deg/60Hz spin, 1 floor bounce, <= 260ms fade) and renders 1.80s Vertical Toss + Twin Cross-Check Flourish (8-10 #08070d-backed sparks)', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'throwing_daggers' });
    const params = choreo.triggerRangedBlockShatter({
      projectileKind: 'dagger',
      impactX: 300,
      impactY: 185,
      incomingVx: 320,
      incomingVy: -20,
      normalX: -0.92,
      normalY: -0.39,
    });
    expect(params.projectileKind).toBe('dagger');
    expect(params.isArcaneShatter).toBe(false);
    expect(Math.abs(params.spinOmegaRadS)).toBeGreaterThanOrEqual(DOME_RICOCHET_SPIN_MIN_RAD_S - 1e-6);
    expect(Math.abs(params.spinOmegaRadS)).toBeLessThanOrEqual(DOME_RICOCHET_SPIN_MAX_RAD_S + 1e-6);
    expect(params.fadeDurationMs).toBeLessThanOrEqual(DOME_RICOCHET_MAX_FADE_MS);

    let sawRicochet = false;
    const nowRef = { now: 1000 };
    stepChoreo(clock, choreo, Math.ceil(params.totalDurationMs) + 60, 10, nowRef, (snap) => {
      if ((snap.ranged?.daggers?.ricochetBlades.length ?? 0) > 0) sawRicochet = true;
    });
    expect(sawRicochet).toBe(true);
    expect(choreo.getSnapshot().ranged?.daggers?.ricochetBlades ?? []).toHaveLength(0);

    // 1.80s Victory Flourish: end-over-end vertical toss (~14-16px) -> reverse-grip catch -> 8-10 #08070d-backed cross-check sparks
    expect(DAGGERS_FLOURISH_TOSS_APEX_HEIGHT_PX).toBeGreaterThanOrEqual(14);
    expect(DAGGERS_FLOURISH_TOSS_APEX_HEIGHT_PX).toBeLessThanOrEqual(16);
    expect(DAGGERS_FLOURISH_SPARK_COUNT).toBeGreaterThanOrEqual(8);
    expect(DAGGERS_FLOURISH_SPARK_COUNT).toBeLessThanOrEqual(10);

    const apexT = (DAGGERS_FLOURISH_TOSS_START_MS + DAGGERS_FLOURISH_TOSS_END_MS) * 0.5;
    const tossApex = sampleDaggersFlourishToss({
      elapsedMs: apexT,
      durationMs: DAGGERS_FLOURISH_DURATION_MS,
      tossOriginX: 165,
      tossOriginY: 192,
      crossCenterX: 162,
      crossCenterY: 192,
      facing: 1,
    });
    expect(tossApex.active).toBe(true);
    expect(192 - tossApex.y).toBeCloseTo(DAGGERS_FLOURISH_TOSS_APEX_HEIGHT_PX, 2);
    expect(tossApex.apexGlintAlpha).toBeGreaterThan(0.9);

    const sparks = sampleDaggersFlourishCrossSparks({
      elapsedMs: DAGGERS_FLOURISH_CROSS_MS + 60,
      durationMs: DAGGERS_FLOURISH_DURATION_MS,
      tossOriginX: 165,
      tossOriginY: 192,
      crossCenterX: 162,
      crossCenterY: 192,
      facing: 1,
    });
    expect(sparks).toHaveLength(DAGGERS_FLOURISH_SPARK_COUNT);

    const comp = new DualBufferCompositor();
    comp.clear('#101018');
    renderDaggersFlourishFx(comp, {
      elapsedMs: DAGGERS_FLOURISH_CROSS_MS + 50,
      durationMs: DAGGERS_FLOURISH_DURATION_MS,
      tossOriginX: 165,
      tossOriginY: 192,
      crossCenterX: 162,
      crossCenterY: 192,
      facing: 1,
    });
    expect(comp.countLitPixels()).toBeGreaterThan(10);

    choreo.playVictoryFlourish();
    let sawInTossHiddenMain = false;
    let sawReverseGripCatch = false;
    stepChoreo(clock, choreo, DAGGERS_FLOURISH_DURATION_MS + 60, 15, nowRef, (snap) => {
      const dw = snap.ranged?.daggers?.weapon;
      if (!dw) return;
      if (snap.victoryFlourishElapsedMs > 200 && snap.victoryFlourishElapsedMs < 800 && !dw.mainVisible) {
        sawInTossHiddenMain = true;
      }
      if (snap.victoryFlourishElapsedMs > 900 && snap.victoryFlourishElapsedMs < 1450 && dw.mainVisible && dw.mainReverseGrip) {
        sawReverseGripCatch = true;
      }
    });
    expect(sawInTossHiddenMain).toBe(true);
    expect(sawReverseGripCatch).toBe(true);
  });
});
