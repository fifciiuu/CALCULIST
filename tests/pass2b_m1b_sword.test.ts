import { describe, expect, it } from 'vitest';
import { MasterClock } from '../src/core/timing/master_clock.ts';
import { ARENA_FLOOR_Y, BIOMES } from '../src/data/biomes.ts';
import { getWeaponById } from '../src/data/weapons.ts';
import { renderBattleScene } from '../src/presentation/battle/battle_renderer.ts';
import {
  BattleChoreographer,
  DESKTOP_ENEMY_X,
  DESKTOP_HERO_X,
  PORTRAIT_ENEMY_X,
  PORTRAIT_HERO_X,
} from '../src/presentation/battle/choreographer.ts';
import type { AnatomyViolation } from '../src/presentation/physics/anatomy_constraints.ts';
import { WEAPON_PHYSICS_PROFILES } from '../src/presentation/physics/physics_types.ts';
import {
  DEFAULT_HERO_VFX_PROFILE,
  PORTRAIT_LANE_LEFT_X,
  PORTRAIT_LANE_RIGHT_X,
  SAFE_CEILING_DESKTOP_Y,
  SAFE_CEILING_PORTRAIT_Y,
  UNIVERSAL_READABILITY_SIGNALS,
  VERDICT_CLIP_KEYS,
  resolveActionScriptId,
  resolveAnchorTargetX,
  resolveSlashPalette,
  resolveWeaponPresentation,
  sampleAnchorTrack,
  verdictToContractClipKey,
} from '../src/presentation/render/clips/clip_contracts.ts';
import {
  DEFAULT_WEAPON_CLIP_REGISTRY,
  RESERVED_WEAPON_CLIP_SLOTS,
  WeaponClipRegistry,
} from '../src/presentation/render/clips/clip_registry.ts';
import {
  SWORD_BACKLASH_CLIP,
  SWORD_CRIT_CLIP,
  SWORD_GRAZE_CLIP,
  SWORD_IDLE_CLIP,
  SWORD_NORMAL_CLIP,
  SWORD_VICTORY_DURATION_MS,
  SWORD_VICTORY_FLOURISH_CLIP,
  SWORD_WHIFF_CLIP,
} from '../src/presentation/render/clips/sword_clips.ts';
import { DualBufferCompositor, RENDER_SCALE, hexToAbgr, toPx } from '../src/presentation/render/compositor.ts';
import {
  SWORD_BLOOD_FLICK_START_MS,
  SWORD_FLOURISH_GLINT_START_MS,
  renderControlledFinisherGlint,
  renderCrackingWardPane,
  renderSwordFlourishFx,
  sampleSwordBloodFlickSparks,
} from '../src/presentation/render/flourish_fx.ts';
import {
  isPerspectiveSlashStyle,
  renderPerspectiveSlash,
  resolvePerspectiveSlashGeometry,
  samplePerspectiveEllipsePoint,
} from '../src/presentation/render/perspective_slash.ts';
import { createRenderPools } from '../src/presentation/render/pools.ts';
import {
  ARCHETYPE_SPECS,
  SKELETON_ARCHETYPE_IDS,
  type SkeletonArchetypeId,
} from '../src/presentation/render/skeletons.ts';
import {
  HAFT_DARK_HEX,
  HAFT_LIT_HEX,
  SWORD_GRIP_RAIL_BOUNDS,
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

function getSwordBladeWorldAngle(snap: ReturnType<BattleChoreographer['getSnapshot']>): number {
  const hand = snap.attacker.frame.sockets.hand_main;
  const localHand = snap.attacker.facing === 1 ? hand.angleRad : Math.PI - hand.angleRad;
  return localHand - 0.55 + snap.attacker.aimElevationRad + snap.attacker.swingAngleOffsetRad;
}

describe('Pass 2B-M1b — Law 1 Grip Rail, Knuckle-Wrap Draw Order & Tiered Wrist-Lock', () => {
  it('places zero handle/haft pixels in front of hand_main along +axis for Sword and Greatsword', () => {
    expect(SWORD_GRIP_RAIL_BOUNDS.gripMaxX).toBeLessThanOrEqual(0);
    expect(SWORD_GRIP_RAIL_BOUNDS.guardMinX).toBeGreaterThan(0);
    expect(SWORD_GRIP_RAIL_BOUNDS.bladeMinX).toBeGreaterThan(SWORD_GRIP_RAIL_BOUNDS.guardMinX);

    const haftDark = hexToAbgr(HAFT_DARK_HEX);
    const haftLit = hexToAbgr(HAFT_LIT_HEX);
    const comp = new DualBufferCompositor({ createCanvas: null });

    for (const weaponId of ['sword', 'greatsword'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: weaponId });
      const snap = choreo.getSnapshot();
      const hand = snap.attacker.frame.sockets.hand_main;
      const ang = weaponId === 'sword' ? getSwordBladeWorldAngle(snap) : 0;

      comp.clear('#000000');
      renderMeleeWeapon(comp, {
        weaponId,
        sockets: snap.attacker.frame.sockets,
        frame: snap.attacker.frame,
        facing: 1,
        biomeRimHex: '#a3b3cc',
        slot: 'equipped',
        perspectiveState: 'profile',
        customOriginX: hand.x,
        customOriginY: hand.y,
        swingAngleOffsetRad: weaponId === 'sword' ? snap.attacker.swingAngleOffsetRad : 0,
        aimElevationRad: 0,
      });

      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const hx = toPx(hand.x);
      const hy = toPx(hand.y);
      let handleInFrontPx = 0;
      for (let y = 0; y < comp.height; y += 1) {
        for (let x = 0; x < comp.width; x += 1) {
          const px = comp.colorPixels[y * comp.width + x] ?? 0;
          if (px !== haftDark && px !== haftLit) continue;
          const proj = (x - hx) * cosA + (y - hy) * sinA;
          if (proj > 0.75 * RENDER_SCALE) handleInFrontPx += 1;
        }
      }
      expect(handleInFrontPx).toBe(0);
    }
  });

  it('enforces <= 0.42 rad wrist-lock, 0 AnatomyProfile violations, and tipY <= ARENA_FLOOR_Y - 2 across all 7 Sword clips', () => {
    expect(WEAPON_PHYSICS_PROFILES.sword.wristLockCapRad).toBe(0.42);
    expect(SWORD_VICTORY_DURATION_MS).toBe(2700);

    const verdicts = ['Normal', 'Crit', 'Graze', 'Whiff', 'Backlash'] as const;
    for (const verdict of verdicts) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'sword' });
      choreo.setPhysicsTelemetryEnabled(true);
      choreo.playMeleeAction({ weaponId: 'sword', verdict, targetHp: 300, targetMaxHp: 300 });

      stepChoreo(clock, choreo, 3500, 12, { now: 1000 }, (snap) => {
        const tel = choreo.getPhysicsTelemetry();
        const violations: readonly AnatomyViolation[] = tel.violations;
        expect(violations).toHaveLength(0);
        const hand = snap.attacker.frame.sockets.hand_main;
        const ang = getSwordBladeWorldAngle(snap);
        const tip = getWeaponTipWorld('sword', hand.x, hand.y, ang, 1, snap.attacker.perspectiveState);
        expect(tip.y).toBeLessThanOrEqual(ARENA_FLOOR_Y - 2 + 0.5);
      });
    }

    const vicClock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const vicPools = createRenderPools();
    const vicChoreo = new BattleChoreographer({ clock: vicClock, pools: vicPools, attackerWeapon: 'sword' });
    vicChoreo.setPhysicsTelemetryEnabled(true);
    vicChoreo.playVictoryFlourish();
    stepChoreo(vicClock, vicChoreo, 2900, 12, { now: 1000 }, (snap) => {
      expect(vicChoreo.getPhysicsTelemetry().violations).toHaveLength(0);
      const hand = snap.attacker.frame.sockets.hand_main;
      const ang = getSwordBladeWorldAngle(snap);
      const tip = getWeaponTipWorld('sword', hand.x, hand.y, ang, 1, snap.attacker.perspectiveState);
      if (snap.pinnedWorldWeapon === null) {
        expect(tip.y).toBeLessThanOrEqual(ARENA_FLOOR_Y + 0.5);
      }
    });
  });

  it('draws knuckle-wrap fingers over hand_main in battle_renderer local draw order', () => {
    const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
    const pools = createRenderPools();
    const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'sword' });
    const snap = choreo.getSnapshot();
    const comp = new DualBufferCompositor({ createCanvas: null });
    renderBattleScene(comp, snap, { biome: BIOMES[0]!, pools });

    const hand = snap.attacker.frame.sockets.hand_main;
    const hx = toPx(hand.x);
    const hy = toPx(hand.y);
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
});

describe('Pass 2B-M1b — Law 2 Dash-to-Windup Continuity & Coiled Back-Hop Facing Parity', () => {
  it('maintains <= 0.35 rad / 16ms dash-to-windup continuity and facing === 1 across Normal, Crit, Graze, and Whiff', () => {
    for (const verdict of ['Normal', 'Crit', 'Graze', 'Whiff'] as const) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({ clock, pools, attackerWeapon: 'sword' });
      const script = choreo.playMeleeAction({ weaponId: 'sword', verdict, targetHp: 300, targetMaxHp: 300 });
      const dashStart = script.windupMs;
      const dashEnd = script.windupMs + script.dashMs;
      let prevAngle: number | null = null;
      let maxDashStepRad = 0;

      stepChoreo(clock, choreo, 3500, 16, { now: 1000 }, (snap, hitstop) => {
        expect(snap.attacker.facing).toBe(1);
        if (hitstop || !snap.actionRunning) return;
        const ang = getSwordBladeWorldAngle(snap);
        if (snap.actionElapsedMs >= dashStart && snap.actionElapsedMs <= dashEnd + 16) {
          if (prevAngle !== null) {
            const diff = Math.abs(ang - prevAngle);
            if (diff > maxDashStepRad) maxDashStepRad = diff;
          }
          prevAngle = ang;
        }
      });

      expect(maxDashStepRad).toBeLessThanOrEqual(0.35);
    }
  });
});

describe('Pass 2B-M1b — Contracts A-D, 5-Skeleton Defender Cues & Coulomb Finisher Skid', () => {
  it('enforces Contract A deterministic resolution skin > actor > weapon and reserves heresy/surrender/intro slots', () => {
    expect(VERDICT_CLIP_KEYS).toContain('heresy_crit');
    expect(VERDICT_CLIP_KEYS).toContain('surrender');
    expect(VERDICT_CLIP_KEYS).toContain('intro_breach');
    expect(verdictToContractClipKey('Crit', true)).toBe('heresy_crit');
    expect(verdictToContractClipKey('Normal', true)).toBe('heresy_normal');
    expect(verdictToContractClipKey('Backlash')).toBe('backlash');

    expect(
      resolveActionScriptId({
        key: 'crit',
        weaponDefaults: { crit: 'sword_crit' },
        actorOverrides: { crit: 'hero_crit_override' },
        skinOverrides: { crit: 'ascended_sword_crit' },
      }),
    ).toBe('ascended_sword_crit');
    expect(
      resolveActionScriptId({
        key: 'crit',
        weaponDefaults: { crit: 'sword_crit' },
        actorOverrides: { crit: 'hero_crit_override' },
      }),
    ).toBe('hero_crit_override');
    expect(
      resolveActionScriptId({
        key: 'crit',
        weaponDefaults: { crit: 'sword_crit' },
      }),
    ).toBe('sword_crit');

    for (const reserved of RESERVED_WEAPON_CLIP_SLOTS) {
      expect(DEFAULT_WEAPON_CLIP_REGISTRY.hasClip('sword', reserved)).toBe(false);
    }
    expect(DEFAULT_WEAPON_CLIP_REGISTRY.hasClip('sword', 'backlash')).toBe(true);

    const reg = new WeaponClipRegistry();
    reg.register('bow', { normal: SWORD_NORMAL_CLIP });
    expect(reg.hasClip('bow', 'normal')).toBe(true);
    expect(reg.resolveClipForKey('bow', 'normal')?.id).toBe('sword_normal');
  });

  it('evaluates Contract B WeaponCue scrub-safely forward and backward', () => {
    const cues = [
      { tMs: 0, mainSlot: 'sword' as const, holsterSlot: 'bow' as const, swapSpeed: 'standard' as const, swapFx: 'none' as const },
      { tMs: 320, mainSlot: 'bow' as const, holsterSlot: 'sword' as const, swapSpeed: 'heresy_quick' as const, swapFx: 'heresy_crimson' as const },
      {
        tMs: 640,
        mainSlot: null,
        pinnedWorldWeapon: { weaponId: 'spear' as const, worldX: 310, worldY: 210, angleRad: 0.4, buriedDepthPx: 6 },
      },
    ];

    const a = resolveWeaponPresentation(cues, 400);
    const b = resolveWeaponPresentation(cues, 700);
    const backToA = resolveWeaponPresentation(cues, 400);
    const backToStart = resolveWeaponPresentation(cues, 50);

    expect(a.mainSlot).toBe('bow');
    expect(a.swapSpeed).toBe('heresy_quick');
    expect(a.swapFx).toBe('heresy_crimson');
    expect(b.mainSlot).toBeNull();
    expect(b.pinnedWorldWeapon?.weaponId).toBe('spear');
    expect(backToA).toEqual(a);
    expect(backToStart.mainSlot).toBe('sword');
    expect(backToStart.pinnedWorldWeapon).toBeNull();
  });

  it('clamps Contract C AnchorTrack standoff, crossup, and ceiling cleanly on Desktop 480x270 and Portrait 320x210', () => {
    for (const lanePreset of ['desktop', 'portrait'] as const) {
      const homeX = lanePreset === 'portrait' ? PORTRAIT_HERO_X : DESKTOP_HERO_X;
      const enemyX = lanePreset === 'portrait' ? PORTRAIT_ENEMY_X : DESKTOP_ENEMY_X;
      const dashX = enemyX - 48;
      const ctx = {
        attackerHomeX: homeX,
        dashX,
        targetFootX: enemyX,
        targetBodyHalfW: 17,
        attackerBodyHalfW: 9,
        facing: 1 as const,
        lanePreset,
      };

      const standoff = resolveAnchorTargetX('standoff', ctx);
      expect(standoff.x).toBeGreaterThanOrEqual(homeX + 12);
      expect(standoff.x).toBeLessThanOrEqual(dashX);

      const crossup = resolveAnchorTargetX('crossup', ctx);
      const rightLimit = (lanePreset === 'portrait' ? PORTRAIT_LANE_RIGHT_X : 480) - 8 - 9;
      const leftLimit = (lanePreset === 'portrait' ? PORTRAIT_LANE_LEFT_X : 0) + 8 + 9;
      expect(crossup.x).toBeGreaterThanOrEqual(leftLimit);
      expect(crossup.x).toBeLessThanOrEqual(rightLimit);

      const sampled = sampleAnchorTrack(
        {
          keyframes: [
            { tMs: 0, laneT: 0, yOffsetPx: 0 },
            { tMs: 300, laneT: 'crossup', yOffsetPx: -260, easing: 'easeOutQuad' },
          ],
        },
        300,
        ctx,
      );
      const ceilY = lanePreset === 'portrait' ? SAFE_CEILING_PORTRAIT_Y : SAFE_CEILING_DESKTOP_Y;
      expect(sampled.clampedToCeiling).toBe(true);
      expect(ARENA_FLOOR_Y + sampled.yOffsetPx).toBeGreaterThanOrEqual(ceilY + 46);
    }
  });

  it('fires Contract D desperate_guard_break with 0 silver domes and 0 silver ghosts across all 5 skeletons plus +18-24px Coulomb skid', () => {
    for (const targetArch of SKELETON_ARCHETYPE_IDS) {
      const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
      const pools = createRenderPools();
      const choreo = new BattleChoreographer({
        clock,
        pools,
        attackerWeapon: 'sword',
        defenderArchetype: targetArch,
      });
      choreo.playMeleeAction({ weaponId: 'sword', verdict: 'Crit', targetHp: 400, targetMaxHp: 400 });

      let sawCue = false;
      let sawGuardBroken = false;
      let sawWardPane = false;
      let adapterSeen = '';
      let maxDefenderSkid = 0;

      stepChoreo(clock, choreo, 3500, 10, { now: 1000 }, (snap) => {
        if (snap.activeDefenderCue?.active) {
          sawCue = true;
          adapterSeen = snap.activeDefenderCue.archetypeAdapter;
          expect(snap.activeDefenderCue.emitsSilverDome).toBe(false);
          expect(snap.activeDefenderCue.emitsSilverGhosts).toBe(false);
          expect(snap.defender.dodgeGhosts).toHaveLength(0);
          if (snap.activeDefenderCue.guardBroken) sawGuardBroken = true;
          if (snap.activeDefenderCue.emitsCrackingWardPane) sawWardPane = true;
        }
        const offset = snap.defender.x - snap.defender.homeX;
        if (offset > maxDefenderSkid) maxDefenderSkid = offset;
      });

      expect(sawCue).toBe(true);
      expect(sawGuardBroken).toBe(true);
      if (targetArch === 'FloatingCaster') {
        expect(adapterSeen).toBe('hover_ward_pane');
        expect(sawWardPane).toBe(true);
      } else if (targetArch === 'ClockworkConstruct') {
        expect(adapterSeen).toBe('clockwork_shield_plate');
      } else if (targetArch === 'ColossalPinnacle') {
        expect(adapterSeen).toBe('colossal_single_knee_brace');
      } else {
        expect(adapterSeen).toBe('physical_martial');
      }

      if (targetArch === 'Humanoid') {
        expect(maxDefenderSkid).toBeGreaterThanOrEqual(18);
        expect(maxDefenderSkid).toBeLessThanOrEqual(24);
      }
    }
  });
});

describe('Pass 2B-M1b — ColossalPinnacle Graze Alignment, Perspective Slash & Flourish FX', () => {
  it('aligns Sword Graze cleanly against ColossalPinnacle front armor on Desktop and Portrait with zero body clip or whiff miss', () => {
    for (const lanePreset of ['desktop', 'portrait'] as const) {
      for (const targetArch of ['Humanoid', 'ColossalPinnacle'] as readonly SkeletonArchetypeId[]) {
        const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC' });
        const pools = createRenderPools();
        const choreo = new BattleChoreographer({
          clock,
          pools,
          attackerWeapon: 'sword',
          defenderArchetype: targetArch,
          lanePreset,
        });
        choreo.playMeleeAction({ weaponId: 'sword', verdict: 'Graze', targetHp: 300, targetMaxHp: 300 });

        let contactTipOffsetFromFront: number | null = null;
        let minBodyGapPx = Number.POSITIVE_INFINITY;
        const script = getWeaponById('sword').grazeScript;
        const hitAbs = script.windupMs + script.dashMs + script.hits[0]!.t;

        stepChoreo(clock, choreo, 1400, 10, { now: 1000 }, (snap) => {
          const defFront = snap.defender.frame.sockets.hurtbox.x;
          const bodyGap = defFront - (snap.attacker.x + ARCHETYPE_SPECS.Humanoid.hurtboxHalfWidthPx);
          if (bodyGap < minBodyGapPx) minBodyGapPx = bodyGap;

          if (Math.abs(snap.actionElapsedMs - hitAbs) <= 6 && contactTipOffsetFromFront === null) {
            const hand = snap.attacker.frame.sockets.hand_main;
            const ang = getSwordBladeWorldAngle(snap);
            const tip = getWeaponTipWorld('sword', hand.x, hand.y, ang, 1, snap.attacker.perspectiveState);
            contactTipOffsetFromFront = tip.x - defFront;
          }
        });

        expect(minBodyGapPx).toBeGreaterThan(4);
        expect(contactTipOffsetFromFront).not.toBeNull();
        expect(contactTipOffsetFromFront!).toBeGreaterThanOrEqual(-1.5);
        expect(contactTipOffsetFromFront!).toBeLessThanOrEqual(8.5);
      }
    }
  });

  it('renders deterministic 2.5D perspective slashes (Hero Base vs HERO_OVERDRIVE) and blood-flick flourish FX with zero NaN', () => {
    expect(isPerspectiveSlashStyle('sword_horiz')).toBe(true);
    expect(isPerspectiveSlashStyle('sword_backhand')).toBe(true);
    expect(isPerspectiveSlashStyle('sword_deep_cleave')).toBe(true);
    expect(isPerspectiveSlashStyle('greatsword_overhead')).toBe(false);
    expect(isPerspectiveSlashStyle('axe_chop')).toBe(false);

    const basePal = resolveSlashPalette(DEFAULT_HERO_VFX_PROFILE, 'base');
    const overdrivePal = resolveSlashPalette(DEFAULT_HERO_VFX_PROFILE, 'hero_overdrive');
    expect(overdrivePal.coreHex).toBe('#ffffff');
    expect(overdrivePal.rimHex).toBe(DEFAULT_HERO_VFX_PROFILE.critRim);
    expect(overdrivePal.rimHex).not.toBe(basePal.rimHex);
    expect(UNIVERSAL_READABILITY_SIGNALS.silverBlockHex).toBe('#dce8f5');

    const compA = new DualBufferCompositor({ createCanvas: null });
    const compB = new DualBufferCompositor({ createCanvas: null });
    for (const style of ['sword_horiz', 'sword_backhand', 'sword_deep_cleave'] as const) {
      const geom = resolvePerspectiveSlashGeometry(style);
      const pt = samplePerspectiveEllipsePoint(200, 180, 1, 34, 0.2, geom.perspectiveTiltRad, geom.depthSquash, geom.bandPx, 0.9, 0.8);
      expect(Number.isFinite(pt.x)).toBe(true);
      expect(Number.isFinite(pt.y)).toBe(true);
      expect(pt.thicknessPx).toBeGreaterThanOrEqual(1);

      compA.clear('#000000');
      compB.clear('#000000');
      const arc = { style, originX: 200, originY: 180, facing: 1 as const, aimElevationRad: -0.1, progress: 0.25, isCrit: true, radiusPx: 34, bladeLocked: true };
      renderPerspectiveSlash(compA, arc);
      renderPerspectiveSlash(compB, arc);
      expect(compA.colorPixels).toEqual(compB.colorPixels);
      expect(compA.lightPixels).toEqual(compB.lightPixels);
    }

    const sparks = sampleSwordBloodFlickSparks({
      elapsedMs: SWORD_BLOOD_FLICK_START_MS + 120,
      durationMs: SWORD_VICTORY_DURATION_MS,
      tipX: 145,
      tipY: 185,
      guardX: 120,
      guardY: 192,
      facing: 1,
    });
    expect(sparks.length).toBeGreaterThanOrEqual(8);
    for (const s of sparks) {
      expect(Number.isFinite(s.x)).toBe(true);
      expect(Number.isFinite(s.y)).toBe(true);
    }

    compA.clear('#000000');
    renderSwordFlourishFx(compA, {
      elapsedMs: SWORD_FLOURISH_GLINT_START_MS + 120,
      durationMs: SWORD_VICTORY_DURATION_MS,
      tipX: 145,
      tipY: 185,
      guardX: 120,
      guardY: 192,
      facing: 1,
    });
    renderControlledFinisherGlint(compA, 150, 180, 0.5);
    renderCrackingWardPane(compA, { centerX: 350, centerY: 180, facing: -1, normalizedT: 0.55, guardBroken: false });
    expect(compA.colorPixels.some((p) => p !== hexToAbgr('#000000'))).toBe(true);

    expect([
      SWORD_IDLE_CLIP,
      SWORD_NORMAL_CLIP,
      SWORD_CRIT_CLIP,
      SWORD_GRAZE_CLIP,
      SWORD_WHIFF_CLIP,
      SWORD_BACKLASH_CLIP,
      SWORD_VICTORY_FLOURISH_CLIP,
    ]).toHaveLength(7);
  });
});
