import type { BiomeDefinition } from '../../data/biomes.ts';
import {
  type DualBufferCompositor,
  FLOOR_Y,
  INK_CONTOUR_HEX,
  hexToAbgr,
  snapPx,
} from '../render/compositor.ts';
import {
  renderAxeFlourishFx,
  renderControlledFinisherGlint,
  renderCrackingWardPane,
  renderFloorBurialEntrySlit,
  renderGreatswordFlourishFx,
  renderSpearFlourishFx,
  renderSwordFlourishFx,
} from '../render/flourish_fx.ts';
import {
  isPerspectiveSlashStyle,
  renderPerspectiveSlash,
} from '../render/perspective_slash.ts';
import {
  type CombatFxParticle,
  type RenderPools,
  computeFloaterTailAlpha,
  computeParticleTailAlpha,
} from '../render/pools.ts';
import {
  renderGauntletKnuckleWrap,
  renderSkeletonBackCape,
  renderSkeletonContactShadow,
  renderSkeletonFrontArm,
  renderSkeletonGizmos,
  renderSolvedSkeleton,
} from '../render/skeletons.ts';
import {
  computePolearmShaftAxis,
  computeTwoHandPommelAxis,
  getSpearButtWorld,
  getWeaponTipWorld,
  renderDroppedMeleeWeapon,
  renderEquipGlint,
  renderMeleeSlashArc,
  renderMeleeWeapon,
  renderPinnedWorldWeapon,
} from '../render/weapon_renderer.ts';
import type {
  BattleDrawLayer,
  BattleSceneSnapshot,
  FighterRenderState,
} from './battle_types.ts';
import {
  type BattleCameraSnapshot,
  CAMERA_PARALLAX_FAR,
  CAMERA_PARALLAX_MID,
  CAMERA_PARALLAX_NEAR,
  CAMERA_PARALLAX_WORLD,
  CORRIDOR_OVERDRAW_MIN_X,
  CORRIDOR_OVERDRAW_PAD_PX,
  getCameraLayerOffsetX,
  getCameraLayerOffsetY,
} from './camera.ts';

export interface BattleRendererOptions {
  readonly biome: BiomeDefinition;
  readonly pools: RenderPools;
  readonly showGizmos?: boolean | undefined;
  readonly drawBackdrop?:
    | ((
        compositor: DualBufferCompositor,
        biome: BiomeDefinition,
        showGizmos: boolean,
        camera: BattleCameraSnapshot,
      ) => void)
    | undefined;
  readonly onLayerDrawn?: ((layer: BattleDrawLayer) => void) | undefined;
}

function alignTileStart(minX: number, anchorX: number, stride: number): number {
  return anchorX + Math.floor((minX - anchorX) / stride) * stride;
}

// Phase-locked corridor tiling across [-64 .. compositor.width + 64] per layer prevents resize jumps and scroll seams
export function drawParallaxArenaBackdrop(
  compositor: DualBufferCompositor,
  biome: BiomeDefinition,
  showGizmos: boolean,
  camera: BattleCameraSnapshot,
): void {
  const pal = biome.palette;
  const bufW = compositor.width;
  const bufH = compositor.height;
  const originX = compositor.viewOriginOffsetX;
  const offFar = getCameraLayerOffsetX(camera, CAMERA_PARALLAX_FAR, originX);
  const offMid = getCameraLayerOffsetX(camera, CAMERA_PARALLAX_MID, originX);
  const offNear = getCameraLayerOffsetX(camera, CAMERA_PARALLAX_NEAR, originX);
  const offWorld = getCameraLayerOffsetX(camera, CAMERA_PARALLAX_WORLD, originX);
  const offY = getCameraLayerOffsetY(camera);
  const pad = CORRIDOR_OVERDRAW_PAD_PX;

  compositor.clear(pal.skyTop);
  compositor.fillRect(0, 38 + offY, bufW, 66, hexToAbgr(pal.skyBottom));
  compositor.fillRect(0, 104 + offY, bufW, FLOOR_Y - 104, hexToAbgr(pal.farWall));

  const farRibAbgr = hexToAbgr(pal.fogTint);
  const farStart = alignTileStart(-offFar - pad, CORRIDOR_OVERDRAW_MIN_X, 80);
  const farMaxX = bufW - offFar + pad;
  for (let fx = farStart; fx <= farMaxX; fx += 80) {
    const sx = fx + offFar;
    compositor.fillRect(sx, 26 + offY, 6, FLOOR_Y - 26, farRibAbgr);
    compositor.fillRect(sx + 26, 48 + offY, 16, 36, hexToAbgr(pal.skyTop));
  }

  const archAbgr = hexToAbgr(pal.midArch);
  const fogAbgr = hexToAbgr(pal.fogTint);
  const midStart = alignTileStart(-offMid - pad, CORRIDOR_OVERDRAW_MIN_X, 96);
  const midMaxX = bufW - offMid + pad;
  for (let ax = midStart; ax <= midMaxX; ax += 96) {
    const sx = ax + offMid;
    compositor.fillRect(sx, 56 + offY, 14, FLOOR_Y - 56, archAbgr);
    compositor.fillRect(sx + 14, 64 + offY, 82, 8, archAbgr);
    compositor.fillRect(sx + 20, 72 + offY, 70, 6, fogAbgr);
  }

  const bracketAbgr = hexToAbgr('#282436');
  const flameAbgr = hexToAbgr(pal.torchGlow);
  const nearStart = alignTileStart(-offNear - pad, CORRIDOR_OVERDRAW_MIN_X + 16, 144);
  const nearMaxX = bufW - offNear + pad;
  for (let tx = nearStart; tx <= nearMaxX; tx += 144) {
    const sx = tx + offNear;
    const ty = 114 + offY;
    compositor.fillRect(sx - 1, ty, 3, 9, bracketAbgr);
    compositor.fillRect(sx - 2, ty - 3, 5, 3, flameAbgr);
    compositor.putPixel(sx, ty - 4, hexToAbgr('#ffd666'));
    compositor.drawQuantizedGlow(sx, ty - 2, 26, pal.torchGlow, 0.52, 3);
  }

  const inkAbgr = hexToAbgr(INK_CONTOUR_HEX);
  const floorTopY = FLOOR_Y + offY;
  compositor.fillRect(0, floorTopY, bufW, bufH - floorTopY + 16, hexToAbgr(pal.floorBase));
  compositor.fillRect(0, floorTopY, bufW, 2, hexToAbgr(pal.floorAccent));
  compositor.fillRect(0, floorTopY + 2, bufW, 1, inkAbgr);

  const floorStart = alignTileStart(-offWorld - pad, CORRIDOR_OVERDRAW_MIN_X, 32);
  const floorMaxX = bufW - offWorld + pad;
  for (let sx = floorStart; sx <= floorMaxX; sx += 32) {
    const wx = sx + offWorld;
    compositor.fillRect(wx, floorTopY + 3, 1, 14, inkAbgr);
    compositor.fillRect(wx + 16, floorTopY + 18, 1, bufH - (floorTopY + 18) + 16, inkAbgr);
  }
  compositor.fillRect(0, floorTopY + 17, bufW, 1, inkAbgr);

  if (showGizmos) {
    const guideAbgr = hexToAbgr('#5cd68d');
    for (let gx = 0; gx < bufW; gx += 6) compositor.putPixel(gx, floorTopY, guideAbgr);
  }
}

function drawCombatFxParticle(
  compositor: DualBufferCompositor,
  fx: CombatFxParticle,
  ox: number,
  oy: number,
): void {
  const progress = fx.maxLifeMs > 0 ? fx.ageMs / fx.maxLifeMs : 1;
  const tailAlpha = computeParticleTailAlpha(fx.ageMs, fx.maxLifeMs);
  if (tailAlpha <= 0.004) return;
  const abgr = hexToAbgr(fx.colorHex);
  const sx = snapPx(fx.x + ox);
  const sy = snapPx(fx.y + oy);

  if (fx.shape === 'spark_line') {
    compositor.drawLineAlpha(fx.prevX + ox, fx.prevY + oy, fx.x + ox, fx.y + oy, abgr, tailAlpha);
  } else if (fx.shape === 'ring') {
    const radius = Math.max(2, snapPx(fx.sizePx * (0.55 + progress * 1.15)));
    const steps = Math.max(20, radius * 5);
    for (let i = 0; i < steps; i += 1) {
      const a = (i / steps) * Math.PI * 2;
      compositor.blendPixel(sx + Math.cos(a) * radius, sy + Math.sin(a) * radius, abgr, tailAlpha);
    }
  } else if (fx.shape === 'shard') {
    compositor.fillRectAlpha(sx - (fx.sizePx >> 1), sy - (fx.sizePx >> 1), fx.sizePx, fx.sizePx, abgr, tailAlpha);
    compositor.blendPixel(sx, sy - 1, hexToAbgr(INK_CONTOUR_HEX), tailAlpha);
  } else if (fx.sizePx <= 1) {
    compositor.blendPixel(sx, sy, abgr, tailAlpha);
  } else {
    compositor.fillRectAlpha(sx - (fx.sizePx >> 1), sy - (fx.sizePx >> 1), fx.sizePx, fx.sizePx, abgr, tailAlpha);
  }
}

function resolveFighterWeaponAngleRad(fighter: FighterRenderState): number {
  const hand = fighter.frame.sockets.hand_main;
  if (fighter.weaponId === 'axe' || fighter.weaponId === 'greatsword') {
    return computeTwoHandPommelAxis(hand, fighter.frame.sockets.hand_off, fighter.facing).angleRad;
  }
  if (fighter.weaponId === 'spear') {
    return computePolearmShaftAxis(hand, fighter.frame.sockets.hand_off, fighter.facing).angleRad;
  }
  const localHand = fighter.facing === 1 ? hand.angleRad : Math.PI - hand.angleRad;
  if (fighter.weaponId === 'sword') {
    return localHand - 0.55 + fighter.aimElevationRad + fighter.swingAngleOffsetRad;
  }
  return localHand + fighter.aimElevationRad + fighter.swingAngleOffsetRad;
}

function drawFighterBody(
  compositor: DualBufferCompositor,
  fighter: FighterRenderState,
  biomeRimHex: string,
  ox: number,
  oy: number,
  drawMainWeaponInline: boolean,
  skipFrontArm = false,
): void {
  const flashHex = fighter.hitFlashHex;
  const hasHiltedInline = drawMainWeaponInline && fighter.weaponId !== null && fighter.weaponId !== 'gauntlets';
  renderSolvedSkeleton(compositor, fighter.frame, {
    biomeRimHex,
    offsetX: ox,
    offsetY: oy,
    hitFlashHex: flashHex,
    skipContactShadow: true,
    skipBackCape: true,
    skipFrontArm,
    showKnuckleWrap: hasHiltedInline,
    knuckleWrapAngleRad: hasHiltedInline ? resolveFighterWeaponAngleRad(fighter) : undefined,
    emitCharacterGlow: false,
    callbacks: {
      onDrawBackWeapon: (comp, sockets) => {
        if (fighter.weaponId === 'gauntlets') {
          renderMeleeWeapon(comp, {
            weaponId: 'gauntlets',
            sockets,
            frame: fighter.frame,
            facing: fighter.facing,
            biomeRimHex,
            slot: 'equipped',
            perspectiveState: 'fitted_gauntlet',
            activeGauntletHand: 'off',
            aimElevationRad: fighter.aimElevationRad,
            swingAngleOffsetRad: fighter.swingAngleOffsetRad,
            offsetX: ox,
            offsetY: oy,
            hitFlashHex: flashHex,
          });
        }
      },
      onDrawMainWeapon: drawMainWeaponInline
        ? (comp, sockets) => {
            if (!fighter.weaponId) return;
            renderMeleeWeapon(comp, {
              weaponId: fighter.weaponId,
              sockets,
              frame: fighter.frame,
              facing: fighter.facing,
              biomeRimHex,
              slot: 'equipped',
              perspectiveState: fighter.perspectiveState,
              activeGauntletHand: fighter.weaponId === 'gauntlets' ? 'main' : 'both',
              aimElevationRad: fighter.aimElevationRad,
              swingAngleOffsetRad: fighter.swingAngleOffsetRad,
              offsetX: ox,
              offsetY: oy,
              hitFlashHex: flashHex,
              allowFloorBurial: fighter.collapseProgress >= 0.45,
              burialFloorY: FLOOR_Y,
            });
          }
        : undefined,
    },
  });
}

function drawDodgeGhosts(
  compositor: DualBufferCompositor,
  fighter: FighterRenderState,
  biomeRimHex: string,
  ox: number,
  oy: number,
): void {
  for (let i = 0; i < fighter.dodgeGhosts.length; i += 1) {
    const ghost = fighter.dodgeGhosts[i];
    if (!ghost) continue;
    const fade = Math.max(0, 1 - ghost.ageMs / Math.max(1, ghost.maxLifeMs));
    const alpha = fade * 0.64;
    if (alpha <= 0.04) continue;
    renderSolvedSkeleton(compositor, ghost.frame, {
      biomeRimHex,
      offsetX: ox,
      offsetY: oy,
      ghostTintHex: ghost.tintHex,
      ghostAlpha: alpha,
      skipContactShadow: true,
      emitCharacterGlow: false,
    });
  }
}

function emitFighterAdditiveGlow(
  compositor: DualBufferCompositor,
  fighter: FighterRenderState,
  ox: number,
  oy: number,
): void {
  const pal = fighter.frame.archetype.palette;
  if (!pal.coreGlowHex || fighter.isFallen) return;
  const sockets = fighter.frame.sockets;
  const id = fighter.frame.archetype.id;
  if (id === 'FloatingCaster') {
    compositor.drawQuantizedGlow(sockets.muzzle.x + ox, sockets.muzzle.y + oy, 9, pal.coreGlowHex, 0.52, 2);
  } else if (id === 'ClockworkConstruct') {
    compositor.drawQuantizedGlow(sockets.torso.x + fighter.facing * 2 + ox, sockets.torso.y + oy, 12, pal.coreGlowHex, 0.58, 3);
  } else if (id === 'ColossalPinnacle') {
    compositor.drawQuantizedGlow(sockets.torso.x + fighter.facing * 2 + ox, sockets.torso.y - 2 + oy, 15, pal.coreGlowHex, 0.55, 3);
    compositor.drawQuantizedGlow(sockets.head.x + ox, sockets.head.y - 3 + oy, 13, pal.eyeGlowHex, 0.38, 2);
  }
}

function renderAttackerFlourishFx(
  compositor: DualBufferCompositor,
  fighter: FighterRenderState,
  snapshot: BattleSceneSnapshot,
  ox: number,
  oy: number,
): void {
  const elapsedMs = snapshot.victoryFlourishElapsedMs;
  const durationMs = snapshot.victoryFlourishDurationMs;
  const weaponId = fighter.weaponId ?? snapshot.pinnedWorldWeapon?.weaponId ?? null;
  if (weaponId === 'greatsword') {
    const s = fighter.frame.sockets;
    const pinned = snapshot.pinnedWorldWeapon;
    const bladeAnchorX = pinned ? pinned.worldX : s.hand_main.x;
    const bladeAnchorY = pinned ? pinned.worldY + 12 : s.hand_main.y - 6;
    renderGreatswordFlourishFx(
      compositor,
      {
        elapsedMs,
        durationMs,
        handsCenterX: (s.hand_main.x + s.hand_off.x) * 0.5,
        handsCenterY: (s.hand_main.y + s.hand_off.y) * 0.5,
        bladeAnchorX,
        bladeAnchorY,
        facing: fighter.facing,
        glintHex: '#f2c14e',
      },
      ox,
      oy,
    );
    return;
  }
  if (weaponId === 'spear') {
    const hand = fighter.frame.sockets.hand_main;
    const axis = computePolearmShaftAxis(hand, fighter.frame.sockets.hand_off, fighter.facing);
    const tip = getWeaponTipWorld('spear', hand.x, hand.y, axis.angleRad, fighter.facing, fighter.perspectiveState);
    const butt = getSpearButtWorld(hand.x, hand.y, axis.angleRad, fighter.facing, fighter.perspectiveState);
    renderSpearFlourishFx(compositor, { elapsedMs, durationMs, buttX: butt.x, floorY: FLOOR_Y, tipX: tip.x, tipY: tip.y, facing: fighter.facing, glintHex: '#f2c14e' }, ox, oy);
    return;
  }
  if (weaponId !== 'sword' && weaponId !== 'axe') return;
  const hand = fighter.frame.sockets.hand_main;
  const bladeAngle = resolveFighterWeaponAngleRad(fighter);
  const tip = getWeaponTipWorld(weaponId, hand.x, hand.y, bladeAngle, fighter.facing, fighter.perspectiveState);
  const fxInput = {
    elapsedMs,
    durationMs,
    tipX: tip.x,
    tipY: tip.y,
    guardX: hand.x + Math.cos(bladeAngle) * 2 * fighter.facing,
    guardY: hand.y + Math.sin(bladeAngle) * 2,
    facing: fighter.facing,
    glintHex: '#f2c14e',
  };
  if (weaponId === 'axe') renderAxeFlourishFx(compositor, fxInput, ox, oy);
  else renderSwordFlourishFx(compositor, fxInput, ox, oy);
}

export function renderBattleScene(
  compositor: DualBufferCompositor,
  snapshot: BattleSceneSnapshot,
  options: BattleRendererOptions,
): void {
  const { biome, pools, onLayerDrawn } = options;
  const showGizmos = options.showGizmos === true;
  const rimHex = biome.palette.rimLight;
  const camera = snapshot.camera;
  const originX = compositor.viewOriginOffsetX;
  const worldX = getCameraLayerOffsetX(camera, CAMERA_PARALLAX_WORLD, originX);
  const nearX = getCameraLayerOffsetX(camera, CAMERA_PARALLAX_NEAR, originX);
  const worldY = getCameraLayerOffsetY(camera);
  const { attacker, defender } = snapshot;

  if (options.drawBackdrop) {
    options.drawBackdrop(compositor, biome, showGizmos, camera);
  } else {
    drawParallaxArenaBackdrop(compositor, biome, showGizmos, camera);
  }
  onLayerDrawn?.('biomeBG');

  renderSkeletonContactShadow(compositor, defender.frame, { offsetX: worldX, offsetY: worldY, velocityX: defender.velocityX });
  renderSkeletonContactShadow(compositor, attacker.frame, { offsetX: worldX, offsetY: worldY, velocityX: attacker.velocityX });
  onLayerDrawn?.('contactShadows');

  if (defender.isFallen) {
    renderSkeletonBackCape(compositor, defender.frame, { biomeRimHex: rimHex, offsetX: worldX, offsetY: worldY, hitFlashHex: defender.hitFlashHex });
    drawFighterBody(compositor, defender, rimHex, worldX, worldY, false);
  }
  if (defender.droppedWeapon) {
    const dw = defender.droppedWeapon;
    renderDroppedMeleeWeapon(compositor, dw.weaponId, dw.x, dw.y, dw.angleRad, dw.facing, rimHex, worldX, worldY);
  }
  onLayerDrawn?.('fallenBodies');

  if (attacker.holsterWeaponId) {
    renderMeleeWeapon(compositor, {
      weaponId: attacker.holsterWeaponId,
      sockets: attacker.frame.sockets,
      frame: attacker.frame,
      facing: attacker.facing,
      biomeRimHex: rimHex,
      slot: 'back_holster',
      perspectiveState: 'holstered',
      offsetX: worldX,
      offsetY: worldY,
      hitFlashHex: attacker.hitFlashHex,
      opacity: attacker.holsterOpacity,
      glowMixHex: attacker.holsterGlowHex,
      glowMixAmount: attacker.holsterGlowMix,
      holsterSwayPx: attacker.holsterSwayPx,
    });
    if ((attacker.holsterGlowMix ?? 0) > 0.08 && attacker.holsterGlowHex) {
      const bh = attacker.frame.sockets.back_holster;
      compositor.drawQuantizedGlow(bh.x + worldX, bh.y + worldY, 10, attacker.holsterGlowHex, (attacker.holsterGlowMix ?? 0) * 0.65, 2);
    }
  }
  onLayerDrawn?.('backHolster');

  if (!defender.isFallen) {
    renderSkeletonBackCape(compositor, defender.frame, { biomeRimHex: rimHex, offsetX: worldX, offsetY: worldY, hitFlashHex: defender.hitFlashHex });
  }
  renderSkeletonBackCape(compositor, attacker.frame, { biomeRimHex: rimHex, offsetX: worldX, offsetY: worldY, hitFlashHex: attacker.hitFlashHex });
  onLayerDrawn?.('backCape');

  drawDodgeGhosts(compositor, defender, rimHex, worldX, worldY);
  if (!defender.isFallen) {
    drawFighterBody(compositor, defender, rimHex, worldX, worldY, true);
  }
  onLayerDrawn?.('defenderBody');

  pools.combatFxPool.forEachActive((fx) => {
    if (fx.layer === 'back') drawCombatFxParticle(compositor, fx, worldX, worldY);
  });
  onLayerDrawn?.('groundDust');

  const deferAttackerFrontArm = attacker.weaponId !== null && attacker.weaponId !== 'gauntlets';
  drawFighterBody(compositor, attacker, rimHex, worldX, worldY, false, deferAttackerFrontArm);
  onLayerDrawn?.('attackerBody');

  const burial = snapshot.floorBurial ?? null;
  if (burial && burial.active && burial.buriedDepthPx > 0.2) {
    renderFloorBurialEntrySlit(compositor, burial.entryX, burial.floorY, burial.slitHalfWidthPx, worldX, worldY);
  }
  const pinned = snapshot.pinnedWorldWeapon ?? null;
  if (pinned) {
    renderPinnedWorldWeapon(compositor, {
      weaponId: pinned.weaponId,
      worldX: pinned.worldX,
      worldY: pinned.worldY,
      angleRad: pinned.angleRad,
      facing: pinned.facing,
      biomeRimHex: rimHex,
      allowFloorBurial: pinned.allowFloorBurial,
      floorY: pinned.floorY,
      pryTremorPx: pinned.pryTremorPx,
      offsetX: worldX,
      offsetY: worldY,
      hitFlashHex: attacker.hitFlashHex,
    });
  }
  if (attacker.weaponId) {
    const tremorX = burial && burial.active ? burial.pryTremorPx : 0;
    renderMeleeWeapon(compositor, {
      weaponId: attacker.weaponId,
      sockets: attacker.frame.sockets,
      frame: attacker.frame,
      facing: attacker.facing,
      biomeRimHex: rimHex,
      slot: 'equipped',
      perspectiveState: attacker.perspectiveState,
      activeGauntletHand: attacker.weaponId === 'gauntlets' ? 'main' : 'both',
      customOriginX: attacker.customWeaponOrigin?.x,
      customOriginY: attacker.customWeaponOrigin?.y,
      aimElevationRad: attacker.aimElevationRad,
      swingAngleOffsetRad: attacker.swingAngleOffsetRad,
      offsetX: worldX + tremorX,
      offsetY: worldY,
      hitFlashHex: attacker.hitFlashHex,
      opacity: attacker.weaponOpacity,
      glowMixHex: attacker.weaponGlowHex,
      glowMixAmount: attacker.weaponGlowMix,
      allowFloorBurial: burial?.allowFloorBurial === true,
      burialFloorY: burial?.floorY,
    });
    if (deferAttackerFrontArm) {
      const frontOpts = {
        biomeRimHex: rimHex,
        offsetX: worldX,
        offsetY: worldY,
        hitFlashHex: attacker.hitFlashHex,
      };
      renderSkeletonFrontArm(compositor, attacker.frame, frontOpts);
      if ((attacker.weaponOpacity ?? 1) > 0.2) {
        renderGauntletKnuckleWrap(compositor, attacker.frame, resolveFighterWeaponAngleRad(attacker), frontOpts);
      }
    }
    if ((attacker.weaponGlowMix ?? 0) > 0.08 && attacker.weaponGlowHex) {
      const hm = attacker.frame.sockets.hand_main;
      compositor.drawQuantizedGlow(hm.x + worldX, hm.y + worldY, 13, attacker.weaponGlowHex, (attacker.weaponGlowMix ?? 0) * 0.72, 3);
    }
  }
  const flourishWeapon = attacker.weaponId ?? pinned?.weaponId ?? null;
  if (snapshot.victoryFlourishRunning && (flourishWeapon === 'sword' || flourishWeapon === 'axe' || flourishWeapon === 'greatsword' || flourishWeapon === 'spear')) {
    renderAttackerFlourishFx(compositor, attacker, snapshot, worldX, worldY);
  } else if (snapshot.activeGlint) {
    renderControlledFinisherGlint(
      compositor,
      snapshot.activeGlint.x,
      snapshot.activeGlint.y,
      snapshot.activeGlint.progress,
      worldX,
      worldY,
      '#f2c14e',
    );
  }
  if (snapshot.equipGlint) {
    renderEquipGlint(
      compositor,
      snapshot.equipGlint.x,
      snapshot.equipGlint.y,
      snapshot.equipGlint.progress,
      snapshot.equipGlint.isGauntletBurst,
      worldX,
      worldY,
      snapshot.equipGlint.isCrimsonLightning === true,
    );
  }
  onLayerDrawn?.('mainWeapon');

  for (let i = 0; i < snapshot.slashArcs.length; i += 1) {
    const arc = snapshot.slashArcs[i];
    if (!arc) continue;
    if (isPerspectiveSlashStyle(arc.style)) {
      renderPerspectiveSlash(compositor, arc, worldX, worldY);
    } else {
      renderMeleeSlashArc(compositor, arc, worldX, worldY);
    }
  }
  onLayerDrawn?.('slashArcs');

  if (snapshot.activeDefenderCue?.emitsCrackingWardPane) {
    const isOverhead = snapshot.activeDefenderCue.kind === 'x_guard_clash' || snapshot.activeDefenderCue.contactY < defender.frame.sockets.head.y;
    const defAnchor = isOverhead ? defender.frame.sockets.head : defender.frame.sockets.torso;
    renderCrackingWardPane(compositor, {
      centerX: defAnchor.x,
      centerY: isOverhead ? defAnchor.y - 6 : defAnchor.y - 2,
      facing: defender.facing,
      normalizedT: snapshot.activeDefenderCue.normalizedT,
      guardBroken: snapshot.activeDefenderCue.guardBroken,
      isOverhead,
      offsetX: worldX,
      offsetY: worldY,
    });
  }
  pools.combatFxPool.forEachActive((fx) => {
    if (fx.layer === 'front') drawCombatFxParticle(compositor, fx, worldX, worldY);
  });
  onLayerDrawn?.('impacts');

  emitFighterAdditiveGlow(compositor, defender, worldX, worldY);
  emitFighterAdditiveGlow(compositor, attacker, worldX, worldY);
  pools.combatFxPool.forEachActive((fx) => {
    if (fx.lightColorHex && fx.lightRadiusPx > 0 && fx.lightIntensity > 0) {
      const tailAlpha = computeParticleTailAlpha(fx.ageMs, fx.maxLifeMs);
      if (tailAlpha > 0.004) {
        compositor.drawQuantizedGlow(fx.x + worldX, fx.y + worldY, fx.lightRadiusPx, fx.lightColorHex, fx.lightIntensity * tailAlpha, fx.glowBands);
      }
    }
  });
  onLayerDrawn?.('additiveLightBuf');

  pools.ambientPool.forEachActive((mote) => {
    const tailAlpha = computeParticleTailAlpha(mote.ageMs, mote.maxLifeMs);
    const alpha = mote.alpha * tailAlpha;
    if (alpha <= 0.004) return;
    const abgr = hexToAbgr(mote.colorHex);
    const sx = snapPx(mote.x + nearX);
    const sy = snapPx(mote.y + worldY);
    compositor.fillRectAlpha(sx, sy, mote.sizePx, mote.sizePx, abgr, alpha);
    if (mote.lightColorHex && mote.lightRadiusPx > 0 && mote.lightIntensity > 0) {
      compositor.drawQuantizedGlow(sx, sy, mote.lightRadiusPx, mote.lightColorHex, mote.lightIntensity * tailAlpha, 2);
    }
  });
  onLayerDrawn?.('foregroundMotes');

  pools.floaterPool.forEachActive((floater) => {
    const alpha = computeFloaterTailAlpha(floater.ageMs, floater.maxLifeMs);
    if (alpha <= 0.004) return;
    const fx = floater.x + worldX;
    const fy = floater.y + worldY;
    compositor.drawPixelText(floater.text, fx, fy, floater.colorHex, {
      align: 'center',
      outlineHex: floater.outlineHex,
      dropShadowHex: floater.dropShadowHex ?? undefined,
      topHighlightHex: floater.topHighlightHex ?? undefined,
      variant: floater.variant,
      scale: floater.scale,
      alpha,
    });
    if (floater.critGlint && floater.ageMs < 240) {
      const env = Math.sin((floater.ageMs / 240) * Math.PI) * alpha;
      const gx = snapPx(fx + floater.text.length * 4 + 2);
      const gy = snapPx(fy - 1);
      const gold = hexToAbgr('#fff3b0');
      compositor.drawLineAlpha(gx - 3, gy, gx + 3, gy, gold, alpha);
      compositor.drawLineAlpha(gx, gy - 3, gx, gy + 3, gold, alpha);
      compositor.drawQuantizedGlow(gx, gy, 7, '#f2c14e', 0.5 * env, 2);
    }
  });
  onLayerDrawn?.('floatingNumbers');

  if (showGizmos) {
    renderSkeletonGizmos(compositor, attacker.frame.sockets, { showLabels: false, showHurtbox: true, offsetX: worldX, offsetY: worldY });
    renderSkeletonGizmos(compositor, defender.frame.sockets, { showLabels: false, showHurtbox: true, offsetX: worldX, offsetY: worldY });
    const dx = snapPx(snapshot.dashX) + worldX;
    compositor.drawLine(dx, FLOOR_Y - 12 + worldY, dx, FLOOR_Y + 4 + worldY, hexToAbgr('#f2c14e'));
    compositor.drawPixelText(`DASH ${snapPx(snapshot.dashX)}`, dx, FLOOR_Y + 6 + worldY, '#f2c14e', { align: 'center', outlineHex: INK_CONTOUR_HEX, variant: 'mini_3x5' });
  }
}
