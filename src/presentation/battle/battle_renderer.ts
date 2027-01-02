import type { BiomeDefinition } from '../../data/biomes.ts';
import {
  type DualBufferCompositor, FLOOR_Y, INK_CONTOUR_HEX, INTERNAL_FLOOR_Y, RENDER_SCALE,
  hexToAbgr, snapPx, toPx, toPxSpan, toSize,
} from '../render/compositor.ts';
import { renderControlledFinisherGlint, renderCrackingWardPane, renderFloorBurialEntrySlit } from '../render/flourish_fx.ts';
import { isHeresyActive, renderHeresyFinisherGlint } from '../render/heresy_vfx.ts';
import { isPerspectiveSlashStyle, renderPerspectiveSlash } from '../render/perspective_slash.ts';
import { type CombatFxParticle, type RenderPools, computeFloaterTailAlpha, computeParticleTailAlpha } from '../render/pools.ts';
import {
  renderGauntletKnuckleWrap, renderSkeletonBackCape, renderSkeletonContactShadow,
  renderSkeletonFrontArm, renderSkeletonGizmos, renderSolvedSkeleton,
} from '../render/skeletons.ts';
import { isMeleeWeaponId } from '../render/melee_poses.ts';
import {
  WAND_FLOURISH_SMOKE_START_MS, getWandSurrenderTipEmber, renderHeldRangedSurrenderFx,
  renderRangedBattleLayer, renderRangedImpactOverlay,
} from '../render/ranged_renderer.ts';
import {
  renderSecondaryBackLayer, renderSecondaryFrontLayer, renderSecondaryGroundWake, renderSecondaryMotionBlur,
} from '../render/secondary_motion_renderer.ts';
import { renderDroppedMeleeWeapon, renderEquipGlint, renderMeleeSlashArc, renderMeleeWeapon, renderPinnedWorldWeapon } from '../render/weapon_renderer.ts';
import type { BattleDrawLayer, BattleSceneSnapshot, FighterRenderState } from './battle_types.ts';
import { renderAttackerFlourishFx, renderBattleHeresyOverlay, renderEnvLightSnuffBackdropPass, resolveFighterWeaponAngleRad } from './flourish_overlay.ts';
import {
  type BattleCameraSnapshot, CAMERA_PARALLAX_FAR, CAMERA_PARALLAX_MID, CAMERA_PARALLAX_NEAR,
  CAMERA_PARALLAX_WORLD, CORRIDOR_OVERDRAW_MIN_X, CORRIDOR_OVERDRAW_PAD_PX,
  getCameraLayerOffsetFloatX, getCameraLayerOffsetPxX, getCameraLayerOffsetPxY,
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

// Phase-locked corridor tiling in native 640x360 pixels using toPxSpan prevents 4/3 cracks and scroll seams
export function drawParallaxArenaBackdrop(
  compositor: DualBufferCompositor,
  biome: BiomeDefinition,
  showGizmos: boolean,
  camera: BattleCameraSnapshot,
): void {
  const pal = biome.palette;
  const bufMinX = compositor.bufferOriginX;
  const bufMinY = compositor.bufferOriginY;
  const bufW = compositor.width;
  const bufH = compositor.height;
  const bufMaxX = bufMinX + bufW;
  const bufMaxY = bufMinY + bufH;
  const originX = compositor.viewOriginOffsetX;
  const offFar = getCameraLayerOffsetPxX(camera, CAMERA_PARALLAX_FAR, originX);
  const offMid = getCameraLayerOffsetPxX(camera, CAMERA_PARALLAX_MID, originX);
  const offNear = getCameraLayerOffsetPxX(camera, CAMERA_PARALLAX_NEAR, originX);
  const offWorld = getCameraLayerOffsetPxX(camera, CAMERA_PARALLAX_WORLD, originX);
  const offY = getCameraLayerOffsetPxY(camera);
  const pad = CORRIDOR_OVERDRAW_PAD_PX;

  compositor.clear(pal.skyTop);
  const skyBotSpan = toPxSpan(38, 104);
  const farWallSpan = toPxSpan(104, FLOOR_Y);
  compositor.fillRect(bufMinX, skyBotSpan.start + offY, bufW, skyBotSpan.size, hexToAbgr(pal.skyBottom));
  compositor.fillRect(bufMinX, farWallSpan.start + offY, bufW, farWallSpan.size, hexToAbgr(pal.farWall));

  const farRibAbgr = hexToAbgr(pal.fogTint);
  const skyTopAbgr = hexToAbgr(pal.skyTop);
  const farRibY = toPxSpan(26, FLOOR_Y);
  const farWinY = toPxSpan(48, 84);
  const farStart = alignTileStart((bufMinX - offFar) / RENDER_SCALE - pad, CORRIDOR_OVERDRAW_MIN_X, 80);
  const farMaxX = (bufMaxX - offFar) / RENDER_SCALE + pad;
  for (let fx = farStart; fx <= farMaxX; fx += 80) {
    const ribX = toPxSpan(fx, fx + 6);
    const winX = toPxSpan(fx + 26, fx + 42);
    compositor.fillRect(ribX.start + offFar, farRibY.start + offY, ribX.size, farRibY.size, farRibAbgr);
    compositor.fillRect(winX.start + offFar, farWinY.start + offY, winX.size, farWinY.size, skyTopAbgr);
  }

  const archAbgr = hexToAbgr(pal.midArch);
  const fogAbgr = hexToAbgr(pal.fogTint);
  const archPillarY = toPxSpan(56, FLOOR_Y);
  const archLintelY = toPxSpan(64, 72);
  const archFogY = toPxSpan(72, 78);
  const midStart = alignTileStart((bufMinX - offMid) / RENDER_SCALE - pad, CORRIDOR_OVERDRAW_MIN_X, 96);
  const midMaxX = (bufMaxX - offMid) / RENDER_SCALE + pad;
  for (let ax = midStart; ax <= midMaxX; ax += 96) {
    const pilX = toPxSpan(ax, ax + 14);
    const linX = toPxSpan(ax + 14, ax + 96);
    const fogX = toPxSpan(ax + 20, ax + 90);
    compositor.fillRect(pilX.start + offMid, archPillarY.start + offY, pilX.size, archPillarY.size, archAbgr);
    compositor.fillRect(linX.start + offMid, archLintelY.start + offY, linX.size, archLintelY.size, archAbgr);
    compositor.fillRect(fogX.start + offMid, archFogY.start + offY, fogX.size, archFogY.size, fogAbgr);
  }

  const bracketAbgr = hexToAbgr('#282436');
  const flameAbgr = hexToAbgr(pal.torchGlow);
  const flameCoreAbgr = hexToAbgr('#ffd666');
  const nearStart = alignTileStart((bufMinX - offNear) / RENDER_SCALE - pad, CORRIDOR_OVERDRAW_MIN_X + 16, 144);
  const nearMaxX = (bufMaxX - offNear) / RENDER_SCALE + pad;
  const torchY = toPx(114) + offY;
  const bracketW = toSize(3);
  const bracketH = toSize(9);
  const flameW = toSize(5);
  const flameH = toSize(3);
  const torchGlowR = toSize(26);
  for (let tx = nearStart; tx <= nearMaxX; tx += 144) {
    const sx = toPx(tx) + offNear;
    compositor.fillRect(sx - 2, torchY, bracketW, bracketH, bracketAbgr);
    compositor.fillRect(sx - 3, torchY - flameH, flameW, flameH, flameAbgr);
    compositor.fillRect(sx - 1, torchY - flameH - 1, 2, 2, flameCoreAbgr);
    compositor.drawQuantizedGlow(sx, torchY - 3, torchGlowR, pal.torchGlow, 0.52, 3);
  }

  const inkAbgr = hexToAbgr(INK_CONTOUR_HEX);
  const floorTopY = INTERNAL_FLOOR_Y + offY;
  const accentH = toSize(2);
  const upperBandH = toSize(14);
  const mortarY = floorTopY + accentH + 1 + upperBandH;
  compositor.fillRect(bufMinX, floorTopY, bufW, bufMaxY - floorTopY + 24, hexToAbgr(pal.floorBase));
  compositor.fillRect(bufMinX, floorTopY, bufW, accentH, hexToAbgr(pal.floorAccent));
  compositor.fillRect(bufMinX, floorTopY + accentH, bufW, 1, inkAbgr);

  const floorStart = alignTileStart((bufMinX - offWorld) / RENDER_SCALE - pad, CORRIDOR_OVERDRAW_MIN_X, 32);
  const floorMaxX = (bufMaxX - offWorld) / RENDER_SCALE + pad;
  for (let sx = floorStart; sx <= floorMaxX; sx += 32) {
    const wx = toPx(sx) + offWorld;
    const midWx = toPx(sx + 16) + offWorld;
    compositor.fillRect(wx, floorTopY + accentH + 1, 1, upperBandH, inkAbgr);
    compositor.fillRect(midWx, mortarY + 1, 1, bufMaxY - mortarY + 24, inkAbgr);
  }
  compositor.fillRect(bufMinX, mortarY, bufW, 1, inkAbgr);

  if (showGizmos) {
    const guideAbgr = hexToAbgr('#5cd68d');
    for (let gx = bufMinX; gx < bufMaxX; gx += 8) compositor.putPixel(gx, floorTopY, guideAbgr);
  }
}

function drawCombatFxParticle(
  compositor: DualBufferCompositor,
  fx: CombatFxParticle,
  oxPx: number,
  oyPx: number,
): void {
  const progress = fx.maxLifeMs > 0 ? fx.ageMs / fx.maxLifeMs : 1;
  const tailAlpha = computeParticleTailAlpha(fx.ageMs, fx.maxLifeMs);
  if (tailAlpha <= 0.004) return;
  const abgr = hexToAbgr(fx.colorHex);
  const sx = toPx(fx.x) + oxPx;
  const sy = toPx(fx.y) + oyPx;

  if (fx.shape === 'spark_line') {
    compositor.drawLineAlpha(toPx(fx.prevX) + oxPx, toPx(fx.prevY) + oyPx, sx, sy, abgr, tailAlpha);
  } else if (fx.shape === 'ring') {
    const radius = Math.max(2, toSize(fx.sizePx * (0.55 + progress * 1.15)));
    const steps = Math.max(24, radius * 5);
    for (let i = 0; i < steps; i += 1) {
      const a = (i / steps) * Math.PI * 2;
      const py = sy + Math.sin(a) * radius;
      if (py <= INTERNAL_FLOOR_Y + oyPx) compositor.blendPixel(sx + Math.cos(a) * radius, py, abgr, tailAlpha);
    }
  } else if (fx.shape === 'shard') {
    const sz = fx.sizePx <= 1 ? 1 : toSize(fx.sizePx);
    compositor.fillRectAlpha(sx - (sz >> 1), sy - (sz >> 1), sz, sz, abgr, tailAlpha);
    compositor.blendPixel(sx, sy - 1, hexToAbgr(INK_CONTOUR_HEX), tailAlpha);
  } else if (fx.sizePx <= 1) {
    compositor.blendPixel(sx, sy, abgr, tailAlpha);
  } else {
    const sz = toSize(fx.sizePx);
    compositor.fillRectAlpha(sx - (sz >> 1), sy - (sz >> 1), sz, sz, abgr, tailAlpha);
  }
}

function drawFighterBody(
  compositor: DualBufferCompositor,
  fighter: FighterRenderState,
  biomeRimHex: string,
  ox: number,
  oy: number,
  drawMainWeaponInline: boolean,
  skipFrontArm = false,
  skipStaticPlume = false,
  skipStaticFrontStole = false,
): void {
  const flashHex = fighter.hitFlashHex;
  const effRimHex = fighter.phaseRimHex ?? biomeRimHex;
  const isPhased = (fighter.renderAlpha ?? 1) < 0.996;
  const hasHiltedInline = drawMainWeaponInline && fighter.weaponId !== null && fighter.weaponId !== 'gauntlets';
  renderSolvedSkeleton(compositor, fighter.frame, {
    biomeRimHex: effRimHex,
    offsetX: ox,
    offsetY: oy,
    hitFlashHex: flashHex,
    renderAlpha: fighter.renderAlpha,
    phaseTintHex: fighter.phaseTintHex,
    phaseTintMix: fighter.phaseTintMix,
    skipContactShadow: true,
    skipBackCape: !isPhased || skipStaticPlume,
    skipStaticPlume,
    skipStaticFrontStole,
    skipFrontArm,
    showKnuckleWrap: hasHiltedInline,
    knuckleWrapAngleRad: hasHiltedInline ? resolveFighterWeaponAngleRad(fighter) : undefined,
    emitCharacterGlow: false,
    callbacks: {
      onDrawBackWeapon: (comp, sockets) => {
        if (fighter.weaponId === 'gauntlets') {
          renderMeleeWeapon(comp, {
            weaponId: 'gauntlets', sockets, frame: fighter.frame, facing: fighter.facing, biomeRimHex: effRimHex,
            slot: 'equipped', perspectiveState: 'fitted_gauntlet', activeGauntletHand: 'off',
            aimElevationRad: fighter.aimElevationRad, swingAngleOffsetRad: fighter.swingAngleOffsetRad,
            offsetX: ox, offsetY: oy, hitFlashHex: flashHex, opacity: fighter.weaponOpacity, heresySteelAlpha: fighter.heresySteelAlpha,
            glowMixHex: fighter.phaseTintHex ?? fighter.weaponGlowHex,
            glowMixAmount: fighter.phaseTintHex ? (fighter.phaseTintMix ?? 0) * 0.24 : fighter.weaponGlowMix,
          });
        }
      },
      onDrawMainWeapon: drawMainWeaponInline
        ? (comp, sockets) => {
            if (!fighter.weaponId) return;
            renderMeleeWeapon(comp, {
              weaponId: fighter.weaponId, sockets, frame: fighter.frame, facing: fighter.facing, biomeRimHex: effRimHex,
              slot: 'equipped', perspectiveState: fighter.perspectiveState,
              activeGauntletHand: fighter.weaponId === 'gauntlets' ? 'main' : 'both',
              aimElevationRad: fighter.aimElevationRad, swingAngleOffsetRad: fighter.swingAngleOffsetRad,
              offsetX: ox, offsetY: oy, hitFlashHex: flashHex,
              glowMixHex: fighter.phaseTintHex ?? fighter.weaponGlowHex,
              glowMixAmount: fighter.phaseTintHex ? (fighter.phaseTintMix ?? 0) * 0.24 : fighter.weaponGlowMix,
              allowFloorBurial: fighter.role === 'defender' || fighter.collapseProgress >= 0.45, burialFloorY: FLOOR_Y,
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
  oxPx: number,
  oyPx: number,
): void {
  const pal = fighter.frame.archetype.palette;
  if (!pal.coreGlowHex || fighter.isFallen) return;
  const alpha = fighter.renderAlpha ?? 1;
  const sockets = fighter.frame.sockets;
  const id = fighter.frame.archetype.id;
  if (id === 'FloatingCaster') {
    compositor.drawQuantizedGlow(toPx(sockets.muzzle.x) + oxPx, toPx(sockets.muzzle.y) + oyPx, toSize(9), pal.coreGlowHex, 0.52 * alpha, 2);
  } else if (id === 'ClockworkConstruct') {
    compositor.drawQuantizedGlow(toPx(sockets.torso.x + fighter.facing * 2) + oxPx, toPx(sockets.torso.y) + oyPx, toSize(12), pal.coreGlowHex, 0.58 * alpha, 3);
  } else if (id === 'ColossalPinnacle') {
    compositor.drawQuantizedGlow(toPx(sockets.torso.x + fighter.facing * 2) + oxPx, toPx(sockets.torso.y - 2) + oyPx, toSize(15), pal.coreGlowHex, 0.55 * alpha, 3);
    compositor.drawQuantizedGlow(toPx(sockets.head.x) + oxPx, toPx(sockets.head.y - 3) + oyPx, toSize(13), pal.eyeGlowHex, 0.38 * alpha, 2);
  }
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
  const worldX = getCameraLayerOffsetFloatX(camera, CAMERA_PARALLAX_WORLD, originX);
  const worldY = camera.shakeY;
  const worldPxX = toPx(worldX);
  const nearPxX = getCameraLayerOffsetPxX(camera, CAMERA_PARALLAX_NEAR, originX);
  const worldPxY = toPx(worldY);
  const { attacker, defender } = snapshot;
  const attackerAlpha = attacker.renderAlpha ?? 1;
  const attackerVisible = attackerAlpha > 0.04;
  const attackerSolid = attackerAlpha > 0.55;
  const sec = snapshot.secondaryMotion ?? null;
  const liveSec = sec !== null;
  const atkY = worldY + (sec?.ambientPhysics ? sec.attacker.hover.hoverRenderOffsetY : 0);
  const defY = worldY + (sec?.ambientPhysics ? sec.defender.hover.hoverRenderOffsetY : 0);

  if (options.drawBackdrop) {
    options.drawBackdrop(compositor, biome, showGizmos, camera);
  } else {
    drawParallaxArenaBackdrop(compositor, biome, showGizmos, camera);
  }
  renderEnvLightSnuffBackdropPass(compositor, snapshot.envLightSnuff ?? 0, snapshot.envLightReignite ?? 0);
  onLayerDrawn?.('biomeBG');

  renderSkeletonContactShadow(compositor, defender.frame, { offsetX: worldX, offsetY: worldY, velocityX: defender.velocityX });
  if (attackerVisible) renderSkeletonContactShadow(compositor, attacker.frame, { offsetX: worldX, offsetY: worldY, velocityX: attacker.velocityX });
  renderSecondaryGroundWake(compositor, sec, attacker, defender, worldX, worldY);
  if (attackerSolid) renderSecondaryMotionBlur(compositor, sec, attacker, defender, rimHex, worldX, worldY);
  onLayerDrawn?.('contactShadows');

  if (defender.isFallen) {
    if (liveSec) renderSecondaryBackLayer(compositor, sec.defender, defender, rimHex, worldX, worldY);
    else renderSkeletonBackCape(compositor, defender.frame, { biomeRimHex: rimHex, offsetX: worldX, offsetY: worldY, hitFlashHex: defender.hitFlashHex });
    drawFighterBody(compositor, defender, rimHex, worldX, worldY, false, false, liveSec, liveSec);
    if (liveSec) renderSecondaryFrontLayer(compositor, sec.defender, defender, rimHex, worldX, worldY);
  }
  const dw = defender.droppedWeapon;
  if (dw && isMeleeWeaponId(dw.weaponId)) {
    renderDroppedMeleeWeapon(compositor, dw.weaponId, dw.x, dw.y, dw.angleRad, dw.facing, rimHex, worldX, worldY);
  }
  onLayerDrawn?.('fallenBodies');

  // Q61A: draw backCape behind backHolster and body so holstered weapons are never swallowed by cape
  if (!defender.isFallen && (defender.renderAlpha ?? 1) >= 0.996) {
    if (liveSec) renderSecondaryBackLayer(compositor, sec.defender, defender, rimHex, worldX, defY);
    else renderSkeletonBackCape(compositor, defender.frame, { biomeRimHex: rimHex, offsetX: worldX, offsetY: defY, hitFlashHex: defender.hitFlashHex });
  }
  if (attackerSolid) {
    if (liveSec) renderSecondaryBackLayer(compositor, sec.attacker, attacker, rimHex, worldX, atkY);
    else renderSkeletonBackCape(compositor, attacker.frame, { biomeRimHex: rimHex, offsetX: worldX, offsetY: atkY, hitFlashHex: attacker.hitFlashHex });
  }
  if (attackerSolid && attacker.holsterWeaponId) {
    renderMeleeWeapon(compositor, {
      weaponId: attacker.holsterWeaponId,
      sockets: attacker.frame.sockets,
      frame: attacker.frame,
      facing: attacker.facing,
      biomeRimHex: rimHex,
      slot: 'back_holster',
      perspectiveState: 'holstered',
      offsetX: worldX,
      offsetY: atkY,
      hitFlashHex: attacker.hitFlashHex,
      opacity: attacker.holsterOpacity,
      glowMixHex: attacker.holsterGlowHex,
      glowMixAmount: attacker.holsterGlowMix,
      holsterSwayPx: attacker.holsterSwayPx,
    });
    if ((attacker.holsterGlowMix ?? 0) > 0.08 && attacker.holsterGlowHex) {
      const bh = attacker.frame.sockets.back_holster;
      compositor.drawQuantizedGlow(toPx(bh.x) + worldPxX, toPx(bh.y) + toPx(atkY), toSize(10), attacker.holsterGlowHex, (attacker.holsterGlowMix ?? 0) * 0.65, 2);
    }
  }
  onLayerDrawn?.('backHolster');
  onLayerDrawn?.('backCape');

  drawDodgeGhosts(compositor, defender, rimHex, worldX, worldY);
  if (!defender.isFallen) {
    drawFighterBody(compositor, defender, rimHex, worldX, defY, true, false, liveSec, liveSec);
    if (liveSec) renderSecondaryFrontLayer(compositor, sec.defender, defender, rimHex, worldX, defY);
  }
  onLayerDrawn?.('defenderBody');

  pools.combatFxPool.forEachActive((fx) => {
    if (fx.layer === 'back') drawCombatFxParticle(compositor, fx, worldPxX, worldPxY);
  });
  onLayerDrawn?.('groundDust');

  const deferAttackerFrontArm =
    attackerVisible &&
    ((attacker.weaponId !== null && attacker.weaponId !== 'gauntlets') ||
      snapshot.pinnedWorldWeapon?.weaponId === 'sword');
  if (attackerVisible) {
    drawFighterBody(compositor, attacker, rimHex, worldX, atkY, false, deferAttackerFrontArm, liveSec, liveSec);
    if (liveSec && attackerSolid) renderSecondaryFrontLayer(compositor, sec.attacker, attacker, rimHex, worldX, atkY);
  }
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
      gripShiftPx: pinned.gripShiftPx,
      surrenderElapsedMs: snapshot.surrenderRunning ? snapshot.surrenderElapsedMs : undefined,
      offsetX: worldX,
      offsetY: worldY,
      hitFlashHex: attacker.hitFlashHex,
    });
  }
  if (attackerVisible && attacker.weaponId) {
    const tremorX = burial && burial.active ? burial.pryTremorPx : 0;
    const wandTipCooling =
      attacker.weaponId === 'wand' &&
      snapshot.victoryFlourishRunning &&
      snapshot.victoryFlourishElapsedMs >= WAND_FLOURISH_SMOKE_START_MS;
    const wandTipEmber =
      attacker.weaponId === 'wand' && snapshot.surrenderRunning
        ? getWandSurrenderTipEmber(snapshot.surrenderElapsedMs)
        : wandTipCooling ? 0.15 : 1;
    const wandOverdrive =
      (attacker.weaponId === 'wand' ||
        attacker.weaponId === 'tome' ||
        attacker.weaponId === 'bow' ||
        attacker.weaponId === 'throwing_daggers' ||
        attacker.weaponId === 'astral_orb') &&
      snapshot.activeVerdict === 'Crit' &&
      snapshot.actionRunning;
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
      opacity: (attacker.weaponOpacity ?? 1) * attackerAlpha,
      glowMixHex: attacker.weaponGlowHex,
      glowMixAmount: attacker.weaponGlowMix,
      allowFloorBurial: burial?.allowFloorBurial === true || snapshot.surrenderRunning,
      burialFloorY: burial?.floorY ?? FLOOR_Y,
      tipEmberIntensity: wandTipEmber,
      isCritOverdrive: wandOverdrive,
      tomeGrimoire: snapshot.ranged?.tome?.grimoire ?? null,
      bowState: snapshot.bowHeresy?.weaponVisual ?? snapshot.ranged?.bow?.weapon ?? null,
      daggersState: snapshot.daggersHeresy?.weaponVisual ?? snapshot.ranged?.daggers?.weapon ?? null,
      astralOrbState: snapshot.ranged?.astralOrb?.orb ?? null,
      heresyTier: snapshot.surrenderRunning ? 'none' : snapshot.heresyTier,
      heresySteelAlpha: snapshot.surrenderRunning ? 0 : attacker.heresySteelAlpha, flipWeaponEdge: attacker.flipWeaponEdge,
    });
    if (snapshot.surrenderRunning) {
      renderHeldRangedSurrenderFx(
        compositor, attacker.weaponId, snapshot.surrenderElapsedMs,
        attacker.frame.sockets.hand_main.x, attacker.frame.sockets.hand_main.y,
        resolveFighterWeaponAngleRad(attacker), attacker.facing, worldX, worldY,
      );
    }
    if ((attacker.weaponGlowMix ?? 0) > 0.08 && attacker.weaponGlowHex) {
      const hm = attacker.frame.sockets.hand_main;
      compositor.drawQuantizedGlow(toPx(hm.x) + worldPxX, toPx(hm.y) + worldPxY, toSize(13), attacker.weaponGlowHex, (attacker.weaponGlowMix ?? 0) * 0.72, 3);
    }
  }
  if (deferAttackerFrontArm && attackerAlpha > 0.35) {
    const frontOpts = {
      biomeRimHex: rimHex,
      offsetX: worldX,
      offsetY: worldY,
      hitFlashHex: attacker.hitFlashHex,
      renderAlpha: attackerAlpha,
    };
    renderSkeletonFrontArm(compositor, attacker.frame, frontOpts);
    if (
      attacker.weaponId !== null &&
      (attacker.weaponOpacity ?? 1) > 0.2 &&
      attacker.weaponId !== 'tome' &&
      attacker.weaponId !== 'bow' &&
      attacker.weaponId !== 'throwing_daggers' &&
      attacker.weaponId !== 'astral_orb'
    ) {
      renderGauntletKnuckleWrap(compositor, attacker.frame, resolveFighterWeaponAngleRad(attacker), frontOpts);
    }
  }
  const drewCustomFlourish =
    snapshot.victoryFlourishRunning &&
    renderAttackerFlourishFx(compositor, attacker, snapshot, worldX, worldY);
  const suppressGlintForClash =
    snapshot.activeDefenderCue?.active === true &&
    (snapshot.activeDefenderCue.kind === 'x_guard_clash' || snapshot.activeDefenderCue.kind === 'desperate_guard_break');
  if (!drewCustomFlourish && snapshot.activeGlint && !suppressGlintForClash) {
    if (isHeresyActive(snapshot.heresyTier)) {
      renderHeresyFinisherGlint(compositor, snapshot.activeGlint.x, snapshot.activeGlint.y, snapshot.activeGlint.progress, snapshot.heresyTier, worldX, worldY, snapshot.simTimeMs ?? snapshot.actionElapsedMs);
    } else {
      renderControlledFinisherGlint(compositor, snapshot.activeGlint.x, snapshot.activeGlint.y, snapshot.activeGlint.progress, worldX, worldY, '#f2c14e');
    }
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
  renderRangedBattleLayer(compositor, snapshot.ranged, worldX, worldY, undefined, true, true, true, snapshot.surrenderRunning ? 'none' : snapshot.heresyTier);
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
  pools.bloodPool.render(compositor, worldX, worldY);
  pools.combatFxPool.forEachActive((fx) => {
    if (fx.layer === 'front') drawCombatFxParticle(compositor, fx, worldPxX, worldPxY);
  });
  renderRangedImpactOverlay(compositor, snapshot.ranged, worldX, worldY, undefined, snapshot.surrenderRunning ? 'none' : snapshot.heresyTier);
  renderBattleHeresyOverlay(compositor, snapshot, worldX, worldY);
  onLayerDrawn?.('impacts');

  emitFighterAdditiveGlow(compositor, defender, worldPxX, worldPxY);
  if (attackerVisible) emitFighterAdditiveGlow(compositor, attacker, worldPxX, worldPxY);
  pools.combatFxPool.forEachActive((fx) => {
    if (fx.lightColorHex && fx.lightRadiusPx > 0 && fx.lightIntensity > 0) {
      const tailAlpha = computeParticleTailAlpha(fx.ageMs, fx.maxLifeMs);
      if (tailAlpha > 0.004) {
        compositor.drawQuantizedGlow(toPx(fx.x) + worldPxX, toPx(fx.y) + worldPxY, toSize(fx.lightRadiusPx), fx.lightColorHex, fx.lightIntensity * tailAlpha, fx.glowBands);
      }
    }
  });
  onLayerDrawn?.('additiveLightBuf');

  pools.ambientPool.forEachActive((mote) => {
    const tailAlpha = computeParticleTailAlpha(mote.ageMs, mote.maxLifeMs);
    const alpha = mote.alpha * tailAlpha;
    if (alpha <= 0.004) return;
    const abgr = hexToAbgr(mote.colorHex);
    const sx = toPx(mote.x) + nearPxX;
    const sy = toPx(mote.y) + worldPxY;
    const sz = mote.sizePx <= 1 ? 1 : toSize(mote.sizePx);
    compositor.fillRectAlpha(sx, sy, sz, sz, abgr, alpha);
    if (mote.lightColorHex && mote.lightRadiusPx > 0 && mote.lightIntensity > 0) {
      compositor.drawQuantizedGlow(sx, sy, toSize(mote.lightRadiusPx), mote.lightColorHex, mote.lightIntensity * tailAlpha, 2);
    }
  });
  onLayerDrawn?.('foregroundMotes');

  pools.floaterPool.forEachActive((floater) => {
    const alpha = computeFloaterTailAlpha(floater.ageMs, floater.maxLifeMs);
    if (alpha <= 0.004) return;
    const fx = toPx(floater.x) + worldPxX;
    const fy = toPx(floater.y) + worldPxY;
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
      const gx = snapPx(fx + floater.text.length * 4 + 3);
      const gy = fy - 1;
      const gold = hexToAbgr('#fff3b0');
      compositor.drawLineAlpha(gx - 4, gy, gx + 4, gy, gold, alpha);
      compositor.drawLineAlpha(gx, gy - 4, gx, gy + 4, gold, alpha);
      compositor.drawQuantizedGlow(gx, gy, toSize(7), '#f2c14e', 0.5 * env, 2);
    }
  });
  onLayerDrawn?.('floatingNumbers');

  if (showGizmos) {
    renderSkeletonGizmos(compositor, attacker.frame.sockets, { showLabels: false, showHurtbox: true, offsetX: worldX, offsetY: worldY });
    renderSkeletonGizmos(compositor, defender.frame.sockets, { showLabels: false, showHurtbox: true, offsetX: worldX, offsetY: worldY });
    const dx = toPx(snapshot.dashX) + worldPxX;
    compositor.drawLine(dx, INTERNAL_FLOOR_Y - toSize(12) + worldPxY, dx, INTERNAL_FLOOR_Y + toSize(4) + worldPxY, hexToAbgr('#f2c14e'));
    compositor.drawPixelText(`DASH ${snapPx(snapshot.dashX)}`, dx, INTERNAL_FLOOR_Y + toSize(6) + worldPxY, '#f2c14e', { align: 'center', outlineHex: INK_CONTOUR_HEX, variant: 'mini_3x5' });
  }
}
