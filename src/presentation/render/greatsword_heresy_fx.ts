import { ARENA_FLOOR_Y } from '../../data/biomes.ts';
import {
  type DualBufferCompositor,
  INTERNAL_FLOOR_Y,
  RENDER_SCALE,
  hexToAbgr,
  snapPx,
  toPx,
} from './compositor.ts';
import {
  type HeresyVisualTier,
  OBSIDIAN_CRIMSON_ABGR,
  isHeresyActive,
  renderHeresyArcCrackle,
  resolveHeresyRimAbgr,
} from './heresy_vfx.ts';
import type { FacingDirection, SkeletonArchetypeId } from './skeleton_types.ts';

export interface GreatswordCrescentWaveVisual {
  readonly active: boolean;
  readonly headX: number;
  readonly centerY: number;
  readonly halfHeightPx: number;
  readonly facing: FacingDirection;
  readonly progress: number;
  readonly impactProgress: number;
  readonly tier: HeresyVisualTier;
  readonly simTimeMs: number;
  readonly seed: number;
}

export interface GreatswordCrescentMetrics {
  readonly centerY: number;
  readonly halfHeightPx: number;
  readonly fullHeightPx: number;
}

const STREAK_V_SLOTS = new Float32Array([-0.78, -0.48, -0.18, 0.14, 0.44, 0.74]);
const STREAK_LEN_MULT = new Float32Array([0.74, 0.96, 1.12, 1.06, 0.9, 0.68]);
const WAKE_GRIT_ABGR = hexToAbgr('#9b93a8');
const WAKE_STONE_ABGR = hexToAbgr('#c6d4e1');

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);

// Archetype-scaled crescent span: ~36px on Humanoid up to ~56px on ColossalPinnacle, clear of cinema bar & floor
export function resolveGreatswordCrescentMetrics(
  archetype: SkeletonArchetypeId,
  floorY: number = ARENA_FLOOR_Y,
): GreatswordCrescentMetrics {
  const fullHeightPx =
    archetype === 'ColossalPinnacle'
      ? 56
      : archetype === 'HeavyBrute'
        ? 45
        : archetype === 'ClockworkConstruct'
          ? 44
          : archetype === 'FloatingCaster'
            ? 42
            : 36;
  const halfHeightPx = fullHeightPx * 0.5;
  const bottomMarginPx = 3;
  const centerY = floorY - bottomMarginPx - halfHeightPx;
  return { centerY, halfHeightPx, fullHeightPx };
}

export function renderGreatswordCrescentWave(
  compositor: DualBufferCompositor,
  wave: GreatswordCrescentWaveVisual,
  ox = 0,
  oy = 0,
): void {
  if (!wave.active) return;
  const tier: HeresyVisualTier = isHeresyActive(wave.tier) ? wave.tier : 'heresy';
  const p = clamp01(wave.progress);
  const fade = p < 0.1
    ? 0.72 + (p / 0.1) * 0.28
    : p <= 0.5
      ? 1
      : Math.pow(clamp01(1 - (p - 0.5) / 0.5), 1.3);
  if (fade <= 0.03) return;

  const oxPx = toPx(ox);
  const oyPx = toPx(oy);
  const maxY = INTERNAL_FLOOR_Y + oyPx;
  const topBarPx = compositor.height <= 300 ? 32 : 41;
  const minY = compositor.bufferOriginY + topBarPx + oyPx;

  const headPx = toPx(wave.headX) + oxPx;
  const centerPy = toPx(wave.centerY) + oyPx;
  const halfHPx = Math.max(16, snapPx(wave.halfHeightPx * RENDER_SCALE));
  const f = wave.facing;

  const dissU = clamp01((p - 0.34) / 0.66);
  const impactFlash = p >= wave.impactProgress - 0.04 && p <= wave.impactProgress + 0.1 ? 1 : 0;
  const curveDepthPx = Math.max(12, snapPx(halfHPx * (0.68 + dissU * 0.18)));
  const baseThick = (tier === 'arch_heresy' ? 10.5 : 9.2) * RENDER_SCALE;
  const maxThickPx = Math.max(3, baseThick * (1 - dissU * 0.58) * (1 + impactFlash * 0.12));

  const rimCol = resolveHeresyRimAbgr(tier);
  const cg = tier === 'arch_heresy' ? 0 : 23;
  const cb = tier === 'arch_heresy' ? 40 : 43;
  const bloomScale = (tier === 'arch_heresy' ? 0.64 : 0.5) * fade;

  for (let dy = -halfHPx; dy <= halfHPx; dy += 1) {
    const py = centerPy + dy;
    if (py < minY || py > maxY) continue;
    const v = dy / halfHPx;
    const v2 = v * v;
    const profile = Math.max(0, 1 - v2);
    if (profile <= 0.01) continue;

    const leadX = headPx - f * curveDepthPx * v2;
    const thick = Math.max(1, maxThickPx * Math.pow(profile, 0.84));
    const maxStep = Math.ceil(thick);
    const hasVoidBand = thick >= 4.5 && dissU < 0.72;

    for (let step = 0; step <= maxStep; step += 1) {
      const u = step / Math.max(1, thick);
      const px = snapPx(leadX - f * step);
      let col: number;
      let alpha = fade;
      if (u <= 0.13) {
        col = OBSIDIAN_CRIMSON_ABGR.hotTip;
        alpha = Math.min(1, fade * 1.15);
      } else if (u <= 0.29) {
        col = rimCol;
      } else if (hasVoidBand && u <= 0.68) {
        col = u <= 0.35 || u >= 0.63 ? OBSIDIAN_CRIMSON_ABGR.voidDeep : OBSIDIAN_CRIMSON_ABGR.voidCore;
        alpha = Math.min(1, fade * 1.12);
      } else if (u <= 0.85) {
        col = u <= 0.77 ? OBSIDIAN_CRIMSON_ABGR.backGlowBright : OBSIDIAN_CRIMSON_ABGR.backGlowMid;
      } else {
        col = OBSIDIAN_CRIMSON_ABGR.backGlowDeep;
        alpha = fade * 0.78;
      }
      if (alpha >= 0.96) compositor.putPixel(px, py, col);
      else compositor.ditherPixel(px, py, col, alpha);
    }

    // Strict outer-rim lightBuf only (zero additive glow inside #08070d void core)
    const rimEnv = bloomScale * Math.pow(profile, 0.55);
    if (rimEnv > 0.02) {
      const frontBase = snapPx(leadX);
      compositor.addLightPixel(frontBase + f, py, 255, 241, 242, Math.min(0.68, rimEnv * 1.15));
      for (let fs = 2; fs <= 4; fs += 1) {
        const w = fs === 2 ? 0.62 : fs === 3 ? 0.32 : 0.14;
        compositor.addLightPixel(frontBase + f * fs, py, 255, cg, cb, rimEnv * w);
      }
      const backBase = snapPx(leadX - f * (maxStep + 1));
      for (let bs = 0; bs <= 2; bs += 1) {
        const w = bs === 0 ? 0.44 : bs === 1 ? 0.22 : 0.1;
        compositor.addLightPixel(backBase - f * bs, py, 255, cg, cb, rimEnv * w);
      }
    }
  }

  const streakAlpha = p < 0.14 ? (p / 0.14) * 0.55 : fade * (0.68 + dissU * 0.32);
  if (streakAlpha > 0.05) {
    const baseLenPx = snapPx((11 + dissU * 26) * RENDER_SCALE);
    for (let i = 0; i < STREAK_V_SLOTS.length; i += 1) {
      const sv = STREAK_V_SLOTS[i] ?? 0;
      const py = centerPy + snapPx(sv * halfHPx);
      if (py < minY || py > maxY - 1) continue;
      const sv2 = sv * sv;
      const startX = snapPx(headPx - f * (curveDepthPx * sv2 + maxThickPx * 0.85 * Math.pow(1 - sv2, 0.66)));
      const len = Math.max(4, snapPx(baseLenPx * (STREAK_LEN_MULT[i] ?? 1)));
      for (let s = 0; s < len; s += 1) {
        const su = s / len;
        const a = streakAlpha * (1 - su);
        if (a <= 0.04) break;
        const sx = startX - f * s;
        const col = su < 0.22 ? rimCol : su < 0.56 ? OBSIDIAN_CRIMSON_ABGR.backGlowBright : OBSIDIAN_CRIMSON_ABGR.backGlowMid;
        compositor.ditherPixel(sx, py, col, a);
        if (py + 1 <= maxY && su < 0.65) {
          compositor.ditherPixel(sx, py + 1, OBSIDIAN_CRIMSON_ABGR.voidCore, a * 0.85);
        }
      }
    }
  }

  const wakeLenPx = Math.max(8, snapPx((18 + p * 22) * RENDER_SCALE));
  const wakeHeadX = snapPx(headPx - f * (curveDepthPx * 0.86));
  for (let s = 0; s < wakeLenPx; s += 1) {
    const wu = s / wakeLenPx;
    const a = fade * (1 - wu);
    if (a <= 0.05) break;
    const wx = wakeHeadX - f * s;
    const gritCol = s % 5 === 0 ? WAKE_STONE_ABGR : s % 2 === 0 ? WAKE_GRIT_ABGR : OBSIDIAN_CRIMSON_ABGR.backGlowMid;
    if (maxY - 1 >= minY) compositor.ditherPixel(wx, maxY - 1, gritCol, a * 0.9);
    if (maxY >= minY && s % 2 === 0) compositor.ditherPixel(wx, maxY, OBSIDIAN_CRIMSON_ABGR.voidCore, a * 0.85);
    if (maxY - 2 >= minY && s % 3 === 0 && wu < 0.65) {
      compositor.ditherPixel(wx, maxY - 2, wu < 0.28 ? rimCol : WAKE_GRIT_ABGR, a * 0.72);
    }
  }

  if (fade > 0.16) {
    renderHeresyArcCrackle(compositor, {
      mode: 'local',
      originX: wave.headX - f * 7.5,
      originY: wave.centerY,
      radiusPx: Math.min(20, wave.halfHeightPx * 0.72),
      tier,
      seed: wave.seed,
      simTimeMs: wave.simTimeMs,
      lifeProgress: p,
      forkCount: tier === 'arch_heresy' ? 2 : 1,
      alpha: Math.min(1, fade * 1.05),
      offsetX: ox,
      offsetY: oy,
      clampAboveFloor: true,
    });
  }
}
