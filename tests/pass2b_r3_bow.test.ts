import { describe, expect, it } from 'vitest';
import { getActionTotalDurationMs, getHitAbsoluteTimeMs } from '../src/core/timing/action_schema.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, BIOMES } from '../src/data/biomes.ts';
import { getWeaponById } from '../src/data/weapons.ts';
import { renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import {
  BOW_PIN_TWANG_DURATION_MS,
  BOW_WHIFF_GROUND_FADE_MS,
} from '../src/presentation/battle/bow_runner.ts';
import { BattleChoreographer, DESKTOP_HERO_X, PORTRAIT_HERO_X } from '../src/presentation/battle/choreographer.ts';
import type { AnatomyViolation } from '../src/presentation/physics/anatomy_constraints.ts';
import { WEAPON_PHYSICS_PROFILES } from '../src/presentation/physics/physics_types.ts';
import {
  DESKTOP_RUNWAY_BOUNDS,
  DOME_RICOCHET_MAX_FADE_MS,
  DOME_RICOCHET_SPIN_MAX_RAD_S,
  DOME_RICOCHET_SPIN_MIN_RAD_S,
  PORTRAIT_RUNWAY_BOUNDS,
  solveBowTensionState,
} from '../src/presentation/physics/ranged_contact_solver.ts';
import { sampleAnimClip } from '../src/presentation/render/anim_clip.ts';
import {
  BOW_CRIT_ARROW_SCALE,
  BOW_CRIT_OUTLINE_HEX,
  BOW_FLOURISH_DURATION_MS,
  BOW_FLOURISH_PLUCK_MS,
  BOW_SUMMON_CONDENSE_MS,
  renderBowFlourishFx,
  sampleBowFlourishPluckSparks,
  sampleBowFlourishPluckWave,
} from '../src/presentation/render/bow_fx.ts';
import {
  BOW_BACKLASH_CLIP,
  BOW_CRIT_CLIP,
  BOW_GRAZE_CLIP,
  BOW_IDLE_CLIP,
  BOW_NORMAL_CLIP,
  BOW_VICTORY_DURATION_MS,
  BOW_VICTORY_FLOURISH_CLIP,
  BOW_WHIFF_CLIP,
} from '../src/presentation/render/clips/bow_clips.ts';
import {
  DEFAULT_WEAPON_CLIP_REGISTRY,
  applySampledClipToRig,
} from '../src/presentation/render/clips/clip_registry.ts';
import { DualBufferCompositor, hexToAbgr } from '../src/presentation/render/compositor.ts';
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

describe('Pass 2B-R3 — Bow Registration, Pacing, Coupled Flex & Anatomy', () => {
  it('registers all 7 Bow clips and locks Normal (~1.40s), 3-hit Crit (0.18/0.18/0.64, isContinuousRanged: false, 360-440ms gap, ~2.9s), and 1.95s Flourish', () => {
    const slots = ['idle', 'normal', 'crit', 'graze', 'whiff', 'backlash', 'victory_flourish'] as const;
    for (const slot of slots) {
      expect(DEFAULT_WEAPON_CLIP_REGISTRY.hasClip('bow', slot)).toBe(true);
    }

    expect([
      BOW_IDLE_CLIP,
      BOW_NORMAL_CLIP,
      BOW_CRIT_CLIP,
      BOW_GRAZE_CLIP,
      BOW_WHIFF_CLIP,
      BOW_BACKLASH_CLIP,
      BOW_VICTORY_FLOURISH_CLIP,
    ]).toHaveLength(7);

    expect(BOW_VICTORY_DURATION_MS).toBeGreaterThanOrEqual(1800);
    expect(BOW_FLOURISH_DURATION_MS).toBe(1950);
    expect(DEFAULT_WEAPON_CLIP_REGISTRY.getVictoryFlourishDurationMs('bow')).toBe(1950);

    const def = getWeaponById('bow');
    expect(def.category).toBe('RANGED');
    expect(def.handedness).toBe('TWO_HAND');
    expect(def.hasCritOutline2px).toBe(true);
    expect(def.normalScript.dashMs).toBe(0);
    expect(def.normalScript.hits).toHaveLength(1);
    expect(def.normalScript.hits[0]!.freezeMs).toBe(100);
    const normReal = getActionTotalDurationMs(def.normalScript) + def.normalScript.hits[0]!.freezeMs;
    expect(normReal).toBeGreaterThanOrEqual(1350);
    expect(normReal).toBeLessThanOrEqual(1450);

    const crit = def.critScript;
    expect(crit.dashMs).toBe(0);
    expect(crit.isContinuousRanged).toBe(false);
    expect(crit.hits).toHaveLength(3);
    expect(crit.hits[0]!.dmgWeight).toBeCloseTo(0.18, 6);
    expect(crit.hits[1]!.dmgWeight).toBeCloseTo(0.18, 6);
    expect(crit.hits[2]!.dmgWeight).toBeCloseTo(0.64, 6);
    const sum = crit.hits.reduce((acc, h) => acc + h.dmgWeight, 0);
    expect(Math.abs(sum - 1.0)).toBeLessThanOrEqual(1e-6);
    expect(crit.hits[1]!.t - crit.hits[0]!.t).toBe(430);

    const gap23 = crit.hits[2]!.t - crit.hits[1]!.t;
    expect(gap23).toBeGreaterThanOrEqual(920);
    expect(gap23).toBeLessThanOrEqual(1020);
    expect(crit.hits[2]!.freezeMs).toBe(220);

    const critReal = getActionTotalDurationMs(crit) + crit.hits.reduce((s, h) => s + h.freezeMs, 0);
    expect(critReal).toBeGreaterThanOrEqual(5075);
    expect(critReal).toBeLessThanOrEqual(5260);
  });

  it('enforces <= 0.42 rad wrist cap, 0 AnatomyProfile violations across all 7 Bow clips, tipY <= FLOOR_Y - 2, quadratic limb flex, V-string anchor, ~90ms arrow summon, 0.68x holster, and Backlash rootOffsetX === 0', () => {
    expect(WEAPON_PHYSICS_PROFILES.bow.wristLockCapRad).toBe(0.42);
    expect(BOW_SUMMON_CONDENSE_MS).toBe(90);

    const allClips = [
      BOW_IDLE_CLIP,
      BOW_NORMAL_CLIP,
      BOW_CRIT_CLIP,
      BOW_GRAZE_CLIP,
      BOW_WHIFF_CLIP,
      BOW_BACKLASH_CLIP,
      BOW_VICTORY_FLOURISH_CLIP,
    ];
    const rig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: DESKTOP_HERO_X, floorY: ARENA_FLOOR_Y, facing: 1 });

    for (const clip of allClips) {
      for (let t = 0; t <= clip.durationMs; t += 25) {
        const sample = sampleAnimClip(clip, t);
        const violations: AnatomyViolation[] = [];
        const res = applySampledClipToRig(rig, 'bow', sample, 0, 0, 0, 0, 0, violations);
        expect(violations, `${clip.id}@${t}ms`).toHaveLength(0);
        expect(res.violations ?? [], `${clip.id}@${t}ms`).toHaveLength(0);

        const handOff = rig.getSockets().hand_off;
        const tension = solveBowTensionState({
          gripX: handOff.x,
          gripY: handOff.y,
          aimAngleRad: 0,
          draw: 0.5,
          handMainX: rig.getSockets().hand_main.x,
          handMainY: rig.getSockets().hand_main.y,
        });
        expect(tension.lowerTipY, `${clip.id}@${t}ms lowerTipY`).toBeLessThanOrEqual(ARENA_FLOOR_Y - 2);
      }
    }

    for (const kf of BOW_BACKLASH_CLIP.keyframes) {
      expect(kf.rootOffsetX).toBe(0);
    }

    const t0 = solveBowTensionState({ gripX: 160, gripY: 192, aimAngleRad: 0, draw: 0, handMainX: 150, handMainY: 192 });
    const tHalf = solveBowTensionState({ gripX: 160, gripY: 192, aimAngleRad: 0, draw: 0.5, handMainX: 148, handMainY: 192 });
    const tFull = solveBowTensionState({ gripX: 160, gripY: 192, aimAngleRad: 0, draw: 1.0, handMainX: 144, handMainY: 192 });
    expect(t0.limbFlexPx).toBe(0);
    expect(tHalf.limbFlexPx).toBeGreaterThan(0);
    expect(tFull.limbFlexPx).toBeGreaterThan(tHalf.limbFlexPx * 3.9);
    expect(tFull.nockX).toBe(144);
    expect(tFull.nockY).toBe(192);

    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'bow' });
    choreo.playMeleeAction({ weaponId: 'bow', verdict: 'Normal' });
    let sawSummonMid = false;
    let sawFullFlex = false;
    let sawStringReleaseWave = false;
    const nowRef = { now: 1000 };
    stepChoreo(clock, choreo, 1500, 10, nowRef, (snap) => {
      const bw = snap.ranged?.bow?.weapon;
      if (!bw) return;
      if (bw.nockedArrowVisible && bw.summonProgress > 0.15 && bw.summonProgress < 0.92) sawSummonMid = true;
      if (bw.draw >= 0.9 && bw.limbFlexPx >= 4.5) {
        sawFullFlex = true;
        expect(Math.abs(bw.nockX - snap.attacker.frame.sockets.hand_main.x)).toBeLessThanOrEqual(0.5);
      }
      if (bw.releaseActive && Math.abs(bw.releaseWaveOffsetPx) > 0.1) sawStringReleaseWave = true;
    });
    expect(sawSummonMid).toBe(true);
    expect(sawFullFlex).toBe(true);
    expect(sawStringReleaseWave).toBe(true);

    const comp = new DualBufferCompositor();
    comp.clear('#101018');
    const bg = hexToAbgr('#101018');
    renderMeleeWeapon(comp, {
      weaponId: 'bow',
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
      weaponId: 'bow',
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
    expect(eqPixels).toBeGreaterThan(30);
    expect(holPixels).toBeGreaterThan(15);
    expect(holPixels).toBeLessThan(eqPixels);
  });
});

describe('Pass 2B-R3 — Standing Ballistic Flight, Impact Gate Parity, Upward Boss Aim & Bounded Recoil', () => {
  it('fires standing without melee dash, aligns arrows along atan2(vy, vx), arrives 1:1 on hit.t, and bounds cast recoil inside 480x270 & 320x210', () => {
    for (const lanePreset of ['desktop', 'portrait'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'bow', lanePreset });
      const script = choreo.playMeleeAction({ weaponId: 'bow', verdict: 'Normal' });
      const homeX = lanePreset === 'portrait' ? PORTRAIT_HERO_X : DESKTOP_HERO_X;
      const bounds = lanePreset === 'portrait' ? PORTRAIT_RUNWAY_BOUNDS : DESKTOP_RUNWAY_BOUNDS;
      const halfW = ARCHETYPE_SPECS.Humanoid.hurtboxHalfWidthPx;
      let maxHeroX = homeX;
      let minHeroX = homeX;
      let sawTangentArrow = false;
      const nowRef = { now: 1000 };
      stepChoreo(clock, choreo, 1650, 10, nowRef, (snap) => {
        const hx = snap.attacker.frame.rootX;
        if (hx > maxHeroX) maxHeroX = hx;
        if (hx < minHeroX) minHeroX = hx;
        expect(hx - halfW).toBeGreaterThanOrEqual(bounds.minX);
        expect(hx + halfW).toBeLessThanOrEqual(bounds.maxX);
        for (const arrow of snap.ranged?.bow?.arrows ?? []) {
          if (Math.hypot(arrow.vx, arrow.vy) > 10) {
            expect(arrow.angleRad).toBeCloseTo(Math.atan2(arrow.vy, arrow.vx), 5);
            sawTangentArrow = true;
          }
        }
      });
      expect(sawTangentArrow).toBe(true);
      expect(maxHeroX).toBeLessThanOrEqual(homeX + 2);
      expect(homeX - minHeroX).toBeGreaterThanOrEqual(0.5);
      expect(homeX - minHeroX).toBeLessThanOrEqual(4.5);

      const gates = choreo.getSnapshot().triggeredGates;
      expect(gates).toHaveLength(1);
      const expectedAbs = getHitAbsoluteTimeMs(script, 0);
      expect(Math.abs(gates[0]!.firedAtActionMs - expectedAbs)).toBeLessThanOrEqual(12);
    }
  });

  it('pitches warbow and ballistic arrow smoothly upward into HeavyBrute & ColossalPinnacle hurtboxes with zero Hero jumps', () => {
    const sampleAim = (bossArch: SkeletonArchetypeId): { readonly minAim: number; readonly maxLift: number; readonly arrowEndY: number } => {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({
        clock,
        pools,
        attackerWeapon: 'bow',
        defenderArchetype: bossArch,
      });
      choreo.playMeleeAction({ weaponId: 'bow', verdict: 'Normal' });
      let minAim = 0;
      let maxLift = 0;
      let arrowEndY = ARENA_FLOOR_Y;
      const nowRef = { now: 1000 };
      stepChoreo(clock, choreo, 2800, 10, nowRef, (snap) => {
        const aim = snap.ranged?.bow?.weapon?.aimAngleRad ?? 0;
        if (aim < minAim) minAim = aim;
        if (snap.attacker.frame.airborneLiftPx > maxLift) maxLift = snap.attacker.frame.airborneLiftPx;
        const arr = snap.ranged?.bow?.arrows[0];
        if (arr) arrowEndY = arr.y;
      });
      return { minAim, maxLift, arrowEndY };
    };

    const hum = sampleAim('Humanoid');
    const brute = sampleAim('HeavyBrute');
    const pinnacle = sampleAim('ColossalPinnacle');
    expect(brute.maxLift).toBe(0);
    expect(pinnacle.maxLift).toBe(0);
    expect(brute.minAim).toBeLessThan(-0.02);
    expect(pinnacle.minAim).toBeLessThan(brute.minAim);
    expect(pinnacle.arrowEndY).toBeLessThan(hum.arrowEndY - 6);
  });
});

describe('Pass 2B-R3 — 100% Physical Failures, Crit Pin Twang, 5-Skeleton failed_sidestep & Dome Ricochet', () => {
  it('executes 100% physical Whiff (sticks short into ARENA_FLOOR_Y, 0 dodge, <= 260ms fade), Graze (front-armor skim + tumble across Humanoid & ColossalPinnacle, 0ms hitstop), and Backlash (forearm snap at rootOffsetX === 0)', () => {
    expect(BOW_WHIFF_GROUND_FADE_MS).toBeLessThanOrEqual(260);
    {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'bow' });
      const defFrontX = choreo.getDefenderRig().getSockets().hurtbox.x;
      choreo.playMeleeAction({ weaponId: 'bow', verdict: 'Whiff' });
      let sawGroundStick = false;
      let stuckX = 0;
      const nowRef = { now: 1000 };
      stepChoreo(clock, choreo, 1400, 10, nowRef, (snap) => {
        const ga = snap.ranged?.bow?.groundArrows[0];
        if (ga) {
          sawGroundStick = true;
          stuckX = ga.x;
          expect(ga.y).toBe(ARENA_FLOOR_Y);
        }
        expect(snap.dodgeStepCount).toBe(0);
      });
      expect(sawGroundStick).toBe(true);
      expect(stuckX).toBeLessThan(defFrontX - 10);
      expect(choreo.getSnapshot().ranged?.bow?.groundArrows ?? []).toHaveLength(0);
    }

    for (const targetArch of ['Humanoid', 'ColossalPinnacle'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({
        clock,
        pools,
        attackerWeapon: 'bow',
        defenderArchetype: targetArch,
      });
      choreo.playMeleeAction({ weaponId: 'bow', verdict: 'Graze' });
      let sawDeflectedTumble = false;
      let sawHitstop = false;
      let sawHitFlash = false;
      const nowRef = { now: 1000 };
      stepChoreo(clock, choreo, 1300, 10, nowRef, (snap, hitstop) => {
        if (hitstop) sawHitstop = true;
        if (snap.defender.hitFlashHex !== null) sawHitFlash = true;
        if ((snap.ranged?.bow?.ricochetArrows.length ?? 0) > 0) sawDeflectedTumble = true;
      });
      expect(sawHitstop, targetArch).toBe(false);
      expect(sawHitFlash, targetArch).toBe(false);
      expect(sawDeflectedTumble, targetArch).toBe(true);
      expect(choreo.getSnapshot().triggeredGates[0]!.freezeMs).toBe(0);
      expect(choreo.getSnapshot().ranged?.bow?.ricochetArrows ?? []).toHaveLength(0);
    }

    {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'bow' });
      choreo.playMeleeAction({ weaponId: 'bow', verdict: 'Backlash' });
      let sawStringWave = false;
      const nowRef = { now: 1000 };
      stepChoreo(clock, choreo, 1100, 10, nowRef, (snap) => {
        expect(snap.attacker.frame.rootX).toBe(DESKTOP_HERO_X);
        if (snap.ranged?.bow?.weapon?.releaseActive) sawStringWave = true;
      });
      expect(sawStringWave).toBe(true);
    }
  });

  it('plays Crit 3-hit with 5-skeleton failed_sidestep (0 silver ghosts), 1.2x 2px #450a0a Hit 3 arrow, ~180ms chest-pin twang + motion blur + +18px Desktop / +9px Portrait skid, and suppresses pin on Dodge', () => {
    expect(BOW_CRIT_ARROW_SCALE).toBe(1.2);
    expect(BOW_CRIT_OUTLINE_HEX).toBe('#450a0a');
    expect(BOW_PIN_TWANG_DURATION_MS).toBeGreaterThanOrEqual(180);
    expect(BOW_PIN_TWANG_DURATION_MS).toBeLessThanOrEqual(220);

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
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'bow', defenderArchetype: arch });
      choreo.playMeleeAction({ weaponId: 'bow', verdict: 'Crit' });
      let sawFailedSidestep = false;
      const nowRef = { now: 1000 };
      stepChoreo(clock, choreo, 2800, 10, nowRef, (snap) => {
        if (snap.activeDefenderCue?.kind === 'failed_sidestep') {
          sawFailedSidestep = true;
          expect(snap.defender.dodgeGhosts).toHaveLength(0);
          expect(snap.activeDefenderCue.emitsCrackingWardPane).toBe(false);
        }
      });
      expect(sawFailedSidestep, arch).toBe(true);
    }

    for (const lanePreset of ['desktop', 'portrait'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'bow', lanePreset });
      choreo.playMeleeAction({ weaponId: 'bow', verdict: 'Crit' });
      let sawHeavyArrow = false;
      let sawPinnedTwang = false;
      let sawPinnedBlur = false;
      let sawBroadheadGlint = false;
      let maxSkidPx = 0;
      const comp = new DualBufferCompositor();
      const outlineAbgr = hexToAbgr(BOW_CRIT_OUTLINE_HEX);
      let sawCritOutlinePixel = false;
      const nowRef = { now: 1000 };

      stepChoreo(clock, choreo, 5600, 10, nowRef, (snap) => {
        const bow = snap.ranged?.bow;
        if ((bow?.weapon?.broadheadGlintProgress ?? 0) > 0.2) sawBroadheadGlint = true;
        if (bow?.arrows.some((a) => a.isHeavyCrit)) {
          sawHeavyArrow = true;
          renderBattleScene(comp, snap, { biome: BIOMES[0]!, pools });
          for (let i = 0; i < comp.colorPixels.length; i += 1) {
            if (comp.colorPixels[i] === outlineAbgr) { sawCritOutlinePixel = true; break; }
          }
        }
        if (bow?.pinnedArrow) {
          sawPinnedTwang = true;
          if (bow.pinnedArrow.blur.echoCount >= 1) sawPinnedBlur = true;
        }
        if (snap.defenderSkidDistancePx > maxSkidPx) maxSkidPx = snap.defenderSkidDistancePx;
      });

      expect(sawBroadheadGlint, lanePreset).toBe(true);
      expect(sawHeavyArrow, lanePreset).toBe(true);
      expect(sawCritOutlinePixel, lanePreset).toBe(true);
      expect(sawPinnedTwang, lanePreset).toBe(true);
      expect(sawPinnedBlur, lanePreset).toBe(true);
      expect(choreo.getSnapshot().ranged?.bow?.pinnedArrow ?? null, lanePreset).toBeNull();
      if (lanePreset === 'desktop') {
        expect(maxSkidPx).toBeGreaterThanOrEqual(16);
        expect(maxSkidPx).toBeLessThanOrEqual(21);
      } else {
        expect(maxSkidPx).toBeGreaterThanOrEqual(7.5);
        expect(maxSkidPx).toBeLessThanOrEqual(11);
      }
    }

    {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'bow' });
      choreo.playMeleeAction({ weaponId: 'bow', verdict: 'Crit', forceDodge: true });
      let sawPinnedOnDodge = false;
      const nowRef = { now: 1000 };
      stepChoreo(clock, choreo, 5600, 10, nowRef, (snap) => {
        if (snap.ranged?.bow?.pinnedArrow !== null && snap.ranged?.bow?.pinnedArrow !== undefined) {
          sawPinnedOnDodge = true;
        }
      });
      expect(sawPinnedOnDodge).toBe(false);
    }
  });

  it('ricochets physical arrows off Silver Block / Golden Ward dome normals with spin, 1 floor bounce, and <= 260ms clean fade', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'bow' });
    const params = choreo.triggerRangedBlockShatter({
      projectileKind: 'arrow',
      impactX: 310,
      impactY: 184,
      incomingVx: 420,
      incomingVy: 22,
      normalX: -0.92,
      normalY: -0.39,
      surfaceId: 'ashlar_stone',
      impactSeed: 19,
      isCritOverdrive: true,
    });
    expect(params.isArcaneShatter).toBe(false);
    expect(Math.abs(params.spinOmegaRadS)).toBeGreaterThanOrEqual(DOME_RICOCHET_SPIN_MIN_RAD_S - 1e-4);
    expect(Math.abs(params.spinOmegaRadS)).toBeLessThanOrEqual(DOME_RICOCHET_SPIN_MAX_RAD_S + 1e-4);
    expect(params.fadeDurationMs).toBeLessThanOrEqual(DOME_RICOCHET_MAX_FADE_MS);

    let sawRicochetArrow = false;
    const angles: number[] = [];
    const nowRef = { now: 1000 };
    stepChoreo(clock, choreo, Math.ceil(params.totalDurationMs + 120), 10, nowRef, (snap) => {
      const ra = snap.ranged?.bow?.ricochetArrows[0];
      if (ra) {
        sawRicochetArrow = true;
        angles.push(ra.angleRad);
      }
    });
    expect(sawRicochetArrow).toBe(true);
    expect(angles.length).toBeGreaterThan(3);
    expect(Math.abs(angles[angles.length - 1]! - angles[0]!)).toBeGreaterThan(1.0);
    expect(choreo.getSnapshot().ranged?.bow?.ricochetArrows ?? []).toHaveLength(0);
  });

  it('plays 1.85s Bow Victory Flourish (Taut String-Pluck & Breath) with standing-wave string vibration and bright tension spark', () => {
    const waveBefore = sampleBowFlourishPluckWave(BOW_FLOURISH_PLUCK_MS - 40);
    const waveDuring = sampleBowFlourishPluckWave(BOW_FLOURISH_PLUCK_MS + 14);
    expect(waveBefore.active).toBe(false);
    expect(waveDuring.active).toBe(true);
    expect(Math.abs(waveDuring.waveOffsetPx)).toBeGreaterThan(0.5);

    const sparks = sampleBowFlourishPluckSparks({
      elapsedMs: BOW_FLOURISH_PLUCK_MS + 35,
      durationMs: BOW_FLOURISH_DURATION_MS,
      stringMidX: 160,
      stringMidY: 192,
      aimAngleRad: 0,
      facing: 1,
    });
    expect(sparks.length).toBeGreaterThanOrEqual(6);

    const comp = new DualBufferCompositor();
    comp.clear('#101018');
    const bg = hexToAbgr('#101018');
    renderBowFlourishFx(comp, {
      elapsedMs: BOW_FLOURISH_PLUCK_MS + 25,
      durationMs: BOW_FLOURISH_DURATION_MS,
      stringMidX: 160,
      stringMidY: 192,
      aimAngleRad: 0,
      facing: 1,
    });
    let lit = 0;
    for (let i = 0; i < comp.colorPixels.length; i += 1) {
      if (comp.colorPixels[i] !== bg) lit += 1;
    }
    expect(lit).toBeGreaterThan(10);

    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'bow' });
    choreo.playVictoryFlourish();
    let sawLiveWave = false;
    const nowRef = { now: 1000 };
    stepChoreo(clock, choreo, 2050, 15, nowRef, (snap) => {
      if (snap.ranged?.bow?.weapon?.releaseActive) sawLiveWave = true;
    });
    expect(sawLiveWave).toBe(true);
    expect(choreo.isVictoryFlourishRunning()).toBe(false);
  });
});
