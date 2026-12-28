import { describe, expect, it } from 'vitest';
import type { WeaponId } from '../src/core/combat/combat_types.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, LOGICAL_ARENA_WIDTH } from '../src/data/biomes.ts';
import {
  GLOW_SWAP_STANDARD_MS,
  sampleGlowSwapState,
} from '../src/presentation/physics/anatomy_constraints.ts';
import {
  BattleChoreographer,
  DESKTOP_ENEMY_X,
  DESKTOP_HERO_X,
} from '../src/presentation/battle/choreographer.ts';
import type { BattleSceneSnapshot } from '../src/presentation/battle/battle_types.ts';
import { MELEE_SPRINT_DUST_MIN_DISPLACEMENT_PX } from '../src/presentation/battle/combat_fx_emitters.ts';
import { DEFAULT_WEAPON_CLIP_REGISTRY } from '../src/presentation/render/clips/clip_registry.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import {
  SKELETON_ARCHETYPE_IDS,
  type SkeletonArchetypeId,
  SkeletonRig,
} from '../src/presentation/render/skeletons.ts';

function stepChoreo(
  clock: MasterClock,
  choreo: BattleChoreographer,
  totalMs: number,
  stepMs: number,
  tRef: { now: number },
  onStep?: (snap: BattleSceneSnapshot, elapsedMs: number) => void,
): void {
  clock.step(tRef.now);
  let elapsed = 0;
  while (elapsed < totalMs) {
    const dt = Math.min(stepMs, totalMs - elapsed);
    tRef.now += dt;
    elapsed += dt;
    const tick = clock.step(tRef.now);
    choreo.step(tick);
    onStep?.(choreo.getSnapshot(), elapsed);
  }
}

describe('Pass 2B-POLISH-0 — 1. Premature Melee Sprint Dust Gated on Real Displacement', () => {
  it('spawns 0 melee dust before |deltaX| > 0.25 and dashElapsedMs > 0 across all 5 melee weapons', () => {
    const meleeWeapons: readonly WeaponId[] = ['sword', 'axe', 'greatsword', 'spear', 'gauntlets'];
    expect(MELEE_SPRINT_DUST_MIN_DISPLACEMENT_PX).toBe(0.25);

    for (const weaponId of meleeWeapons) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: weaponId });
      const script = choreo.playMeleeAction({ weaponId, verdict: 'Normal', targetHp: 400, targetMaxHp: 400 });

      let prevX = DESKTOP_HERO_X;
      let moved = false;
      let dustCountBeforeMove = 0;
      let sawDustAfterMove = false;
      const tRef = { now: 1000 };

      stepChoreo(clock, choreo, script.windupMs + script.dashMs, 10, tRef, (snap) => {
        const currX = snap.attacker.x;
        const deltaX = Math.abs(currX - prevX);
        const dashElapsed = snap.actionElapsedMs - script.windupMs;
        if (dashElapsed > 0 && deltaX > MELEE_SPRINT_DUST_MIN_DISPLACEMENT_PX) {
          moved = true;
        }
        if (!moved) {
          dustCountBeforeMove = Math.max(dustCountBeforeMove, pools.combatFxPool.getActiveCount());
        } else if (pools.combatFxPool.getActiveCount() > 0) {
          sawDustAfterMove = true;
        }
        prevX = currX;
      });

      expect(dustCountBeforeMove, `${weaponId} spawned premature dust while stationary`).toBe(0);
      expect(sawDustAfterMove, `${weaponId} never spawned sprint dust after moving`).toBe(true);
    }
  });
});

describe('Pass 2B-POLISH-0 — 2. All 5 Dead Skeletons Frozen, Prone Horizontal Legs & ColossalPinnacle Continuity', () => {
  it('locks breath/hover/cloth delta to 0 over 1000ms in beat === flat and flattens legs horizontally across all 5 archetypes', () => {
    for (const arch of SKELETON_ARCHETYPE_IDS) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({
        clock,
        pools,
        attackerWeapon: 'sword',
        defenderArchetype: arch,
      });
      choreo.playMeleeAction({
        weaponId: 'sword',
        verdict: 'Normal',
        forceLethal: true,
        targetHp: 20,
        targetMaxHp: 200,
      });

      const tRef = { now: 1000 };
      let maxColossalKneeJumpPx = 0;
      let prevFrontKneeY: number | null = null;
      let prevBackKneeY: number | null = null;
      let prevPelvisY: number | null = null;
      let maxColossalPelvisJumpPx = 0;

      stepChoreo(clock, choreo, 2600, 10, tRef, (snap) => {
        const f = snap.defender.frame;
        if (arch === 'ColossalPinnacle' && f.collapseProgress > 0.01 && f.collapseProgress < 1) {
          if (prevFrontKneeY !== null && prevBackKneeY !== null && prevPelvisY !== null) {
            maxColossalKneeJumpPx = Math.max(
              maxColossalKneeJumpPx,
              Math.abs(f.frontLegLocal.kneeY - prevFrontKneeY),
              Math.abs(f.backLegLocal.kneeY - prevBackKneeY),
            );
            maxColossalPelvisJumpPx = Math.max(maxColossalPelvisJumpPx, Math.abs(f.pelvisLocalY - prevPelvisY));
          }
          prevFrontKneeY = f.frontLegLocal.kneeY;
          prevBackKneeY = f.backLegLocal.kneeY;
          prevPelvisY = f.pelvisLocalY;
        }
        if (f.collapseProgress >= 0.45) {
          expect(f.frontLegLocal.kneeY, `${arch} front knee poked above hip`).toBeGreaterThanOrEqual(f.frontLegLocal.hipY);
          expect(f.backLegLocal.kneeY, `${arch} back knee poked above hip`).toBeGreaterThanOrEqual(f.backLegLocal.hipY);
          expect(f.frontLegLocal.kneeY, `${arch} front knee poked above pelvis`).toBeGreaterThanOrEqual(f.pelvisLocalY);
          expect(f.backLegLocal.kneeY, `${arch} back knee poked above pelvis`).toBeGreaterThanOrEqual(f.pelvisLocalY);
        }
      });

      if (arch === 'ColossalPinnacle') {
        expect(maxColossalKneeJumpPx).toBeLessThan(6);
        expect(maxColossalPelvisJumpPx).toBeLessThan(3);
      }

      const settled = choreo.getSnapshot();
      expect(settled.deathBeat, `${arch} did not settle to flat`).toBe('flat');
      expect(settled.defender.collapseProgress).toBe(1);

      const refFrame = settled.defender.frame;
      const refHeadX = refFrame.sockets.head.x;
      const refHeadY = refFrame.sockets.head.y;
      const refTorsoX = refFrame.sockets.torso.x;
      const refTorsoY = refFrame.sockets.torso.y;
      const refPelvisY = refFrame.pelvisLocalY;
      const refHover = refFrame.pose.hoverOffsetPx;
      const refBackClothTipY = refFrame.backClothLocal[refFrame.backClothLocal.length - 1]?.y ?? 0;

      let maxDelta = 0;
      stepChoreo(clock, choreo, 1000, 16, tRef, (snap) => {
        const f = snap.defender.frame;
        const tipY = f.backClothLocal[f.backClothLocal.length - 1]?.y ?? 0;
        maxDelta = Math.max(
          maxDelta,
          Math.abs(f.sockets.head.x - refHeadX),
          Math.abs(f.sockets.head.y - refHeadY),
          Math.abs(f.sockets.torso.x - refTorsoX),
          Math.abs(f.sockets.torso.y - refTorsoY),
          Math.abs(f.pelvisLocalY - refPelvisY),
          Math.abs(f.pose.hoverOffsetPx - refHover),
          Math.abs(tipY - refBackClothTipY),
        );
      });

      expect(maxDelta, `${arch} moved while dead over 1000ms`).toBe(0);
      expect(refFrame.pose.hoverOffsetPx).toBe(0);
      expect(refFrame.collapseOrientation).toBe('supine');
      expect(refFrame.frontLegLocal.ankleY).toBeLessThanOrEqual(0);
      expect(refFrame.backLegLocal.ankleY).toBeLessThanOrEqual(0);
      expect(refFrame.frontLegLocal.kneeX).toBeGreaterThan(refFrame.frontLegLocal.hipX);
      expect(refFrame.backLegLocal.kneeX).toBeGreaterThan(refFrame.backLegLocal.hipX);
    }

    for (const arch of SKELETON_ARCHETYPE_IDS) {
      const rig = new SkeletonRig({ archetypeId: arch, rootX: DESKTOP_ENEMY_X, floorY: ARENA_FLOOR_Y, facing: -1 });
      rig.setCollapseProgress(1);
      const f0 = rig.step(16, 0);
      const f1 = rig.step(16, 420);
      const f2 = rig.step(16, 980);
      expect(f1.sockets.head.y).toBe(f0.sockets.head.y);
      expect(f2.sockets.head.y).toBe(f0.sockets.head.y);
      expect(f2.pelvisLocalY).toBe(f0.pelvisLocalY);
      expect(f2.pose.hoverOffsetPx).toBe(0);
    }
  });
});

describe('Pass 2B-POLISH-0 — 3. Grounded Pancake & Uppercut Lethal Continuity (Zero Post-Landing Snap)', () => {
  it('locks Greatsword Pancake and Gauntlets Uppercut lethal kills continuously at collapseProgress 1.0 and beat flat with zero pose snap or READY leftward shift across all 5 skeletons', () => {
    const cases: readonly { readonly weaponId: WeaponId; readonly arch: SkeletonArchetypeId }[] = [
      { weaponId: 'greatsword', arch: 'Humanoid' },
      { weaponId: 'greatsword', arch: 'HeavyBrute' },
      { weaponId: 'greatsword', arch: 'ColossalPinnacle' },
      { weaponId: 'greatsword', arch: 'FloatingCaster' },
      { weaponId: 'greatsword', arch: 'ClockworkConstruct' },
      { weaponId: 'gauntlets', arch: 'Humanoid' },
      { weaponId: 'gauntlets', arch: 'HeavyBrute' },
    ];

    for (const tc of cases) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({
        clock,
        pools,
        attackerWeapon: tc.weaponId,
        defenderArchetype: tc.arch,
      });
      choreo.playMeleeAction({
        weaponId: tc.weaponId,
        verdict: 'Crit',
        forceLethal: true,
        targetHp: 40,
        targetMaxHp: 200,
      });

      const tRef = { now: 1000 };
      let landedFlat = false;
      let lockedRootX = 0;
      let lockedHeadX = 0;
      let lockedHeadY = 0;
      let lockedTorsoX = 0;
      let lockedTorsoY = 0;
      let lockedPelvisLocalX = 0;
      let lastActionSnap: BattleSceneSnapshot | null = null;
      let firstReadySnap: BattleSceneSnapshot | null = null;
      let sawBadBeatAfterLanding = false;
      let maxPostLandingDriftPx = 0;
      let minCollapseAfterLanding = 1;

      stepChoreo(clock, choreo, 4400, 16, tRef, (snap) => {
        if (snap.actionRunning) {
          lastActionSnap = snap;
        } else if (lastActionSnap !== null && firstReadySnap === null) {
          firstReadySnap = snap;
        }
        if (!landedFlat && snap.deathBeat === 'flat') {
          landedFlat = true;
          lockedRootX = snap.defender.x;
          lockedHeadX = snap.defender.frame.sockets.head.x;
          lockedHeadY = snap.defender.frame.sockets.head.y;
          lockedTorsoX = snap.defender.frame.sockets.torso.x;
          lockedTorsoY = snap.defender.frame.sockets.torso.y;
          lockedPelvisLocalX = snap.defender.frame.pelvisLocalX;
          expect(snap.defender.collapseProgress).toBe(1);
          return;
        }
        if (landedFlat) {
          if (snap.deathBeat !== 'flat') sawBadBeatAfterLanding = true;
          minCollapseAfterLanding = Math.min(minCollapseAfterLanding, snap.defender.collapseProgress);
          maxPostLandingDriftPx = Math.max(
            maxPostLandingDriftPx,
            Math.abs(snap.defender.x - lockedRootX),
            Math.abs(snap.defender.frame.sockets.head.x - lockedHeadX),
            Math.abs(snap.defender.frame.sockets.head.y - lockedHeadY),
            Math.abs(snap.defender.frame.sockets.torso.x - lockedTorsoX),
            Math.abs(snap.defender.frame.sockets.torso.y - lockedTorsoY),
            Math.abs(snap.defender.frame.pelvisLocalX - lockedPelvisLocalX),
          );
        }
      });

      expect(landedFlat, `${tc.weaponId}/${tc.arch} never reached flat`).toBe(true);
      expect(sawBadBeatAfterLanding, `${tc.weaponId}/${tc.arch} reset out of flat`).toBe(false);
      expect(minCollapseAfterLanding, `${tc.weaponId}/${tc.arch} dropped below collapse 1.0`).toBe(1);
      expect(maxPostLandingDriftPx, `${tc.weaponId}/${tc.arch} shifted after grounded lethal or at READY`).toBeLessThan(1e-6);
      expect(lastActionSnap).not.toBeNull();
      expect(firstReadySnap).not.toBeNull();
      expect(Math.abs(firstReadySnap!.defender.x - lastActionSnap!.defender.x)).toBe(0);
      expect(Math.abs(firstReadySnap!.defender.frame.sockets.torso.x - lastActionSnap!.defender.frame.sockets.torso.x)).toBeLessThan(1e-6);
      expect(firstReadySnap!.defender.frame.collapseOrientation).toBe('prone');
      expect(firstReadySnap!.defender.frame.frontLegLocal.kneeX).toBeLessThan(firstReadySnap!.defender.frame.frontLegLocal.hipX);
    }
  });
});

describe('Pass 2B-POLISH-0 — 4. [X] Glow-Swap 4-Phase Timeline & Zero-Snap Exact Clip Idle Transition', () => {
  it('enforces 0-25% dissolve, 25-60% empty-hand stance interpolation into exact target clip idle, 60-85% materialize, 85-100% settle, and <0.5px / <0.02rad READY handoff', () => {
    expect(GLOW_SWAP_STANDARD_MS).toBe(600);
    const p1 = sampleGlowSwapState(120, 'standard', 'sword', 'greatsword');
    expect(p1.phase).toBe('dissolve_old');
    expect(p1.stanceBlendT).toBe(0);
    expect(p1.oldWeaponAlpha).toBeGreaterThan(0);
    expect(p1.newWeaponAlpha).toBe(0);

    const p2Mid = sampleGlowSwapState(255, 'standard', 'sword', 'greatsword');
    expect(p2Mid.phase).toBe('stance_interp');
    expect(p2Mid.oldWeaponAlpha).toBe(0);
    expect(p2Mid.newWeaponAlpha).toBe(0);
    expect(p2Mid.stanceBlendT).toBeGreaterThan(0.1);
    expect(p2Mid.stanceBlendT).toBeLessThan(0.9);

    const p3Start = sampleGlowSwapState(360, 'standard', 'sword', 'greatsword');
    expect(p3Start.phase).toBe('materialize_new');
    expect(p3Start.stanceBlendT).toBe(1);
    expect(p3Start.newWeaponAlpha).toBe(0);

    const p4Start = sampleGlowSwapState(510, 'standard', 'sword', 'greatsword');
    expect(p4Start.phase).toBe('settle');
    expect(p4Start.newWeaponAlpha).toBe(1);
    expect(p4Start.catchDipPx).toBeGreaterThan(0);

    const pairs: readonly (readonly [WeaponId, WeaponId])[] = [
      ['sword', 'greatsword'],
      ['greatsword', 'spear'],
      ['sword', 'wand'],
      ['bow', 'astral_orb'],
      ['tome', 'throwing_daggers'],
      ['sword', 'gauntlets'],
    ];

    for (const [fromWeapon, toWeapon] of pairs) {
      expect(DEFAULT_WEAPON_CLIP_REGISTRY.hasClip(toWeapon, 'idle')).toBe(true);
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: fromWeapon, holsterWeapon: toWeapon });
      const tRef = { now: 1000 };

      stepChoreo(clock, choreo, 180, 15, tRef);
      choreo.playEquipSwap(toWeapon, true, 'standard');

      let sawEmptyHandsInPhase2 = false;
      let sawMaterializeOnTargetWeapon = false;
      let lastSwapSnap: BattleSceneSnapshot | null = null;
      let firstReadySnap: BattleSceneSnapshot | null = null;

      stepChoreo(clock, choreo, 650, 10, tRef, (snap, elapsed) => {
        if (elapsed >= 160 && elapsed <= 350) {
          expect(snap.attacker.weaponOpacity ?? 1).toBe(0);
          sawEmptyHandsInPhase2 = true;
        }
        if (elapsed >= 370 && elapsed <= 500 && (snap.attacker.weaponOpacity ?? 0) > 0) {
          expect(snap.attacker.weaponId).toBe(toWeapon);
          sawMaterializeOnTargetWeapon = true;
        }
        if (snap.equipSwapRunning) {
          lastSwapSnap = snap;
        } else if (firstReadySnap === null) {
          firstReadySnap = snap;
        }
      });

      expect(sawEmptyHandsInPhase2, `${fromWeapon}->${toWeapon} did not empty hands in Phase 2`).toBe(true);
      expect(sawMaterializeOnTargetWeapon, `${fromWeapon}->${toWeapon} did not materialize on target`).toBe(true);
      expect(lastSwapSnap).not.toBeNull();
      expect(firstReadySnap).not.toBeNull();

      const a = lastSwapSnap!.attacker;
      const b = firstReadySnap!.attacker;
      const handMainDelta = Math.hypot(
        b.frame.sockets.hand_main.x - a.frame.sockets.hand_main.x,
        b.frame.sockets.hand_main.y - a.frame.sockets.hand_main.y,
      );
      const handOffDelta = Math.hypot(
        b.frame.sockets.hand_off.x - a.frame.sockets.hand_off.x,
        b.frame.sockets.hand_off.y - a.frame.sockets.hand_off.y,
      );
      const torsoDelta = Math.abs(b.frame.pose.torsoLeanRad - a.frame.pose.torsoLeanRad);
      const angleDelta = Math.abs(b.swingAngleOffsetRad - a.swingAngleOffsetRad);

      expect(handMainDelta, `${fromWeapon}->${toWeapon} hand_main snap`).toBeLessThan(0.5);
      expect(handOffDelta, `${fromWeapon}->${toWeapon} hand_off snap`).toBeLessThan(0.5);
      expect(torsoDelta, `${fromWeapon}->${toWeapon} torso snap`).toBeLessThan(0.02);
      expect(angleDelta, `${fromWeapon}->${toWeapon} weaponAngle snap`).toBeLessThan(0.02);
    }
  });
});

describe('Pass 2B-POLISH-0 — 5. Exact 1:1 Flinch-to-Landed-Hit Parity (Zero Phantom Extra Flinches)', () => {
  it('maintains strict 1:1 flinch counts with zero post-rise, pre-hit, or post-hit phantom flinches on Greatsword, Spear, Astral Orb, and Axe Crits', () => {
    const scenarios: readonly { readonly weaponId: WeaponId; readonly expectedHits: number; readonly totalSimMs: number }[] = [
      { weaponId: 'greatsword', expectedHits: 2, totalSimMs: 5200 },
      { weaponId: 'spear', expectedHits: 3, totalSimMs: 3200 },
      { weaponId: 'astral_orb', expectedHits: 3, totalSimMs: 4200 },
      { weaponId: 'axe', expectedHits: 3, totalSimMs: 4200 },
    ];

    for (const sc of scenarios) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: sc.weaponId });
      choreo.playMeleeAction({ weaponId: sc.weaponId, verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });

      const tRef = { now: 1000 };
      let prevFlinchActive = false;
      let flinchActivations = 0;
      let sawPostReturnFlinch = false;
      let sawFlinchDuringCue = false;

      stepChoreo(clock, choreo, sc.totalSimMs, 10, tRef, (snap) => {
        const flinchActive = snap.defenderFlinchActive === true;
        if (flinchActive && !prevFlinchActive) flinchActivations += 1;
        prevFlinchActive = flinchActive;

        if (snap.activeDefenderCue?.active && flinchActive) {
          sawFlinchDuringCue = true;
        }
        if (!snap.actionRunning && flinchActive) {
          sawPostReturnFlinch = true;
        }
      });

      const endSnap = choreo.getSnapshot();
      expect(endSnap.triggeredGates).toHaveLength(sc.expectedHits);
      expect(endSnap.defenderFlinchCount, `${sc.weaponId} Crit flinch count mismatch`).toBe(sc.expectedHits);
      expect(flinchActivations, `${sc.weaponId} Crit spawned phantom extra flinch wave`).toBeLessThanOrEqual(sc.expectedHits);
      expect(sawFlinchDuringCue, `${sc.weaponId} Crit overlapped flinch with active defenderCue`).toBe(false);
      expect(sawPostReturnFlinch, `${sc.weaponId} Crit triggered phantom flinch after action returned home`).toBe(false);
    }
  });

  it('holds Spear Crit failed_sidestep cleanly into Hit 3 with 0 early flinch, 0 pre-Hit-3 expiry gap, and smooth forward evasive duck onset across all 5 skeletons', () => {
    for (const arch of SKELETON_ARCHETYPE_IDS) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({
        clock,
        pools,
        attackerWeapon: 'spear',
        defenderArchetype: arch,
      });
      const script = choreo.playMeleeAction({
        weaponId: 'spear',
        verdict: 'Crit',
        targetHp: 600,
        targetMaxHp: 600,
      });
      const hit3AbsMs = script.windupMs + script.dashMs + (script.hits[2]?.t ?? 730);
      const tRef = { now: 1000 };
      let enteredSidestep = false;
      let sawExpiryGapBeforeHit3 = false;
      let sawEarlyFlinchBeforeHit3 = false;
      let sawBackwardChestOutDuringSidestep = false;
      let maxSidestepOnsetHeadJumpRad = 0;
      let prevHeadNodRad: number | null = null;
      let prevSidestepActive = false;

      stepChoreo(clock, choreo, 1750, 16, tRef, (snap) => {
        const t = snap.actionElapsedMs;
        if (t < 800 || t > 1150) {
          prevHeadNodRad = snap.defender.frame.pose.headNodRad;
          prevSidestepActive = snap.activeDefenderCue?.kind === 'failed_sidestep';
          return;
        }
        const hit3Landed = snap.triggeredGates.length >= 3;
        const sidestepActive = snap.activeDefenderCue?.kind === 'failed_sidestep';
        if (!hit3Landed) {
          if ((snap.defenderFlinchCount ?? 0) !== 2) sawEarlyFlinchBeforeHit3 = true;
          if (sidestepActive) {
            if (!prevSidestepActive && prevHeadNodRad !== null) {
              maxSidestepOnsetHeadJumpRad = Math.max(
                maxSidestepOnsetHeadJumpRad,
                Math.abs(snap.defender.frame.pose.headNodRad - prevHeadNodRad),
              );
            }
            enteredSidestep = true;
            if (snap.defender.frame.pose.torsoLeanRad < 0) sawBackwardChestOutDuringSidestep = true;
          } else if (enteredSidestep && t < hit3AbsMs) {
            sawExpiryGapBeforeHit3 = true;
          }
        }
        prevHeadNodRad = snap.defender.frame.pose.headNodRad;
        prevSidestepActive = sidestepActive;
      });

      expect(enteredSidestep, `${arch} never entered failed_sidestep`).toBe(true);
      expect(sawEarlyFlinchBeforeHit3, `${arch} incremented flinch before Hit 3`).toBe(false);
      expect(sawExpiryGapBeforeHit3, `${arch} had cue expiry snap gap before Hit 3`).toBe(false);
      expect(sawBackwardChestOutDuringSidestep, `${arch} leaned backward like hit flinch during failed_sidestep`).toBe(false);
      expect(maxSidestepOnsetHeadJumpRad, `${arch} snapped head on failed_sidestep onset`).toBeLessThan(0.12);
      expect(choreo.getSnapshot().defenderFlinchCount).toBe(3);
    }
  });
});

describe('Pass 2B-POLISH-0 — 6. Ranged Dodge Fly-Through (Zero Mid-Air Bounce on Arrows & Daggers)', () => {
  it('flies dodged Bow arrows and Throwing Daggers past defenderX + 30 toward LOGICAL_ARENA_WIDTH with zero ricochet while preserving dome-normal block ricochets', () => {
    const verdicts = ['Normal', 'Crit', 'Graze'] as const;

    for (const verdict of verdicts) {
      const bowClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const bowPools = createRenderPools();
      const bowChoreo = new BattleChoreographer({ clock: bowClock, pools: bowPools, attackerWeapon: 'bow' });
      bowChoreo.playMeleeAction({ weaponId: 'bow', verdict, forceDodge: true, targetHp: 300, targetMaxHp: 300 });

      let bowMaxX = 0;
      let bowSawRicochet = false;
      let bowStuckPastDef = false;
      const bowT = { now: 1000 };
      stepChoreo(bowClock, bowChoreo, 3200, 10, bowT, (snap) => {
        const bow = snap.ranged?.bow;
        if (!bow) return;
        if (bow.ricochetArrows.length > 0) bowSawRicochet = true;
        for (const a of bow.arrows) {
          if (a.x > bowMaxX) bowMaxX = a.x;
        }
        for (const ga of bow.groundArrows) {
          if (ga.x > DESKTOP_ENEMY_X + 20 && ga.y === ARENA_FLOOR_Y) bowStuckPastDef = true;
          if (ga.x > bowMaxX) bowMaxX = ga.x;
        }
      });

      expect(bowSawRicochet, `Bow ${verdict} dodged arrow ricocheted off empty air`).toBe(false);
      expect(bowMaxX, `Bow ${verdict} dodged arrow stopped at defender`).toBeGreaterThan(DESKTOP_ENEMY_X + 30);
      expect(
        bowStuckPastDef || bowMaxX >= LOGICAL_ARENA_WIDTH - 24,
        `Bow ${verdict} dodged arrow neither landed cleanly on stone behind defender nor exited off-screen`,
      ).toBe(true);
      expect(bowChoreo.getSnapshot().ranged?.bow?.arrows ?? []).toHaveLength(0);

      const dagClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const dagPools = createRenderPools();
      const dagChoreo = new BattleChoreographer({ clock: dagClock, pools: dagPools, attackerWeapon: 'throwing_daggers' });
      dagChoreo.playMeleeAction({ weaponId: 'throwing_daggers', verdict, forceDodge: true, targetHp: 300, targetMaxHp: 300 });

      let dagMaxX = 0;
      let dagSawRicochet = false;
      let dagClatteredPastDef = false;
      const dagT = { now: 1000 };
      stepChoreo(dagClock, dagChoreo, 3000, 10, dagT, (snap) => {
        const dag = snap.ranged?.daggers;
        if (!dag) return;
        if (dag.ricochetBlades.length > 0) dagSawRicochet = true;
        for (const p of dag.projectiles) {
          if (p.x > dagMaxX) dagMaxX = p.x;
        }
        for (const gb of dag.groundBlades) {
          if (gb.x > DESKTOP_ENEMY_X + 20 && gb.y === ARENA_FLOOR_Y) dagClatteredPastDef = true;
          if (gb.x > dagMaxX) dagMaxX = gb.x;
        }
      });

      expect(dagSawRicochet, `Daggers ${verdict} dodged blade ricocheted off empty air`).toBe(false);
      expect(dagMaxX, `Daggers ${verdict} dodged blade stopped at defender`).toBeGreaterThan(DESKTOP_ENEMY_X + 30);
      expect(
        dagClatteredPastDef || dagMaxX >= LOGICAL_ARENA_WIDTH - 24,
        `Daggers ${verdict} dodged blade neither clattered cleanly on stone behind defender nor exited off-screen`,
      ).toBe(true);
      expect(dagChoreo.getSnapshot().ranged?.daggers?.projectiles ?? []).toHaveLength(0);
    }

    const blockClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const blockPools = createRenderPools();
    const blockChoreo = new BattleChoreographer({ clock: blockClock, pools: blockPools, attackerWeapon: 'bow' });
    blockChoreo.triggerRangedBlockShatter({
      projectileKind: 'arrow',
      impactX: DESKTOP_ENEMY_X - 10,
      impactY: ARENA_FLOOR_Y - 26,
      incomingVx: 260,
      incomingVy: 12,
      normalX: -0.9,
      normalY: -0.43,
    });
    expect(blockChoreo.getSnapshot().ranged?.bow?.ricochetArrows.length ?? 0).toBe(1);

    blockChoreo.triggerRangedBlockShatter({
      projectileKind: 'dagger',
      impactX: DESKTOP_ENEMY_X - 10,
      impactY: ARENA_FLOOR_Y - 26,
      incomingVx: 260,
      incomingVy: 12,
      normalX: -0.9,
      normalY: -0.43,
    });
    expect(blockChoreo.getSnapshot().ranged?.daggers?.ricochetBlades.length ?? 0).toBe(1);
  });
});
