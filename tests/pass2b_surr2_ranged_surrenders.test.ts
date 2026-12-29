import { describe, expect, it } from 'vitest';
import type { WeaponId } from '../src/core/combat/combat_types.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, BIOMES } from '../src/data/biomes.ts';
import { renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import type { BattleSceneSnapshot, MeleeVerdict } from '../src/presentation/battle/battle_types.ts';
import { BattleChoreographer } from '../src/presentation/battle/choreographer.ts';
import { resolveFighterWeaponAngleRad } from '../src/presentation/battle/flourish_overlay.ts';
import type { AnatomyViolation } from '../src/presentation/physics/anatomy_constraints.ts';
import { RANGED_WEAPON_IDS, type RangedWeaponId } from '../src/presentation/physics/ranged_contact_solver.ts';
import { sampleAnimClip } from '../src/presentation/render/anim_clip.ts';
import { applySampledClipToRig } from '../src/presentation/render/clips/clip_playback.ts';
import { DEFAULT_WEAPON_CLIP_REGISTRY } from '../src/presentation/render/clips/clip_registry.ts';
import {
  SPEAR_SURRENDER_CLIP, SPEAR_SURRENDER_RELEASE_MS,
} from '../src/presentation/render/clips/melee_surrender_clips.ts';
import {
  ASTRAL_ORB_SURRENDER_DIM_END_MS, ASTRAL_ORB_SURRENDER_EMBER_CORE,
  BOW_SURRENDER_PROP_ANGLE_RAD, DAGGERS_SURRENDER_CROSS_HALF_OFFSET,
  DAGGERS_SURRENDER_FLIP_END_MS, DAGGERS_SURRENDER_PROP_ANGLE_RAD,
  RANGED_SURRENDER_KNEEL_META, TOME_SURRENDER_CLOSE_MS,
  WAND_SURRENDER_EXTINGUISH_END_MS, WAND_SURRENDER_RELEASE_MS, WAND_SURRENDER_SMOKE_START_MS,
} from '../src/presentation/render/clips/ranged_surrender_clips.ts';
import { DualBufferCompositor, INTERNAL_FLOOR_Y, hexToAbgr } from '../src/presentation/render/compositor.ts';
import { MELEE_WEAPON_IDS } from '../src/presentation/render/melee_poses.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import {
  getAstralOrbSurrenderCoreIntensity, getWandSurrenderTipEmber,
  sampleWandSurrenderSmokeCurl,
} from '../src/presentation/render/ranged_renderer.ts';
import { SkeletonRig } from '../src/presentation/render/skeletons.ts';
import {
  computePolearmShaftAxis, renderPinnedWorldWeapon,
} from '../src/presentation/render/weapon_renderer.ts';

const TAU = Math.PI * 2;
const BG_HEX = '#101018';
const BG_ABGR = hexToAbgr(BG_HEX);

function wrapAngleDiff(a: number, b: number): number {
  let d = b - a;
  while (d > Math.PI) d -= TAU;
  while (d <= -Math.PI) d += TAU;
  return Math.abs(d);
}

function stepChoreo(
  clock: MasterClock,
  choreo: BattleChoreographer,
  durationMs: number,
  stepMs = 8,
  nowRef = { now: 1000 },
  onStep?: (snap: BattleSceneSnapshot) => void,
): void {
  clock.step(nowRef.now);
  let remaining = durationMs;
  while (remaining > 0) {
    const dt = Math.min(stepMs, remaining);
    nowRef.now += dt;
    const tick = clock.step(nowRef.now);
    choreo.step(tick);
    onStep?.(choreo.getSnapshot());
    remaining -= dt;
  }
}

function countPaintedAndSubFloor(comp: DualBufferCompositor): { readonly painted: number; readonly subFloor: number } {
  let painted = 0;
  let subFloor = 0;
  for (let y = 0; y < comp.height; y += 1) {
    const row = y * comp.width;
    for (let x = 0; x < comp.width; x += 1) {
      if (comp.colorPixels[row + x] === BG_ABGR) continue;
      painted += 1;
      if (y > INTERNAL_FLOOR_Y) subFloor += 1;
    }
  }
  return { painted, subFloor };
}

describe('Pass 2B-SURR-2 — 1. Spear Surrender 270-500ms Pitch-Dip Snap Fix', () => {
  it('levels Spear strictly monotonically across 0..650ms with maxWeaponAngle <= +0.06 rad, bounded 16ms steps < 0.12 rad, VIOL 0 at 4ms, and < 0.5px / < 0.02 rad release at 0.25X & 1.0X', () => {
    const rig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: 114, floorY: ARENA_FLOOR_Y, facing: 1 });
    const violations: AnatomyViolation[] = [];
    let prevAngle = -Infinity;
    let maxWeaponAngle = -Infinity;
    let maxStep16 = 0;
    let angleAt16Prev: number | null = null;

    for (let t = 0; t <= SPEAR_SURRENDER_CLIP.durationMs; t += 4) {
      const sample = sampleAnimClip(SPEAR_SURRENDER_CLIP, t);
      applySampledClipToRig(rig, 'spear', sample, 0, 0, 0, 0, 0, violations);
      if (t < SPEAR_SURRENDER_RELEASE_MS) {
        const s = rig.getSockets();
        const axis = computePolearmShaftAxis(s.hand_main, s.hand_off, 1);
        maxWeaponAngle = Math.max(maxWeaponAngle, axis.angleRad);
        if (t <= 650) {
          expect(axis.angleRad, `Spear dipped downward at t=${t}ms`).toBeGreaterThanOrEqual(prevAngle - 0.005);
          prevAngle = axis.angleRad;
        }
        if (t % 16 === 0) {
          if (angleAt16Prev !== null) maxStep16 = Math.max(maxStep16, wrapAngleDiff(angleAt16Prev, axis.angleRad));
          angleAt16Prev = axis.angleRad;
        }
      }
    }

    expect(violations).toHaveLength(0);
    expect(maxWeaponAngle).toBeLessThanOrEqual(0.06);
    expect(maxStep16).toBeLessThan(0.12);

    for (const timeScale of [0.25, 1.0] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'spear' });
      choreo.setPhysicsTelemetryEnabled(true);
      const tRef = { now: 1000 };
      stepChoreo(clock, choreo, 160 / timeScale, 16, tRef);
      expect(choreo.requestSurrender()).toBe('started');

      let liveMaxAng = -Infinity;
      let liveMaxStep16 = 0;
      let lastAngle: number | null = null;
      let lastT = 0;
      let prePos: { x: number; y: number; ang: number } | null = null;
      let postPin: { x: number; y: number; ang: number } | null = null;
      let peakViol = 0;

      stepChoreo(clock, choreo, Math.ceil(1950 / timeScale), 16, tRef, (s) => {
        peakViol = Math.max(peakViol, choreo.getPhysicsTelemetry().violationCount);
        const t = s.surrenderElapsedMs;
        if (s.attacker.weaponId === 'spear' && t < SPEAR_SURRENDER_RELEASE_MS) {
          const hm = s.attacker.frame.sockets.hand_main;
          const ho = s.attacker.frame.sockets.hand_off;
          const ang = computePolearmShaftAxis(hm, ho, 1).angleRad;
          liveMaxAng = Math.max(liveMaxAng, ang);
          if (t >= 270 && t <= 500) {
            expect(ang, `Spear 270-500ms dip at ${timeScale}X t=${t.toFixed(1)}ms`).toBeLessThanOrEqual(0.06);
          }
          if (lastAngle !== null && t - lastT >= 15.5) {
            liveMaxStep16 = Math.max(liveMaxStep16, wrapAngleDiff(lastAngle, ang));
            lastAngle = ang;
            lastT = t;
          } else if (lastAngle === null) {
            lastAngle = ang;
            lastT = t;
          }
          if (t >= SPEAR_SURRENDER_RELEASE_MS - 16) prePos = { x: hm.x, y: hm.y, ang };
        }
        if (postPin === null && t >= SPEAR_SURRENDER_RELEASE_MS && s.pinnedWorldWeapon) {
          postPin = {
            x: s.pinnedWorldWeapon.worldX,
            y: s.pinnedWorldWeapon.worldY,
            ang: s.pinnedWorldWeapon.angleRad,
          };
        }
      });

      expect(peakViol, `Spear ${timeScale}X violations`).toBe(0);
      expect(liveMaxAng, `Spear ${timeScale}X max angle`).toBeLessThanOrEqual(0.06);
      expect(liveMaxStep16, `Spear ${timeScale}X 16ms step`).toBeLessThan(0.12);
      expect(prePos).not.toBeNull();
      expect(postPin).not.toBeNull();
      expect(Math.hypot(postPin!.x - prePos!.x, postPin!.y - prePos!.y)).toBeLessThan(0.5);
      expect(wrapAngleDiff(prePos!.ang, postPin!.ang)).toBeLessThan(0.02);
    }
  });
});

describe('Pass 2B-SURR-2 — 2. All 10/10 Registered Surrenders, 4ms VIOL 0, Release Continuity & Held Final Pose', () => {
  it('registers all 10/10 weapon surrender clips with 5 ranged clips in [1800, 2000]ms and VIOL 0 at 4ms steps', () => {
    const allTen: readonly WeaponId[] = [...MELEE_WEAPON_IDS, ...RANGED_WEAPON_IDS];
    expect(allTen).toHaveLength(10);
    for (const weaponId of allTen) {
      const clip = DEFAULT_WEAPON_CLIP_REGISTRY.getClip(weaponId, 'surrender');
      expect(clip, `${weaponId} missing surrender clip`).not.toBeNull();
      expect(clip!.verdictKey).toBe('surrender');
    }

    for (const weaponId of RANGED_WEAPON_IDS) {
      const clip = DEFAULT_WEAPON_CLIP_REGISTRY.getClip(weaponId, 'surrender')!;
      expect(clip.durationMs, `${weaponId} duration`).toBeGreaterThanOrEqual(1800);
      expect(clip.durationMs, `${weaponId} duration`).toBeLessThanOrEqual(2000);

      const rig = new SkeletonRig({ archetypeId: 'Humanoid', rootX: 114, floorY: ARENA_FLOOR_Y, facing: 1 });
      const violations: AnatomyViolation[] = [];
      for (let t = 0; t <= clip.durationMs; t += 4) {
        const sample = sampleAnimClip(clip, t);
        expect(sample.allowFloorBurial, `${weaponId}@${t}ms burial`).toBe(false);
        expect(sample.trailActive, `${weaponId}@${t}ms trail`).toBe(false);
        applySampledClipToRig(rig, weaponId, sample, 0, 0, 0, 0, 0, violations);
      }
      expect(violations, `${weaponId} 4ms violations: ${JSON.stringify(violations.slice(0, 3))}`).toHaveLength(0);
    }
  });

  it('delivers < 0.5px / < 0.02 rad release & cradle continuity, 0 sub-floor pixels, cape drape, gentle knee dust, and indefinite held pose across all 5 ranged weapons', () => {
    const comp = new DualBufferCompositor({ createCanvas: null });

    for (const weaponId of RANGED_WEAPON_IDS) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: weaponId });
      choreo.setPhysicsTelemetryEnabled(true);
      const tRef = { now: 1000 };
      stepChoreo(clock, choreo, 180, 16, tRef);

      expect(choreo.requestSurrender()).toBe('started');
      const meta = RANGED_SURRENDER_KNEEL_META[weaponId];

      let preRelease: { x: number; y: number; ang: number; x2?: number; y2?: number; ang2?: number } | null = null;
      let postPinned: { x: number; y: number; ang: number } | null = null;
      let peakViol = 0;
      let maxFx = 0;
      let sawBlood = false;

      stepChoreo(clock, choreo, 2100, 10, tRef, (s) => {
        expect(s.blackBars).toBe(false);
        expect(s.floorBurial).toBeNull();
        expect(s.slashArcs).toHaveLength(0);
        peakViol = Math.max(peakViol, choreo.getPhysicsTelemetry().violationCount);
        maxFx = Math.max(maxFx, pools.getTelemetry().combatFx.activeCount);
        if (pools.bloodPool.getActiveCount() > 0) sawBlood = true;

        const atkCloth = s.secondaryMotion!.attacker.chains.find((c) => c.kind === 'cloth')!;
        for (let i = 0; i < atkCloth.nodeCount; i += 1) {
          expect(atkCloth.nodesXY[i * 2 + 1]!, `${weaponId} cloth below floor`).toBeLessThanOrEqual(ARENA_FLOOR_Y + 1e-4);
        }

        if (meta.releaseMs !== null) {
          if (s.surrenderElapsedMs >= meta.releaseMs - 14 && s.surrenderElapsedMs < meta.releaseMs && s.attacker.weaponId !== null) {
            const hm = s.attacker.frame.sockets.hand_main;
            const ho = s.attacker.frame.sockets.hand_off;
            if (weaponId === 'wand') {
              preRelease = { x: hm.x, y: hm.y, ang: resolveFighterWeaponAngleRad(s.attacker) };
            } else if (weaponId === 'tome') {
              const g = s.ranged?.tome?.grimoire;
              preRelease = { x: g?.x ?? 0, y: g?.y ?? 0, ang: (1 - (g?.flatLayT ?? 0)) * -0.18 };
            } else if (weaponId === 'bow') {
              const bw = s.ranged?.bow?.weapon;
              preRelease = { x: bw?.gripX ?? 0, y: bw?.gripY ?? 0, ang: bw?.aimAngleRad ?? 0 };
            } else if (weaponId === 'throwing_daggers') {
              const dw = s.ranged?.daggers?.weapon;
              const effA = dw ? (dw.mainReverseGrip ? dw.mainAngleRad + Math.PI : dw.mainAngleRad) : 0;
              const effB = dw ? (dw.offReverseGrip ? dw.offAngleRad + Math.PI : dw.offAngleRad) : 0;
              preRelease = { x: hm.x, y: hm.y, ang: effA, x2: ho.x, y2: ho.y, ang2: effB };
            }
          }
          if (postPinned === null && s.surrenderElapsedMs >= meta.releaseMs && s.pinnedWorldWeapon) {
            postPinned = {
              x: s.pinnedWorldWeapon.worldX,
              y: s.pinnedWorldWeapon.worldY,
              ang: s.pinnedWorldWeapon.angleRad,
            };
          }
        }
      });

      expect(peakViol, `${weaponId} live violations`).toBe(0);
      expect(sawBlood, `${weaponId} blood forbidden`).toBe(false);
      expect(maxFx, `${weaponId} max gentle knee dust`).toBeLessThanOrEqual(4);

      const finalSnap = choreo.getSnapshot();
      expect(finalSnap.surrenderRunning).toBe(true);
      expect(finalSnap.surrenderHeld).toBe(true);
      expect(finalSnap.surrender.status).toBe('held');
      expect(finalSnap.attacker.frame.pose.headNodRad).toBeGreaterThanOrEqual(0.30);
      expect(finalSnap.attacker.frame.frontLegLocal.kneeY, `${weaponId} rear knee grounded`).toBeGreaterThanOrEqual(-2.2);
      expect(finalSnap.attacker.frame.backLegLocal.kneeY, `${weaponId} front knee raised`).toBeLessThanOrEqual(-6.5);

      if (weaponId === 'astral_orb') {
        expect(finalSnap.pinnedWorldWeapon).toBeNull();
        expect(finalSnap.attacker.weaponId).toBe('astral_orb');
        const orb = finalSnap.ranged?.astralOrb?.orb;
        expect(orb).not.toBeNull();
        const hm = finalSnap.attacker.frame.sockets.hand_main;
        const ho = finalSnap.attacker.frame.sockets.hand_off;
        const expectedX = (hm.x + ho.x) * 0.5 + 0.6;
        const expectedY = (hm.y + ho.y) * 0.5 - 3.6;
        expect(Math.hypot(orb!.x - expectedX, orb!.y - expectedY)).toBeLessThan(0.5);
        expect(orb!.x - finalSnap.attacker.x).toBeGreaterThanOrEqual(4.0);
      } else {
        expect(finalSnap.attacker.weaponId).toBeNull();
        expect(finalSnap.pinnedWorldWeapon).not.toBeNull();
        expect(finalSnap.pinnedWorldWeapon!.weaponId).toBe(weaponId);
        expect(finalSnap.pinnedWorldWeapon!.buriedDepthPx).toBe(0);
        expect(preRelease, `${weaponId} pre-release`).not.toBeNull();
        expect(postPinned, `${weaponId} post-pinned`).not.toBeNull();

        if (weaponId === 'throwing_daggers') {
          const dx = Math.cos(DAGGERS_SURRENDER_PROP_ANGLE_RAD) * DAGGERS_SURRENDER_CROSS_HALF_OFFSET;
          const dy = Math.sin(DAGGERS_SURRENDER_PROP_ANGLE_RAD) * DAGGERS_SURRENDER_CROSS_HALF_OFFSET;
          expect(Math.hypot(postPinned!.x - dx - preRelease!.x, postPinned!.y - dy - preRelease!.y)).toBeLessThan(0.5);
          expect(Math.hypot(postPinned!.x + dx - preRelease!.x2!, postPinned!.y - dy - preRelease!.y2!)).toBeLessThan(0.5);
          expect(wrapAngleDiff(preRelease!.ang, postPinned!.ang)).toBeLessThan(0.02);
          expect(wrapAngleDiff(preRelease!.ang2!, Math.PI - postPinned!.ang)).toBeLessThan(0.02);
        } else {
          expect(Math.hypot(postPinned!.x - preRelease!.x, postPinned!.y - preRelease!.y), `${weaponId} pos delta`).toBeLessThan(0.5);
          expect(wrapAngleDiff(preRelease!.ang, postPinned!.ang), `${weaponId} angle delta`).toBeLessThan(0.02);
        }

        comp.clear(BG_HEX);
        renderPinnedWorldWeapon(comp, {
          weaponId: finalSnap.pinnedWorldWeapon!.weaponId,
          worldX: finalSnap.pinnedWorldWeapon!.worldX,
          worldY: finalSnap.pinnedWorldWeapon!.worldY,
          angleRad: finalSnap.pinnedWorldWeapon!.angleRad,
          facing: finalSnap.pinnedWorldWeapon!.facing,
          biomeRimHex: BIOMES[0]!.palette.rimLight,
          floorY: finalSnap.pinnedWorldWeapon!.floorY,
          surrenderElapsedMs: finalSnap.surrenderElapsedMs,
        });
        const pxRes = countPaintedAndSubFloor(comp);
        expect(pxRes.painted, `${weaponId} laid prop must render visibly`).toBeGreaterThan(20);
        expect(pxRes.subFloor, `${weaponId} laid prop sub-floor bleed`).toBe(0);
      }

      const heldPelvisY = finalSnap.attacker.frame.pelvisLocalY;
      const heldHeadY = finalSnap.attacker.frame.headLocalY;
      stepChoreo(clock, choreo, 1200, 16, tRef, (s) => {
        expect(s.surrenderRunning).toBe(true);
        expect(s.surrenderHeld).toBe(true);
        expect(Math.abs(s.attacker.frame.pelvisLocalY - heldPelvisY)).toBeLessThan(0.05);
        expect(Math.abs(s.attacker.frame.headLocalY - heldHeadY)).toBeLessThan(0.05);
      });

      comp.clear(BG_HEX);
      renderBattleScene(comp, choreo.getSnapshot(), { biome: BIOMES[0]!, pools });
      expect(comp.colorPixels.length).toBe(640 * 360);
    }
  });
});

describe('Pass 2B-SURR-2 — 3. Distinct Non-Violent Identity (vs Hero Defeats) & Ambient Mote Suppression', () => {
  it('verifies Wand smoke curl, Tome calm close, Bow intact string, Daggers reverse-grip crossed flat X, and Astral Orb cupped-palm dim ember', () => {
    expect(getWandSurrenderTipEmber(200)).toBe(1);
    expect(getWandSurrenderTipEmber(500)).toBeGreaterThan(0.1);
    expect(getWandSurrenderTipEmber(500)).toBeLessThan(0.9);
    expect(getWandSurrenderTipEmber(WAND_SURRENDER_EXTINGUISH_END_MS)).toBe(0);
    const smokeEarly = sampleWandSurrenderSmokeCurl(WAND_SURRENDER_SMOKE_START_MS + 200, 145, 213, 1);
    const smokeOnFloor = sampleWandSurrenderSmokeCurl(WAND_SURRENDER_RELEASE_MS + 240, 145, 213, 1);
    expect(smokeEarly.length).toBeGreaterThan(4);
    expect(smokeOnFloor.length).toBeGreaterThan(4);
    for (const pt of smokeOnFloor) expect(pt.y).toBeLessThanOrEqual(ARENA_FLOOR_Y - 1);

    const wandComp = new DualBufferCompositor({ createCanvas: null });
    wandComp.clear(BG_HEX);
    renderPinnedWorldWeapon(wandComp, {
      weaponId: 'wand', worldX: 130.5, worldY: ARENA_FLOOR_Y - 2.8, angleRad: 0.02, facing: 1,
      biomeRimHex: BIOMES[0]!.palette.rimLight, floorY: ARENA_FLOOR_Y, surrenderElapsedMs: 1200,
    });
    expect(wandComp.countLitPixels()).toBe(0);

    const tomeClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const tomeChoreo = new BattleChoreographer({ clock: tomeClock, pools: createRenderPools(), attackerWeapon: 'tome' });
    const tRef = { now: 1000 };
    stepChoreo(tomeClock, tomeChoreo, 600, 16, tRef);
    expect(tomeChoreo.getSnapshot().ranged?.tome?.runicMotes.length ?? 0).toBeGreaterThan(0);
    expect(tomeChoreo.requestSurrender()).toBe('started');
    stepChoreo(tomeClock, tomeChoreo, TOME_SURRENDER_CLOSE_MS + 80, 16, tRef);
    const tomeClosed = tomeChoreo.getSnapshot();
    expect(tomeClosed.ranged?.tome?.grimoire?.state).toBe('closed');
    expect(tomeClosed.ranged?.tome?.grimoire?.glowIntensity).toBe(0);
    expect(tomeClosed.ranged?.tome?.runicMotes).toHaveLength(0);
    expect(tomeClosed.ranged?.tome?.impactBursts).toHaveLength(0);

    const bowClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const bowChoreo = new BattleChoreographer({ clock: bowClock, pools: createRenderPools(), attackerWeapon: 'bow' });
    const bRef = { now: 1000 };
    stepChoreo(bowClock, bowChoreo, 160, 16, bRef);
    expect(bowChoreo.requestSurrender()).toBe('started');
    stepChoreo(bowClock, bowChoreo, 960, 16, bRef, (s) => {
      const bw = s.ranged?.bow?.weapon;
      if (bw) {
        expect(bw.isSnapped).toBe(false);
        expect(bw.releaseActive).toBe(false);
        expect(bw.draw).toBe(0);
      }
    });
    expect(bowChoreo.getSnapshot().ranged?.bow?.weapon?.aimAngleRad).toBeCloseTo(BOW_SURRENDER_PROP_ANGLE_RAD, 2);

    const dagClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const dagChoreo = new BattleChoreographer({ clock: dagClock, pools: createRenderPools(), attackerWeapon: 'throwing_daggers' });
    const dRef = { now: 1000 };
    stepChoreo(dagClock, dagChoreo, 160, 16, dRef);
    expect(dagChoreo.requestSurrender()).toBe('started');
    stepChoreo(dagClock, dagChoreo, DAGGERS_SURRENDER_FLIP_END_MS + 60, 16, dRef);
    const midDag = dagChoreo.getSnapshot().ranged?.daggers?.weapon;
    expect(midDag?.mainReverseGrip).toBe(true);
    expect(midDag?.offReverseGrip).toBe(true);
    stepChoreo(dagClock, dagChoreo, 1600, 16, dRef);
    expect(dagChoreo.getSnapshot().ranged?.daggers?.groundBlades).toHaveLength(0);
    expect(dagChoreo.getSnapshot().pinnedWorldWeapon?.weaponId).toBe('throwing_daggers');
    expect(Math.abs(dagChoreo.getSnapshot().pinnedWorldWeapon!.angleRad)).toBeLessThan(0.35);

    const orbClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const orbChoreo = new BattleChoreographer({ clock: orbClock, pools: createRenderPools(), attackerWeapon: 'astral_orb' });
    const oRef = { now: 1000 };
    stepChoreo(orbClock, orbChoreo, 600, 16, oRef);
    expect(orbChoreo.getSnapshot().ranged?.astralOrb?.cosmicMotes.length ?? 0).toBeGreaterThan(0);
    expect(orbChoreo.requestSurrender()).toBe('started');
    const startGlow = orbChoreo.getSnapshot().ranged?.astralOrb?.orb?.glowIntensity ?? 0.36;
    stepChoreo(orbClock, orbChoreo, ASTRAL_ORB_SURRENDER_DIM_END_MS + 200, 16, oRef);
    const dimmed = orbChoreo.getSnapshot();
    const orbSnap = dimmed.ranged?.astralOrb?.orb;
    expect(orbSnap?.hidden).toBe(false);
    expect(orbSnap?.surrenderDimT).toBe(1);
    expect(orbSnap!.glowIntensity).toBeLessThan(startGlow * 0.3);
    expect(getAstralOrbSurrenderCoreIntensity(ASTRAL_ORB_SURRENDER_DIM_END_MS)).toBeCloseTo(ASTRAL_ORB_SURRENDER_EMBER_CORE, 2);
    expect(dimmed.ranged?.astralOrb?.cosmicMotes).toHaveLength(0);
    expect(dimmed.ranged?.shatterShards).toHaveLength(0);
    expect(dimmed.pinnedWorldWeapon).toBeNull();
  });
});

describe('Pass 2B-SURR-2 — 4. Ranged pendingSurrender Queue & Strict Lethal Priority', () => {
  it('completes active projectiles, beams, stars, recoil, and reform before ~80ms surrender blend across all 5 ranged weapons (Desktop & Portrait)', () => {
    const scenarios: readonly { readonly weapon: RangedWeaponId; readonly verdict: MeleeVerdict; readonly lane: 'desktop' | 'portrait' }[] = [
      { weapon: 'wand', verdict: 'Normal', lane: 'desktop' },
      { weapon: 'tome', verdict: 'Crit', lane: 'desktop' },
      { weapon: 'bow', verdict: 'Crit', lane: 'portrait' },
      { weapon: 'throwing_daggers', verdict: 'Crit', lane: 'desktop' },
      { weapon: 'astral_orb', verdict: 'Crit', lane: 'portrait' },
    ];

    for (const sc of scenarios) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: sc.weapon, lanePreset: sc.lane });
      const tRef = { now: 1000 };
      const script = choreo.playMeleeAction({ weaponId: sc.weapon, verdict: sc.verdict, targetHp: 400, targetMaxHp: 400 });

      stepChoreo(clock, choreo, script.windupMs + 140, 8, tRef);
      expect(choreo.requestSurrender('ACTION_CINEMATIC'), `${sc.weapon} queue`).toBe('queued');
      expect(choreo.isPendingSurrender()).toBe(true);
      expect(choreo.isSurrenderRunning()).toBe(false);

      let sawHitWhileQueued = false;
      let interruptedAction = false;
      let settledAtHomeOnStart = false;
      let wasRunningSurr = false;

      stepChoreo(clock, choreo, 5200, 10, tRef, (s) => {
        if (s.actionRunning && s.pendingSurrender && s.triggeredGates.length > 0) sawHitWhileQueued = true;
        if (s.actionRunning && s.surrenderRunning) interruptedAction = true;
        if (!wasRunningSurr && s.surrenderRunning) {
          wasRunningSurr = true;
          settledAtHomeOnStart =
            !s.actionRunning &&
            Math.abs(s.attacker.x - s.attacker.homeX) < 0.25 &&
            Math.abs(s.ranged?.recoilOffsetX ?? 0) < 0.1 &&
            (s.ranged?.projectiles.length ?? 0) === 0 &&
            (s.ranged?.beamBolt ?? null) === null &&
            (s.ranged?.tome?.seals.length ?? 0) === 0 &&
            (s.ranged?.bow?.arrows.length ?? 0) === 0 &&
            (s.ranged?.daggers?.projectiles.length ?? 0) === 0 &&
            (s.ranged?.astralOrb?.collapsingStar ?? null) === null &&
            (s.ranged?.astralOrb?.reform ?? null) === null;
          expect(s.surrender.status).toBe('blending');
          expect(s.blackBars).toBe(false);
        }
      });

      expect(sawHitWhileQueued, `${sc.weapon}/${sc.lane} hit gate`).toBe(true);
      expect(interruptedAction, `${sc.weapon}/${sc.lane} interrupted`).toBe(false);
      expect(settledAtHomeOnStart, `${sc.weapon}/${sc.lane} settled cleanly before surrender`).toBe(true);
      expect(choreo.getSnapshot().surrenderHeld, `${sc.weapon}/${sc.lane} reached held surrender`).toBe(true);
    }
  });

  it('strictly cancels pendingSurrender if in-flight ranged attack kills defender OR ranged Backlash kills hero', () => {
    const killClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const killChoreo = new BattleChoreographer({ clock: killClock, pools: createRenderPools(), attackerWeapon: 'wand' });
    const kRef = { now: 1000 };
    killChoreo.playMeleeAction({ weaponId: 'wand', verdict: 'Normal', forceLethal: true, targetHp: 25, targetMaxHp: 180 });
    stepChoreo(killClock, killChoreo, 180, 8, kRef);
    expect(killChoreo.requestSurrender('ACTION_CINEMATIC')).toBe('queued');
    stepChoreo(killClock, killChoreo, 3600, 10, kRef, (s) => {
      expect(s.surrenderRunning).toBe(false);
    });
    expect(killChoreo.getSnapshot().pendingSurrender).toBe(false);
    expect(killChoreo.getSnapshot().surrender.canceledByLethal).toBe(true);
    expect(killChoreo.getSnapshot().deathBeat).toBe('flat');

    const backClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const backChoreo = new BattleChoreographer({ clock: backClock, pools: createRenderPools(), attackerWeapon: 'astral_orb' });
    const bRef = { now: 1000 };
    backChoreo.playMeleeAction({ weaponId: 'astral_orb', verdict: 'Backlash', totalDamage: 18 });
    backChoreo.setHeroHp(12);
    stepChoreo(backClock, backChoreo, 90, 8, bRef);
    expect(backChoreo.requestSurrender('ACTION_CINEMATIC')).toBe('queued');
    stepChoreo(backClock, backChoreo, 1800, 10, bRef, (s) => {
      expect(s.surrenderRunning).toBe(false);
    });
    expect(backChoreo.getHeroHp()).toBe(0);
    expect(backChoreo.getSnapshot().pendingSurrender).toBe(false);
    expect(backChoreo.getSnapshot().surrender.canceledByLethal).toBe(true);
  });
});
