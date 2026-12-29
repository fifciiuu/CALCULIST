import { describe, expect, it } from 'vitest';
import type { WeaponId } from '../src/core/combat/combat_types.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, BIOMES } from '../src/data/biomes.ts';
import {
  ASTRAL_ORB_REFORM_DURATION_MS,
  ASTRAL_ORB_TORSO_CLEARANCE_PX,
} from '../src/presentation/battle/astral_orb_runner.ts';
import { renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import type { BattleSceneSnapshot } from '../src/presentation/battle/battle_types.ts';
import { BattleChoreographer } from '../src/presentation/battle/choreographer.ts';
import { createDefenderCueTracker } from '../src/presentation/battle/defender_cue_runner.ts';
import {
  FLOATING_CASTER_MAX_ALTITUDE_PX,
  FLOATING_CASTER_MIN_ALTITUDE_PX,
  MAX_SECONDARY_NODES_PER_FIGHTER,
} from '../src/presentation/physics/secondary_motion.ts';
import { renderAstralOrbReformCondensation } from '../src/presentation/render/astral_orb_fx.ts';
import {
  DualBufferCompositor,
  INTERNAL_FLOOR_Y,
  hexToAbgr,
} from '../src/presentation/render/compositor.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import {
  computeSteppedMotionEchoOffsetPx,
  renderSecondaryBackLayer,
  renderSecondaryFrontLayer,
  renderSecondaryGroundWake,
  renderSecondaryMotionBlur,
} from '../src/presentation/render/secondary_motion_renderer.ts';
import { SKELETON_ARCHETYPE_IDS } from '../src/presentation/render/skeletons.ts';

function stepChoreo(
  clock: MasterClock,
  choreo: BattleChoreographer,
  durationMs: number,
  stepMs = 8,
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

describe('Pass 2B-PHYS-6b — 1. Astral Orb Final 3 Fixes (Release/Reform, Forward Clearance & Swap Cleanup)', () => {
  it('hides handheld orb on Normal/Graze/Whiff launch (and Crit split) and plays ~240ms Cosmic Reform Condensation directly in front of palms', () => {
    expect(ASTRAL_ORB_REFORM_DURATION_MS).toBeGreaterThanOrEqual(220);
    expect(ASTRAL_ORB_REFORM_DURATION_MS).toBeLessThanOrEqual(260);

    for (const verdict of ['Normal', 'Graze', 'Whiff', 'Crit'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'astral_orb' });
      choreo.playMeleeAction({ weaponId: 'astral_orb', verdict, damageType: 'MAGIC', targetHp: 600, targetMaxHp: 600 });

      let sawInFlightHidden = false;
      let sawDuplicateOrbInFlight = false;
      let sawReform = false;
      let reformMinP = 1;
      let reformMaxP = 0;
      let sawReformedVisible = false;

      stepChoreo(clock, choreo, verdict === 'Crit' ? 3200 : 1800, 8, { now: 1000 }, (s) => {
        const orbScene = s.ranged?.astralOrb;
        if (!orbScene) return;
        const inFlight =
          verdict === 'Crit'
            ? orbScene.critShards.length > 0 || orbScene.collapsingStar !== null
            : orbScene.spheres.length > 0;
        if (inFlight && orbScene.orb) {
          if (orbScene.orb.hidden) sawInFlightHidden = true;
          else sawDuplicateOrbInFlight = true;
        }
        if (orbScene.reform) {
          sawReform = true;
          reformMinP = Math.min(reformMinP, orbScene.reform.progress);
          reformMaxP = Math.max(reformMaxP, orbScene.reform.progress);
          expect((orbScene.reform.x - s.attacker.x) * s.attacker.facing).toBeGreaterThanOrEqual(ASTRAL_ORB_TORSO_CLEARANCE_PX - 1e-4);
        }
        if (sawReform && orbScene.orb && !orbScene.orb.hidden) {
          sawReformedVisible = true;
        }
      });

      expect(sawInFlightHidden, `${verdict} handheld orb never hid during flight`).toBe(true);
      expect(sawDuplicateOrbInFlight, `${verdict} left duplicate handheld orb in palm during flight`).toBe(false);
      expect(sawReform, `${verdict} never played Cosmic Reform Condensation`).toBe(true);
      expect(reformMinP, `${verdict} reform started late`).toBeLessThan(0.25);
      expect(reformMaxP, `${verdict} reform stopped early`).toBeGreaterThan(0.8);
      expect(sawReformedVisible, `${verdict} orb did not become visible after reform`).toBe(true);
      expect(choreo.getSnapshot().ranged?.astralOrb?.orb?.hidden).toBe(false);
    }

    const comp = new DualBufferCompositor({ createCanvas: null });
    comp.clear('#0b0a10');
    renderAstralOrbReformCondensation(comp, { x: 140, y: 185, progress: 0.35, isCritOverdrive: false });
    expect(comp.countLitPixels()).toBeGreaterThan(10);
    comp.clear('#0b0a10');
    renderAstralOrbReformCondensation(comp, { x: 140, y: 185, progress: 0.78, isCritOverdrive: true });
    expect(comp.countLitPixels()).toBeGreaterThan(10);
  });

  it('enforces (orbX - heroRootX) * facing >= 4.0 across full Normal, Crit, Graze, Whiff, and Flourish timelines (never behind Hero back)', () => {
    for (const lanePreset of ['desktop', 'portrait'] as const) {
      for (const verdict of ['Normal', 'Crit', 'Graze', 'Whiff'] as const) {
        const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
        const choreo = new BattleChoreographer({ clock, pools: createRenderPools(), attackerWeapon: 'astral_orb', lanePreset });
        choreo.playMeleeAction({ weaponId: 'astral_orb', verdict, damageType: 'MAGIC', targetHp: 600, targetMaxHp: 600 });
        let minClearance = Number.POSITIVE_INFINITY;
        stepChoreo(clock, choreo, verdict === 'Crit' ? 3200 : 1850, 6, { now: 1000 }, (s) => {
          const orb = s.ranged?.astralOrb?.orb;
          if (!orb) return;
          const clearance = (orb.x - s.attacker.x) * s.attacker.facing;
          minClearance = Math.min(minClearance, clearance);
          expect(clearance, `${lanePreset}/${verdict} orb drifted behind torso`).toBeGreaterThanOrEqual(ASTRAL_ORB_TORSO_CLEARANCE_PX - 1e-4);
        });
        expect(minClearance).toBeGreaterThanOrEqual(ASTRAL_ORB_TORSO_CLEARANCE_PX - 1e-4);
      }
    }
  });

  it('clears all weapon-owned motes/dust immediately on [X] Glow-Swap away from Astral Orb and all other ranged weapons (0 lingering particles on Sword)', () => {
    const rangedWeapons: readonly WeaponId[] = ['astral_orb', 'tome', 'wand', 'bow', 'throwing_daggers'];
    for (const fromWeapon of rangedWeapons) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: fromWeapon, holsterWeapon: 'sword' });
      const tRef = { now: 1000 };

      stepChoreo(clock, choreo, 500, 12, tRef);
      if (fromWeapon === 'astral_orb') {
        expect(choreo.getSnapshot().ranged?.astralOrb?.cosmicMotes.length ?? 0).toBeGreaterThan(0);
      } else if (fromWeapon === 'tome') {
        expect(choreo.getSnapshot().ranged?.tome?.runicMotes.length ?? 0).toBeGreaterThan(0);
      }

      choreo.playEquipSwap('sword', true, 'standard');
      stepChoreo(clock, choreo, 700, 10, tRef, (s) => {
        if (s.attacker.weaponId === 'sword') {
          expect(s.ranged?.astralOrb?.cosmicMotes ?? [], `${fromWeapon}->sword orb motes`).toHaveLength(0);
          expect(s.ranged?.tome?.runicMotes ?? [], `${fromWeapon}->sword tome motes`).toHaveLength(0);
          expect(s.ranged?.astralOrb ?? null, `${fromWeapon}->sword orb snapshot`).toBeNull();
          expect(s.ranged?.tome ?? null, `${fromWeapon}->sword tome snapshot`).toBeNull();
        }
      });

      stepChoreo(clock, choreo, 1000, 16, tRef, (s) => {
        expect(s.attacker.weaponId).toBe('sword');
        expect(s.ranged, `${fromWeapon}->sword lingering ranged scene`).toBeNull();
      });

      const directClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const directChoreo = new BattleChoreographer({ clock: directClock, pools: createRenderPools(), attackerWeapon: fromWeapon });
      stepChoreo(directClock, directChoreo, 400, 12, { now: 1000 });
      directChoreo.setAttackerWeapon('sword');
      expect(directChoreo.getSnapshot().ranged).toBeNull();
    }
  });
});

describe('Pass 2B-PHYS-6b/6c — 2. Live Native-Hz Verlet Capes/Robes, 0px Pinning, Corridor Breeze, Cutout Holes & 0 Base Pendulums', () => {
  it('enforces <= 16 nodes/fighter & 0 hip pendulums across all 5 base skeletons, clamps nodes <= ARENA_FLOOR_Y & 0 pixels below INTERNAL_FLOOR_Y=288, and renders torn cutout holes', () => {
    const bgHex = '#101018';
    const bgAbgr = hexToAbgr(bgHex);
    const comp = new DualBufferCompositor({ createCanvas: null });

    for (const arch of SKELETON_ARCHETYPE_IDS) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'greatsword', defenderArchetype: arch });
      const tRef = { now: 1000 };

      stepChoreo(clock, choreo, 300, 10, tRef);
      const sec = choreo.getSnapshot().secondaryMotion!;
      expect(sec.ambientPhysics).toBe(true);
      expect(sec.attacker.usedNodes).toBeLessThanOrEqual(MAX_SECONDARY_NODES_PER_FIGHTER);
      expect(sec.defender.usedNodes).toBeLessThanOrEqual(MAX_SECONDARY_NODES_PER_FIGHTER);
      expect(sec.attacker.usedNodes).toBeGreaterThan(0);
      expect(sec.defender.usedNodes).toBeGreaterThan(0);
      expect(sec.attacker.chains.some((c) => c.kind === 'pendulum'), `${arch} attacker hip pendulum`).toBe(false);
      expect(sec.defender.chains.some((c) => c.kind === 'pendulum'), `${arch} defender hip pendulum`).toBe(false);

      choreo.playMeleeAction({ weaponId: 'greatsword', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });
      let checkedFloorPixels = false;
      stepChoreo(clock, choreo, 2600, 16, tRef, (s) => {
        const sm = s.secondaryMotion!;
        for (const fighterSec of [sm.attacker, sm.defender]) {
          for (const ch of fighterSec.chains) {
            for (let i = 0; i < ch.nodeCount; i += 1) {
              if ((ch.nodesXY[i * 2 + 1] ?? 0) > ARENA_FLOOR_Y + 1e-4) {
                throw new Error(`${arch}:${ch.role} node ${i} below ARENA_FLOOR_Y`);
              }
            }
          }
        }
        if (!checkedFloorPixels && s.defender.collapseProgress > 0.2) {
          checkedFloorPixels = true;
          comp.clear(bgHex);
          renderSecondaryBackLayer(comp, sm.defender, s.defender, BIOMES[0]!.palette.rimLight, 0, 0);
          renderSecondaryFrontLayer(comp, sm.defender, s.defender, BIOMES[0]!.palette.rimLight, 0, 0);
          let subFloorPixels = 0;
          for (let y = INTERNAL_FLOOR_Y + 1; y < comp.height; y += 1) {
            const row = y * comp.width;
            for (let x = 0; x < comp.width; x += 1) {
              if (comp.colorPixels[row + x] !== bgAbgr) subFloorPixels += 1;
            }
          }
          expect(subFloorPixels, `${arch} sub-floor pixels`).toBe(0);
          expect(comp.countLitPixels(), `${arch} mundane cloth bloated lightBuf`).toBe(0);
        }
      });
      expect(checkedFloorPixels, `${arch} never entered knockdown`).toBe(true);

      choreo.setWearOverride('tattered');
      stepChoreo(clock, choreo, 400, 16, tRef);
      const tattScene = choreo.getSnapshot();
      const tattSnap = tattScene.secondaryMotion!;
      const cloth = tattSnap.attacker.chains.find((c) => c.kind === 'cloth')!;
      expect(cloth.isTatteredSplitActive).toBe(true);
      if (arch === 'Humanoid') {
        comp.clear(bgHex);
        renderSecondaryBackLayer(comp, tattSnap.attacker, tattScene.attacker, BIOMES[0]!.palette.rimLight, 0, 0);
        let cutoutBackdropHits = 0;
        for (let y = 1; y < INTERNAL_FLOOR_Y; y += 1) {
          for (let x = 1; x < comp.width - 1; x += 1) {
            if (comp.colorPixels[y * comp.width + x] !== bgAbgr) continue;
            let leftPainted = false; let rightPainted = false; let upPainted = false; let downPainted = false;
            for (let d = 1; d <= 8; d += 1) {
              if (x - d >= 0 && comp.colorPixels[y * comp.width + (x - d)] !== bgAbgr) leftPainted = true;
              if (x + d < comp.width && comp.colorPixels[y * comp.width + (x + d)] !== bgAbgr) rightPainted = true;
              if (y - d >= 0 && comp.colorPixels[(y - d) * comp.width + x] !== bgAbgr) upPainted = true;
              if (y + d < comp.height && comp.colorPixels[(y + d) * comp.width + x] !== bgAbgr) downPainted = true;
            }
            if (leftPainted && rightPainted && upPainted && downPainted) cutoutBackdropHits += 1;
          }
        }
        expect(cutoutBackdropHits, 'tattered cutout tear holes should reveal backdrop inside cloak hull').toBeGreaterThan(0);
      }
    }
  });

  it('pins cape root 0.00px to live shoulder socket with bounded stretch across Sword/Greatsword/Spear dashes & back-hops at 0.25X and 1.0X, and ripples subtly in idle breeze', () => {
    for (const timeScale of [0.25, 1.0] as const) {
      for (const weaponId of ['sword', 'greatsword', 'spear'] as const) {
        const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale });
        const choreo = new BattleChoreographer({ clock, pools: createRenderPools(), attackerWeapon: weaponId });
        choreo.playMeleeAction({ weaponId, verdict: 'Normal', targetHp: 600, targetMaxHp: 600 });
        const maxRestLen = 5.3;
        let peakRootErr = 0;
        let peakSegRatio = 0;
        let sawFastMotion = false;
        stepChoreo(clock, choreo, timeScale === 0.25 ? 6400 : 1800, 12, { now: 1000 }, (s) => {
          if (Math.abs(s.attacker.velocityX ?? 0) > 220) sawFastMotion = true;
          const cape = s.secondaryMotion!.attacker.chains.find((c) => c.kind === 'cloth')!;
          const err = Math.hypot(cape.nodesXY[0]! - cape.anchorX, cape.nodesXY[1]! - cape.anchorY);
          peakRootErr = Math.max(peakRootErr, err);
          for (let i = 1; i < cape.nodeCount; i += 1) {
            const seg = Math.hypot(
              cape.nodesXY[i * 2]! - cape.nodesXY[(i - 1) * 2]!,
              cape.nodesXY[i * 2 + 1]! - cape.nodesXY[(i - 1) * 2 + 1]!,
            );
            peakSegRatio = Math.max(peakSegRatio, seg / maxRestLen);
          }
        });
        expect(sawFastMotion, `${weaponId}@${timeScale}x fast dash/hop`).toBe(true);
        expect(peakRootErr, `${weaponId}@${timeScale}x cape root detachment`).toBeLessThanOrEqual(0.01);
        expect(peakSegRatio, `${weaponId}@${timeScale}x max segment stretch`).toBeLessThanOrEqual(1.15);
      }
    }

    const breezeClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const breezeChoreo = new BattleChoreographer({ clock: breezeClock, pools: createRenderPools(), attackerWeapon: 'sword' });
    let minTipX = Number.POSITIVE_INFINITY;
    let maxTipX = Number.NEGATIVE_INFINITY;
    stepChoreo(breezeClock, breezeChoreo, 1800, 16, { now: 1000 }, (s) => {
      const tipX = s.secondaryMotion!.attacker.chains[0]!.nodesXY[6]!;
      minTipX = Math.min(minTipX, tipX);
      maxTipX = Math.max(maxTipX, tipX);
    });
    expect(maxTipX - minTipX, 'idle corridor breeze should visibly ripple cape').toBeGreaterThan(0.8);

    const staticClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const staticChoreo = new BattleChoreographer({ clock: staticClock, pools: createRenderPools(), attackerWeapon: 'sword' });
    staticChoreo.setAmbientPhysics(false);
    const baseTipX = staticChoreo.getSnapshot().secondaryMotion!.attacker.chains[0]!.nodesXY[6]!;
    stepChoreo(staticClock, staticChoreo, 1000, 16, { now: 1000 }, (s) => {
      expect(Math.abs(s.secondaryMotion!.attacker.chains[0]!.nodesXY[6]! - baseTipX)).toBeLessThan(0.25);
    });
  });

  it('displaces both fighters cloth on Crit shockwave, creeps at 0.08x in hitstop, locks 0 flutter when dead-frozen, and bypasses cleanly when ambientPhysics is false', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'sword', defenderArchetype: 'Humanoid' });
    const tRef = { now: 1000 };
    stepChoreo(clock, choreo, 400, 10, tRef);

    const beforeDefTipX = choreo.getSnapshot().secondaryMotion!.defender.chains[0]!.nodesXY[6]!;
    choreo.getSecondaryMotionRuntime().injectShockwave(240, 195, 360, 220);
    stepChoreo(clock, choreo, 260, 10, tRef);
    const afterDefTipX = choreo.getSnapshot().secondaryMotion!.defender.chains[0]!.nodesXY[6]!;
    expect(afterDefTipX).toBeGreaterThan(beforeDefTipX + 1.5);

    const hsClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const hsChoreo = new BattleChoreographer({ clock: hsClock, pools: createRenderPools(), attackerWeapon: 'greatsword' });
    hsChoreo.playMeleeAction({ weaponId: 'greatsword', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });
    let hitstopMicroDelta = 0;
    let prevHs = false;
    let prevMicro = 0;
    let hitstopTicks = 0;
    stepChoreo(hsClock, hsChoreo, 3200, 12, { now: 1000 }, (s, hs) => {
      const ms = s.secondaryMotion!.microStepCount;
      if (hs) {
        hitstopTicks += 1;
        if (prevHs) hitstopMicroDelta += ms - prevMicro;
      }
      prevHs = hs;
      prevMicro = ms;
    });
    expect(hitstopTicks).toBeGreaterThanOrEqual(8);
    expect(hitstopMicroDelta).toBeGreaterThanOrEqual(1);
    expect(hitstopMicroDelta).toBeLessThanOrEqual(Math.ceil(hitstopTicks * 0.25));

    const dClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const dChoreo = new BattleChoreographer({ clock: dClock, pools: createRenderPools(), attackerWeapon: 'sword', defenderArchetype: 'ColossalPinnacle' });
    dChoreo.playMeleeAction({ weaponId: 'sword', verdict: 'Normal', forceLethal: true, targetHp: 20, targetMaxHp: 200 });
    const dtRef = { now: 1000 };
    stepChoreo(dClock, dChoreo, 2600, 12, dtRef);
    const deadSnap = dChoreo.getSnapshot();
    expect(deadSnap.deathBeat).toBe('flat');
    expect(deadSnap.secondaryMotion!.defender.deadFrozen).toBe(true);
    const refNodes = Array.from(deadSnap.secondaryMotion!.defender.chains[0]!.nodesXY);
    stepChoreo(dClock, dChoreo, 1000, 16, dtRef, (s) => {
      const cur = s.secondaryMotion!.defender.chains[0]!.nodesXY;
      for (let i = 0; i < refNodes.length; i += 1) {
        expect(cur[i]).toBe(refNodes[i]);
      }
    });

    const offClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const offChoreo = new BattleChoreographer({ clock: offClock, pools: createRenderPools(), attackerWeapon: 'sword' });
    offChoreo.setAmbientPhysics(false);
    const sBefore = offChoreo.getSnapshot().secondaryMotion!;
    const clothBefore = sBefore.clothStepCount;
    const microBefore = sBefore.microStepCount;
    offChoreo.playMeleeAction({ weaponId: 'sword', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });
    stepChoreo(offClock, offChoreo, 1200, 12, { now: 1000 }, (s) => {
      expect(s.secondaryMotion!.ambientPhysics).toBe(false);
      expect(s.secondaryMotion!.attacker.motionBlur.echoCount).toBe(0);
    });
    expect(offChoreo.getSnapshot().secondaryMotion!.clothStepCount).toBe(clothBefore);
    expect(offChoreo.getSnapshot().secondaryMotion!.microStepCount).toBe(microBefore);

    const scrubClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const scrubChoreo = new BattleChoreographer({ clock: scrubClock, pools: createRenderPools(), attackerWeapon: 'sword' });
    const runTo = (tStart: number): number[] => {
      scrubClock.setPaused(true);
      scrubChoreo.playMeleeAction({ weaponId: 'sword', verdict: 'Normal', targetHp: 500, targetMaxHp: 500 });
      scrubClock.setPaused(false);
      stepChoreo(scrubClock, scrubChoreo, 600, 10, { now: tStart });
      return Array.from(scrubChoreo.getSnapshot().secondaryMotion!.attacker.chains[0]!.nodesXY);
    };
    const passA = runTo(1000);
    const passB = runTo(4000);
    for (let i = 0; i < passA.length; i += 1) expect(passB[i]!).toBeCloseTo(passA[i]!, 5);
  });
});

describe('Pass 2B-PHYS-6b — 3. FloatingCaster Hover Wake, Knockdown Shutdown & 240ms Arcane Re-Ignition Lift', () => {
  it('cruises in [8, 12]px with colorBuf ground-wake (emitsBootDust: false), shuts down on Greatsword Pancake, lifts via 240ms palm-pulse Arcane Re-Ignition, and freezes dead on lethal', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'greatsword', defenderArchetype: 'FloatingCaster' });
    const tRef = { now: 1000 };

    let sawCruiseWake = false;
    stepChoreo(clock, choreo, 500, 12, tRef, (s) => {
      const hv = s.secondaryMotion!.defender.hover;
      expect(hv.active).toBe(true);
      expect(hv.emitsBootDust).toBe(false);
      expect(hv.altitudePx).toBeGreaterThanOrEqual(FLOATING_CASTER_MIN_ALTITUDE_PX - 0.15);
      expect(hv.altitudePx).toBeLessThanOrEqual(FLOATING_CASTER_MAX_ALTITUDE_PX + 0.15);
      if (hv.groundWakeIntensity > 0.2) sawCruiseWake = true;
    });
    expect(sawCruiseWake).toBe(true);

    const wakeComp = new DualBufferCompositor({ createCanvas: null });
    wakeComp.clear('#0b0a10');
    const cruiseSnap = choreo.getSnapshot();
    renderSecondaryGroundWake(wakeComp, cruiseSnap.secondaryMotion, cruiseSnap.attacker, cruiseSnap.defender, 0, 0);
    expect(wakeComp.countLitPixels()).toBe(0);

    choreo.playMeleeAction({ weaponId: 'greatsword', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });
    let sawHoverShutdown = false;
    let sawReignition = false;
    let sawPalmPulse = false;
    let sawRobePeelTrailing = false;

    stepChoreo(clock, choreo, 4400, 10, tRef, (s) => {
      const hv = s.secondaryMotion!.defender.hover;
      if (hv.suspensionDisabled && hv.altitudePx <= 0.1) sawHoverShutdown = true;
      if (hv.reignitionActive) {
        sawReignition = true;
        if (hv.palmPulseActive) sawPalmPulse = true;
        const bodyFrac = hv.altitudePx / 10;
        if (bodyFrac > 0.25 && hv.robeHemLiftProgress < bodyFrac) sawRobePeelTrailing = true;
      }
    });
    expect(sawHoverShutdown).toBe(true);
    expect(sawReignition).toBe(true);
    expect(sawPalmPulse).toBe(true);
    expect(sawRobePeelTrailing).toBe(true);
    expect(choreo.getSnapshot().secondaryMotion!.defender.hover.altitudePx).toBeGreaterThanOrEqual(FLOATING_CASTER_MIN_ALTITUDE_PX - 0.2);

    for (const lethalWeapon of ['sword', 'greatsword'] as const) {
      const lClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const lChoreo = new BattleChoreographer({ clock: lClock, pools: createRenderPools(), attackerWeapon: lethalWeapon, defenderArchetype: 'FloatingCaster' });
      lChoreo.playMeleeAction({ weaponId: lethalWeapon, verdict: lethalWeapon === 'greatsword' ? 'Crit' : 'Normal', forceLethal: true, targetHp: 20, targetMaxHp: 200 });
      const ltRef = { now: 1000 };
      stepChoreo(lClock, lChoreo, 3600, 12, ltRef);
      const flat = lChoreo.getSnapshot();
      expect(flat.deathBeat, lethalWeapon).toBe('flat');
      expect(flat.secondaryMotion!.defender.deadFrozen, lethalWeapon).toBe(true);
      expect(flat.secondaryMotion!.defender.hover.altitudePx, lethalWeapon).toBe(0);
      expect(flat.secondaryMotion!.defender.hover.groundWakeIntensity, lethalWeapon).toBe(0);
      const frozenRobe = Array.from(flat.secondaryMotion!.defender.chains[0]!.nodesXY);
      stepChoreo(lClock, lChoreo, 1000, 16, ltRef, (s) => {
        expect(s.secondaryMotion!.defender.hover.altitudePx).toBe(0);
        expect(s.secondaryMotion!.defender.hover.groundWakeIntensity).toBe(0);
        expect(Array.from(s.secondaryMotion!.defender.chains[0]!.nodesXY)).toEqual(frozenRobe);
      });
    }
  });
});

describe('Pass 2B-PHYS-6b — 4. Velocity-Gated Stepped Motion Blur & < 1.0 ms/frame Budget', () => {
  it('emits 0 echoes during idle/windup/walk-back, 1 dark colorBuf-only trailing echo on fast melee dashes/cleaves, and 0 double-stacking on Bow/Daggers', () => {
    const meleeWeapons: readonly WeaponId[] = ['sword', 'axe', 'greatsword', 'spear', 'gauntlets'];
    for (const weaponId of meleeWeapons) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: weaponId });
      const tRef = { now: 1000 };

      stepChoreo(clock, choreo, 300, 12, tRef, (s) => {
        expect(s.secondaryMotion!.attacker.motionBlur.echoCount, `${weaponId} idle echo`).toBe(0);
      });

      const script = choreo.playMeleeAction({ weaponId, verdict: 'Normal', targetHp: 600, targetMaxHp: 600 });
      let sawWindupEcho = false;
      let sawDashOrSwingEcho = false;
      let echoSnap: BattleSceneSnapshot | null = null;
      stepChoreo(clock, choreo, 1600, 8, tRef, (s) => {
        const mb = s.secondaryMotion!.attacker.motionBlur;
        if (s.actionRunning && s.actionElapsedMs < script.windupMs && mb.echoCount > 0) sawWindupEcho = true;
        if (mb.echoCount > 0) {
          expect(mb.echoCount, `${weaponId} melee echo cap`).toBe(1);
          expect(mb.echoes[0].isDarkTrailingEdge, `${weaponId} dark trailing edge`).toBe(true);
          expect(Number.isInteger(mb.echoes[0].offsetX)).toBe(true);
          expect(Number.isInteger(mb.echoes[0].offsetY)).toBe(true);
          const off = computeSteppedMotionEchoOffsetPx(mb.echoes[0]);
          const distPx = Math.hypot(off.dx, off.dy);
          expect(distPx, `${weaponId} tight echo distance`).toBeGreaterThanOrEqual(2);
          expect(distPx, `${weaponId} tight echo distance`).toBeLessThanOrEqual(10);
          sawDashOrSwingEcho = true;
          if (!echoSnap) echoSnap = s;
        }
      });

      expect(sawWindupEcho, `${weaponId} windup echo`).toBe(false);
      expect(sawDashOrSwingEcho, `${weaponId} never emitted dash/swing echo`).toBe(true);

      const blurComp = new DualBufferCompositor({ createCanvas: null });
      blurComp.clear('#0b0a10');
      renderSecondaryMotionBlur(blurComp, echoSnap!.secondaryMotion, echoSnap!.attacker, echoSnap!.defender, BIOMES[0]!.palette.rimLight, 0, 0);
      expect(blurComp.countLitPixels(), `${weaponId} motion blur bloated lightBuf`).toBe(0);
    }

    for (const rangedWep of ['bow', 'throwing_daggers'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const choreo = new BattleChoreographer({ clock, pools: createRenderPools(), attackerWeapon: rangedWep });
      choreo.playMeleeAction({ weaponId: rangedWep, verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });
      stepChoreo(clock, choreo, 2200, 10, { now: 1000 }, (s) => {
        expect(s.secondaryMotion!.attacker.motionBlur.echoCount, `${rangedWep} double-stacked`).toBe(0);
      });
    }
  });

  it('stays well under 1.0 ms/frame combined secondary physics + runtime step across 1,000 live 2-fighter frames', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({
      clock, pools, attackerWeapon: 'sword', defenderArchetype: 'FloatingCaster',
    });
    const rt = choreo.getSecondaryMotionRuntime();
    const atkRig = choreo.getAttackerRig();
    const defRig = choreo.getDefenderRig();
    const stepInput = {
      attackerRig: atkRig,
      defenderRig: defRig,
      attackerWeapon: 'sword' as const,
      simDtMs: 1000 / 120,
      attackerVelocityX: 420,
      defenderVelocityX: -35,
      liveAction: null,
      clipTrailActive: true,
      defenderCue: createDefenderCueTracker(),
      defenderLaunch: { active: false, phase: 'air' as const, elapsedMs: 0, airDurationMs: 480, peakHeightPx: 18, landingEk: 0, postReturnWaitMs: 0, standUpDurationMs: 320, lethal: false, riseDustFired: false, startPose: null, airborneParams: null, airborneScratch: { offsetY: 0, vy: 0, phase: 'landed' as const, bodyPitchRad: 0, impactVelocityPxS: 0, landingEk: 0, totalDurationMs: 0 } },
      defenderCollapse: { active: false, elapsedMs: 0, beat: 'none' as const, kneelDustFired: false, flatDustFired: false, lastPoseBeat: '', groundedFlatLocked: false, lockedRootX: 0 },
      defenderDeathFlat: false,
      defenderHp: 45,
      defenderMaxHp: 180,
      pools,
    };

    for (let w = 0; w < 50; w += 1) rt.step(stepInput);
    const t0 = performance.now();
    for (let i = 0; i < 1000; i += 1) {
      if (i % 120 === 0) rt.injectShockwave(240, 195, 240, 180);
      rt.step(stepInput);
    }
    const elapsedMs = performance.now() - t0;
    const avgMs = elapsedMs / 1000;
    console.log(`[bench] 1,000 live SecondaryMotionRuntime frames: total=${elapsedMs.toFixed(4)}ms, perFrame=${avgMs.toFixed(6)}ms`);
    expect(avgMs).toBeLessThan(1.0);

    const comp = new DualBufferCompositor({ createCanvas: null });
    renderBattleScene(comp, choreo.getSnapshot(), { biome: BIOMES[0]!, pools });
    expect(comp.colorPixels.length).toBe(640 * 360);
  });
});
