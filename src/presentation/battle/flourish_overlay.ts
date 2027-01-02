import type { WeaponId } from '../../core/combat/combat_types.ts';
import { type WeaponClipRegistry, applyVictoryFlourishPlayback } from '../render/clips/clip_registry.ts';
import { type DualBufferCompositor, FLOOR_Y } from '../render/compositor.ts';
import {
  renderAxeFlourishFx,
  renderGreatswordFlourishFx,
  renderSpearFlourishFx,
  renderSwordFlourishFx,
} from '../render/flourish_fx.ts';
import { renderAstralOrbFlourishFx } from '../render/astral_orb_fx.ts';
import { renderAstralOrbHeresyFx, renderEnvLightSnuffBackdropPass } from '../render/astral_orb_heresy_fx.ts';
export { renderEnvLightSnuffBackdropPass };
import { renderBowFlourishFx } from '../render/bow_fx.ts';
import { renderBowHeresyFx } from '../render/bow_heresy_fx.ts';
import { renderDaggersHeresyFx } from '../render/daggers_heresy_fx.ts';
import { renderDefenderBootCracks, renderHeroClashSurgeAura } from '../render/clash_fx.ts';
import { renderDaggersFlourishFx } from '../render/daggers_fx.ts';
import { renderGauntletFlourishFx } from '../render/gauntlet_fx.ts';
import { renderGauntletsHeresyFx } from '../render/gauntlets_heresy_fx.ts';
import { renderGreatswordCrescentWave } from '../render/greatsword_heresy_fx.ts';
import { renderSpearHeresyFx } from '../render/spear_heresy_fx.ts';
import { renderTomeHeresyFx } from '../render/tome_heresy_fx.ts';
import { renderWandHeresyFx } from '../render/wand_heresy_fx.ts';
import {
  computeActionCrackleLifeProgress,
  isHeresyActive,
  renderAttackerHeresyCrackle,
  renderHeresyArcCrackle,
  renderHeresyImpactBurst,
} from '../render/heresy_vfx.ts';
import { renderEclipseWarpStrips } from '../render/heresy_warp.ts';
import { isMeleeWeaponId } from '../render/melee_poses.ts';
import {
  getWandMuzzleWorld,
  isRangedWeaponId,
  renderWandFlourishFx,
} from '../render/ranged_renderer.ts';
import { renderTomeFlourishFx } from '../render/tome_fx.ts';
import type { SkeletonRig } from '../render/skeletons.ts';
import {
  type WeaponPerspectiveState,
  computePolearmShaftAxis,
  computeSpearHorizontalSweepAxis,
  computeTwoHandPommelAxis,
  getAxeBladeEdgeWorld,
  getSpearButtWorld,
  getWeaponTipWorld,
} from '../render/weapon_renderer.ts';
import type { BattleSceneSnapshot, FighterRenderState, GlintEffectState } from './battle_types.ts';
import { resolveFinisherGlintAnchor } from './equip_and_arcs.ts';

export interface VictoryFlourishStepResult {
  readonly elapsedMs: number;
  readonly done: boolean;
  readonly perspectiveState?: WeaponPerspectiveState | undefined;
  readonly weaponAngleRad?: number | undefined;
  readonly trailActive?: boolean | undefined;
  readonly allowFloorBurial?: boolean | undefined;
  readonly activeGlint: GlintEffectState | null;
}

export function stepVictoryFlourishOverlay(
  rig: SkeletonRig,
  weaponId: WeaponId,
  elapsedMs: number,
  durationMs: number,
  aimRad: number,
  currentAngleRad: number,
  simDt: number,
  idleIdx: number,
  registry: WeaponClipRegistry,
): VictoryFlourishStepResult {
  const nextElapsed = elapsedMs + simDt;
  let perspectiveState: WeaponPerspectiveState | undefined;
  let weaponAngleRad = currentAngleRad;
  let trailActive: boolean | undefined;
  let allowFloorBurial: boolean | undefined;
  if (registry.hasClip(weaponId, 'victory_flourish')) {
    const res = applyVictoryFlourishPlayback(rig, weaponId, nextElapsed, idleIdx, 0, registry);
    perspectiveState = res.perspectiveState;
    weaponAngleRad = res.weaponAngleRad;
    trailActive = res.trailActive;
    allowFloorBurial = res.sample?.allowFloorBurial === true;
  }
  const progress = Math.min(1, nextElapsed / Math.max(1, durationMs));
  const anchor = resolveFinisherGlintAnchor(rig, weaponId, weaponAngleRad, aimRad);
  const activeGlint = progress < 0.72 ? { x: anchor.x, y: anchor.y - 4, progress: progress / 0.72 } : null;
  return {
    elapsedMs: nextElapsed,
    done: nextElapsed >= durationMs,
    perspectiveState,
    weaponAngleRad,
    trailActive,
    allowFloorBurial,
    activeGlint,
  };
}

export function resolveFighterWeaponAngleRad(fighter: FighterRenderState): number {
  const hand = fighter.frame.sockets.hand_main;
  if (fighter.weaponId && isRangedWeaponId(fighter.weaponId)) {
    return fighter.swingAngleOffsetRad;
  }
  if (fighter.weaponId === 'greatsword') {
    return computeTwoHandPommelAxis(hand, fighter.frame.sockets.hand_off, fighter.facing).angleRad;
  }
  if (fighter.weaponId === 'spear') {
    if (fighter.frame.singleHandWeapon) return fighter.swingAngleOffsetRad;
    if (fighter.perspectiveState === 'horizontal_forehand') {
      return computeSpearHorizontalSweepAxis(hand, fighter.frame.sockets.hand_off, fighter.facing).angleRad;
    }
    return computePolearmShaftAxis(hand, fighter.frame.sockets.hand_off, fighter.facing).angleRad;
  }
  const localHand = fighter.facing === 1 ? hand.angleRad : Math.PI - hand.angleRad;
  if (fighter.weaponId === 'sword') {
    return localHand - 0.55 + fighter.aimElevationRad + fighter.swingAngleOffsetRad;
  }
  if (fighter.weaponId === 'axe') {
    return localHand - 0.92 + fighter.aimElevationRad + fighter.swingAngleOffsetRad;
  }
  return localHand + fighter.aimElevationRad + fighter.swingAngleOffsetRad;
}

export function renderAttackerFlourishFx(
  compositor: DualBufferCompositor,
  fighter: FighterRenderState,
  snapshot: BattleSceneSnapshot,
  ox: number,
  oy: number,
): boolean {
  const elapsedMs = snapshot.victoryFlourishElapsedMs;
  const durationMs = snapshot.victoryFlourishDurationMs;
  const weaponId = fighter.weaponId ?? snapshot.pinnedWorldWeapon?.weaponId ?? null;

  if (weaponId === 'gauntlets') {
    const s = fighter.frame.sockets;
    renderGauntletFlourishFx(
      compositor,
      {
        elapsedMs,
        durationMs,
        clashCenterX: (s.hand_main.x + s.hand_off.x) * 0.5,
        clashCenterY: (s.hand_main.y + s.hand_off.y) * 0.5,
        leadKnuckleX: s.hand_main.x + 2 * fighter.facing,
        leadKnuckleY: s.hand_main.y - 1,
        facing: fighter.facing,
        glintHex: '#f2c14e',
      },
      ox,
      oy,
    );
    return true;
  }

  if (weaponId === 'greatsword') {
    const s = fighter.frame.sockets;
    const pinned = snapshot.pinnedWorldWeapon;
    const bladeAnchorX = pinned ? pinned.worldX : s.hand_main.x;
    const bladeAnchorY = pinned ? pinned.worldY : s.hand_main.y - 6;
    renderGreatswordFlourishFx(
      compositor,
      {
        elapsedMs,
        durationMs,
        handsCenterX: (s.hand_main.x + s.hand_off.x) * 0.5,
        handsCenterY: (s.hand_main.y + s.hand_off.y) * 0.5,
        bladeAnchorX,
        bladeAnchorY,
        bladePinned: pinned !== null && pinned !== undefined,
        facing: fighter.facing,
        glintHex: '#f2c14e',
      },
      ox,
      oy,
    );
    return true;
  }

  if (weaponId === 'astral_orb') {
    const orb = snapshot.ranged?.astralOrb?.orb;
    const hand = fighter.frame.sockets.hand_main;
    renderAstralOrbFlourishFx(
      compositor,
      {
        elapsedMs,
        durationMs,
        centerX: orb ? orb.x : hand.x + 2.5 * fighter.facing,
        centerY: orb ? orb.y : hand.y - 6.5,
        facing: fighter.facing,
      },
      ox,
      oy,
    );
    return true;
  }

  if (weaponId === 'throwing_daggers') {
    const s = fighter.frame.sockets;
    renderDaggersFlourishFx(
      compositor,
      {
        elapsedMs,
        durationMs,
        tossOriginX: s.hand_main.x,
        tossOriginY: s.hand_main.y - 2,
        crossCenterX: (s.hand_main.x + s.hand_off.x) * 0.5,
        crossCenterY: (s.hand_main.y + s.hand_off.y) * 0.5,
        facing: fighter.facing,
      },
      ox,
      oy,
    );
    return true;
  }

  if (weaponId === 'bow') {
    const bw = snapshot.ranged?.bow?.weapon;
    const handOff = fighter.frame.sockets.hand_off;
    const midX = bw ? (bw.upperTipX + bw.lowerTipX) * 0.5 : handOff.x - 3 * fighter.facing;
    const midY = bw ? (bw.upperTipY + bw.lowerTipY) * 0.5 : handOff.y;
    renderBowFlourishFx(
      compositor,
      {
        elapsedMs,
        durationMs,
        stringMidX: midX,
        stringMidY: midY,
        aimAngleRad: bw ? bw.aimAngleRad : 0,
        facing: fighter.facing,
      },
      ox,
      oy,
    );
    return true;
  }

  if (weaponId === 'tome') {
    const grimoire = snapshot.ranged?.tome?.grimoire;
    const handOff = fighter.frame.sockets.hand_off;
    renderTomeFlourishFx(
      compositor,
      {
        elapsedMs,
        durationMs,
        bookX: grimoire ? grimoire.x : handOff.x + 4.8 * fighter.facing,
        bookY: grimoire ? grimoire.y : handOff.y - 3.0,
        facing: fighter.facing,
      },
      ox,
      oy,
    );
    return true;
  }

  if (weaponId === 'wand') {
    const hand = fighter.frame.sockets.hand_main;
    const angleRad = resolveFighterWeaponAngleRad(fighter);
    const muzzle = getWandMuzzleWorld(hand.x, hand.y, angleRad, fighter.facing);
    renderWandFlourishFx(
      compositor,
      {
        elapsedMs,
        durationMs,
        muzzleX: muzzle.x,
        muzzleY: muzzle.y,
        facing: fighter.facing,
      },
      ox,
      oy,
    );
    return true;
  }

  if (weaponId === 'spear') {
    const hand = fighter.frame.sockets.hand_main;
    const gripShift = fighter.frame.weaponGripShiftPx ?? 0;
    const axis = computePolearmShaftAxis(hand, fighter.frame.sockets.hand_off, fighter.facing);
    const tip = getWeaponTipWorld('spear', hand.x, hand.y, axis.angleRad, fighter.facing, fighter.perspectiveState, gripShift);
    const butt = getSpearButtWorld(hand.x, hand.y, axis.angleRad, fighter.facing, fighter.perspectiveState, gripShift);
    renderSpearFlourishFx(
      compositor,
      {
        elapsedMs,
        durationMs,
        buttX: butt.x,
        floorY: FLOOR_Y,
        tipX: tip.x,
        tipY: tip.y,
        spinCenterX: hand.x,
        spinCenterY: hand.y,
        shaftAngleRad: axis.angleRad,
        facing: fighter.facing,
        glintHex: '#f2c14e',
      },
      ox,
      oy,
    );
    return true;
  }

  if (weaponId !== 'sword' && weaponId !== 'axe') return false;
  const pinnedSword = weaponId === 'sword' ? snapshot.pinnedWorldWeapon : null;
  const hand = fighter.frame.sockets.hand_main;
  const bladeAngle = pinnedSword ? pinnedSword.angleRad : resolveFighterWeaponAngleRad(fighter);
  const originX = pinnedSword ? pinnedSword.worldX : hand.x;
  const originY = pinnedSword ? pinnedSword.worldY : hand.y;
  if (weaponId === 'axe') {
    const blade = getAxeBladeEdgeWorld(originX, originY, bladeAngle, fighter.facing, fighter.perspectiveState);
    renderAxeFlourishFx(
      compositor,
      {
        elapsedMs,
        durationMs,
        tipX: blade.tipX,
        tipY: blade.tipY,
        guardX: originX + Math.cos(bladeAngle) * 2 * fighter.facing,
        guardY: originY + Math.sin(bladeAngle) * 2,
        edgeX: blade.edgeX,
        edgeY: blade.edgeY,
        facing: fighter.facing,
        glintHex: '#f2c14e',
      },
      ox,
      oy,
    );
    return true;
  }
  const rawTip = getWeaponTipWorld(weaponId, originX, originY, bladeAngle, fighter.facing, fighter.perspectiveState);
  renderSwordFlourishFx(
    compositor,
    {
      elapsedMs,
      durationMs,
      tipX: rawTip.x,
      tipY: pinnedSword ? Math.min(FLOOR_Y, rawTip.y) : rawTip.y,
      guardX: originX + Math.cos(bladeAngle) * 2 * fighter.facing,
      guardY: originY + Math.sin(bladeAngle) * 2,
      facing: fighter.facing,
      glintHex: '#f2c14e',
    },
    ox,
    oy,
  );
  return true;
}

export function renderBattleHeresyOverlay(
  compositor: DualBufferCompositor,
  snapshot: BattleSceneSnapshot,
  ox: number,
  oy: number,
): void {
  const cue = snapshot.activeDefenderCue;
  if (cue?.active && cue.kind === 'x_guard_clash') {
    if ((cue.heroSurgeIntensity ?? 0) > 0.04) {
      renderHeroClashSurgeAura(compositor, {
        rootX: snapshot.attacker.x,
        floorY: snapshot.attacker.frame.floorY,
        facing: snapshot.attacker.facing,
        intensity: cue.heroSurgeIntensity ?? 0,
        progress: cue.normalizedT,
        heresyTier: snapshot.surrenderRunning ? 'none' : snapshot.heresyTier,
        offsetX: ox,
        offsetY: oy,
      });
    }
    if ((cue.defenderCrackIntensity ?? 0) > 0.04) {
      renderDefenderBootCracks(compositor, {
        rootX: snapshot.defender.x,
        floorY: snapshot.defender.frame.floorY,
        facing: snapshot.defender.facing,
        intensity: cue.defenderCrackIntensity ?? 0,
        progress: cue.normalizedT,
        heresyTier: snapshot.surrenderRunning ? 'none' : snapshot.heresyTier,
        offsetX: ox,
        offsetY: oy,
      });
    }
  }
  if (snapshot.spearHeresy?.active) {
    renderSpearHeresyFx(compositor, snapshot.spearHeresy, ox, oy);
  }
  if (snapshot.eclipseWarp?.active) {
    renderEclipseWarpStrips(compositor, snapshot.eclipseWarp, ox, oy);
  }
  if (snapshot.greatswordCrescent?.active) {
    renderGreatswordCrescentWave(compositor, snapshot.greatswordCrescent, ox, oy);
  }
  if (snapshot.gauntletsHeresy?.active) {
    renderGauntletsHeresyFx(compositor, snapshot.gauntletsHeresy, ox, oy);
  }
  if (snapshot.wandHeresy?.active) {
    renderWandHeresyFx(compositor, snapshot.wandHeresy, ox, oy);
  }
  if (snapshot.tomeHeresy?.active) {
    renderTomeHeresyFx(compositor, snapshot.tomeHeresy, ox, oy);
  }
  if (snapshot.bowHeresy?.active) {
    renderBowHeresyFx(compositor, snapshot.bowHeresy, ox, oy);
  }
  if (snapshot.daggersHeresy?.active) {
    renderDaggersHeresyFx(compositor, snapshot.daggersHeresy, ox, oy);
  }
  if (snapshot.astralOrbHeresy?.active) {
    renderAstralOrbHeresyFx(compositor, snapshot.astralOrbHeresy, ox, oy);
  }
  const bursts = snapshot.heresyBursts;
  if (bursts) {
    for (let i = 0; i < bursts.length; i += 1) {
      const b = bursts[i];
      if (b) renderHeresyImpactBurst(compositor, b, ox, oy);
    }
  }
  const tier = snapshot.heresyTier;
  if (!isHeresyActive(tier) || snapshot.surrenderRunning) return;
  const simMs = snapshot.simTimeMs ?? snapshot.actionElapsedMs;

  if (snapshot.activeDefenderCue?.active && snapshot.activeDefenderCue.emitsRawSparks) {
    renderHeresyArcCrackle(compositor, {
      mode: 'radial',
      originX: snapshot.activeDefenderCue.contactX,
      originY: snapshot.activeDefenderCue.contactY,
      radiusPx: snapshot.activeDefenderCue.guardBroken ? 18 : 13,
      tier,
      seed: 0xc1a5,
      simTimeMs: simMs,
      lifeProgress: snapshot.activeDefenderCue.normalizedT,
      forkCount: tier === 'arch_heresy' ? 3 : 2,
      offsetX: ox,
      offsetY: oy,
    });
  }

  const atkVisible = !snapshot.eclipseWarp?.active && (snapshot.attacker.renderAlpha ?? 1) >= 0.85;
  if (
    atkVisible &&
    snapshot.actionRunning &&
    snapshot.attacker.weaponId !== null &&
    snapshot.activeVerdict !== 'Whiff' &&
    snapshot.activeVerdict !== 'Backlash'
  ) {
    const hand = snapshot.attacker.frame.sockets.hand_main;
    const wId = snapshot.attacker.weaponId;
    let tipX: number | undefined;
    let tipY: number | undefined;
    if (wId && isRangedWeaponId(wId) && snapshot.ranged) {
      tipX = snapshot.ranged.muzzleX;
      tipY = snapshot.ranged.muzzleY;
    } else if (wId && isMeleeWeaponId(wId) && wId !== 'gauntlets') {
      const ang = resolveFighterWeaponAngleRad(snapshot.attacker);
      const tip = getWeaponTipWorld(
        wId,
        hand.x,
        hand.y,
        ang,
        snapshot.attacker.facing,
        snapshot.attacker.perspectiveState,
        snapshot.attacker.frame.weaponGripShiftPx ?? 0,
      );
      tipX = tip.x;
      tipY = tip.y;
    }
    const lifeU = computeActionCrackleLifeProgress(
      snapshot.actionElapsedMs,
      snapshot.actionDurationMs,
      snapshot.activeScript?.windupMs ?? 0,
      snapshot.activeScript?.activeMs ?? 0,
    );
    renderAttackerHeresyCrackle(
      compositor,
      tier,
      hand.x,
      hand.y,
      snapshot.attacker.facing,
      simMs,
      ox,
      oy,
      tipX,
      tipY,
      lifeU,
    );
  }
}
