import type { WeaponId } from '../../core/combat/combat_types.ts';
import { ARENA_FLOOR_Y } from '../../data/biomes.ts';
import { type BowTensionState, solveBowTensionState } from '../physics/ranged_contact_solver.ts';
import {
  BOW_BRACE_OFFSET_PX, BOW_HALF_SPAN_PX, BOW_LIMB_FLEX_K_PX,
  type BowWeaponVisual, renderBowWeapon,
} from './bow_fx.ts';
import { DEFAULT_HERO_VFX_PROFILE } from './clips/clip_contracts.ts';
import {
  ASTRAL_ORB_SURRENDER_DIM_END_MS, ASTRAL_ORB_SURRENDER_DIM_START_MS, ASTRAL_ORB_SURRENDER_EMBER_CORE,
  BOW_SURRENDER_PROP_ANGLE_RAD, BOW_SURRENDER_ROTATE_END_MS, BOW_SURRENDER_ROTATE_START_MS,
  DAGGERS_SURRENDER_CROSS_HALF_OFFSET, TOME_SURRENDER_FLAT_END_MS, TOME_SURRENDER_FLAT_START_MS,
  WAND_SURRENDER_EXTINGUISH_END_MS, WAND_SURRENDER_EXTINGUISH_START_MS,
  WAND_SURRENDER_RELEASE_MS, WAND_SURRENDER_SMOKE_END_MS, WAND_SURRENDER_SMOKE_START_MS,
} from './clips/ranged_surrender_clips.ts';
import { type DualBufferCompositor, FLOOR_Y, hexToAbgr, snapPx, toPx } from './compositor.ts';
import { paintDaggerBlade } from './daggers_fx.ts';
import type { FacingDirection, SkeletonSockets, SocketPoint } from './skeleton_types.ts';
import { rasterizeFlatClosedTome } from './tome_book_fx.ts';
import { getWandMuzzleWorld, rasterizeWandState } from './wand_fx.ts';
import { flushWeaponBuffer, resetWeaponBuffer } from './weapon_states.ts';

export interface WandSurrenderSmokeSample {
  readonly x: number;
  readonly y: number;
  readonly colorHex: string;
  readonly alpha: number;
}

export interface PinnedRangedSurrenderPropOptions {
  readonly weaponId: WeaponId;
  readonly worldX: number;
  readonly worldY: number;
  readonly angleRad: number;
  readonly facing: FacingDirection;
  readonly biomeRimHex: string;
  readonly floorY?: number | undefined;
  readonly surrenderElapsedMs?: number | undefined;
  readonly offsetX?: number | undefined;
  readonly offsetY?: number | undefined;
  readonly hitFlashHex?: string | null | undefined;
}

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);
const smoothstep01 = (v: number): number => {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
};
const easeInOutCubic = (v: number): number => {
  const t = clamp01(v);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) * 0.5;
};

const SMOKE_COLORS_HEX = ['#e2dfeb', '#c7c2d4', '#9b93a8', '#736c82'] as const;
const SMOKE_COLORS_ABGR = [
  hexToAbgr('#e2dfeb'),
  hexToAbgr('#c7c2d4'),
  hexToAbgr('#9b93a8'),
  hexToAbgr('#736c82'),
] as const;

const bowTensionScratch: BowTensionState = {
  drawClamped: 0, limbFlexPx: 0, upperTipX: 0, upperTipY: 0, lowerTipX: 0, lowerTipY: 0,
  nockX: 0, nockY: 0, upperStringLenPx: 0, lowerStringLenPx: 0, stringHalfAngleRad: 0,
};

const ZERO_SOCKET: SocketPoint = { x: 0, y: 0, angleRad: 0 };
const DUMMY_SOCKETS: SkeletonSockets = {
  head: ZERO_SOCKET, torso: ZERO_SOCKET, shoulder_l: ZERO_SOCKET, shoulder_r: ZERO_SOCKET,
  hand_main: ZERO_SOCKET, hand_off: ZERO_SOCKET, muzzle: ZERO_SOCKET, back_holster: ZERO_SOCKET,
  hurtbox: { x: 0, y: 0, width: 0, height: 0, centerX: 0, centerY: 0 }, feet: ZERO_SOCKET,
};

const bowVisualScratch: {
  gripX: number; gripY: number; handMainX: number; handMainY: number; aimAngleRad: number;
  draw: number; drawPx: number; stringHooked: boolean; limbFlexPx: number;
  upperTipX: number; upperTipY: number; lowerTipX: number; lowerTipY: number;
  nockX: number; nockY: number; releaseActive: boolean; releaseWaveOffsetPx: number;
  releaseEnvelopePx: number; isSnapped: boolean; nockedArrowVisible: boolean;
  summonProgress: number; isCritOverdrive: boolean; isHeavyCritArrow: boolean; broadheadGlintProgress: number;
} = {
  gripX: 0, gripY: 0, handMainX: 0, handMainY: 0, aimAngleRad: 0,
  draw: 0, drawPx: 0, stringHooked: false, limbFlexPx: 0,
  upperTipX: 0, upperTipY: 0, lowerTipX: 0, lowerTipY: 0,
  nockX: 0, nockY: 0, releaseActive: false, releaseWaveOffsetPx: 0,
  releaseEnvelopePx: 0, isSnapped: false, nockedArrowVisible: false,
  summonProgress: 0, isCritOverdrive: false, isHeavyCritArrow: false, broadheadGlintProgress: 0,
};

export function getWandSurrenderTipEmber(elapsedMs: number): number {
  const t = Number.isFinite(elapsedMs) ? elapsedMs : 0;
  if (t <= WAND_SURRENDER_EXTINGUISH_START_MS) return 1;
  if (t >= WAND_SURRENDER_EXTINGUISH_END_MS) return 0;
  return 1 - smoothstep01((t - WAND_SURRENDER_EXTINGUISH_START_MS) / (WAND_SURRENDER_EXTINGUISH_END_MS - WAND_SURRENDER_EXTINGUISH_START_MS));
}

export function getTomeSurrenderFlatLayT(elapsedMs: number): number {
  const t = Number.isFinite(elapsedMs) ? elapsedMs : 0;
  if (t <= TOME_SURRENDER_FLAT_START_MS) return 0;
  if (t >= TOME_SURRENDER_FLAT_END_MS) return 1;
  return easeInOutCubic((t - TOME_SURRENDER_FLAT_START_MS) / (TOME_SURRENDER_FLAT_END_MS - TOME_SURRENDER_FLAT_START_MS));
}

export function getBowSurrenderAimRad(elapsedMs: number): number {
  const t = Number.isFinite(elapsedMs) ? elapsedMs : 0;
  const start = -0.06;
  if (t <= BOW_SURRENDER_ROTATE_START_MS) return start;
  if (t >= BOW_SURRENDER_ROTATE_END_MS) return BOW_SURRENDER_PROP_ANGLE_RAD;
  const u = easeInOutCubic((t - BOW_SURRENDER_ROTATE_START_MS) / (BOW_SURRENDER_ROTATE_END_MS - BOW_SURRENDER_ROTATE_START_MS));
  return start + (BOW_SURRENDER_PROP_ANGLE_RAD - start) * u;
}

export function getAstralOrbSurrenderDimT(elapsedMs: number): number {
  const t = Number.isFinite(elapsedMs) ? elapsedMs : 0;
  if (t <= ASTRAL_ORB_SURRENDER_DIM_START_MS) return 0;
  if (t >= ASTRAL_ORB_SURRENDER_DIM_END_MS) return 1;
  return smoothstep01((t - ASTRAL_ORB_SURRENDER_DIM_START_MS) / (ASTRAL_ORB_SURRENDER_DIM_END_MS - ASTRAL_ORB_SURRENDER_DIM_START_MS));
}

export function getAstralOrbSurrenderGlowIntensity(elapsedMs: number): number {
  const dimT = getAstralOrbSurrenderDimT(elapsedMs);
  return 0.36 * (1 - dimT) + 0.07 * dimT;
}

export function getAstralOrbSurrenderCoreIntensity(elapsedMs: number): number {
  const dimT = getAstralOrbSurrenderDimT(elapsedMs);
  return 1 * (1 - dimT) + ASTRAL_ORB_SURRENDER_EMBER_CORE * dimT;
}

export function sampleWandSurrenderSmokeCurl(
  elapsedMs: number,
  tipX: number,
  tipY: number,
  facing: FacingDirection,
): readonly WandSurrenderSmokeSample[] {
  const t = Number.isFinite(elapsedMs) ? elapsedMs : -1;
  if (t < WAND_SURRENDER_SMOKE_START_MS) return [];
  const fadeIn = clamp01((t - WAND_SURRENDER_SMOKE_START_MS) / 140);
  const tailFade = t <= WAND_SURRENDER_SMOKE_END_MS
    ? 1
    : Math.max(0.28, 1 - clamp01((t - WAND_SURRENDER_SMOKE_END_MS) / 900) * 0.72);
  const env = fadeIn * tailFade;
  if (env <= 0.04) return [];

  const phase = (t - WAND_SURRENDER_SMOKE_START_MS) * 0.0042;
  const grow = clamp01((t - WAND_SURRENDER_SMOKE_START_MS) / 480);
  const samples: WandSurrenderSmokeSample[] = [];
  for (let i = 0; i < 9; i += 1) {
    const segU = i / 8;
    const rise = 1.4 + segU * (6.5 + grow * 5.8);
    const curlX = Math.sin(segU * Math.PI * 2.1 - phase) * (0.9 + segU * 1.9) * facing;
    const cIdx = Math.min(SMOKE_COLORS_HEX.length - 1, Math.floor(segU * SMOKE_COLORS_HEX.length));
    samples.push({
      x: tipX + curlX,
      y: Math.min(ARENA_FLOOR_Y - 1, tipY - rise),
      colorHex: SMOKE_COLORS_HEX[cIdx] ?? '#9b93a8',
      alpha: clamp01(env * (0.88 - segU * 0.56)),
    });
  }
  return samples;
}

export function renderWandSurrenderSmokeCurl(
  compositor: DualBufferCompositor,
  elapsedMs: number,
  tipX: number,
  tipY: number,
  facing: FacingDirection,
  offsetX = 0,
  offsetY = 0,
): void {
  const t = Number.isFinite(elapsedMs) ? elapsedMs : -1;
  if (t < WAND_SURRENDER_SMOKE_START_MS) return;
  const fadeIn = clamp01((t - WAND_SURRENDER_SMOKE_START_MS) / 140);
  const tailFade = t <= WAND_SURRENDER_SMOKE_END_MS
    ? 1
    : Math.max(0.28, 1 - clamp01((t - WAND_SURRENDER_SMOKE_END_MS) / 900) * 0.72);
  const env = fadeIn * tailFade;
  if (env <= 0.04) return;

  const oxPx = toPx(offsetX);
  const oyPx = toPx(offsetY);
  const phase = (t - WAND_SURRENDER_SMOKE_START_MS) * 0.0042;
  const grow = clamp01((t - WAND_SURRENDER_SMOKE_START_MS) / 480);
  for (let i = 0; i < 9; i += 1) {
    const segU = i / 8;
    const rise = 1.4 + segU * (6.5 + grow * 5.8);
    const curlX = Math.sin(segU * Math.PI * 2.1 - phase) * (0.9 + segU * 1.9) * facing;
    const cIdx = Math.min(SMOKE_COLORS_ABGR.length - 1, Math.floor(segU * SMOKE_COLORS_ABGR.length));
    const py = Math.min(ARENA_FLOOR_Y - 1, tipY - rise);
    compositor.blendPixel(
      snapPx(toPx(tipX + curlX) + oxPx),
      snapPx(toPx(py) + oyPx),
      SMOKE_COLORS_ABGR[cIdx] ?? SMOKE_COLORS_ABGR[2],
      clamp01(env * (0.88 - segU * 0.56)),
    );
  }
}

export function renderHeldRangedSurrenderFx(
  compositor: DualBufferCompositor,
  weaponId: WeaponId | null,
  elapsedMs: number,
  handMainX: number,
  handMainY: number,
  angleRad: number,
  facing: FacingDirection,
  offsetX = 0,
  offsetY = 0,
): void {
  if (weaponId !== 'wand' || elapsedMs < WAND_SURRENDER_SMOKE_START_MS || elapsedMs >= WAND_SURRENDER_RELEASE_MS) {
    return;
  }
  const tip = getWandMuzzleWorld(handMainX, handMainY, angleRad, facing);
  renderWandSurrenderSmokeCurl(compositor, elapsedMs, tip.x, tip.y, facing, offsetX, offsetY);
}

export function renderPinnedRangedSurrenderProp(
  compositor: DualBufferCompositor,
  options: PinnedRangedSurrenderPropOptions,
): void {
  const ox = options.offsetX ?? 0;
  const oy = options.offsetY ?? 0;
  const oxPx = toPx(ox);
  const oyPx = toPx(oy);
  const floorY = options.floorY ?? FLOOR_Y;
  const clipY = toPx(floorY) + oyPx;
  const hitFlash = options.hitFlashHex ?? null;

  if (options.weaponId === 'wand') {
    resetWeaponBuffer();
    rasterizeWandState(options.angleRad, 1.0, 0, false);
    flushWeaponBuffer(
      compositor, toPx(options.worldX) + oxPx, toPx(options.worldY) + oyPx,
      options.facing, options.biomeRimHex, 0.96, hitFlash, null, 0, clipY,
    );
    const tip = getWandMuzzleWorld(options.worldX, options.worldY, options.angleRad, options.facing);
    renderWandSurrenderSmokeCurl(
      compositor, options.surrenderElapsedMs ?? WAND_SURRENDER_RELEASE_MS,
      tip.x, tip.y, options.facing, ox, oy,
    );
    return;
  }

  if (options.weaponId === 'tome') {
    resetWeaponBuffer();
    rasterizeFlatClosedTome(1.0, 1.0);
    flushWeaponBuffer(
      compositor, toPx(options.worldX) + oxPx, toPx(options.worldY) + oyPx,
      options.facing, options.biomeRimHex, 0.96, hitFlash, null, 0, clipY,
    );
    return;
  }

  if (options.weaponId === 'bow') {
    const worldAim = options.facing === 1 ? options.angleRad : Math.PI - options.angleRad;
    const t = solveBowTensionState(
      {
        gripX: options.worldX, gripY: options.worldY, aimAngleRad: worldAim, draw: 0,
        handMainX: options.worldX, handMainY: options.worldY,
        halfSpanPx: BOW_HALF_SPAN_PX, kBowPx: BOW_LIMB_FLEX_K_PX, braceOffsetPx: BOW_BRACE_OFFSET_PX,
      },
      bowTensionScratch,
    );
    bowVisualScratch.gripX = options.worldX;
    bowVisualScratch.gripY = options.worldY;
    bowVisualScratch.handMainX = t.nockX;
    bowVisualScratch.handMainY = t.nockY;
    bowVisualScratch.aimAngleRad = worldAim;
    bowVisualScratch.draw = 0;
    bowVisualScratch.drawPx = 0;
    bowVisualScratch.stringHooked = false;
    bowVisualScratch.limbFlexPx = 0;
    bowVisualScratch.upperTipX = t.upperTipX;
    bowVisualScratch.upperTipY = t.upperTipY;
    bowVisualScratch.lowerTipX = t.lowerTipX;
    bowVisualScratch.lowerTipY = t.lowerTipY;
    bowVisualScratch.nockX = t.nockX;
    bowVisualScratch.nockY = t.nockY;
    bowVisualScratch.releaseActive = false;
    bowVisualScratch.releaseWaveOffsetPx = 0;
    bowVisualScratch.releaseEnvelopePx = 0;
    bowVisualScratch.isSnapped = false;
    bowVisualScratch.nockedArrowVisible = false;
    bowVisualScratch.summonProgress = 0;
    bowVisualScratch.isCritOverdrive = false;
    bowVisualScratch.isHeavyCritArrow = false;
    bowVisualScratch.broadheadGlintProgress = 0;
    renderBowWeapon(compositor, {
      sockets: DUMMY_SOCKETS, facing: options.facing, biomeRimHex: options.biomeRimHex, slot: 'equipped',
      bowState: bowVisualScratch as BowWeaponVisual, angleRad: options.angleRad,
      offsetX: ox, offsetY: oy, hitFlashHex: hitFlash, opacity: 1,
    });
    return;
  }

  if (options.weaponId === 'throwing_daggers') {
    const a = options.angleRad;
    const dx = Math.cos(a) * DAGGERS_SURRENDER_CROSS_HALF_OFFSET * options.facing;
    const dy = Math.sin(a) * DAGGERS_SURRENDER_CROSS_HALF_OFFSET;
    const gripAX = options.worldX - dx;
    const gripBX = options.worldX + dx;
    const gripY = options.worldY - dy;
    const angA = options.facing === 1 ? a : Math.PI - a;
    const angB = options.facing === 1 ? Math.PI - a : a;
    paintDaggerBlade(
      compositor, toPx(gripBX) + oxPx, toPx(gripY) + oyPx, angB, 1.0, false, false, 1.0,
      DEFAULT_HERO_VFX_PROFILE, clipY, hitFlash ? hexToAbgr(hitFlash) : null,
    );
    paintDaggerBlade(
      compositor, toPx(gripAX) + oxPx, toPx(gripY) + oyPx, angA, 1.0, false, false, 1.0,
      DEFAULT_HERO_VFX_PROFILE, clipY, hitFlash ? hexToAbgr(hitFlash) : null,
    );
  }
}
