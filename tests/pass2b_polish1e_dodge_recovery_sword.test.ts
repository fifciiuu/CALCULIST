import { describe, expect, it } from 'vitest';
import type { WeaponId } from '../src/core/combat/combat_types.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, BIOMES } from '../src/data/biomes.ts';
import { getWeaponById } from '../src/data/weapons.ts';
import { renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import type { BattleSceneSnapshot, LanePreset } from '../src/presentation/battle/battle_types.ts';
import { BattleChoreographer } from '../src/presentation/battle/choreographer.ts';
import {
  sampleReturnStrideLocomotion,
  sampleThreeBeatGetUp,
} from '../src/presentation/battle/defender_recovery.ts';
import {
  DODGE_ARENA_MARGIN_PX,
  DODGE_PHASE_MIN_ALPHA,
  DODGE_PHASE_RIM_HEX,
  DODGE_PHASE_TINT_HEX,
  DODGE_PHASE_WINDOW_MS,
  getArenaRightBound,
  sampleDodgePhaseTranslucency,
} from '../src/presentation/battle/dodge_death.ts';
import { wrapAngleRad } from '../src/presentation/physics/anatomy_constraints.ts';
import { sampleAnimClip } from '../src/presentation/render/anim_clip.ts';
import {
  SWORD_BACKLASH_CLIP,
  SWORD_CRIT_CLIP,
  SWORD_GRAZE_CLIP,
  SWORD_IDLE_CLIP,
  SWORD_NORMAL_CLIP,
  SWORD_VICTORY_DURATION_MS,
  SWORD_WHIFF_CLIP,
} from '../src/presentation/render/clips/sword_clips.ts';
import { DualBufferCompositor, hexToAbgr, toPx } from '../src/presentation/render/compositor.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import {
  ARCHETYPE_SPECS,
  SKELETON_ARCHETYPE_IDS,
  type SkeletonArchetypeId,
  evaluateIdleFramePose,
} from '../src/presentation/render/skeletons.ts';
import { getWeaponTipWorld, renderMeleeWeapon } from '../src/presentation/render/weapon_renderer.ts';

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

function getSwordBladeWorldAngle(snap: BattleSceneSnapshot): number {
  const hand = snap.attacker.frame.sockets.hand_main;
  const localHand = snap.attacker.facing === 1 ? hand.angleRad : Math.PI - hand.angleRad;
  return localHand - 0.55 + snap.attacker.aimElevationRad + snap.attacker.swingAngleOffsetRad;
}

describe('Pass 2B-POLISH-1e — 1. Ghost-Phase Translucent Dodge Readability', () => {
  it('samples tight-peak [0.42..0.48] translucency across 130-180ms with cool-silver rim and crisp 1.0 restore', () => {
    expect(DODGE_PHASE_WINDOW_MS).toBeGreaterThanOrEqual(130);
    expect(DODGE_PHASE_WINDOW_MS).toBeLessThanOrEqual(180);
    expect(DODGE_PHASE_MIN_ALPHA).toBeGreaterThanOrEqual(0.42);
    expect(DODGE_PHASE_MIN_ALPHA).toBeLessThanOrEqual(0.48);

    const start = sampleDodgePhaseTranslucency(0);
    const peak = sampleDodgePhaseTranslucency(60);
    const lateFade = sampleDodgePhaseTranslucency(135);
    const done = sampleDodgePhaseTranslucency(DODGE_PHASE_WINDOW_MS);

    expect(start.alpha).toBe(1);
    expect(peak.alpha).toBeCloseTo(DODGE_PHASE_MIN_ALPHA, 4);
    expect(peak.rimHex).toBe(DODGE_PHASE_RIM_HEX);
    expect(peak.tintHex).toBe(DODGE_PHASE_TINT_HEX);
    expect(lateFade.alpha).toBeGreaterThan(peak.alpha);
    expect(lateFade.alpha).toBeLessThan(1);
    expect(done.alpha).toBe(1);
    expect(done.rimHex).toBeNull();
    expect(done.tintHex).toBeNull();
  });

  it('dips defender renderAlpha into [0.40, 0.50] at dodge peak on melee & ranged dodges, clamps Desktop/Portrait bounds, and emits 0 hit-flash, 0 blood, 0ms hitstop', () => {
    const cases: readonly { readonly weaponId: WeaponId; readonly verdict: 'Normal' | 'Crit'; readonly lane: LanePreset; readonly arch: SkeletonArchetypeId }[] = [
      { weaponId: 'sword', verdict: 'Normal', lane: 'desktop', arch: 'Humanoid' },
      { weaponId: 'sword', verdict: 'Crit', lane: 'desktop', arch: 'Humanoid' },
      { weaponId: 'sword', verdict: 'Crit', lane: 'portrait', arch: 'ColossalPinnacle' },
      { weaponId: 'bow', verdict: 'Normal', lane: 'desktop', arch: 'Humanoid' },
      { weaponId: 'bow', verdict: 'Crit', lane: 'portrait', arch: 'HeavyBrute' },
    ];

    for (const tc of cases) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({
        clock,
        pools,
        attackerWeapon: tc.weaponId,
        defenderArchetype: tc.arch,
        lanePreset: tc.lane,
      });
      choreo.playMeleeAction({ weaponId: tc.weaponId, verdict: tc.verdict, forceDodge: true, targetHp: 300, targetMaxHp: 300 });

      const rightBound = getArenaRightBound(tc.lane);
      const halfW = ARCHETYPE_SPECS[tc.arch].hurtboxHalfWidthPx;
      let minAlpha = 1;
      let sawSilverRim = false;
      let peakGhosts = 0;
      let sawHitFlash = false;
      let peakBlood = 0;
      let sawHitstop = false;
      let restoredBetweenCritHits = false;
      let firstPeakPassed = false;
      let maxDefenderX = 0;

      stepChoreo(clock, choreo, 3400, 10, { now: 1000 }, (snap, hitstop) => {
        const alpha = snap.defender.renderAlpha ?? 1;
        if (alpha < minAlpha) minAlpha = alpha;
        if (alpha <= 0.5) firstPeakPassed = true;
        if (firstPeakPassed && snap.triggeredGates.length === 1 && alpha >= 0.99) {
          restoredBetweenCritHits = true;
        }
        if (snap.defender.phaseRimHex === DODGE_PHASE_RIM_HEX && snap.defender.phaseTintHex === DODGE_PHASE_TINT_HEX) {
          sawSilverRim = true;
        }
        peakGhosts = Math.max(peakGhosts, snap.defender.dodgeGhosts.length);
        if (snap.defender.hitFlashHex !== null) sawHitFlash = true;
        peakBlood = Math.max(peakBlood, pools.bloodPool.getActiveCount());
        if (hitstop) sawHitstop = true;
        if (snap.defender.x > maxDefenderX) maxDefenderX = snap.defender.x;
        expect(snap.defender.x).toBeLessThanOrEqual(rightBound - halfW - DODGE_ARENA_MARGIN_PX + 1e-4);
      });

      const finalSnap = choreo.getSnapshot();
      expect(minAlpha, `${tc.weaponId}/${tc.verdict}/${tc.lane}`).toBeGreaterThanOrEqual(0.4);
      expect(minAlpha, `${tc.weaponId}/${tc.verdict}/${tc.lane}`).toBeLessThanOrEqual(0.5);
      expect(finalSnap.defender.renderAlpha).toBe(1);
      expect(sawSilverRim).toBe(true);
      expect(peakGhosts).toBeGreaterThanOrEqual(3);
      expect(sawHitFlash).toBe(false);
      expect(peakBlood).toBe(0);
      expect(sawHitstop).toBe(false);
      expect(maxDefenderX).toBeGreaterThan(finalSnap.defender.homeX + 3);
      for (const gate of finalSnap.triggeredGates) {
        expect(gate.dodged).toBe(true);
        expect(gate.freezeMs).toBe(0);
      }
      if (tc.weaponId === 'sword' && tc.verdict === 'Crit') {
        expect(restoredBetweenCritHits).toBe(true);
      }
    }
  });

  it('blends phased defender pixels uniformly against the arena backdrop without turning opaque', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'sword', defenderArchetype: 'Humanoid' });
    choreo.playMeleeAction({ weaponId: 'sword', verdict: 'Normal', forceDodge: true, targetHp: 300, targetMaxHp: 300 });

    let phasedSnap: BattleSceneSnapshot | null = null;
    stepChoreo(clock, choreo, 900, 10, { now: 1000 }, (snap) => {
      if (!phasedSnap && (snap.defender.renderAlpha ?? 1) <= 0.46) phasedSnap = snap;
    });
    expect(phasedSnap).not.toBeNull();

    const neutralCamera = { ...phasedSnap!.camera, x: 0, shakeX: 0, shakeY: 0 };
    const solidSnap: BattleSceneSnapshot = {
      ...phasedSnap!,
      camera: neutralCamera,
      defender: { ...phasedSnap!.defender, renderAlpha: 1, phaseRimHex: null, phaseTintHex: null, phaseTintMix: 0, dodgeGhosts: [] },
    };
    const phasedNoGhost: BattleSceneSnapshot = {
      ...phasedSnap!,
      camera: neutralCamera,
      defender: { ...phasedSnap!.defender, dodgeGhosts: [] },
    };

    const bgHex = '#2a5a42';
    const bgAbgr = hexToAbgr(bgHex);
    const drawSolidBg = (c: DualBufferCompositor): void => c.clear(bgHex);
    const compSolid = new DualBufferCompositor({ createCanvas: null });
    const compPhased = new DualBufferCompositor({ createCanvas: null });
    renderBattleScene(compSolid, solidSnap, { biome: BIOMES[0]!, pools, drawBackdrop: drawSolidBg });
    renderBattleScene(compPhased, phasedNoGhost, { biome: BIOMES[0]!, pools, drawBackdrop: drawSolidBg });

    const torso = phasedSnap!.defender.frame.sockets.torso;
    const cx = toPx(torso.x);
    const cy = toPx(torso.y);
    let solidBodyPixels = 0;
    let blendedPixels = 0;
    for (let dy = -12; dy <= 12; dy += 1) {
      for (let dx = -8; dx <= 8; dx += 1) {
        const idx = (cy + dy) * compSolid.width + (cx + dx);
        const sPx = compSolid.colorPixels[idx] ?? 0;
        const pPx = compPhased.colorPixels[idx] ?? 0;
        if (sPx !== bgAbgr) solidBodyPixels += 1;
        if (sPx !== bgAbgr && pPx !== bgAbgr && pPx !== sPx) blendedPixels += 1;
      }
    }
    expect(solidBodyPixels).toBeGreaterThan(40);
    expect(blendedPixels).toBeGreaterThan(40);
  });
});

describe('Pass 2B-POLISH-1e — 2. Animated Defender Skid Walk-Back Locomotion', () => {
  it('cycles 2-bone IK leg strides on grounded archetypes and smooth arcane hover-glide on FloatingCaster with zero end-of-walk snap', () => {
    for (const arch of SKELETON_ARCHETYPE_IDS) {
      const basePose = evaluateIdleFramePose(arch, 0);
      const start = sampleReturnStrideLocomotion(arch, 0, 22, 0, basePose);
      const midA = sampleReturnStrideLocomotion(arch, 3.4, 22, 0.35, basePose);
      const midB = sampleReturnStrideLocomotion(arch, 10.2, 22, 0.65, basePose);
      const end = sampleReturnStrideLocomotion(arch, 22, 22, 1, basePose);

      expect(start.ampEnvelope).toBe(0);
      expect(end.ampEnvelope).toBe(0);
      expect(end.legOverride).toBeNull();
      expect(end.pose.torsoLeanRad).toBeCloseTo(basePose.torsoLeanRad, 5);

      if (arch === 'FloatingCaster') {
        expect(midA.style).toBe('arcane_glide');
        expect(midA.legOverride).toBeNull();
        expect(midA.dustCount).toBe(0);
        expect(midA.pose.torsoLeanRad).toBeGreaterThan(basePose.torsoLeanRad + 0.1);
        expect(midA.pose.hoverOffsetPx).toBeGreaterThan(basePose.hoverOffsetPx + 1.5);
      } else {
        expect(midA.legOverride).not.toBeNull();
        expect(midB.legOverride).not.toBeNull();
        const dxA = midA.legOverride!.frontBootOffsetDeltaX ?? 0;
        const dxB = midB.legOverride!.frontBootOffsetDeltaX ?? 0;
        expect(Math.abs(dxA - dxB)).toBeGreaterThan(4);
        expect((midA.legOverride!.frontBootOffsetDeltaX ?? 0) * (midA.legOverride!.rearBootOffsetDeltaX ?? 0)).toBeLessThanOrEqual(0);
        expect(midA.dustCount).toBeGreaterThan(0);
      }
    }
  });

  it('replaces rigid mannequin skid sliding with live leg articulation across grounded skeletons and hover-tilt on FloatingCaster', () => {
    for (const arch of SKELETON_ARCHETYPE_IDS) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({
        clock,
        pools,
        attackerWeapon: 'spear',
        defenderArchetype: arch,
      });
      choreo.playMeleeAction({ weaponId: 'spear', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });

      let peakOffsetX = 0;
      let prevX = choreo.getSnapshot().defender.homeX;
      let returningSamples = 0;
      let minFrontAnkleX = Number.POSITIVE_INFINITY;
      let maxFrontAnkleX = Number.NEGATIVE_INFINITY;
      let minFrontAnkleY = Number.POSITIVE_INFINITY;
      let maxFrontAnkleY = Number.NEGATIVE_INFINITY;
      let maxReturnLean = -99;
      let maxReturnHover = -99;
      let prevReturnSnap: BattleSceneSnapshot | null = null;
      let settleJumpPx = 0;
      let settledChecked = false;

      stepChoreo(clock, choreo, 3800, 10, { now: 1000 }, (snap) => {
        const offX = snap.defender.x - snap.defender.homeX;
        if (offX > peakOffsetX) peakOffsetX = offX;
        const isReturning = offX > 0.4 && snap.defender.x < prevX - 0.05;
        if (isReturning) {
          returningSamples += 1;
          const f = snap.defender.frame;
          minFrontAnkleX = Math.min(minFrontAnkleX, f.frontLegLocal.ankleX);
          maxFrontAnkleX = Math.max(maxFrontAnkleX, f.frontLegLocal.ankleX);
          minFrontAnkleY = Math.min(minFrontAnkleY, f.frontLegLocal.ankleY);
          maxFrontAnkleY = Math.max(maxFrontAnkleY, f.frontLegLocal.ankleY);
          maxReturnLean = Math.max(maxReturnLean, f.pose.torsoLeanRad);
          maxReturnHover = Math.max(maxReturnHover, f.pose.hoverOffsetPx);
          prevReturnSnap = snap;
        } else if (prevReturnSnap && !settledChecked && offX <= 0.01) {
          settledChecked = true;
          const a = prevReturnSnap.defender.frame.sockets;
          const b = snap.defender.frame.sockets;
          settleJumpPx = Math.max(
            Math.hypot(b.torso.x - a.torso.x, b.torso.y - a.torso.y),
            Math.hypot(b.hand_main.x - a.hand_main.x, b.hand_main.y - a.hand_main.y),
          );
        }
        prevX = snap.defender.x;
      });

      const endSnap = choreo.getSnapshot();
      expect(endSnap.defender.x).toBe(endSnap.defender.homeX);
      expect(peakOffsetX, arch).toBeGreaterThan(2.5);
      expect(returningSamples, arch).toBeGreaterThanOrEqual(8);
      if (arch === 'FloatingCaster') {
        expect(maxReturnLean).toBeGreaterThan(0.18);
        expect(maxReturnHover).toBeGreaterThan(1.5);
      } else {
        const ankleSpanX = maxFrontAnkleX - minFrontAnkleX;
        const ankleSpanY = maxFrontAnkleY - minFrontAnkleY;
        expect(ankleSpanX, `${arch} rigid legs during skid return`).toBeGreaterThan(arch === 'ColossalPinnacle' ? 1.5 : 3.5);
        expect(ankleSpanY, `${arch} zero boot lift during skid return`).toBeGreaterThan(0.8);
      }
      expect(settleJumpPx, `${arch} snapped at end of return stride`).toBeLessThan(2.5);
    }
  });
});

describe('Pass 2B-POLISH-1e — 3. Smooth Continuous 3-Beat Floor Get-Up & Lethal Grounded Lock', () => {
  it('interpolates 3-beat rise smoothly across all 5 skeletons with exact endpoint parity', () => {
    for (const arch of SKELETON_ARCHETYPE_IDS) {
      const endPose = evaluateIdleFramePose(arch, 0);
      const startPose = { ...endPose, pelvisDropPx: ARCHETYPE_SPECS[arch].isFloating ? 0 : 4.2, torsoLeanRad: 0.4, headNodRad: 0.34 };
      const b1 = sampleThreeBeatGetUp(arch, 0.2, 0.96, startPose, endPose);
      const b2 = sampleThreeBeatGetUp(arch, 0.55, 0.96, startPose, endPose);
      const b3 = sampleThreeBeatGetUp(arch, 0.88, 0.96, startPose, endPose);
      const done = sampleThreeBeatGetUp(arch, 1.0, 0.96, startPose, endPose);

      expect(b1.beat).toBe(1);
      expect(b2.beat).toBe(2);
      expect(b3.beat).toBe(3);
      expect(b1.collapseProgress).toBeGreaterThan(b2.collapseProgress);
      expect(b2.collapseProgress).toBeGreaterThan(b3.collapseProgress);
      expect(done.collapseProgress).toBe(0);
      expect(done.legOverride).toBeNull();
      expect(done.pose.torsoLeanRad).toBeCloseTo(endPose.torsoLeanRad, 5);
    }
  });

  it('maintains bounded frame-to-frame joint continuity across Greatsword Pancake, Axe Crush, Gauntlets Uppercut, and Astral Orb Buckle for all 5 skeletons', () => {
    const scenarios: readonly { readonly weaponId: WeaponId; readonly totalMs: number }[] = [
      { weaponId: 'greatsword', totalMs: 4700 },
      { weaponId: 'axe', totalMs: 3700 },
      { weaponId: 'gauntlets', totalMs: 3650 },
      { weaponId: 'astral_orb', totalMs: 4100 },
    ];

    for (const sc of scenarios) {
      for (const arch of SKELETON_ARCHETYPE_IDS) {
        const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
        const pools = createRenderPools();
        const choreo = new BattleChoreographer({
          clock,
          pools,
          attackerWeapon: sc.weaponId,
          defenderArchetype: arch,
        });
        choreo.playMeleeAction({ weaponId: sc.weaponId, verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });

        let sawPeakCollapse = 0;
        let maxCollapseStep = 0;
        let maxPelvisStep = 0;
        let maxTorsoStep = 0;
        let maxKneeStep = 0;
        let prevCollapse = 0;
        let prevPelvisY: number | null = null;
        let prevTorsoRad: number | null = null;
        let prevKneeY: number | null = null;
        let inRecoveryZone = false;

        stepChoreo(clock, choreo, sc.totalMs, 10, { now: 1000 }, (snap, hitstop) => {
          if (hitstop) return;
          const c = snap.defender.collapseProgress;
          const f = snap.defender.frame;
          if (c > sawPeakCollapse) sawPeakCollapse = c;
          if (c > 0.001 || prevCollapse > 0.001) {
            inRecoveryZone = true;
          }
          if (inRecoveryZone && prevPelvisY !== null && prevTorsoRad !== null && prevKneeY !== null) {
            const dc = Math.abs(c - prevCollapse);
            if (dc > maxCollapseStep) maxCollapseStep = dc;
            if (c < prevCollapse || prevCollapse > 0.02) {
              maxPelvisStep = Math.max(maxPelvisStep, Math.abs(f.pelvisLocalY - prevPelvisY));
              maxTorsoStep = Math.max(maxTorsoStep, Math.abs(f.pose.torsoLeanRad - prevTorsoRad));
              if (!ARCHETYPE_SPECS[arch].isFloating) {
                maxKneeStep = Math.max(maxKneeStep, Math.abs(f.frontLegLocal.kneeY - prevKneeY));
              }
            }
          }
          prevCollapse = c;
          prevPelvisY = f.pelvisLocalY;
          prevTorsoRad = f.pose.torsoLeanRad;
          prevKneeY = f.frontLegLocal.kneeY;
        });

        expect(sawPeakCollapse, `${sc.weaponId}/${arch} never entered knockdown`).toBeGreaterThan(0.12);
        expect(maxCollapseStep, `${sc.weaponId}/${arch} collapse snapped`).toBeLessThan(0.2);
        expect(maxPelvisStep, `${sc.weaponId}/${arch} pelvis jumped`).toBeLessThan(3.8);
        expect(maxTorsoStep, `${sc.weaponId}/${arch} torso snapped`).toBeLessThan(0.24);
        expect(maxKneeStep, `${sc.weaponId}/${arch} knee snapped`).toBeLessThan(3.8);
        expect(choreo.getSnapshot().defender.collapseProgress).toBe(0);
        expect(choreo.getSnapshot().defender.isFallen).toBe(false);
      }
    }
  });

  it('keeps lethal grounded collapses 100% locked flat and motionless across Greatsword and Gauntlets', () => {
    for (const weaponId of ['greatsword', 'gauntlets'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: weaponId, defenderArchetype: 'Humanoid' });
      choreo.playMeleeAction({ weaponId, verdict: 'Crit', forceLethal: true, targetHp: 40, targetMaxHp: 200 });

      const tRef = { now: 1000 };
      stepChoreo(clock, choreo, 3900, 12, tRef);
      const locked = choreo.getSnapshot();
      expect(locked.deathBeat).toBe('flat');
      expect(locked.defender.collapseProgress).toBe(1);
      expect(locked.defender.isFallen).toBe(true);
      const refY = locked.defender.frame.sockets.head.y;
      const refX = locked.defender.x;

      stepChoreo(clock, choreo, 1500, 16, tRef, (snap) => {
        expect(snap.deathBeat).toBe('flat');
        expect(snap.defender.collapseProgress).toBe(1);
        expect(snap.defender.x).toBe(refX);
        expect(snap.defender.frame.sockets.head.y).toBe(refY);
      });
    }
  });
});

describe('Pass 2B-POLISH-1e — 4. Sword Final Polish (Arm Extension, Dialed Follow-Through & Sleek Crossguard)', () => {
  it('keeps Vom Tag idle bent-V while unfolding lead elbow into [0.14, 0.30] rad on active swings, dials back follow-through ~5 deg, and stays VIOL 0 at 4ms', () => {
    const idleChoreo = new BattleChoreographer({
      clock: new MasterClock({ initialPhase: 'ACTION_CINEMATIC' }),
      pools: createRenderPools(),
      attackerWeapon: 'sword',
    });
    const idleArm = idleChoreo.getSnapshot().attacker.frame.frontArmLocal;
    const idleFlex = idleArm.foreAngleRad - idleArm.upperAngleRad;
    expect(idleFlex).toBeGreaterThan(1.2);

    const normalFt = sampleAnimClip(SWORD_NORMAL_CLIP, 740);
    expect(normalFt.weaponAngleRad).toBeGreaterThanOrEqual(1.13);
    expect(normalFt.weaponAngleRad).toBeLessThanOrEqual(1.22);
    const whiffFt = sampleAnimClip(SWORD_WHIFF_CLIP, 585);
    expect(whiffFt.weaponAngleRad).toBeGreaterThanOrEqual(1.18);
    expect(whiffFt.weaponAngleRad).toBeLessThanOrEqual(1.26);
    const critH3Ft = sampleAnimClip(SWORD_CRIT_CLIP, 2000);
    const critWrap = wrapAngleRad(critH3Ft.weaponAngleRad);
    expect(critWrap).toBeGreaterThanOrEqual(-2.34);
    expect(critWrap).toBeLessThanOrEqual(-2.26);

    for (const verdict of ['Normal', 'Crit', 'Whiff'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const choreo = new BattleChoreographer({ clock, pools: createRenderPools(), attackerWeapon: 'sword' });
      choreo.setPhysicsTelemetryEnabled(true);
      const dur =
        verdict === 'Crit'
          ? SWORD_CRIT_CLIP.durationMs + 420
          : verdict === 'Whiff'
            ? SWORD_WHIFF_CLIP.durationMs + 40
            : SWORD_NORMAL_CLIP.durationMs + 40;
      choreo.playMeleeAction({ weaponId: 'sword', verdict, targetHp: 400, targetMaxHp: 400 });

      let minLeadFlex = Number.POSITIVE_INFINITY;
      let violations = 0;
      stepChoreo(clock, choreo, dur, 4, { now: 1000 }, (snap) => {
        violations += choreo.getPhysicsTelemetry().violations.length;
        const f = snap.attacker.frame;
        if (snap.actionRunning) {
          const flex = f.frontArmLocal.foreAngleRad - f.frontArmLocal.upperAngleRad;
          if (flex < minLeadFlex) minLeadFlex = flex;
        }
        const hand = f.sockets.hand_main;
        const tip = getWeaponTipWorld('sword', hand.x, hand.y, getSwordBladeWorldAngle(snap), 1, snap.attacker.perspectiveState);
        expect(tip.y).toBeLessThanOrEqual(ARENA_FLOOR_Y - 2 + 0.5);
      });

      expect(violations).toBe(0);
      expect(minLeadFlex, `${verdict} lead elbow did not unfold`).toBeLessThanOrEqual(0.3);
      expect(minLeadFlex, `${verdict} lead elbow hyperextended`).toBeGreaterThanOrEqual(0.14);
    }

    for (const verdict of ['Graze', 'Backlash'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const choreo = new BattleChoreographer({ clock, pools: createRenderPools(), attackerWeapon: 'sword' });
      choreo.setPhysicsTelemetryEnabled(true);
      choreo.playMeleeAction({ weaponId: 'sword', verdict, targetHp: 400, targetMaxHp: 400 });
      const dur = verdict === 'Graze' ? SWORD_GRAZE_CLIP.durationMs + 40 : SWORD_BACKLASH_CLIP.durationMs + 140;
      let viols = 0;
      stepChoreo(clock, choreo, dur, 4, { now: 1000 }, () => {
        viols += choreo.getPhysicsTelemetry().violations.length;
      });
      expect(viols).toBe(0);
    }

    const vicClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const vicChoreo = new BattleChoreographer({ clock: vicClock, pools: createRenderPools(), attackerWeapon: 'sword' });
    vicChoreo.setPhysicsTelemetryEnabled(true);
    vicChoreo.playVictoryFlourish();
    let vicViols = 0;
    stepChoreo(vicClock, vicChoreo, SWORD_VICTORY_DURATION_MS + 40, 4, { now: 1000 }, () => {
      vicViols += vicChoreo.getPhysicsTelemetry().violations.length;
    });
    expect(vicViols).toBe(0);
    expect(SWORD_IDLE_CLIP.durationMs).toBeGreaterThan(0);

    for (const arch of ['Humanoid', 'ColossalPinnacle'] as const) {
      const gClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const gChoreo = new BattleChoreographer({ clock: gClock, pools: createRenderPools(), attackerWeapon: 'sword', defenderArchetype: arch });
      gChoreo.playMeleeAction({ weaponId: 'sword', verdict: 'Graze', targetHp: 300, targetMaxHp: 300 });
      const hitAbs = getWeaponById('sword').grazeScript.windupMs + getWeaponById('sword').grazeScript.dashMs + getWeaponById('sword').grazeScript.hits[0]!.t;
      let grazeErr: number | null = null;
      let minGap = Number.POSITIVE_INFINITY;
      stepChoreo(gClock, gChoreo, 1300, 8, { now: 1000 }, (snap) => {
        const defFront = snap.defender.frame.sockets.hurtbox.x;
        minGap = Math.min(minGap, defFront - (snap.attacker.x + ARCHETYPE_SPECS.Humanoid.hurtboxHalfWidthPx));
        if (Math.abs(snap.actionElapsedMs - hitAbs) <= 6 && grazeErr === null) {
          const hm = snap.attacker.frame.sockets.hand_main;
          grazeErr = getWeaponTipWorld('sword', hm.x, hm.y, getSwordBladeWorldAngle(snap), 1, snap.attacker.perspectiveState).x - defFront;
        }
      });
      expect(minGap).toBeGreaterThan(4);
      expect(grazeErr).not.toBeNull();
      expect(grazeErr!).toBeLessThanOrEqual(6.5);
    }
  }, 15000);

  it('renders sleek native 1px crossguard contour with muted dark-iron bolster shading (#2b2638 / #3f3a4f) on 640x360', () => {
    const comp = new DualBufferCompositor({ createCanvas: null });
    const choreo = new BattleChoreographer({
      clock: new MasterClock({ initialPhase: 'ACTION_CINEMATIC' }),
      pools: createRenderPools(),
      attackerWeapon: 'sword',
    });
    const snap = choreo.getSnapshot();
    const hand = snap.attacker.frame.sockets.hand_main;
    const zeroOffset = -(hand.angleRad - 0.55);

    comp.clear('#ffffff');
    renderMeleeWeapon(comp, {
      weaponId: 'sword',
      sockets: snap.attacker.frame.sockets,
      frame: snap.attacker.frame,
      facing: 1,
      biomeRimHex: '#a3b3cc',
      slot: 'equipped',
      perspectiveState: 'profile',
      customOriginX: 160,
      customOriginY: 160,
      swingAngleOffsetRad: zeroOffset,
      aimElevationRad: 0,
    });

    const ox = toPx(160);
    const oy = toPx(160);
    const inkAbgr = hexToAbgr('#08070d');
    const bolsterDark = hexToAbgr('#2b2638');
    const bolsterLit = hexToAbgr('#3f3a4f');
    const bgAbgr = hexToAbgr('#ffffff');
    let bolsterPx = 0;
    let guardInkPx = 0;
    let guardMetalPx = 0;
    let solidBlackCorePx = 0;

    for (let dy = -9; dy <= 9; dy += 1) {
      for (let dx = 1; dx <= 6; dx += 1) {
        const idx = (oy + dy) * comp.width + (ox + dx);
        const px = comp.colorPixels[idx] ?? 0;
        if (px === bgAbgr) continue;
        if (px === bolsterDark || px === bolsterLit) bolsterPx += 1;
        if (px === inkAbgr) {
          guardInkPx += 1;
          const up = comp.colorPixels[idx - comp.width] ?? 0;
          const dn = comp.colorPixels[idx + comp.width] ?? 0;
          const lt = comp.colorPixels[idx - 1] ?? 0;
          const rt = comp.colorPixels[idx + 1] ?? 0;
          if (up === inkAbgr && dn === inkAbgr && lt === inkAbgr && rt === inkAbgr) {
            solidBlackCorePx += 1;
          }
        } else {
          guardMetalPx += 1;
        }
      }
    }

    expect(bolsterPx).toBeGreaterThanOrEqual(4);
    expect(guardMetalPx).toBeGreaterThan(guardInkPx * 0.75);
    expect(solidBlackCorePx).toBe(0);
  });
});
