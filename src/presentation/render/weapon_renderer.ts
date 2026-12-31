import type { WeaponId } from '../../core/combat/combat_types.ts';
import { type DualBufferCompositor, FLOOR_Y, INTERNAL_FLOOR_Y, toPx } from './compositor.ts';
import type { MeleeWeaponId } from './melee_poses.ts';
import {
  WAND_GRIP_RAIL_BOUNDS,
  WAND_MUZZLE_LENGTH_PX,
  getRangedMuzzleWorld,
  getWandMuzzleWorld,
  isRangedWeaponId,
  renderPinnedRangedSurrenderProp,
  renderRangedWeapon,
} from './ranged_renderer.ts';
import type { AstralOrbWeaponVisual } from './astral_orb_fx.ts';
import type { BowWeaponVisual } from './bow_fx.ts';
import type { DaggersWeaponVisual } from './daggers_fx.ts';
import type { TomeGrimoireVisual } from './tome_fx.ts';
import type { HeresyVisualTier } from './heresy_vfx.ts';
import type {
  FacingDirection,
  SkeletonSockets,
  SocketPoint,
  SolvedSkeletonFrame,
} from './skeleton_types.ts';
import {
  BACK_HOLSTER_BRIGHTNESS,
  BACK_HOLSTER_SCALE,
  type WeaponPerspectiveState,
  computePolearmShaftAxis,
  computeSpearHorizontalSweepAxis,
  computeTwoHandPommelAxis,
  flushWeaponBuffer,
  rasterizeAxeState,
  rasterizeFittedGauntlet,
  rasterizeGreatswordState,
  rasterizeSpearState,
  rasterizeSwordState,
  resetWeaponBuffer,
} from './weapon_states.ts';

export {
  AXE_GRIP_RAIL_BOUNDS,
  AXE_STEM_DARK_HEX,
  AXE_STEM_LIT_HEX,
  BACK_HOLSTER_BRIGHTNESS,
  BACK_HOLSTER_SCALE,
  GREATSWORD_GRIP_RAIL_BOUNDS,
  HAFT_DARK_HEX,
  HAFT_LIT_HEX,
  SPEAR_GRIP_RAIL_BOUNDS,
  SWORD_GRIP_RAIL_BOUNDS,
  WEAPON_PERSPECTIVE_STATES,
  type PolearmGripRailBounds,
  type SpearHorizontalSweepAxis,
  type TwoHandGripAxis,
  type WeaponGripRailBounds,
  type WeaponPerspectiveState,
  computePolearmShaftAxis,
  computeSpearHorizontalSweepAxis,
  computeTwoHandPommelAxis,
  getAxeBladeEdgeWorld,
  getSpearButtWorld,
  getWeaponTipWorld,
} from './weapon_states.ts';
export {
  WAND_GRIP_RAIL_BOUNDS,
  WAND_MUZZLE_LENGTH_PX,
  getRangedMuzzleWorld,
  getWandMuzzleWorld,
  isRangedWeaponId,
  renderRangedWeapon,
};
export {
  type ActiveSlashArc,
  type SlashArcStyle,
  renderEquipGlint,
  renderFinisherGlint,
  renderMeleeSlashArc,
} from './slash_fx.ts';

export interface MeleeStandoffParams {
  readonly attackerHomeX: number;
  readonly attackerFacing: FacingDirection;
  readonly weaponReachPx: number;
  readonly targetHurtboxX: number;
  readonly targetFootX: number;
  readonly targetBodyHalfW: number;
}

export interface GrazeStandoffParams {
  readonly attackerHomeX: number;
  readonly attackerFacing: FacingDirection;
  readonly grazeTipOffsetPx: number;
  readonly targetHurtboxFrontX: number;
  readonly targetFootX: number;
  readonly targetBodyHalfW?: number | undefined;
}

export type OffhandPropSlot = 'hand_off' | 'back_holster';

export interface OffhandPropSpec {
  readonly id: string;
  readonly slot: OffhandPropSlot;
  readonly angleOffsetRad?: number | undefined;
  readonly offsetX?: number | undefined;
  readonly offsetY?: number | undefined;
  readonly scale?: number | undefined;
  readonly render?:
    | ((
        compositor: DualBufferCompositor,
        socket: SocketPoint,
        facing: FacingDirection,
        biomeRimHex: string,
        slot: OffhandPropSlot,
        offsetX: number,
        offsetY: number,
        opacity: number,
      ) => void)
    | undefined;
}

export interface MeleeWeaponRenderOptions {
  readonly weaponId: WeaponId;
  readonly sockets: SkeletonSockets;
  readonly frame?: SolvedSkeletonFrame | undefined;
  readonly facing: FacingDirection;
  readonly biomeRimHex: string;
  readonly slot: 'equipped' | 'back_holster';
  readonly perspectiveState?: WeaponPerspectiveState | undefined;
  readonly swingAngleOffsetRad?: number | undefined;
  readonly aimElevationRad?: number | undefined;
  readonly activeGauntletHand?: 'main' | 'off' | 'both' | undefined;
  readonly customOriginX?: number | undefined;
  readonly customOriginY?: number | undefined;
  readonly offsetX?: number | undefined;
  readonly offsetY?: number | undefined;
  readonly hitFlashHex?: string | null | undefined;
  readonly ghostTintHex?: string | null | undefined;
  readonly ghostAlpha?: number | undefined;
  readonly opacity?: number | undefined;
  readonly glowMixHex?: string | null | undefined;
  readonly glowMixAmount?: number | undefined;
  readonly holsterSwayPx?: number | undefined;
  readonly allowFloorBurial?: boolean | undefined;
  readonly burialFloorY?: number | undefined;
  readonly offhandProp?: OffhandPropSpec | null | undefined;
  readonly tipEmberIntensity?: number | undefined;
  readonly isCritOverdrive?: boolean | undefined;
  readonly tomeGrimoire?: TomeGrimoireVisual | null | undefined;
  readonly bowState?: BowWeaponVisual | null | undefined;
  readonly daggersState?: DaggersWeaponVisual | null | undefined;
  readonly astralOrbState?: AstralOrbWeaponVisual | null | undefined;
  readonly heresyTier?: HeresyVisualTier | undefined;
  readonly heresySteelAlpha?: number | undefined;
  readonly flipWeaponEdge?: boolean | undefined;
}

export interface PinnedWorldWeaponRenderOptions {
  readonly weaponId: WeaponId;
  readonly worldX: number;
  readonly worldY: number;
  readonly angleRad: number;
  readonly facing: FacingDirection;
  readonly biomeRimHex: string;
  readonly allowFloorBurial?: boolean | undefined;
  readonly floorY?: number | undefined;
  readonly pryTremorPx?: number | undefined;
  readonly gripShiftPx?: number | undefined;
  readonly surrenderElapsedMs?: number | undefined;
  readonly offsetX?: number | undefined;
  readonly offsetY?: number | undefined;
  readonly hitFlashHex?: string | null | undefined;
}

// Parametric standoff formula honoring Portrait 320x210 and Desktop 480x270 lanes
export function computeMeleeDashX(params: MeleeStandoffParams): number {
  const raw =
    params.attackerFacing === 1
      ? params.targetHurtboxX - params.weaponReachPx - params.targetBodyHalfW
      : params.targetHurtboxX + params.weaponReachPx + params.targetBodyHalfW;

  if (params.attackerFacing === 1) {
    const minX = params.attackerHomeX + 12;
    const maxX = params.targetFootX - 18;
    if (minX > maxX) return maxX;
    return raw < minX ? minX : raw > maxX ? maxX : raw;
  }

  const minX = params.targetFootX + 18;
  const maxX = params.attackerHomeX - 12;
  if (minX > maxX) return minX;
  return raw < minX ? minX : raw > maxX ? maxX : raw;
}

// Tip-based GRAZE standoff placing weapon tip 2-4px onto target hurtbox front edge with body clearance
export function computeGrazeDashX(params: GrazeStandoffParams): number {
  const bodyClearance = Math.max(16, (params.targetBodyHalfW ?? 9) + 11);
  if (params.attackerFacing === 1) {
    const raw = params.targetHurtboxFrontX - params.grazeTipOffsetPx;
    const minX = params.attackerHomeX + 10;
    const maxX = params.targetFootX - bodyClearance;
    if (minX > maxX) return maxX;
    return raw < minX ? minX : raw > maxX ? maxX : raw;
  }

  const raw = params.targetHurtboxFrontX + params.grazeTipOffsetPx;
  const minX = params.targetFootX + bodyClearance;
  const maxX = params.attackerHomeX - 10;
  if (minX > maxX) return minX;
  return raw < minX ? minX : raw > maxX ? maxX : raw;
}

export function computeMeleeAimAngle(
  handX: number,
  handY: number,
  targetHurtboxCenterX: number,
  targetHurtboxCenterY: number,
  facing: FacingDirection,
): number {
  const dx = Math.max(8, (targetHurtboxCenterX - handX) * facing);
  const dy = targetHurtboxCenterY - handY;
  const raw = Math.atan2(dy, dx);
  return raw < -0.78 ? -0.78 : raw > 0.28 ? 0.28 : raw;
}

function getBaseWeaponAngle(weaponId: MeleeWeaponId, hand: SocketPoint, facing: FacingDirection): number {
  const localHandAngle = facing === 1 ? hand.angleRad : Math.PI - hand.angleRad;
  if (weaponId === 'sword') return localHandAngle - 0.55;
  if (weaponId === 'axe') return localHandAngle - 0.92;
  if (weaponId === 'greatsword') return 0;
  if (weaponId === 'spear') return -0.04;
  return localHandAngle;
}

function resolveForearmAngle(
  frame: SolvedSkeletonFrame | undefined,
  socket: SocketPoint,
  facing: FacingDirection,
  isOff: boolean,
): number {
  if (frame) {
    const arm = isOff ? frame.backArmLocal : frame.frontArmLocal;
    return Math.atan2(arm.handY - arm.elbowY, arm.handX - arm.elbowX);
  }
  return facing === 1 ? socket.angleRad : Math.PI - socket.angleRad;
}

// Update 1.1 expansion seam: optional offhandProp socket on hand_off or dual back_holster (strictly no-op when null)
export function renderOffhandPropSocket(
  compositor: DualBufferCompositor,
  offhandProp: OffhandPropSpec | null | undefined,
  sockets: SkeletonSockets,
  facing: FacingDirection,
  biomeRimHex: string,
  expectedSlot: OffhandPropSlot,
  holsterSwayPx = 0,
  offsetX = 0,
  offsetY = 0,
  opacity = 1,
): boolean {
  if (!offhandProp || offhandProp.slot !== expectedSlot || opacity <= 0.02 || !offhandProp.render) {
    return false;
  }
  const baseSocket = expectedSlot === 'back_holster' ? sockets.back_holster : sockets.hand_off;
  const swayX = expectedSlot === 'back_holster' ? holsterSwayPx - 2 * facing : 0;
  const swayY = expectedSlot === 'back_holster' ? Math.abs(holsterSwayPx) * 0.25 + 2 : 0;
  const resolved: SocketPoint = {
    x: baseSocket.x + (offhandProp.offsetX ?? 0) * facing + swayX,
    y: baseSocket.y + (offhandProp.offsetY ?? 0) + swayY,
    angleRad: baseSocket.angleRad + (offhandProp.angleOffsetRad ?? 0),
  };
  offhandProp.render(compositor, resolved, facing, biomeRimHex, expectedSlot, offsetX, offsetY, opacity);
  return true;
}

export function renderMeleeWeapon(
  compositor: DualBufferCompositor,
  options: MeleeWeaponRenderOptions,
): void {
  if (isRangedWeaponId(options.weaponId)) {
    const hand = options.sockets.hand_main;
    const localHandAngle = options.facing === 1 ? hand.angleRad : Math.PI - hand.angleRad;
    const angleRad =
      options.swingAngleOffsetRad !== undefined
        ? options.swingAngleOffsetRad
        : localHandAngle + (options.aimElevationRad ?? 0);
    renderRangedWeapon(compositor, {
      weaponId: options.weaponId,
      sockets: options.sockets,
      facing: options.facing,
      biomeRimHex: options.biomeRimHex,
      slot: options.slot,
      angleRad,
      customOriginX: options.customOriginX,
      customOriginY: options.customOriginY,
      offsetX: options.offsetX,
      offsetY: options.offsetY,
      hitFlashHex: options.hitFlashHex,
      ghostTintHex: options.ghostTintHex,
      ghostAlpha: options.ghostAlpha,
      opacity: options.opacity,
      glowMixHex: options.glowMixHex,
      glowMixAmount: options.glowMixAmount,
      holsterSwayPx: options.holsterSwayPx,
      tipEmberIntensity: options.tipEmberIntensity,
      isCritOverdrive: options.isCritOverdrive,
      tomeGrimoire: options.tomeGrimoire,
      bowState: options.bowState,
      daggersState: options.daggersState,
      astralOrbState: options.astralOrbState,
      heresyTier: options.heresyTier,
      heresySteelAlpha: options.heresySteelAlpha,
    });
    return;
  }

  const ox = options.offsetX ?? 0;
  const oy = options.offsetY ?? 0;
  const oxPx = toPx(ox);
  const oyPx = toPx(oy);
  const hitFlash = options.hitFlashHex ?? null;
  const ghostTint = options.ghostTintHex ?? null;
  const ghostAlpha = options.ghostAlpha ?? 0.5;
  const opacity = options.opacity ?? 1;
  const glowMixHex = options.glowMixHex ?? null;
  const glowMixAmount = options.glowMixAmount ?? 0;
  const heresySteelAlpha = options.heresySteelAlpha ?? 0;

  if (options.slot === 'back_holster') {
    if (options.weaponId === 'gauntlets' || opacity <= 0.02) return;
    const holster = options.sockets.back_holster;
    const localAng = options.facing === 1 ? holster.angleRad : Math.PI - holster.angleRad;
    const shiftBack = options.weaponId === 'spear' ? -4 : options.weaponId === 'greatsword' ? -5 : -4;
    const sway = options.holsterSwayPx ?? 0;
    const hx = holster.x + Math.cos(localAng) * shiftBack * options.facing + sway;
    const hy = holster.y + Math.sin(localAng) * shiftBack + 5 + Math.abs(sway) * 0.25;
    resetWeaponBuffer();
    if (options.weaponId === 'sword') rasterizeSwordState(localAng, 'holstered', BACK_HOLSTER_SCALE);
    else if (options.weaponId === 'axe') rasterizeAxeState(localAng, 'holstered', 8, BACK_HOLSTER_SCALE);
    else if (options.weaponId === 'greatsword') rasterizeGreatswordState(localAng, 'holstered', 10, BACK_HOLSTER_SCALE);
    else rasterizeSpearState(localAng, 'holstered', BACK_HOLSTER_SCALE);
    flushWeaponBuffer(
      compositor,
      toPx(hx) + oxPx,
      toPx(hy) + oyPx,
      options.facing,
      options.biomeRimHex,
      BACK_HOLSTER_BRIGHTNESS,
      hitFlash,
      ghostTint,
      ghostAlpha,
      null,
      opacity,
      glowMixHex,
      glowMixAmount,
    );
    renderOffhandPropSocket(
      compositor,
      options.offhandProp,
      options.sockets,
      options.facing,
      options.biomeRimHex,
      'back_holster',
      sway,
      ox,
      oy,
      opacity,
    );
    return;
  }

  if (opacity <= 0.02) return;

  if (options.weaponId === 'gauntlets') {
    const drawHand = (socket: SocketPoint, isOff: boolean): void => {
      const foreAng = resolveForearmAngle(options.frame, socket, options.facing, isOff);
      resetWeaponBuffer();
      rasterizeFittedGauntlet(foreAng, !isOff, 1.0);
      flushWeaponBuffer(
        compositor,
        toPx(socket.x) + oxPx,
        toPx(socket.y) + oyPx,
        options.facing,
        options.biomeRimHex,
        1.0,
        hitFlash,
        ghostTint,
        ghostAlpha,
        null,
        opacity,
        glowMixHex,
        glowMixAmount,
        heresySteelAlpha,
      );
    };
    const which = options.activeGauntletHand ?? 'both';
    if (which === 'off' || which === 'both') drawHand(options.sockets.hand_off, true);
    if (which === 'main' || which === 'both') drawHand(options.sockets.hand_main, false);
    return;
  }

  const state: WeaponPerspectiveState = options.perspectiveState ?? 'profile';

  if ((options.weaponId === 'greatsword' || options.weaponId === 'spear') && options.customOriginX === undefined) {
    const singleHandSpear = options.weaponId === 'spear' && options.frame?.singleHandWeapon === true;
    const isHorizSpear = options.weaponId === 'spear' && !singleHandSpear && state === 'horizontal_forehand';
    let originX = options.sockets.hand_main.x;
    let originY = options.sockets.hand_main.y;
    resetWeaponBuffer();
    if (options.weaponId === 'greatsword') {
      const axis = computeTwoHandPommelAxis(options.sockets.hand_main, options.sockets.hand_off, options.facing);
      originX = axis.originX;
      originY = axis.originY;
      rasterizeGreatswordState(axis.angleRad, state, axis.gripLenPx, 1.0);
    } else if (singleHandSpear) {
      rasterizeSpearState(options.swingAngleOffsetRad ?? -0.48, state, 1.0, options.frame?.weaponGripShiftPx ?? 0);
    } else if (isHorizSpear) {
      const hAxis = computeSpearHorizontalSweepAxis(options.sockets.hand_main, options.sockets.hand_off, options.facing);
      rasterizeSpearState(hAxis.vy, state, 1.0, options.frame?.weaponGripShiftPx ?? 0, hAxis.vx);
    } else {
      const axis = computePolearmShaftAxis(options.sockets.hand_main, options.sockets.hand_off, options.facing);
      originX = axis.originX;
      originY = axis.originY;
      rasterizeSpearState(axis.angleRad, state, 1.0, options.frame?.weaponGripShiftPx ?? 0);
    }
    const floorY = options.burialFloorY ?? options.frame?.floorY ?? FLOOR_Y;
    const clipY =
      options.allowFloorBurial === true || options.weaponId === 'spear' || options.weaponId === 'greatsword'
        ? toPx(floorY) + oyPx
        : toPx(floorY + 2) + oyPx;
    flushWeaponBuffer(
      compositor,
      toPx(originX) + oxPx,
      toPx(originY) + oyPx,
      options.facing,
      options.biomeRimHex,
      1.0,
      hitFlash,
      ghostTint,
      ghostAlpha,
      clipY,
      opacity,
      glowMixHex,
      glowMixAmount,
      heresySteelAlpha,
    );
    return;
  }

  const hand = options.sockets.hand_main;
  const originX = options.customOriginX !== undefined ? options.customOriginX : hand.x;
  const originY = options.customOriginY !== undefined ? options.customOriginY : hand.y;
  const baseAng = getBaseWeaponAngle(options.weaponId, hand, options.facing);
  const angleRad =
    options.weaponId !== 'sword' &&
    options.weaponId !== 'axe' &&
    (state === 'horizontal_forehand' || state === 'horizontal_backhand')
      ? (options.aimElevationRad ?? 0) * 0.5
      : baseAng + (options.aimElevationRad ?? 0) + (options.swingAngleOffsetRad ?? 0);

  resetWeaponBuffer();
  if (options.weaponId === 'sword') rasterizeSwordState(angleRad, state, 1.0);
  else if (options.weaponId === 'axe') rasterizeAxeState(angleRad, state, 8, 1.0, options.flipWeaponEdge === true);
  else if (options.weaponId === 'greatsword') rasterizeGreatswordState(angleRad, state, 10, 1.0);
  else rasterizeSpearState(angleRad, state, 1.0);

  const clipY =
    options.allowFloorBurial === true
      ? toPx(options.burialFloorY ?? options.frame?.floorY ?? FLOOR_Y) + oyPx
      : options.weaponId === 'axe'
        ? toPx(options.frame?.floorY ?? FLOOR_Y) + oyPx
        : null;

  flushWeaponBuffer(
    compositor,
    toPx(originX) + oxPx,
    toPx(originY) + oyPx,
    options.facing,
    options.biomeRimHex,
    1.0,
    hitFlash,
    ghostTint,
    ghostAlpha,
    clipY,
    opacity,
    glowMixHex,
    glowMixAmount,
    heresySteelAlpha,
  );
  renderOffhandPropSocket(
    compositor,
    options.offhandProp,
    options.sockets,
    options.facing,
    options.biomeRimHex,
    'hand_off',
    0,
    ox,
    oy,
    opacity,
  );
}

export function renderPinnedWorldWeapon(
  compositor: DualBufferCompositor,
  options: PinnedWorldWeaponRenderOptions,
): void {
  if (isRangedWeaponId(options.weaponId)) {
    renderPinnedRangedSurrenderProp(compositor, options);
    return;
  }
  const oxPx = toPx((options.offsetX ?? 0) + (options.pryTremorPx ?? 0));
  const oyPx = toPx(options.offsetY ?? 0);
  const floorY = options.floorY ?? FLOOR_Y;
  const clipY = options.allowFloorBurial === true ? toPx(floorY) + oyPx : null;
  resetWeaponBuffer();
  if (options.weaponId === 'sword') rasterizeSwordState(options.angleRad, 'profile', 1.0);
  else if (options.weaponId === 'axe') rasterizeAxeState(options.angleRad, 'profile', 10, 1.0);
  else if (options.weaponId === 'greatsword') rasterizeGreatswordState(options.angleRad, 'profile', 10, 1.0);
  else if (options.weaponId === 'spear') rasterizeSpearState(options.angleRad, 'profile', 1.0, options.gripShiftPx ?? 0);
  else rasterizeFittedGauntlet(options.angleRad, false, 1.0);
  flushWeaponBuffer(
    compositor,
    toPx(options.worldX) + oxPx,
    toPx(options.worldY) + oyPx,
    options.facing,
    options.biomeRimHex,
    1.0,
    options.hitFlashHex ?? null,
    null,
    0,
    clipY,
  );
}

export function renderDroppedMeleeWeapon(
  compositor: DualBufferCompositor,
  weaponId: MeleeWeaponId,
  x: number,
  y: number,
  angleRad: number,
  facing: FacingDirection,
  biomeRimHex: string,
  offsetX = 0,
  offsetY = 0,
): void {
  const oyPx = toPx(offsetY);
  resetWeaponBuffer();
  if (weaponId === 'sword') rasterizeSwordState(angleRad, 'profile', 1.0);
  else if (weaponId === 'axe') rasterizeAxeState(angleRad, 'profile', 10, 1.0);
  else if (weaponId === 'greatsword') rasterizeGreatswordState(angleRad, 'profile', 10, 1.0);
  else if (weaponId === 'spear') rasterizeSpearState(angleRad, 'profile', 1.0);
  else rasterizeFittedGauntlet(angleRad, false, 1.0);
  flushWeaponBuffer(
    compositor,
    toPx(x) + toPx(offsetX),
    toPx(y) + oyPx,
    facing,
    biomeRimHex,
    0.88,
    null,
    null,
    0,
    INTERNAL_FLOOR_Y + oyPx,
  );
}
