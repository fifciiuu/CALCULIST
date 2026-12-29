import { describe, expect, it } from 'vitest';
import { getActionTotalDurationMs, getHitAbsoluteTimeMs } from '../src/core/timing/action_schema.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, BIOMES } from '../src/data/biomes.ts';
import { getWeaponById } from '../src/data/weapons.ts';
import { renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import { BattleChoreographer, DESKTOP_HERO_X, PORTRAIT_HERO_X } from '../src/presentation/battle/choreographer.ts';
import {
  RANGED_GRAZE_DISTANCE_T,
  RANGED_WHIFF_DISTANCE_T,
  computeRangedAimAngle,
} from '../src/presentation/battle/ranged_runner.ts';
import type { AnatomyViolation } from '../src/presentation/physics/anatomy_constraints.ts';
import { WEAPON_PHYSICS_PROFILES } from '../src/presentation/physics/physics_types.ts';
import { DESKTOP_RUNWAY_BOUNDS, PORTRAIT_RUNWAY_BOUNDS } from '../src/presentation/physics/ranged_contact_solver.ts';
import { sampleAnimClip } from '../src/presentation/render/anim_clip.ts';
import {
  DEFAULT_WEAPON_CLIP_REGISTRY,
  applySampledClipToRig,
} from '../src/presentation/render/clips/clip_registry.ts';
import {
  WAND_BACKLASH_CLIP,
  WAND_CRIT_CLIP,
  WAND_CRIT_SIDESTEP_DURATION_MS,
  WAND_CRIT_VORTEX_END_MS,
  WAND_CRIT_VORTEX_START_MS,
  WAND_GRAZE_CLIP,
  WAND_IDLE_CLIP,
  WAND_NORMAL_CLIP,
  WAND_VICTORY_DURATION_MS,
  WAND_VICTORY_FLOURISH_CLIP,
  WAND_WHIFF_CLIP,
} from '../src/presentation/render/clips/wand_clips.ts';
import { DualBufferCompositor, hexToAbgr } from '../src/presentation/render/compositor.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import {
  WAND_BASE_PALETTE,
  WAND_FLOURISH_EMBER_COUNT,
  WAND_FLOURISH_SMOKE_START_MS,
  WAND_FLOURISH_WHIP_START_MS,
  WAND_GRIP_RAIL_BOUNDS,
  WAND_MUZZLE_LENGTH_PX,
  getWandMuzzleWorld,
  renderWandFlourishFx,
  sampleWandCoolingSmokeCurl,
  sampleWandEmberWhipSparks,
} from '../src/presentation/render/ranged_renderer.ts';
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

describe('Pass 2B-R1 — Wand Registration, Pacing & Law 1 Caster Silhouette', () => {
  it('registers all 7 Wand clips, locks Normal (~1.35s) & 3-hit Crit (0.15/0.15/0.70, isContinuousRanged, ~2.5s) and 1.85s Flourish', () => {
    const slots = ['idle', 'normal', 'crit', 'graze', 'whiff', 'backlash', 'victory_flourish'] as const;
    for (const slot of slots) {
      expect(DEFAULT_WEAPON_CLIP_REGISTRY.hasClip('wand', slot)).toBe(true);
    }

    expect([
      WAND_IDLE_CLIP,
      WAND_NORMAL_CLIP,
      WAND_CRIT_CLIP,
      WAND_GRAZE_CLIP,
      WAND_WHIFF_CLIP,
      WAND_BACKLASH_CLIP,
      WAND_VICTORY_FLOURISH_CLIP,
    ]).toHaveLength(7);

    expect(WAND_VICTORY_DURATION_MS).toBeGreaterThanOrEqual(1800);
    expect(DEFAULT_WEAPON_CLIP_REGISTRY.getVictoryFlourishDurationMs('wand')).toBe(1850);

    const def = getWeaponById('wand');
    expect(def.category).toBe('RANGED');
    expect(def.normalScript.dashMs).toBe(0);
    expect(def.normalScript.hits).toHaveLength(1);
    expect(def.normalScript.hits[0]!.freezeMs).toBe(100);
    const normReal = getActionTotalDurationMs(def.normalScript) + def.normalScript.hits[0]!.freezeMs;
    expect(normReal).toBeGreaterThanOrEqual(1300);
    expect(normReal).toBeLessThanOrEqual(1420);

    const crit = def.critScript;
    expect(crit.dashMs).toBe(0);
    expect(crit.isContinuousRanged).toBe(true);
    expect(crit.hits).toHaveLength(3);
    expect(crit.hits[0]!.dmgWeight).toBeCloseTo(0.15, 6);
    expect(crit.hits[1]!.dmgWeight).toBeCloseTo(0.15, 6);
    expect(crit.hits[2]!.dmgWeight).toBeCloseTo(0.7, 6);
    const sum = crit.hits.reduce((acc, h) => acc + h.dmgWeight, 0);
    expect(Math.abs(sum - 1.0)).toBeLessThanOrEqual(1e-6);
    expect(crit.hits[1]!.t - crit.hits[0]!.t).toBe(400);
    expect(crit.hits[2]!.t - crit.hits[1]!.t).toBe(920);
    expect(crit.hits[2]!.freezeMs).toBe(220);
    expect(WAND_CRIT_VORTEX_END_MS - WAND_CRIT_VORTEX_START_MS).toBe(720);
    const critReal = getActionTotalDurationMs(crit) + crit.hits.reduce((s, h) => s + h.freezeMs, 0);
    expect(critReal).toBeGreaterThanOrEqual(4375);
    expect(critReal).toBeLessThanOrEqual(4550);
  });

  it('enforces Law 1 Wand grip rail (0 handle forward of hand_main, muzzle at tip), <= 0.65 rad wrist lock, 0 AnatomyProfile violations, wrist-brace, tipY <= FLOOR_Y - 2, and Backlash rootOffsetX === 0', () => {
    expect(WAND_GRIP_RAIL_BOUNDS.gripMaxX).toBeLessThanOrEqual(0);
    expect(WAND_GRIP_RAIL_BOUNDS.guardMinX).toBeGreaterThan(0);
    expect(WAND_GRIP_RAIL_BOUNDS.bladeMinX).toBeGreaterThan(WAND_GRIP_RAIL_BOUNDS.guardMinX);
    expect(WEAPON_PHYSICS_PROFILES.wand.wristLockCapRad).toBe(0.65);

    const tipRight = getWandMuzzleWorld(100, 150, 0, 1);
    expect(tipRight.x).toBeCloseTo(100 + WAND_MUZZLE_LENGTH_PX, 5);
    expect(tipRight.y).toBeCloseTo(150, 5);

    const allClips = [
      WAND_IDLE_CLIP,
      WAND_NORMAL_CLIP,
      WAND_CRIT_CLIP,
      WAND_GRAZE_CLIP,
      WAND_WHIFF_CLIP,
      WAND_BACKLASH_CLIP,
      WAND_VICTORY_FLOURISH_CLIP,
    ];
    const rig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: DESKTOP_HERO_X, floorY: ARENA_FLOOR_Y, facing: 1 });

    for (const clip of allClips) {
      for (let t = 0; t <= clip.durationMs; t += 25) {
        const sample = sampleAnimClip(clip, t);
        const violations: AnatomyViolation[] = [];
        const res = applySampledClipToRig(rig, 'wand', sample, 0, 0, 0, 0, 0, violations);
        expect(violations, `${clip.id}@${t}ms`).toHaveLength(0);
        expect(res.violations ?? [], `${clip.id}@${t}ms`).toHaveLength(0);

        const hand = rig.getSockets().hand_main;
        const tip = getWandMuzzleWorld(hand.x, hand.y, res.weaponAngleRad, 1);
        expect(tip.y, `${clip.id}@${t}ms tipY`).toBeLessThanOrEqual(ARENA_FLOOR_Y - 2);
      }
    }

    const idleSample = sampleAnimClip(WAND_IDLE_CLIP, 0);
    applySampledClipToRig(rig, 'wand', idleSample, 0, 0);
    const idleMain = rig.getSockets().hand_main;
    const idleOff = rig.getSockets().hand_off;
    const idleDist = Math.hypot(idleOff.x - idleMain.x, idleOff.y - idleMain.y);

    const vortexSample = sampleAnimClip(WAND_CRIT_CLIP, Math.floor((WAND_CRIT_VORTEX_START_MS + WAND_CRIT_VORTEX_END_MS) * 0.5));
    applySampledClipToRig(rig, 'wand', vortexSample, 0, 0);
    const vortexMain = rig.getSockets().hand_main;
    const vortexOff = rig.getSockets().hand_off;
    const braceDist = Math.hypot(vortexOff.x - vortexMain.x, vortexOff.y - vortexMain.y);
    expect(braceDist).toBeLessThanOrEqual(5.5);
    expect(braceDist).toBeLessThan(idleDist);

    for (const kf of WAND_BACKLASH_CLIP.keyframes) {
      expect(kf.rootOffsetX).toBe(0);
    }

    const comp = new DualBufferCompositor();
    comp.clear('#101018');
    const bg = hexToAbgr('#101018');
    renderMeleeWeapon(comp, {
      weaponId: 'wand',
      sockets: rig.getSockets(),
      frame: rig.getSolvedFrame(),
      facing: 1,
      biomeRimHex: '#6380b8',
      slot: 'equipped',
      swingAngleOffsetRad: -0.35,
    });
    let eqPixels = 0;
    for (let i = 0; i < comp.colorPixels.length; i += 1) {
      if ((comp.colorPixels[i] ?? 0) !== bg) eqPixels += 1;
    }
    expect(eqPixels).toBeGreaterThan(25);

    comp.clear('#101018');
    renderMeleeWeapon(comp, {
      weaponId: 'wand',
      sockets: rig.getSockets(),
      frame: rig.getSolvedFrame(),
      facing: 1,
      biomeRimHex: '#6380b8',
      slot: 'back_holster',
      perspectiveState: 'holstered',
    });
    let holsterPixels = 0;
    for (let i = 0; i < comp.colorPixels.length; i += 1) {
      if ((comp.colorPixels[i] ?? 0) !== bg) holsterPixels += 1;
    }
    expect(holsterPixels).toBeGreaterThan(10);
    expect(holsterPixels).toBeLessThan(eqPixels);
  });
});

describe('Pass 2B-R1 — Standing Cast, Newton Recoil, Impact-Gate Parity & Upward Boss Aim', () => {
  it('stands at heroHomeX (0 melee forward dash), kicks backward 1-3px on Normal & 3-5px on Crit Hit 3 within Desktop/Portrait bounds, and hits exact Impact Gates', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'wand', lanePreset: 'desktop' });
    const script = choreo.playMeleeAction({ weaponId: 'wand', verdict: 'Normal' });

    let maxForwardX = DESKTOP_HERO_X;
    let maxRecoilBackPx = 0;
    let sawFlightProjectile = false;
    let firstProjX = 0;
    let lastProjX = 0;
    const nowRef = { now: 1000 };

    stepChoreo(clock, choreo, 1800, 10, nowRef, (snap) => {
      if (snap.attacker.x > maxForwardX) maxForwardX = snap.attacker.x;
      const back = DESKTOP_HERO_X - snap.attacker.x;
      if (back > maxRecoilBackPx) maxRecoilBackPx = back;
      expect(snap.attacker.x).toBeGreaterThanOrEqual(DESKTOP_RUNWAY_BOUNDS.minX);
      expect(snap.attacker.x).toBeLessThanOrEqual(DESKTOP_RUNWAY_BOUNDS.maxX);
      const proj = snap.ranged?.projectiles[0];
      if (proj) {
        if (!sawFlightProjectile) firstProjX = proj.x;
        sawFlightProjectile = true;
        lastProjX = proj.x;
      }
    });

    const finalNorm = choreo.getSnapshot();
    expect(maxForwardX).toBeLessThanOrEqual(DESKTOP_HERO_X + 0.01);
    expect(maxRecoilBackPx).toBeGreaterThanOrEqual(1.0);
    expect(maxRecoilBackPx).toBeLessThanOrEqual(3.2);
    expect(sawFlightProjectile).toBe(true);
    expect(lastProjX).toBeGreaterThan(firstProjX + 40);
    expect(finalNorm.attacker.x).toBeCloseTo(DESKTOP_HERO_X, 1);
    expect(finalNorm.triggeredGates).toHaveLength(1);
    expect(Math.abs(finalNorm.triggeredGates[0]!.firedAtActionMs - getHitAbsoluteTimeMs(script, 0))).toBeLessThanOrEqual(12);

    choreo.setLanePreset('portrait');
    const critScript = choreo.playMeleeAction({ weaponId: 'wand', verdict: 'Crit' });
    let maxCritRecoilPx = 0;
    let sawVortex = false;
    let sawBeam = false;
    let sawTargetRings = false;
    stepChoreo(clock, choreo, 4800, 10, nowRef, (snap) => {
      expect(snap.attacker.x).toBeGreaterThanOrEqual(PORTRAIT_RUNWAY_BOUNDS.minX);
      expect(snap.attacker.x).toBeLessThanOrEqual(PORTRAIT_RUNWAY_BOUNDS.maxX);
      expect(snap.attacker.x).toBeLessThanOrEqual(PORTRAIT_HERO_X + 0.01);
      const back = PORTRAIT_HERO_X - snap.attacker.x;
      if (back > maxCritRecoilPx) maxCritRecoilPx = back;
      if (snap.ranged?.vortex) sawVortex = true;
      if (snap.ranged?.beamBolt) sawBeam = true;
      if ((snap.ranged?.targetRings.length ?? 0) > 0) sawTargetRings = true;
    });

    const finalCrit = choreo.getSnapshot();
    expect(maxCritRecoilPx).toBeGreaterThanOrEqual(3.0);
    expect(maxCritRecoilPx).toBeLessThanOrEqual(5.2);
    expect(sawVortex).toBe(true);
    expect(sawBeam).toBe(true);
    expect(sawTargetRings).toBe(true);
    expect(finalCrit.attacker.x).toBeCloseTo(PORTRAIT_HERO_X, 1);
    expect(finalCrit.triggeredGates).toHaveLength(3);
    for (let i = 0; i < 3; i += 1) {
      expect(Math.abs(finalCrit.triggeredGates[i]!.firedAtActionMs - getHitAbsoluteTimeMs(critScript, i))).toBeLessThanOrEqual(12);
    }
  });

  it('aims cleanly upward at HeavyBrute and ColossalPinnacle with zero jumps, and symmetrically downward when boss targets Hero', () => {
    const sampleAimFor = (target: SkeletonArchetypeId): { readonly minAimRad: number; readonly maxLift: number; readonly beamDy: number } => {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({
        clock,
        pools,
        attackerWeapon: 'wand',
        defenderArchetype: target,
      });
      choreo.playMeleeAction({ weaponId: 'wand', verdict: 'Crit' });

      let minAimRad = Infinity;
      let maxLift = 0;
      let peakBeamDy = Infinity;
      stepChoreo(clock, choreo, 4800, 10, { now: 1000 }, (snap) => {
        if (snap.ranged && snap.ranged.aimAngleRad < minAimRad) minAimRad = snap.ranged.aimAngleRad;
        if (snap.attacker.airborneLiftPx > maxLift) maxLift = snap.attacker.airborneLiftPx;
        if (snap.ranged?.beamBolt && snap.ranged.beamBolt.progress <= 0.35) {
          const dy = snap.ranged.beamBolt.exitY - snap.ranged.beamBolt.startY;
          if (dy < peakBeamDy) peakBeamDy = dy;
        }
      });
      return { minAimRad, maxLift, beamDy: peakBeamDy };
    };

    const hum = sampleAimFor('Humanoid');
    const brute = sampleAimFor('HeavyBrute');
    const pinnacle = sampleAimFor('ColossalPinnacle');

    expect(brute.minAimRad).toBeLessThan(0);
    expect(brute.minAimRad).toBeLessThan(hum.minAimRad);
    expect(brute.maxLift).toBe(0);
    expect(brute.beamDy).toBeLessThan(0);

    expect(pinnacle.minAimRad).toBeLessThan(-0.06);
    expect(pinnacle.minAimRad).toBeLessThan(brute.minAimRad);
    expect(pinnacle.maxLift).toBe(0);
    expect(pinnacle.beamDy).toBeLessThan(-10);

    const downAngle = computeRangedAimAngle(340, 130, 140, 194, -1);
    expect(downAngle).toBeGreaterThan(0.15);
  });
});

describe('Pass 2B-R1 — Grounded Magic Failures, Crit failed_sidestep & Dome-Normal Shatter', () => {
  it('runs Whiff t=0.70 soot sputter (0 dodge, 0 hitstop) and Graze t=0.85 early pop short of target.bodyHalfW across Humanoid, HeavyBrute & ColossalPinnacle', () => {
    expect(RANGED_WHIFF_DISTANCE_T).toBe(0.7);
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'wand', defenderArchetype: 'Humanoid' });
    const nowRef = { now: 1000 };

    choreo.playMeleeAction({ weaponId: 'wand', verdict: 'Whiff' });
    let whiffStartX = 0;
    let whiffPeakX = 0;
    let sawWhiffSpark = false;
    let sawWhiffHitstop = false;
    stepChoreo(clock, choreo, 1400, 10, nowRef, (snap, hs) => {
      if (hs) sawWhiffHitstop = true;
      const p = snap.ranged?.projectiles[0];
      if (p && p.kind === 'wand_whiff_spark') {
        if (!sawWhiffSpark) whiffStartX = p.x;
        sawWhiffSpark = true;
        if (p.x > whiffPeakX) whiffPeakX = p.x;
      }
    });
    const defCenter = choreo.getDefenderRig().getSockets().hurtbox.centerX;
    const expectedWhiffX = whiffStartX + (defCenter - whiffStartX) * RANGED_WHIFF_DISTANCE_T;
    expect(sawWhiffSpark).toBe(true);
    expect(Math.abs(whiffPeakX - expectedWhiffX)).toBeLessThanOrEqual(8);
    expect(sawWhiffHitstop).toBe(false);
    expect(choreo.getSnapshot().dodgeStepCount).toBe(0);

    const archetypes: readonly SkeletonArchetypeId[] = ['Humanoid', 'HeavyBrute', 'ColossalPinnacle'];
    for (const arch of archetypes) {
      choreo.setDefenderArchetype(arch);
      choreo.playMeleeAction({ weaponId: 'wand', verdict: 'Graze' });
      let grazePeakX = 0;
      let grazeHitstop = false;
      let sawTipSmoke = false;
      const frontEdgeX = choreo.getDefenderRig().getSockets().hurtbox.x;

      stepChoreo(clock, choreo, 1500, 10, nowRef, (snap, hs) => {
        if (hs) grazeHitstop = true;
        const p = snap.ranged?.projectiles[0];
        if (p && p.x > grazePeakX) grazePeakX = p.x;
        if (snap.ranged?.tipSmoke) sawTipSmoke = true;
      });

      const bodyHalfW = ARCHETYPE_SPECS[arch].hurtboxHalfWidthPx;
      expect(RANGED_GRAZE_DISTANCE_T).toBe(0.85);
      expect(grazeHitstop, `${arch} graze 0ms hitstop`).toBe(false);
      expect(grazePeakX, `${arch} pops short of bodyHalfW`).toBeLessThan(frontEdgeX);
      expect(frontEdgeX - grazePeakX, `${arch} close to front edge`).toBeLessThan(bodyHalfW + 32);
      expect(sawTipSmoke, `${arch} wand tip smoke`).toBe(true);
    }

    choreo.setDefenderArchetype('Humanoid');
    choreo.playMeleeAction({ weaponId: 'wand', verdict: 'Backlash' });
    let sawBacklashSmoke = false;
    stepChoreo(clock, choreo, 1000, 10, nowRef, (snap) => {
      expect(snap.attacker.x).toBe(DESKTOP_HERO_X);
      if (snap.ranged?.tipSmoke) sawBacklashSmoke = true;
    });
    expect(sawBacklashSmoke).toBe(true);
  });

  it('triggers Crit failed_sidestep (0 silver ghosts, 0 silver dome) across 5 skeletons + +22px Desktop / +11px Portrait Hit-3 skid', () => {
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
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'wand', defenderArchetype: arch });
      choreo.playMeleeAction({ weaponId: 'wand', verdict: 'Crit' });

      let sawSidestep = false;
      let sawSilverGhost = false;
      let sawSilverDome = false;
      const nowRef = { now: 1000 };

      stepChoreo(clock, choreo, 4800, 10, nowRef, (snap) => {
        if (snap.activeDefenderCue?.kind === 'failed_sidestep') {
          sawSidestep = true;
          if (snap.activeDefenderCue.emitsSilverGhosts) sawSilverGhost = true;
          if (snap.activeDefenderCue.emitsSilverDome) sawSilverDome = true;
        }
        if (snap.defender.dodgeGhosts.length > 0) sawSilverGhost = true;
      });

      expect(sawSidestep, `${arch} failed_sidestep`).toBe(true);
      expect(sawSilverGhost, `${arch} 0 silver ghosts`).toBe(false);
      expect(sawSilverDome, `${arch} 0 silver dome`).toBe(false);
      expect(WAND_CRIT_SIDESTEP_DURATION_MS).toBeGreaterThanOrEqual(120);
    }

    const checkSkid = (preset: 'desktop' | 'portrait', minPx: number, maxPx: number): void => {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({
        clock,
        pools,
        attackerWeapon: 'wand',
        defenderArchetype: 'Humanoid',
        lanePreset: preset,
      });
      choreo.playMeleeAction({ weaponId: 'wand', verdict: 'Crit' });
      let peakSkid = 0;
      stepChoreo(clock, choreo, 4800, 10, { now: 1000 }, (snap) => {
        if (snap.defenderSkidDistancePx > peakSkid) peakSkid = snap.defenderSkidDistancePx;
      });
      expect(peakSkid).toBeGreaterThanOrEqual(minPx);
      expect(peakSkid).toBeLessThanOrEqual(maxPx);
    };
    checkSkid('desktop', 19, 25);
    checkSkid('portrait', 9, 13.5);
  });

  it('shatters Wand bolt along Silver Block / Golden Ward dome normal into 3-4 gravity shards with 1 floor bounce and clean 0-decal fade', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'wand' });

    const params = choreo.triggerRangedBlockShatter({
      impactX: 310,
      impactY: 175,
      incomingVx: 240,
      incomingVy: -20,
      normalX: -0.86,
      normalY: -0.5,
      shardCount: 4,
    });
    expect(params.isArcaneShatter).toBe(true);

    let peakShardCount = 0;
    let maxShardY = 0;
    let sawFade = false;
    const nowRef = { now: 1000 };
    stepChoreo(clock, choreo, 1200, 16, nowRef, (snap) => {
      const shards = snap.ranged?.shatterShards ?? [];
      if (shards.length > peakShardCount) peakShardCount = shards.length;
      for (const sh of shards) {
        if (sh.y > maxShardY) maxShardY = sh.y;
        if (sh.alpha < 0.8) sawFade = true;
      }
    });

    expect(peakShardCount).toBe(4);
    expect(maxShardY).toBeLessThanOrEqual(ARENA_FLOOR_Y + 0.01);
    expect(sawFade).toBe(true);
    expect(choreo.getSnapshot().ranged?.shatterShards ?? []).toHaveLength(0);
  });

  it('renders 1.85s Ember Whip (12 sparks) & Cooling Curl smoke flourish plus full BattleScene with zero errors', () => {
    const sparks = sampleWandEmberWhipSparks({
      elapsedMs: WAND_FLOURISH_WHIP_START_MS + 140,
      durationMs: WAND_VICTORY_DURATION_MS,
      muzzleX: 168,
      muzzleY: 186,
      facing: 1,
    });
    expect(sparks).toHaveLength(WAND_FLOURISH_EMBER_COUNT);

    const smoke = sampleWandCoolingSmokeCurl({
      elapsedMs: WAND_FLOURISH_SMOKE_START_MS + 240,
      durationMs: WAND_VICTORY_DURATION_MS,
      muzzleX: 162,
      muzzleY: 178,
      facing: 1,
    });
    expect(smoke.length).toBeGreaterThanOrEqual(8);
    expect(smoke[smoke.length - 1]!.y).toBeLessThan(smoke[0]!.y);
    expect(WAND_BASE_PALETTE.coreHex).toBe('#f97316');

    const comp = new DualBufferCompositor();
    comp.clear('#0e0d16');
    renderWandFlourishFx(comp, {
      elapsedMs: WAND_FLOURISH_WHIP_START_MS + 140,
      durationMs: WAND_VICTORY_DURATION_MS,
      muzzleX: 168,
      muzzleY: 186,
      facing: 1,
    });
    expect(comp.countLitPixels()).toBeGreaterThan(20);

    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'wand' });
    choreo.playVictoryFlourish();
    stepChoreo(clock, choreo, 500, 16, { now: 1000 });
    renderBattleScene(comp, choreo.getSnapshot(), { biome: BIOMES[0]!, pools });
    expect(comp.countLitPixels()).toBeGreaterThan(0);
  });
});
