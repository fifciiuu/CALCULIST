import { describe, expect, it } from 'vitest';
import featureMapRaw from '../FEATURE_MAP.json?raw';
import { WEAPON_IDS, type WeaponId } from '../src/core/combat/combat_types.ts';
import { getHitAbsoluteTimeMs } from '../src/core/timing/action_schema.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, BIOMES } from '../src/data/biomes.ts';
import { getWeaponById } from '../src/data/weapons.ts';
import { renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import { BattleChoreographer, DESKTOP_HERO_X } from '../src/presentation/battle/choreographer.ts';
import { computeBacklashFloaterY } from '../src/presentation/battle/combat_fx_emitters.ts';
import { X_GUARD_BEAT_A_FRAC } from '../src/presentation/battle/defender_cue_runner.ts';
import { resolveFighterWeaponAngleRad } from '../src/presentation/battle/flourish_overlay.ts';
import { WEAPON_PHYSICS_PROFILES } from '../src/presentation/physics/physics_types.ts';
import { sampleAnimClip } from '../src/presentation/render/anim_clip.ts';
import {
  AXE_BACKLASH_CLIP,
  AXE_CRIT_CLASH_BEAT_A_MS,
  AXE_CRIT_CLASH_DURATION_MS,
  AXE_CRIT_CLASH_START_MS,
  AXE_CRIT_CLIP,
  AXE_GRAZE_CLIP,
  AXE_IDLE_ANGLE_RAD,
  AXE_IDLE_CLIP,
  AXE_NORMAL_CLIP,
  AXE_VICTORY_DURATION_MS,
  AXE_VICTORY_FLOURISH_CLIP,
  AXE_WHIFF_CLIP,
} from '../src/presentation/render/clips/axe_clips.ts';
import { DualBufferCompositor, INK_CONTOUR_HEX, INTERNAL_FLOOR_Y, RENDER_SCALE, hexToAbgr, toPx } from '../src/presentation/render/compositor.ts';
import {
  AXE_GRIT_FLICK_START_MS,
  AXE_SHOULDER_SETTLE_GLINT_START_MS,
  sampleAxeGritFlickSparks,
} from '../src/presentation/render/flourish_fx.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import { ARCHETYPE_SPECS, type SkeletonArchetypeId } from '../src/presentation/render/skeletons.ts';
import {
  AXE_STEM_DARK_HEX,
  AXE_STEM_LIT_HEX,
  HAFT_DARK_HEX,
  HAFT_LIT_HEX,
  getAxeBladeEdgeWorld,
  getWeaponTipWorld,
  renderMeleeWeapon,
} from '../src/presentation/render/weapon_renderer.ts';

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

describe('Pass 2B-POLISH-2 — 1. 1H Bearded Battle-Axe Sprite, Over-Shoulder Idle & Zero Frame-0 Twitch', () => {
  it('rasterizes a 1H bearded battle-axe with 0 wood ahead of head, crisp 1px ink contour, and <0.5px/<0.02rad Glow-Swap', () => {
    const comp = new DualBufferCompositor({ createCanvas: null });
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const choreo = new BattleChoreographer({ clock, pools: createRenderPools(), attackerWeapon: 'axe' });
    const snap = choreo.getSnapshot();
    const hand = snap.attacker.frame.sockets.hand_main;
    const zeroOffset = -(hand.angleRad - 0.92);

    comp.clear('#000000');
    const bg = comp.colorPixels[0] ?? 0;
    const haftDark = hexToAbgr(HAFT_DARK_HEX);
    const haftLit = hexToAbgr(HAFT_LIT_HEX);
    const inkAbgr = hexToAbgr(INK_CONTOUR_HEX);

    renderMeleeWeapon(comp, {
      weaponId: 'axe',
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
    let minX = Number.POSITIVE_INFINITY;
    let maxX = 0;
    let woodAhead = 0;
    let inkPixels = 0;
    let bladePixels = 0;
    for (let y = 0; y < comp.height; y += 1) {
      for (let x = 0; x < comp.width; x += 1) {
        const px = comp.colorPixels[y * comp.width + x] ?? 0;
        if (px === bg) continue;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (px === inkAbgr) inkPixels += 1;
        if ((px === haftDark || px === haftLit) && x > ox + 1) woodAhead += 1;
        if (y > toPx(162) && x > toPx(170) && px !== inkAbgr) bladePixels += 1;
      }
    }

    expect(woodAhead).toBe(0);
    expect((ox - minX) / RENDER_SCALE).toBeGreaterThanOrEqual(7.0);
    expect((ox - minX) / RENDER_SCALE).toBeLessThanOrEqual(10.5);
    expect((maxX - ox) / RENDER_SCALE).toBeLessThanOrEqual(22.0);
    expect(inkPixels).toBeGreaterThan(40);
    expect(bladePixels).toBeGreaterThan(25);

    const idleSample = sampleAnimClip(AXE_IDLE_CLIP, 0);
    expect(idleSample.gripOffDist).toBeNull();
    expect(idleSample.weaponAngleRad).toBeCloseTo(AXE_IDLE_ANGLE_RAD, 5);
    expect(snap.attacker.frame.sockets.hand_off.y).toBeGreaterThan(snap.attacker.frame.sockets.torso.y + 4);

    for (const [fromW, toW] of [
      ['sword', 'axe'],
      ['axe', 'sword'],
      ['axe', 'greatsword'],
    ] as const) {
      const sClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const sChoreo = new BattleChoreographer({ clock: sClock, pools: createRenderPools(), attackerWeapon: fromW });
      sChoreo.playEquipSwap(toW, true, 'standard');
      let preSnap: ReturnType<BattleChoreographer['getSnapshot']> | null = null;
      let postSnap: ReturnType<BattleChoreographer['getSnapshot']> | null = null;
      stepChoreo(sClock, sChoreo, 700, 10, { now: 1000 }, (s) => {
        if (s.equipSwapRunning) preSnap = s;
        else if (preSnap && !postSnap) postSnap = s;
      });
      expect(preSnap).not.toBeNull();
      expect(postSnap).not.toBeNull();
      const preH = preSnap!.attacker.frame.sockets.hand_main;
      const postH = postSnap!.attacker.frame.sockets.hand_main;
      expect(Math.hypot(postH.x - preH.x, postH.y - preH.y)).toBeLessThan(0.5);
      expect(Math.abs(postSnap!.attacker.swingAngleOffsetRad - preSnap!.attacker.swingAngleOffsetRad)).toBeLessThan(0.02);
    }
  });

  it('starts every Axe attack at exact AXE_IDLE_CLIP(0) (<0.5px/<0.02rad) and locks shoulder carry across 0-85% dashMs', () => {
    const idleClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const idleChoreo = new BattleChoreographer({ clock: idleClock, pools: createRenderPools(), attackerWeapon: 'axe' });
    const idleSnap = idleChoreo.getSnapshot();
    const idleHand = idleSnap.attacker.frame.sockets.hand_main;
    const idleOff = idleSnap.attacker.frame.sockets.hand_off;
    const idleAng = resolveFighterWeaponAngleRad(idleSnap.attacker);

    for (const verdict of ['Normal', 'Crit', 'Graze', 'Whiff'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const choreo = new BattleChoreographer({ clock, pools: createRenderPools(), attackerWeapon: 'axe' });
      const script = choreo.playMeleeAction({ weaponId: 'axe', verdict, targetHp: 400, targetMaxHp: 400 });
      const startSnap = choreo.getSnapshot();
      const startHand = startSnap.attacker.frame.sockets.hand_main;
      const startOff = startSnap.attacker.frame.sockets.hand_off;
      const startAng = resolveFighterWeaponAngleRad(startSnap.attacker);

      expect(Math.hypot(startHand.x - idleHand.x, startHand.y - idleHand.y)).toBeLessThan(0.5);
      expect(Math.hypot(startOff.x - idleOff.x, startOff.y - idleOff.y)).toBeLessThan(0.5);
      expect(Math.abs(startAng - idleAng)).toBeLessThan(0.02);

      const dashStart = script.windupMs;
      const dash85 = script.windupMs + script.dashMs * 0.85;
      let maxDrift = 0;
      let minOffX = Number.POSITIVE_INFINITY;
      let maxOffX = Number.NEGATIVE_INFINITY;
      stepChoreo(clock, choreo, dash85 + 20, 8, { now: 1000 }, (snap) => {
        if (snap.actionElapsedMs <= dash85) {
          const ang = resolveFighterWeaponAngleRad(snap.attacker);
          maxDrift = Math.max(maxDrift, Math.abs(ang - idleAng));
        }
        if (snap.actionElapsedMs >= dashStart && snap.actionElapsedMs <= dash85) {
          const relOff = snap.attacker.frame.sockets.hand_off.x - snap.attacker.x;
          minOffX = Math.min(minOffX, relOff);
          maxOffX = Math.max(maxOffX, relOff);
        }
      });

      expect(maxDrift).toBeLessThanOrEqual(0.12);
      expect(maxOffX - minOffX).toBeGreaterThan(2.5);
    }
  });
});

describe('Pass 2B-POLISH-2 — 2. Dense 4ms VIOL 0 Sweep & Expressive Arm Extension', () => {
  it('keeps strict VIOL 0, tipY <= ARENA_FLOOR_Y - 2, and <= 0.30 rad active lead elbow extension across all 7 Axe clips at 4ms steps', () => {
    expect(WEAPON_PHYSICS_PROFILES.axe.wristLockCapRad).toBe(0.22);

    const idleChoreo = new BattleChoreographer({
      clock: new MasterClock({ initialPhase: 'ACTION_CINEMATIC' }),
      pools: createRenderPools(),
      attackerWeapon: 'axe',
    });
    const idleArm = idleChoreo.getSnapshot().attacker.frame.frontArmLocal;
    expect(idleArm.foreAngleRad - idleArm.upperAngleRad).toBeGreaterThan(1.5);

    const cases: readonly {
      readonly lane: 'desktop' | 'portrait';
      readonly arch: SkeletonArchetypeId;
      readonly scale: number;
      readonly verdict: 'Normal' | 'Crit' | 'Graze' | 'Whiff' | 'Backlash';
      readonly durMs: number;
    }[] = [
      { lane: 'desktop', arch: 'Humanoid', scale: 1.0, verdict: 'Normal', durMs: AXE_NORMAL_CLIP.durationMs + 120 },
      { lane: 'desktop', arch: 'Humanoid', scale: 1.0, verdict: 'Crit', durMs: AXE_CRIT_CLIP.durationMs + 420 },
      { lane: 'desktop', arch: 'Humanoid', scale: 1.5, verdict: 'Crit', durMs: AXE_CRIT_CLIP.durationMs + 420 },
      { lane: 'desktop', arch: 'Humanoid', scale: 1.0, verdict: 'Graze', durMs: AXE_GRAZE_CLIP.durationMs + 40 },
      { lane: 'desktop', arch: 'Humanoid', scale: 1.0, verdict: 'Whiff', durMs: AXE_WHIFF_CLIP.durationMs + 40 },
      { lane: 'desktop', arch: 'Humanoid', scale: 1.0, verdict: 'Backlash', durMs: AXE_BACKLASH_CLIP.durationMs + 140 },
      { lane: 'desktop', arch: 'ColossalPinnacle', scale: 1.0, verdict: 'Crit', durMs: AXE_CRIT_CLIP.durationMs + 420 },
      { lane: 'portrait', arch: 'ColossalPinnacle', scale: 1.0, verdict: 'Crit', durMs: AXE_CRIT_CLIP.durationMs + 420 },
    ];

    for (const c of cases) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const choreo = new BattleChoreographer({
        clock,
        pools: createRenderPools(),
        attackerWeapon: 'axe',
        defenderArchetype: c.arch,
        lanePreset: c.lane,
      });
      choreo.setPhysicsTelemetryEnabled(true);
      choreo.setPhysicsTuningScales({ whipLagScale: c.scale, overshootScale: c.scale });
      choreo.playMeleeAction({ weaponId: 'axe', verdict: c.verdict, targetHp: 600, targetMaxHp: 600 });

      let violationCount = 0;
      let minActiveElbow = Number.POSITIVE_INFINITY;
      stepChoreo(clock, choreo, c.durMs, 4, { now: 1000 }, (snap) => {
        violationCount += choreo.getPhysicsTelemetry().violations.length;
        const hand = snap.attacker.frame.sockets.hand_main;
        const ang = resolveFighterWeaponAngleRad(snap.attacker);
        const tip = getWeaponTipWorld('axe', hand.x, hand.y, ang, 1, snap.attacker.perspectiveState);
        expect(tip.y).toBeLessThanOrEqual(ARENA_FLOOR_Y - 2 + 0.5);
        const f = snap.attacker.frame.frontArmLocal;
        const flex = f.foreAngleRad - f.upperAngleRad;
        if (flex < minActiveElbow) minActiveElbow = flex;
      });
      expect(violationCount, `${c.verdict}/${c.arch}/${c.lane}/s=${c.scale}`).toBe(0);
      if (c.verdict === 'Normal' || c.verdict === 'Crit' || c.verdict === 'Whiff') {
        expect(minActiveElbow, `${c.verdict} elbow did not unfold`).toBeLessThanOrEqual(0.3);
      }
    }

    const vicClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const vicChoreo = new BattleChoreographer({ clock: vicClock, pools: createRenderPools(), attackerWeapon: 'axe' });
    vicChoreo.setPhysicsTelemetryEnabled(true);
    vicChoreo.playVictoryFlourish();
    let vicViols = 0;
    stepChoreo(vicClock, vicChoreo, AXE_VICTORY_DURATION_MS + 40, 4, { now: 1000 }, (snap) => {
      vicViols += vicChoreo.getPhysicsTelemetry().violations.length;
      const hand = snap.attacker.frame.sockets.hand_main;
      const tip = getWeaponTipWorld('axe', hand.x, hand.y, resolveFighterWeaponAngleRad(snap.attacker), 1, snap.attacker.perspectiveState);
      expect(tip.y).toBeLessThanOrEqual(ARENA_FLOOR_Y - 2 + 0.5);
    });
    expect(vicViols).toBe(0);
  });
});

describe('Pass 2B-POLISH-2 — 3. Crit Windup, Two-Beat Clash, ColossalPinnacle Kneeling 1-Arm Guard & Boss-Leg Clearance', () => {
  it('enforces >= 260ms overhead windup after Hit 2, >= 420ms two-beat clash, ColossalPinnacle kneeling 1-arm guard alignment (|sparkY-bladeY| <= 6px), and boss-leg clearance', () => {
    const critScript = getWeaponById('axe').critScript;
    const hit2AbsMs = getHitAbsoluteTimeMs(critScript, 1);
    const windupGapMs = AXE_CRIT_CLASH_START_MS - hit2AbsMs;
    expect(windupGapMs).toBeGreaterThanOrEqual(260);
    expect(AXE_CRIT_CLASH_DURATION_MS).toBeGreaterThanOrEqual(420);
    expect(AXE_CRIT_CLASH_BEAT_A_MS).toBeGreaterThanOrEqual(175);

    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({
      clock,
      pools,
      attackerWeapon: 'axe',
      defenderArchetype: 'ColossalPinnacle',
    });
    const standPelvisY = choreo.getSnapshot().defender.frame.pelvisLocalY;
    choreo.playMeleeAction({ weaponId: 'axe', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });

    let beatAPelvisDrop = 0;
    let beatBPelvisDrop = 0;
    let beatATremorMax = 0;
    let beatBTremorMax = 0;
    let beatAHeroPelvis = 0;
    let beatBHeroPelvis = 0;
    let maxSparkBladeDy = 0;
    let sawKneelingSingleArm = false;
    let minLegClearancePx = Number.POSITIVE_INFINITY;

    stepChoreo(clock, choreo, 3700, 10, { now: 1000 }, (snap) => {
      const heroLeadFootX = snap.attacker.x + Math.max(snap.attacker.frame.frontLegLocal.ankleX, snap.attacker.frame.backLegLocal.ankleX);
      const bossFrontShinX = snap.defender.x - Math.max(snap.defender.frame.frontLegLocal.kneeX, snap.defender.frame.backLegLocal.kneeX);
      const legGap = bossFrontShinX - heroLeadFootX;
      if (legGap < minLegClearancePx) minLegClearancePx = legGap;

      const cue = snap.activeDefenderCue;
      if (cue?.active && cue.kind === 'x_guard_clash' && !cue.guardBroken) {
        const defFrame = snap.defender.frame;
        const dropFromStand = defFrame.pelvisLocalY - standPelvisY;
        const heroDrop = snap.attacker.frame.pose.pelvisDropPx;
        const hm = snap.attacker.frame.sockets.hand_main;
        const blade = getAxeBladeEdgeWorld(hm.x, hm.y, resolveFighterWeaponAngleRad(snap.attacker), 1, snap.attacker.perspectiveState);
        const dy = Math.abs(cue.contactY - blade.edgeY);
        if (dy > maxSparkBladeDy) maxSparkBladeDy = dy;

        if (defFrame.frontArmLocal.handY < defFrame.backArmLocal.handY - 4 && dropFromStand >= 10) {
          sawKneelingSingleArm = true;
        }
        if (cue.normalizedT < X_GUARD_BEAT_A_FRAC) {
          beatAPelvisDrop = Math.max(beatAPelvisDrop, dropFromStand);
          beatATremorMax = Math.max(beatATremorMax, Math.abs(cue.tremorPx));
          beatAHeroPelvis = Math.max(beatAHeroPelvis, heroDrop);
        } else {
          beatBPelvisDrop = Math.max(beatBPelvisDrop, dropFromStand);
          beatBTremorMax = Math.max(beatBTremorMax, Math.abs(cue.tremorPx));
          beatBHeroPelvis = Math.max(beatBHeroPelvis, heroDrop);
        }
      }
    });

    expect(sawKneelingSingleArm).toBe(true);
    expect(beatAPelvisDrop).toBeGreaterThanOrEqual(11);
    expect(beatBPelvisDrop).toBeGreaterThan(beatAPelvisDrop + 1.5);
    expect(beatBHeroPelvis).toBeGreaterThan(beatAHeroPelvis + 1.2);
    expect(beatBTremorMax).toBeGreaterThan(beatATremorMax);
    expect(maxSparkBladeDy).toBeLessThanOrEqual(6);
    expect(minLegClearancePx).toBeGreaterThan(8);
  });
});

describe('Pass 2B-POLISH-2 — 4. Physical Axe Backlash & Anchored 2.1s Victory Flourish', () => {
  it('executes physical forward-snag recoil Backlash at rootOffsetX === 0 with hand-anchored sparks and lifted floater', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'axe' });
    choreo.playMeleeAction({ weaponId: 'axe', verdict: 'Backlash', totalDamage: 18, targetHp: 200, targetMaxHp: 200 });

    let maxForwardAngle = -99;
    let minRecoilLean = 99;
    let floaterSpawnY: number | null = null;
    const expectedFloaterY = computeBacklashFloaterY(choreo.getAttackerRig());

    stepChoreo(clock, choreo, 950, 10, { now: 1000 }, (snap) => {
      expect(snap.attacker.x).toBe(DESKTOP_HERO_X);
      expect(snap.camera.x).toBe(0);
      if (snap.actionRunning) {
        expect(snap.attacker.frame.pose.rootOffsetX).toBe(0);
        const ang = resolveFighterWeaponAngleRad(snap.attacker);
        if (ang > maxForwardAngle) maxForwardAngle = ang;
        if (snap.attacker.frame.pose.torsoLeanRad < minRecoilLean) minRecoilLean = snap.attacker.frame.pose.torsoLeanRad;
      }
      if (floaterSpawnY === null) {
        pools.floaterPool.forEachActive((flt) => {
          if (flt.text === '-18') floaterSpawnY = flt.y;
        });
      }
    });

    expect(maxForwardAngle).toBeGreaterThan(0.35);
    expect(minRecoilLean).toBeLessThan(-0.2);
    expect(floaterSpawnY).not.toBeNull();
    expect(floaterSpawnY!).toBeLessThanOrEqual(expectedFloaterY + 6);
  });

  it('anchors Flourish flick droplets onto live blade tip with 0 premature floor dust and locks 4-point steel glint onto shouldered bearded edge', () => {
    expect(AXE_VICTORY_FLOURISH_CLIP.durationMs).toBe(AXE_VICTORY_DURATION_MS);
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'axe' });
    choreo.playVictoryFlourish();

    let prematureParticles = 0;
    pools.combatFxPool.forEachActive(() => {
      prematureParticles += 1;
    });
    expect(prematureParticles).toBe(0);

    const comp = new DualBufferCompositor({ createCanvas: null });
    const nowRef = { now: 1000 };
    stepChoreo(clock, choreo, AXE_GRIT_FLICK_START_MS + 90, 10, nowRef);
    const flickSnap = choreo.getSnapshot();
    const flickHand = flickSnap.attacker.frame.sockets.hand_main;
    const flickBlade = getAxeBladeEdgeWorld(flickHand.x, flickHand.y, resolveFighterWeaponAngleRad(flickSnap.attacker), 1, flickSnap.attacker.perspectiveState);
    const sparks = sampleAxeGritFlickSparks({
      elapsedMs: flickSnap.victoryFlourishElapsedMs,
      durationMs: flickSnap.victoryFlourishDurationMs,
      tipX: flickBlade.tipX,
      tipY: flickBlade.tipY,
      guardX: flickHand.x,
      guardY: flickHand.y,
      edgeX: flickBlade.edgeX,
      edgeY: flickBlade.edgeY,
      facing: 1,
    });
    expect(sparks.length).toBeGreaterThanOrEqual(8);
    expect(Math.hypot(sparks[0]!.prevX - flickBlade.tipX, sparks[0]!.prevY - flickBlade.tipY)).toBeLessThan(8);

    stepChoreo(clock, choreo, AXE_SHOULDER_SETTLE_GLINT_START_MS + 190 - (AXE_GRIT_FLICK_START_MS + 90), 10, nowRef);
    const glintSnap = choreo.getSnapshot();
    const glintHand = glintSnap.attacker.frame.sockets.hand_main;
    const glintBlade = getAxeBladeEdgeWorld(glintHand.x, glintHand.y, resolveFighterWeaponAngleRad(glintSnap.attacker), 1, glintSnap.attacker.perspectiveState);
    const head = glintSnap.attacker.frame.sockets.head;

    expect(glintBlade.edgeX).toBeLessThan(head.x);
    expect(glintBlade.edgeY).toBeGreaterThan(head.y - 14);
    expect(glintBlade.edgeY).toBeLessThan(ARENA_FLOOR_Y - 12);

    comp.clear('#000000');
    renderBattleScene(comp, glintSnap, { biome: BIOMES[0]!, pools });
    const whiteAbgr = hexToAbgr('#ffffff');
    const gxPx = toPx(glintBlade.edgeX);
    const gyPx = toPx(glintBlade.edgeY);
    let coreHit = false;
    for (let dy = -3; dy <= 3; dy += 1) {
      for (let dx = -3; dx <= 3; dx += 1) {
        if ((comp.colorPixels[(gyPx + dy) * comp.width + (gxPx + dx)] ?? 0) === whiteAbgr) coreHit = true;
      }
    }
    expect(coreHit).toBe(true);
    expect(ARCHETYPE_SPECS.Humanoid.hurtboxHeightPx).toBe(41);
  });
});

describe('Pass 2B-POLISH-2b — 5. Axe Crit Hit 2/3 Follow-Through Angles, Contact-Hold Dodge Compilation & FEATURE_MAP Integrity', () => {
  it('keeps Axe Crit Hit 1/2/3 bearded edge angled cleanly forward-down / overhead with zero inward shin curl', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'axe', defenderArchetype: 'Humanoid' });
    choreo.playMeleeAction({ weaponId: 'axe', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });

    let hit1EndEdgeDx: number | null = null;
    let hit2CarryMaxBackRad = Number.POSITIVE_INFINITY;
    let hit3PostBreakSamples = 0;
    let hit3MinEdgeDx = Number.POSITIVE_INFINITY;
    let hit3MinEdgeDy = Number.POSITIVE_INFINITY;
    let hit3MaxTipY = 0;

    stepChoreo(clock, choreo, 2500, 10, { now: 1000 }, (snap) => {
      const t = snap.actionElapsedMs;
      const hand = snap.attacker.frame.sockets.hand_main;
      const ang = resolveFighterWeaponAngleRad(snap.attacker);
      const blade = getAxeBladeEdgeWorld(hand.x, hand.y, ang, 1, snap.attacker.perspectiveState);

      if (Math.abs(t - 720) <= 6 && hit1EndEdgeDx === null) {
        hit1EndEdgeDx = blade.edgeX - hand.x;
      }
      if (t >= 1055 && t <= 1250) {
        hit2CarryMaxBackRad = Math.min(hit2CarryMaxBackRad, ang);
      }
      if (t >= 1860 && t <= 2100) {
        hit3PostBreakSamples += 1;
        hit3MinEdgeDx = Math.min(hit3MinEdgeDx, blade.edgeX - hand.x);
        hit3MinEdgeDy = Math.min(hit3MinEdgeDy, blade.edgeY - hand.y);
        hit3MaxTipY = Math.max(hit3MaxTipY, blade.tipY);
      }
    });

    expect(hit1EndEdgeDx).not.toBeNull();
    expect(hit1EndEdgeDx!).toBeGreaterThan(2.5);
    expect(hit2CarryMaxBackRad).toBeGreaterThanOrEqual(-2.36);
    expect(hit3PostBreakSamples).toBeGreaterThanOrEqual(10);
    expect(hit3MinEdgeDx).toBeGreaterThan(3.0);
    expect(hit3MinEdgeDy).toBeGreaterThan(12.0);
    expect(hit3MaxTipY).toBeLessThanOrEqual(ARENA_FLOOR_Y - 2 + 0.5);
  });

  it('compiles out dodged clash holds and defender cues across all 10 weapons while keeping partial multi-hit dodges and non-dodged clashes intact', () => {
    for (const weaponId of WEAPON_IDS as readonly WeaponId[]) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: weaponId, defenderArchetype: 'Humanoid' });
      choreo.setPhysicsTelemetryEnabled(true);
      const rawScript = getWeaponById(weaponId).critScript;
      const resolvedScript = choreo.playMeleeAction({
        weaponId,
        verdict: 'Crit',
        forceDodge: true,
        targetHp: 500,
        targetMaxHp: 500,
      });

      let sawAnyCue = false;
      let sawHitFlash = false;
      let peakBlood = 0;
      let sawHitstop = false;
      let viols = 0;
      let firstViol = '';
      const stepMs = weaponId === 'axe' || weaponId === 'sword' ? 4 : 12;

      stepChoreo(clock, choreo, 3600, stepMs, { now: 1000 }, (snap, hitstop) => {
        if (snap.activeDefenderCue?.active) sawAnyCue = true;
        if (snap.defender.hitFlashHex !== null) sawHitFlash = true;
        peakBlood = Math.max(peakBlood, pools.bloodPool.getActiveCount());
        if (hitstop) sawHitstop = true;
        if (weaponId === 'axe' || weaponId === 'sword') {
          const vs = choreo.getPhysicsTelemetry().violations;
          if (vs.length > 0 && firstViol === '') firstViol = `@${snap.actionElapsedMs}ms ${JSON.stringify(vs[0])}`;
          viols += vs.length;
        }
      });

      const endSnap = choreo.getSnapshot();
      expect(sawAnyCue, `${weaponId} fired defenderCue on dodge`).toBe(false);
      expect(sawHitFlash, `${weaponId} flashed defender on dodge`).toBe(false);
      expect(peakBlood, `${weaponId} emitted blood on dodge`).toBe(0);
      expect(sawHitstop, `${weaponId} triggered hitstop on dodge`).toBe(false);
      expect(endSnap.dodgeStepCount, `${weaponId} dodge steps`).toBe(rawScript.hits.length);
      expect(endSnap.defenderHp).toBe(500);
      expect(viols, `${weaponId} dodged clip VIOL ${firstViol}`).toBe(0);

      if (weaponId === 'axe') {
        expect(rawScript.activeMs - resolvedScript.activeMs).toBe(440);
        expect(endSnap.triggeredGates[2]!.firedAtActionMs).toBeLessThanOrEqual(1375);
      } else if (weaponId === 'sword') {
        expect(rawScript.activeMs - resolvedScript.activeMs).toBe(265);
        expect(endSnap.triggeredGates[1]!.firedAtActionMs).toBeLessThanOrEqual(1060);
      }
    }

    const partClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const partPools = createRenderPools();
    const partChoreo = new BattleChoreographer({ clock: partClock, pools: partPools, attackerWeapon: 'axe' });
    partChoreo.playMeleeAction({
      weaponId: 'axe',
      verdict: 'Crit',
      dodgedHitIndices: [2],
      targetHp: 400,
      targetMaxHp: 400,
    });
    let sawClashOnPartialDodge = false;
    stepChoreo(partClock, partChoreo, 3300, 10, { now: 1000 }, (snap) => {
      if (snap.activeDefenderCue?.active) sawClashOnPartialDodge = true;
    });
    const partSnap = partChoreo.getSnapshot();
    expect(sawClashOnPartialDodge).toBe(false);
    expect(partSnap.triggeredGates).toHaveLength(3);
    expect(partSnap.triggeredGates[0]!.dodged).toBe(false);
    expect(partSnap.triggeredGates[1]!.dodged).toBe(false);
    expect(partSnap.triggeredGates[2]!.dodged).toBe(true);
    expect(partSnap.defenderHp).toBeLessThan(400);
    expect(partSnap.dodgeStepCount).toBe(1);
  });

  it('validates FEATURE_MAP.json parses cleanly with synced 640x360 metadata and zero duplicate test ownership', () => {
    const fm = JSON.parse(featureMapRaw) as {
      routes: { battle: { description: string }; devlab: { status: string; description: string } };
      systems: {
        renderer: { tests: string[] };
        battlePresentation: { tests: string[] };
        physics: { notes?: string; tests: string[] };
      };
    };

    expect(fm.routes.battle.description).toContain('640x360');
    expect(fm.routes.battle.description).toContain('480x270');
    expect(fm.routes.devlab.status).toBe('implemented_pass_2b_polish_2');
    expect(fm.routes.devlab.description).toContain('640..854x360');
    expect(fm.systems.physics.notes).toContain('planned_pass_2c');
    expect(fm.systems.physics.notes).toContain('planned_pass_2d');

    const rendererSet = new Set(fm.systems.renderer.tests);
    const battleSet = new Set(fm.systems.battlePresentation.tests);
    const physicsSet = new Set(fm.systems.physics.tests);
    expect(rendererSet.size).toBe(fm.systems.renderer.tests.length);
    expect(battleSet.size).toBe(fm.systems.battlePresentation.tests.length);
    for (const t of rendererSet) {
      expect(battleSet.has(t), `Duplicate test in renderer & battlePresentation: ${t}`).toBe(false);
      expect(physicsSet.has(t), `Duplicate test in renderer & physics: ${t}`).toBe(false);
    }
    for (const t of battleSet) {
      expect(physicsSet.has(t), `Duplicate test in battlePresentation & physics: ${t}`).toBe(false);
    }
  });

  it('renders wooden top haft stem above Axe steel eye (0 sub-floor bleed) and flips bearded crescent edge cleanly across Crit Hit 2', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const choreo = new BattleChoreographer({ clock, pools: createRenderPools(), attackerWeapon: 'axe' });
    const snap = choreo.getSnapshot();
    const hand = snap.attacker.frame.sockets.hand_main;
    const zeroOffset = -(hand.angleRad - 0.92);
    const stemDark = hexToAbgr(AXE_STEM_DARK_HEX);
    const stemLit = hexToAbgr(AXE_STEM_LIT_HEX);
    const bgAbgr = hexToAbgr('#000000');
    const comp = new DualBufferCompositor({ createCanvas: null });
    comp.clear('#000000');
    renderMeleeWeapon(comp, { weaponId: 'axe', sockets: snap.attacker.frame.sockets, frame: snap.attacker.frame, facing: 1, biomeRimHex: '#a3b3cc', slot: 'equipped', customOriginX: 160, customOriginY: 160, swingAngleOffsetRad: zeroOffset });
    let topStemPx = 0;
    for (let y = 0; y < comp.height; y += 1) {
      for (let x = toPx(160 + 18.6); x < comp.width; x += 1) {
        const px = comp.colorPixels[y * comp.width + x] ?? 0;
        if (px === stemDark || px === stemLit) topStemPx += 1;
      }
    }
    expect(topStemPx).toBeGreaterThanOrEqual(8);

    comp.clear('#000000');
    renderMeleeWeapon(comp, { weaponId: 'axe', sockets: snap.attacker.frame.sockets, frame: snap.attacker.frame, facing: 1, biomeRimHex: '#a3b3cc', slot: 'back_holster', perspectiveState: 'holstered' });
    const isShadedWood = (px: number): boolean => {
      const r = px & 255; const g = (px >>> 8) & 255; const b = (px >>> 16) & 255;
      return r >= 65 && r <= 125 && r > g + 8 && g > b + 6;
    };
    expect(comp.colorPixels.some(isShadedWood)).toBe(true);

    const unflipped = getAxeBladeEdgeWorld(160, 160, 0.54, 1, 'diagonal_backhand', false);
    const flipped = getAxeBladeEdgeWorld(160, 160, 0.54, 1, 'diagonal_backhand', true);
    expect(flipped.edgeY).toBeLessThan(unflipped.edgeY - 8);
    expect(flipped.edgeX).toBeGreaterThan(unflipped.edgeX + 4);

    choreo.playMeleeAction({ weaponId: 'axe', verdict: 'Crit', targetHp: 600, targetMaxHp: 600 });
    let hit1Flipped = false; let hit2Flipped = false; let hit3Flipped = false; let subFloorPx = 0;
    stepChoreo(clock, choreo, 2200, 10, { now: 1000 }, (s) => {
      const t = s.actionElapsedMs;
      if (t >= 600 && t <= 710 && s.attacker.flipWeaponEdge) hit1Flipped = true;
      if (t >= 900 && t <= 995) {
        if (s.attacker.flipWeaponEdge) hit2Flipped = true;
        comp.clear('#000000');
        renderMeleeWeapon(comp, { weaponId: 'axe', sockets: s.attacker.frame.sockets, frame: s.attacker.frame, facing: 1, biomeRimHex: '#a3b3cc', slot: 'equipped', perspectiveState: s.attacker.perspectiveState, swingAngleOffsetRad: s.attacker.swingAngleOffsetRad, aimElevationRad: s.attacker.aimElevationRad, flipWeaponEdge: s.attacker.flipWeaponEdge });
        for (let y = INTERNAL_FLOOR_Y + 1; y < comp.height; y += 1) {
          for (let x = 0; x < comp.width; x += 1) if ((comp.colorPixels[y * comp.width + x] ?? 0) !== bgAbgr) subFloorPx += 1;
        }
      }
      if (t >= 1120 && t <= 1850 && s.attacker.flipWeaponEdge) hit3Flipped = true;
    });
    expect(hit1Flipped).toBe(false);
    expect(hit2Flipped).toBe(true);
    expect(hit3Flipped).toBe(false);
    expect(subFloorPx).toBe(0);
  });
});
