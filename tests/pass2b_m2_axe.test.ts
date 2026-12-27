import { describe, expect, it } from 'vitest';
import { getActionTotalDurationMs } from '../src/core/timing/action_schema.ts';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, BIOMES } from '../src/data/biomes.ts';
import { getWeaponById } from '../src/data/weapons.ts';
import { renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import { BattleChoreographer, DESKTOP_HERO_X } from '../src/presentation/battle/choreographer.ts';
import type { AnatomyViolation } from '../src/presentation/physics/anatomy_constraints.ts';
import { WEAPON_PHYSICS_PROFILES } from '../src/presentation/physics/physics_types.ts';
import { sampleAnimClip } from '../src/presentation/render/anim_clip.ts';
import {
  AXE_BACKLASH_CLIP,
  AXE_CRIT_CLASH_DURATION_MS,
  AXE_CRIT_CLIP,
  AXE_GRAZE_CLIP,
  AXE_IDLE_CLIP,
  AXE_NORMAL_CLIP,
  AXE_VICTORY_DURATION_MS,
  AXE_VICTORY_FLOURISH_CLIP,
  AXE_WHIFF_CLIP,
} from '../src/presentation/render/clips/axe_clips.ts';
import { DEFAULT_WEAPON_CLIP_REGISTRY } from '../src/presentation/render/clips/clip_registry.ts';
import { DualBufferCompositor, hexToAbgr, snapPx } from '../src/presentation/render/compositor.ts';
import {
  AXE_GRIT_FLICK_START_MS,
  AXE_SHOULDER_SETTLE_GLINT_START_MS,
  renderAxeFlourishFx,
  renderCrackingWardPane,
  sampleAxeGritFlickSparks,
} from '../src/presentation/render/flourish_fx.ts';
import {
  isPerspectiveSlashStyle,
  renderPerspectiveSlash,
  resolvePerspectiveSlashGeometry,
} from '../src/presentation/render/perspective_slash.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import {
  ARCHETYPE_SPECS,
  SKELETON_ARCHETYPE_IDS,
  type SkeletonArchetypeId,
} from '../src/presentation/render/skeletons.ts';
import {
  AXE_GRIP_RAIL_BOUNDS,
  HAFT_DARK_HEX,
  HAFT_LIT_HEX,
  computeTwoHandPommelAxis,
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

function getAxeRenderedAxis(snap: ReturnType<BattleChoreographer['getSnapshot']>): {
  readonly angleRad: number;
  readonly gripLenPx: number;
} {
  const s = snap.attacker.frame.sockets;
  const axis = computeTwoHandPommelAxis(s.hand_main, s.hand_off, snap.attacker.facing);
  return { angleRad: axis.angleRad, gripLenPx: axis.gripLenPx };
}

describe('Pass 2B-M2 — Axe Clip Registration, ActionScript Pacing & Silhouette', () => {
  it('registers all 7 Axe clips, locks 3-hit Crit (0.22/0.23/0.55) and >= 1950ms Victory Flourish', () => {
    const slots = ['idle', 'normal', 'crit', 'graze', 'whiff', 'backlash', 'victory_flourish'] as const;
    for (const slot of slots) {
      expect(DEFAULT_WEAPON_CLIP_REGISTRY.hasClip('axe', slot)).toBe(true);
    }

    expect([
      AXE_IDLE_CLIP,
      AXE_NORMAL_CLIP,
      AXE_CRIT_CLIP,
      AXE_GRAZE_CLIP,
      AXE_WHIFF_CLIP,
      AXE_BACKLASH_CLIP,
      AXE_VICTORY_FLOURISH_CLIP,
    ]).toHaveLength(7);

    expect(AXE_VICTORY_DURATION_MS).toBeGreaterThanOrEqual(1950);
    expect(DEFAULT_WEAPON_CLIP_REGISTRY.getVictoryFlourishDurationMs('axe')).toBe(2000);

    const def = getWeaponById('axe');
    const normalRealMs = getActionTotalDurationMs(def.normalScript) + def.normalScript.hits[0]!.freezeMs;
    expect(normalRealMs).toBeGreaterThanOrEqual(1600);
    expect(normalRealMs).toBeLessThanOrEqual(1700);
    expect(def.normalScript.hits).toHaveLength(1);

    const crit = def.critScript;
    expect(crit.hits).toHaveLength(3);
    expect(crit.hits[0]!.dmgWeight).toBeCloseTo(0.22, 6);
    expect(crit.hits[1]!.dmgWeight).toBeCloseTo(0.23, 6);
    expect(crit.hits[2]!.dmgWeight).toBeCloseTo(0.55, 6);
    const weightSum = crit.hits.reduce((sum, h) => sum + h.dmgWeight, 0);
    expect(Math.abs(weightSum - 1.0)).toBeLessThanOrEqual(1e-6);
    expect(crit.hits[2]!.freezeMs).toBe(220);

    const critRealMs = getActionTotalDurationMs(crit) + crit.hits.reduce((s, h) => s + h.freezeMs, 0);
    expect(critRealMs).toBeGreaterThanOrEqual(3150);
    expect(critRealMs).toBeLessThanOrEqual(3300);
  });
});

describe('Pass 2B-M2 — Law 1 Grip Rail, handSlide, <= 0.22 rad Wrist-Lock & Floor Clearance', () => {
  it('places zero wooden haft pixels in front of hand_main and draws knuckle-wrap over hand_main', () => {
    expect(AXE_GRIP_RAIL_BOUNDS.gripMaxX).toBeLessThanOrEqual(0);
    expect(AXE_GRIP_RAIL_BOUNDS.guardMinX).toBeGreaterThan(0);
    expect(AXE_GRIP_RAIL_BOUNDS.bladeMinX).toBeGreaterThan(AXE_GRIP_RAIL_BOUNDS.guardMinX);

    const haftDark = hexToAbgr(HAFT_DARK_HEX);
    const haftLit = hexToAbgr(HAFT_LIT_HEX);
    const comp = new DualBufferCompositor({ createCanvas: null });
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'axe' });
    const snap = choreo.getSnapshot();
    const hand = snap.attacker.frame.sockets.hand_main;
    const axis = getAxeRenderedAxis(snap);

    comp.clear('#000000');
    renderMeleeWeapon(comp, {
      weaponId: 'axe',
      sockets: snap.attacker.frame.sockets,
      frame: snap.attacker.frame,
      facing: 1,
      biomeRimHex: '#a3b3cc',
      slot: 'equipped',
      perspectiveState: 'profile',
    });

    const cosA = Math.cos(axis.angleRad);
    const sinA = Math.sin(axis.angleRad);
    let haftInFrontPx = 0;
    for (let y = 0; y < comp.height; y += 1) {
      for (let x = 0; x < comp.width; x += 1) {
        const px = comp.colorPixels[y * comp.width + x] ?? 0;
        if (px !== haftDark && px !== haftLit) continue;
        const proj = (x - snapPx(hand.x)) * cosA + (y - snapPx(hand.y)) * sinA;
        if (proj > 0.75) haftInFrontPx += 1;
      }
    }
    expect(haftInFrontPx).toBe(0);

    comp.clear('#000000');
    renderBattleScene(comp, snap, { biome: BIOMES[0]!, pools });
    const hx = snapPx(hand.x);
    const hy = snapPx(hand.y);
    const trimMid = hexToAbgr(ARCHETYPE_SPECS.Humanoid.palette.trimMetal.mid);
    const trimDark = hexToAbgr(ARCHETYPE_SPECS.Humanoid.palette.trimMetal.dark);
    let matchedWrapPx = 0;
    for (let dy = -2; dy <= 2; dy += 1) {
      for (let dx = -2; dx <= 2; dx += 1) {
        const px = comp.colorPixels[(hy + dy) * comp.width + (hx + dx)] ?? 0;
        if (px === trimMid || px === trimDark) matchedWrapPx += 1;
      }
    }
    expect(matchedWrapPx).toBeGreaterThanOrEqual(2);
  });

  it('enforces <= 0.22 rad wrist-lock, 0 AnatomyProfile violations, visible handSlide delta, and tipY <= ARENA_FLOOR_Y - 2 across all 7 Axe clips', () => {
    expect(WEAPON_PHYSICS_PROFILES.axe.wristLockCapRad).toBe(0.22);
    expect(WEAPON_PHYSICS_PROFILES.axe.comRatio).toBe(0.78);

    const idleSample = sampleAnimClip(AXE_IDLE_CLIP, 0);
    const swingSample = sampleAnimClip(AXE_NORMAL_CLIP, 720);
    expect(idleSample.handSlide - swingSample.handSlide).toBeGreaterThanOrEqual(4.5);

    const idleClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const idlePools = createRenderPools();
    const idleChoreo = new BattleChoreographer({ clock: idleClock, pools: idlePools, attackerWeapon: 'axe' });
    idleChoreo.setPhysicsTelemetryEnabled(true);
    let idleGripLen = 0;
    stepChoreo(idleClock, idleChoreo, 700, 12, { now: 1000 }, (snap) => {
      expect(idleChoreo.getPhysicsTelemetry().violations).toHaveLength(0);
      const axis = getAxeRenderedAxis(snap);
      idleGripLen = Math.max(idleGripLen, axis.gripLenPx);
      const hand = snap.attacker.frame.sockets.hand_main;
      const tip = getWeaponTipWorld('axe', hand.x, hand.y, axis.angleRad, 1, snap.attacker.perspectiveState);
      expect(tip.y).toBeLessThanOrEqual(ARENA_FLOOR_Y - 2 + 0.5);
    });

    let minSwingGripLen = Number.POSITIVE_INFINITY;
    for (const verdict of ['Normal', 'Crit', 'Graze', 'Whiff', 'Backlash'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'axe' });
      choreo.setPhysicsTelemetryEnabled(true);
      choreo.playMeleeAction({ weaponId: 'axe', verdict, targetHp: 400, targetMaxHp: 400 });

      stepChoreo(clock, choreo, 3450, 12, { now: 1000 }, (snap) => {
        const violations: readonly AnatomyViolation[] = choreo.getPhysicsTelemetry().violations;
        expect(violations).toHaveLength(0);
        const axis = getAxeRenderedAxis(snap);
        if (verdict === 'Normal' && snap.actionElapsedMs >= 640 && snap.actionElapsedMs <= 760) {
          minSwingGripLen = Math.min(minSwingGripLen, axis.gripLenPx);
        }
        const hand = snap.attacker.frame.sockets.hand_main;
        const tip = getWeaponTipWorld('axe', hand.x, hand.y, axis.angleRad, 1, snap.attacker.perspectiveState);
        expect(tip.y).toBeLessThanOrEqual(ARENA_FLOOR_Y - 2 + 0.5);
      });
    }
    expect(idleGripLen - minSwingGripLen).toBeGreaterThanOrEqual(4.0);

    const vicClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const vicPools = createRenderPools();
    const vicChoreo = new BattleChoreographer({ clock: vicClock, pools: vicPools, attackerWeapon: 'axe' });
    vicChoreo.setPhysicsTelemetryEnabled(true);
    vicChoreo.playVictoryFlourish();
    stepChoreo(vicClock, vicChoreo, 2100, 12, { now: 1000 }, (snap) => {
      expect(vicChoreo.getPhysicsTelemetry().violations).toHaveLength(0);
      const axis = getAxeRenderedAxis(snap);
      const hand = snap.attacker.frame.sockets.hand_main;
      const tip = getWeaponTipWorld('axe', hand.x, hand.y, axis.angleRad, 1, snap.attacker.perspectiveState);
      expect(tip.y).toBeLessThanOrEqual(ARENA_FLOOR_Y - 2 + 0.5);
    });
  });
});

describe('Pass 2B-M2 — Law 2 Continuity, Coiled Back-Hop Parity & Backlash 0-X-Drift', () => {
  it('maintains <= 0.35 rad / 16ms dash-to-windup continuity and facing === 1 across Normal, Crit, Graze, and Whiff', () => {
    for (const verdict of ['Normal', 'Crit', 'Graze', 'Whiff'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'axe' });
      const script = choreo.playMeleeAction({ weaponId: 'axe', verdict, targetHp: 400, targetMaxHp: 400 });
      const dashStart = script.windupMs;
      const dashEnd = script.windupMs + script.dashMs;
      let prevAngle: number | null = null;
      let maxDashStepRad = 0;

      stepChoreo(clock, choreo, 3450, 16, { now: 1000 }, (snap, hitstop) => {
        expect(snap.attacker.facing).toBe(1);
        if (hitstop || !snap.actionRunning) return;
        const { angleRad } = getAxeRenderedAxis(snap);
        if (snap.actionElapsedMs >= dashStart && snap.actionElapsedMs <= dashEnd + 16) {
          if (prevAngle !== null) {
            const diff = Math.abs(angleRad - prevAngle);
            if (diff > maxDashStepRad) maxDashStepRad = diff;
          }
          prevAngle = angleRad;
        }
      });

      expect(maxDashStepRad).toBeLessThanOrEqual(0.35);
    }
  });

  it('preserves strict rootOffsetX === 0 and zero X-drift on Axe Backlash', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'axe' });
    choreo.playMeleeAction({ weaponId: 'axe', verdict: 'Backlash', targetHp: 200, targetMaxHp: 200 });

    stepChoreo(clock, choreo, 1100, 10, { now: 1000 }, (snap) => {
      expect(snap.attacker.x).toBe(DESKTOP_HERO_X);
      expect(snap.camera.x).toBe(0);
      if (snap.actionRunning) {
        expect(snap.attacker.frame.pose.rootOffsetX).toBe(0);
      }
    });
  });
});

describe('Pass 2B-M2 — Live x_guard_clash, Brief Floor Crush, ColossalPinnacle Graze & Flourish FX', () => {
  it('fires ~380ms x_guard_clash with raw sparks, tremor, 0 silver dome, and 5-skeleton fallbacks followed by Hit 3 brief floor crush & recovery', () => {
    expect(AXE_CRIT_CLASH_DURATION_MS).toBe(380);

    for (const targetArch of SKELETON_ARCHETYPE_IDS) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({
        clock,
        pools,
        attackerWeapon: 'axe',
        defenderArchetype: targetArch,
      });
      choreo.playMeleeAction({ weaponId: 'axe', verdict: 'Crit', targetHp: 450, targetMaxHp: 450 });

      let clashFirstMs = Number.POSITIVE_INFINITY;
      let clashLastMs = 0;
      let sawRawSparks = false;
      let sawTremor = false;
      let sawGuardBroken = false;
      let sawWardPane = false;
      let adapterSeen = '';
      let maxBriefCrushCollapse = 0;

      stepChoreo(clock, choreo, 3600, 10, { now: 1000 }, (snap) => {
        if (snap.activeDefenderCue?.active && snap.activeDefenderCue.kind === 'x_guard_clash') {
          clashFirstMs = Math.min(clashFirstMs, snap.actionElapsedMs);
          clashLastMs = Math.max(clashLastMs, snap.actionElapsedMs);
          adapterSeen = snap.activeDefenderCue.archetypeAdapter;
          expect(snap.activeDefenderCue.emitsSilverDome).toBe(false);
          expect(snap.activeDefenderCue.emitsSilverGhosts).toBe(false);
          expect(snap.defender.dodgeGhosts).toHaveLength(0);
          if (snap.activeDefenderCue.emitsRawSparks) sawRawSparks = true;
          if (Math.abs(snap.activeDefenderCue.tremorPx) > 0.1) sawTremor = true;
          if (snap.activeDefenderCue.guardBroken) sawGuardBroken = true;
          if (snap.activeDefenderCue.emitsCrackingWardPane) sawWardPane = true;
        }
        if (snap.triggeredGates.length === 3 && snap.defender.collapseProgress > maxBriefCrushCollapse) {
          maxBriefCrushCollapse = snap.defender.collapseProgress;
        }
      });

      expect(clashLastMs - clashFirstMs).toBeGreaterThanOrEqual(340);
      expect(clashLastMs - clashFirstMs).toBeLessThanOrEqual(390);
      expect(sawRawSparks).toBe(true);
      expect(sawTremor).toBe(true);
      expect(sawGuardBroken).toBe(true);

      if (targetArch === 'FloatingCaster') {
        expect(adapterSeen).toBe('hover_ward_pane');
        expect(sawWardPane).toBe(true);
      } else if (targetArch === 'ClockworkConstruct') {
        expect(adapterSeen).toBe('clockwork_shield_plate');
      } else if (targetArch === 'ColossalPinnacle') {
        expect(adapterSeen).toBe('colossal_single_knee_brace');
        expect(maxBriefCrushCollapse).toBeGreaterThanOrEqual(0.14);
        expect(maxBriefCrushCollapse).toBeLessThanOrEqual(0.2);
      } else if (targetArch === 'HeavyBrute') {
        expect(adapterSeen).toBe('physical_martial');
        expect(maxBriefCrushCollapse).toBeGreaterThanOrEqual(0.38);
        expect(maxBriefCrushCollapse).toBeLessThanOrEqual(0.46);
      } else {
        expect(adapterSeen).toBe('physical_martial');
        expect(maxBriefCrushCollapse).toBeGreaterThanOrEqual(0.8);
      }

      const endSnap = choreo.getSnapshot();
      expect(endSnap.defender.collapseProgress).toBe(0);
      expect(endSnap.defender.isFallen).toBe(false);
    }

    const lethalClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const lethalPools = createRenderPools();
    const lethalChoreo = new BattleChoreographer({ clock: lethalClock, pools: lethalPools, attackerWeapon: 'axe' });
    lethalChoreo.playMeleeAction({ weaponId: 'axe', verdict: 'Crit', forceLethal: true, targetHp: 40, targetMaxHp: 200 });
    stepChoreo(lethalClock, lethalChoreo, 4800, 10, { now: 1000 });
    expect(lethalChoreo.getSnapshot().defender.isFallen).toBe(true);
    expect(lethalChoreo.getSnapshot().defender.collapseProgress).toBe(1);
  });

  it('skims front armor cleanly on Axe Graze across Humanoid, HeavyBrute, and ColossalPinnacle on Desktop and Portrait', () => {
    for (const lanePreset of ['desktop', 'portrait'] as const) {
      for (const targetArch of ['Humanoid', 'HeavyBrute', 'ColossalPinnacle'] as readonly SkeletonArchetypeId[]) {
        const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
        const pools = createRenderPools();
        const choreo = new BattleChoreographer({
          clock,
          pools,
          attackerWeapon: 'axe',
          defenderArchetype: targetArch,
          lanePreset,
        });
        choreo.playMeleeAction({ weaponId: 'axe', verdict: 'Graze', targetHp: 300, targetMaxHp: 300 });
        const script = getWeaponById('axe').grazeScript;
        const hitAbs = script.windupMs + script.dashMs + script.hits[0]!.t;

        let contactTipOffsetFromFront: number | null = null;
        let minBodyGapPx = Number.POSITIVE_INFINITY;

        stepChoreo(clock, choreo, 1400, 10, { now: 1000 }, (snap) => {
          const defFront = snap.defender.frame.sockets.hurtbox.x;
          const bodyGap = defFront - (snap.attacker.x + ARCHETYPE_SPECS.Humanoid.hurtboxHalfWidthPx);
          if (bodyGap < minBodyGapPx) minBodyGapPx = bodyGap;

          if (Math.abs(snap.actionElapsedMs - hitAbs) <= 6 && contactTipOffsetFromFront === null) {
            const hand = snap.attacker.frame.sockets.hand_main;
            const { angleRad } = getAxeRenderedAxis(snap);
            const tip = getWeaponTipWorld('axe', hand.x, hand.y, angleRad, 1, snap.attacker.perspectiveState);
            contactTipOffsetFromFront = tip.x - defFront;
          }
        });

        expect(minBodyGapPx).toBeGreaterThan(4);
        expect(contactTipOffsetFromFront).not.toBeNull();
        expect(contactTipOffsetFromFront!).toBeGreaterThanOrEqual(-1.5);
        expect(contactTipOffsetFromFront!).toBeLessThanOrEqual(6.5);
      }
    }
  });

  it('renders deterministic Axe 2.5D perspective slashes, overhead cracking ward-pane, and grit-flick flourish FX', () => {
    expect(isPerspectiveSlashStyle('axe_diag_down')).toBe(true);
    expect(isPerspectiveSlashStyle('axe_diag_up')).toBe(true);
    expect(isPerspectiveSlashStyle('axe_cleave')).toBe(true);

    const compA = new DualBufferCompositor({ createCanvas: null });
    const compB = new DualBufferCompositor({ createCanvas: null });
    for (const style of ['axe_diag_down', 'axe_diag_up', 'axe_cleave'] as const) {
      const geom = resolvePerspectiveSlashGeometry(style);
      expect(geom.bandPx).toBeGreaterThanOrEqual(10);
      compA.clear('#000000');
      compB.clear('#000000');
      const arc = { style, originX: 210, originY: 184, facing: 1 as const, aimElevationRad: 0, progress: 0.25, isCrit: true, radiusPx: 38, bladeLocked: true };
      renderPerspectiveSlash(compA, arc);
      renderPerspectiveSlash(compB, arc);
      expect(compA.colorPixels).toEqual(compB.colorPixels);
      expect(compA.lightPixels).toEqual(compB.lightPixels);
    }

    const sparks = sampleAxeGritFlickSparks({
      elapsedMs: AXE_GRIT_FLICK_START_MS + 110,
      durationMs: AXE_VICTORY_DURATION_MS,
      tipX: 145,
      tipY: 192,
      guardX: 122,
      guardY: 190,
      facing: 1,
    });
    expect(sparks.length).toBeGreaterThanOrEqual(8);

    compA.clear('#000000');
    renderAxeFlourishFx(compA, {
      elapsedMs: AXE_SHOULDER_SETTLE_GLINT_START_MS + 120,
      durationMs: AXE_VICTORY_DURATION_MS,
      tipX: 108,
      tipY: 168,
      guardX: 114,
      guardY: 184,
      facing: 1,
    });
    renderCrackingWardPane(compA, { centerX: 366, centerY: 162, facing: -1, normalizedT: 0.5, guardBroken: false, isOverhead: true });
    expect(compA.colorPixels.some((p) => p !== hexToAbgr('#000000'))).toBe(true);
  });
});
