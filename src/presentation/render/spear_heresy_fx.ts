import { ARENA_FLOOR_Y } from '../../data/biomes.ts';
import {
  type DualBufferCompositor,
  INTERNAL_FLOOR_Y,
  RENDER_SCALE,
  snapPx,
  toPx,
  toSize,
} from './compositor.ts';
import { renderFloorBurialEntrySlit } from './flourish_fx.ts';
import {
  type HeresyVisualTier,
  OBSIDIAN_CRIMSON_ABGR,
  drawObsidianHotTipGlow,
  drawObsidianRimGlowSegment,
  isHeresyActive,
  renderHeresyArcCrackle,
  resolveHeresyRimAbgr,
} from './heresy_vfx.ts';
import { flushWeaponBuffer, rasterizeSpearState, resetWeaponBuffer } from './weapon_states.ts';

export type SpearHeresyFxMode = 'none' | 'flight' | 'pinned' | 'dissolving';

export interface SpearHeresyFxVisual {
  readonly active: boolean;
  readonly mode: SpearHeresyFxMode;
  readonly x: number;
  readonly y: number;
  readonly prevX: number;
  readonly prevY: number;
  readonly prev2X: number;
  readonly prev2Y: number;
  readonly angleRad: number;
  readonly prevAngleRad: number;
  readonly prev2AngleRad: number;
  readonly twangAngleRad: number;
  readonly twangIntensity: number;
  readonly motionBlurStreakPx: number;
  readonly flightProgress: number;
  readonly hangGlowIntensity: number;
  readonly diveIntensity: number;
  readonly entryX: number;
  readonly floorY: number;
  readonly slitHalfWidthPx: number;
  readonly showBurialSlit: boolean;
  readonly shaftOpacity: number;
  readonly shaftLengthScale: number;
  readonly tier: HeresyVisualTier;
  readonly simTimeMs: number;
  readonly seed: number;
  readonly biomeRimHex: string;
}

const SPEAR_FLIGHT_GRIP_SHIFT_PX = 10;
const SPEAR_PIN_ENTRY_U_PX = 35.8;

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);

function drawFloorClampedLine(
  compositor: DualBufferCompositor,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  abgr: number,
  alpha: number,
  maxY: number,
): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps;
    const py = snapPx(y0 + dy * u);
    if (py > maxY) continue;
    const px = snapPx(x0 + dx * u);
    if (alpha >= 0.96) compositor.putPixel(px, py, abgr);
    else compositor.ditherPixel(px, py, abgr, alpha);
  }
}

function renderJavelinApexHangGlint(
  compositor: DualBufferCompositor,
  tipPxX: number,
  tipPxY: number,
  intensity: number,
  maxY: number,
  tier: HeresyVisualTier,
): void {
  if (intensity <= 0.06 || tipPxY > maxY) return;
  const arm = Math.max(5, toSize(6.4 + intensity * 7.2, 5));
  const diag = Math.max(3, snapPx(arm * 0.48));
  const rimCol = resolveHeresyRimAbgr(tier);
  drawFloorClampedLine(compositor, tipPxX - arm, tipPxY, tipPxX + arm, tipPxY, rimCol, 0.96 * intensity, maxY);
  drawFloorClampedLine(compositor, tipPxX, tipPxY - arm, tipPxX, tipPxY + arm, rimCol, 0.96 * intensity, maxY);
  drawFloorClampedLine(compositor, tipPxX - diag, tipPxY - diag, tipPxX + diag, tipPxY + diag, OBSIDIAN_CRIMSON_ABGR.hotTip, 0.92 * intensity, maxY);
  drawFloorClampedLine(compositor, tipPxX - diag, tipPxY + diag, tipPxX + diag, tipPxY - diag, OBSIDIAN_CRIMSON_ABGR.hotTip, 0.92 * intensity, maxY);
  compositor.fillRect(snapPx(tipPxX) - 1, Math.min(maxY, snapPx(tipPxY) - 1), 3, 3, OBSIDIAN_CRIMSON_ABGR.hotTip);
  drawObsidianHotTipGlow(compositor, tipPxX, tipPxY, 0.92 * intensity, 3, maxY);
}

function renderJavelinFlightStreak(
  compositor: DualBufferCompositor,
  fx: SpearHeresyFxVisual,
  oxPx: number,
  oyPx: number,
  maxY: number,
  tier: HeresyVisualTier,
): void {
  const ca = Math.cos(fx.angleRad);
  const sa = Math.sin(fx.angleRad);
  const nx = -sa;
  const ny = ca;
  const tipDistPx = (45.5 - SPEAR_FLIGHT_GRIP_SHIFT_PX) * RENDER_SCALE;
  const tipPxX = toPx(fx.x) + oxPx + ca * tipDistPx;
  const tipPxY = toPx(fx.y) + oyPx + sa * tipDistPx;
  const dive = clamp01(fx.diveIntensity);
  const speedScale = 0.28 + 0.72 * Math.max(dive, clamp01(fx.motionBlurStreakPx / 18));
  const buttDistPx = (25.0 + SPEAR_FLIGHT_GRIP_SHIFT_PX) * RENDER_SCALE;
  const streakLenPx =
    buttDistPx * (0.45 + 0.55 * speedScale) +
    tipDistPx +
    Math.max(12, Math.min(62, (12 + fx.motionBlurStreakPx * 2.6 + dive * 26) * RENDER_SCALE));
  const tailPxX = tipPxX - ca * streakLenPx;
  const tailPxY = tipPxY - sa * streakLenPx;
  const rimCol = resolveHeresyRimAbgr(tier);
  const halfRibbonPx = toSize((tier === 'arch_heresy' ? 3.2 : 2.6) + dive * 2.1, 2);

  for (let r = -halfRibbonPx; r <= halfRibbonPx; r += 1) {
    const ratio = Math.abs(r) / Math.max(1, halfRibbonPx);
    const lenFrac = Math.max(0.34, 1 - ratio * 0.5);
    const col =
      ratio < 0.34
        ? OBSIDIAN_CRIMSON_ABGR.voidCore
        : ratio < 0.7
          ? rimCol
          : OBSIDIAN_CRIMSON_ABGR.backGlowBright;
    const baseAlpha = (ratio < 0.45 ? 0.96 : 0.82 * (1 - ratio * 0.22)) * (0.45 + 0.55 * speedScale);
    const sx0 = tipPxX - ca * (streakLenPx * lenFrac) + nx * r;
    const sy0 = tipPxY - sa * (streakLenPx * lenFrac) + ny * r;
    const sx1 = tipPxX - ca * (ratio * 5) + nx * (r * 0.22);
    const sy1 = tipPxY - sa * (ratio * 5) + ny * (r * 0.22);
    drawFloorClampedLine(compositor, sx0, sy0, sx1, sy1, col, baseAlpha, maxY);
  }

  if (dive > 0.14) {
    const chevBack = (9 + dive * 5) * RENDER_SCALE;
    const chevHalf = (4.6 + dive * 2.2) * RENDER_SCALE;
    const tipBaseX = tipPxX - ca * 2;
    const tipBaseY = tipPxY - sa * 2;
    drawFloorClampedLine(
      compositor, tipBaseX, tipBaseY,
      tipBaseX - ca * chevBack + nx * chevHalf, tipBaseY - sa * chevBack + ny * chevHalf,
      OBSIDIAN_CRIMSON_ABGR.hotTip, 0.96 * dive, maxY,
    );
    drawFloorClampedLine(
      compositor, tipBaseX, tipBaseY,
      tipBaseX - ca * chevBack - nx * chevHalf, tipBaseY - sa * chevBack - ny * chevHalf,
      OBSIDIAN_CRIMSON_ABGR.hotTip, 0.96 * dive, maxY,
    );
  }

  drawObsidianRimGlowSegment(
    compositor, tailPxX, tailPxY, tipPxX, tipPxY,
    Math.max(1.4, halfRibbonPx * 0.42), halfRibbonPx + toSize(2.6 + dive * 1.4),
    tier, (tier === 'arch_heresy' ? 0.52 : 0.42) * (0.45 + 0.55 * speedScale), maxY,
  );
  drawObsidianHotTipGlow(compositor, tipPxX, tipPxY, 0.62 + dive * 0.24, 2, maxY);
  renderJavelinApexHangGlint(compositor, tipPxX, tipPxY, fx.hangGlowIntensity, maxY, tier);
}

// Strict native 640x360 stylized hang-then-dive javelin + scissored grounded floor pin (0 sub-floor pixels, 0 heap allocs)
export function renderSpearHeresyFx(
  compositor: DualBufferCompositor,
  fx: SpearHeresyFxVisual | null | undefined,
  ox = 0,
  oy = 0,
): void {
  if (!fx || !fx.active || fx.mode === 'none') return;
  const tier: HeresyVisualTier = isHeresyActive(fx.tier) ? fx.tier : 'heresy';
  const oxPx = toPx(ox);
  const oyPx = toPx(oy);
  const maxY = INTERNAL_FLOOR_Y + oyPx;
  const floorY = fx.floorY > 0 ? fx.floorY : ARENA_FLOOR_Y;

  if (fx.mode === 'flight') {
    const dive = clamp01(fx.diveIntensity);
    renderJavelinFlightStreak(compositor, fx, oxPx, oyPx, maxY, tier);
    if (dive > 0.18) {
      resetWeaponBuffer();
      rasterizeSpearState(fx.prev2AngleRad, 'thrust_lunge', 1.0, SPEAR_FLIGHT_GRIP_SHIFT_PX);
      flushWeaponBuffer(
        compositor, toPx(fx.prev2X) + oxPx, toPx(fx.prev2Y) + oyPx, 1, fx.biomeRimHex, 1.0,
        null, '#ff172b', 0.24 * dive, maxY, 0.24 * dive, null, 0, 0,
      );
      resetWeaponBuffer();
      rasterizeSpearState(fx.prevAngleRad, 'thrust_lunge', 1.0, SPEAR_FLIGHT_GRIP_SHIFT_PX);
      flushWeaponBuffer(
        compositor, toPx(fx.prevX) + oxPx, toPx(fx.prevY) + oyPx, 1, fx.biomeRimHex, 1.0,
        null, '#ff172b', 0.44 * dive, maxY, 0.44 * dive, null, 0, 0,
      );
    }
    resetWeaponBuffer();
    rasterizeSpearState(fx.angleRad, 'thrust_lunge', 1.0, SPEAR_FLIGHT_GRIP_SHIFT_PX);
    flushWeaponBuffer(
      compositor, toPx(fx.x) + oxPx, toPx(fx.y) + oyPx, 1, fx.biomeRimHex, 1.0,
      null, null, 0, maxY, 1.0, null, 0, 1.0,
    );
    const ca = Math.cos(fx.angleRad);
    const sa = Math.sin(fx.angleRad);
    renderHeresyArcCrackle(compositor, {
      mode: 'local',
      originX: fx.x - ca * 14,
      originY: fx.y - sa * 14,
      targetX: fx.x + ca * 26,
      targetY: fx.y + sa * 26,
      tier,
      seed: fx.seed,
      simTimeMs: fx.simTimeMs,
      lifeProgress: clamp01(0.18 + fx.flightProgress * 0.65),
      forkCount: tier === 'arch_heresy' ? 2 : 1,
      alpha: 0.92,
      offsetX: ox,
      offsetY: oy,
      clampAboveFloor: true,
    });
    return;
  }

  if (fx.showBurialSlit) {
    renderFloorBurialEntrySlit(compositor, fx.entryX, floorY, fx.slitHalfWidthPx + 1, ox, oy);
    const slitCx = toPx(fx.entryX) + oxPx;
    compositor.fillRect(slitCx - 4, maxY - 1, 9, 2, OBSIDIAN_CRIMSON_ABGR.voidCore);
    if (fx.mode === 'pinned') drawObsidianHotTipGlow(compositor, slitCx, maxY - 2, 0.56 * clamp01(fx.shaftOpacity), 2, maxY);
  }

  const opacity = clamp01(fx.shaftOpacity);
  if (opacity <= 0.03) return;

  const effAngle = fx.angleRad + fx.twangAngleRad;
  const scale = fx.shaftLengthScale > 0.5 ? fx.shaftLengthScale : 1.0;
  const entryU = SPEAR_PIN_ENTRY_U_PX * scale;
  const ca = Math.cos(effAngle);
  const sa = Math.sin(effAngle);
  const originX = fx.entryX - ca * entryU;
  const originY = floorY - sa * entryU;

  if (fx.mode === 'pinned' && fx.twangIntensity > 0.14) {
    const buttU = 25.0 * scale;
    const buttX = toPx(originX - ca * buttU) + oxPx;
    const buttY = toPx(originY - sa * buttU) + oyPx;
    const midX = toPx(originX + ca * (entryU * 0.45)) + oxPx;
    const midY = toPx(originY + sa * (entryU * 0.45)) + oyPx;
    const nx = -sa;
    const ny = ca;
    const spread = Math.max(1.2, fx.twangIntensity * 2.4 * RENDER_SCALE);
    const echoAlpha = Math.min(0.68, fx.twangIntensity * 0.72) * opacity;
    const rimCol = resolveHeresyRimAbgr(tier);
    drawFloorClampedLine(
      compositor, buttX + nx * spread, buttY + ny * spread,
      midX + nx * (spread * 0.35), midY + ny * (spread * 0.35), rimCol, echoAlpha, maxY,
    );
    drawFloorClampedLine(
      compositor, buttX - nx * spread, buttY - ny * spread,
      midX - nx * (spread * 0.35), midY - ny * (spread * 0.35), OBSIDIAN_CRIMSON_ABGR.voidCore, echoAlpha * 0.9, maxY,
    );
  }

  resetWeaponBuffer();
  rasterizeSpearState(effAngle, 'profile', scale, 0);
  flushWeaponBuffer(
    compositor, toPx(originX) + oxPx, toPx(originY) + oyPx, 1, fx.biomeRimHex, 1.0,
    null, null, 0, maxY, opacity, null, 0, opacity,
  );

  if (fx.mode === 'pinned') {
    const buttU = 23.0 * scale;
    const buttWorldX = originX - ca * buttU;
    const buttWorldY = originY - sa * buttU;
    const rimEndX = fx.entryX - ca * 4;
    const rimEndY = floorY - sa * 4;
    renderHeresyArcCrackle(compositor, {
      mode: 'local',
      originX: buttWorldX,
      originY: buttWorldY,
      targetX: rimEndX,
      targetY: rimEndY,
      tier,
      seed: fx.seed + 19,
      simTimeMs: fx.simTimeMs,
      lifeProgress: 0.56,
      forkCount: tier === 'arch_heresy' ? 2 : 1,
      alpha: 0.84 * opacity,
      offsetX: ox,
      offsetY: oy,
      clampAboveFloor: true,
    });
  }
}
