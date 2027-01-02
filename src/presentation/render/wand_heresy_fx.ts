import { DEFAULT_HERO_VFX_PROFILE, type HeroVfxProfile, resolveSlashPalette } from './clips/clip_contracts.ts';
import {
  type DualBufferCompositor, INK_CONTOUR_HEX, INTERNAL_FLOOR_Y, RENDER_SCALE,
  hexToAbgr, snapPx, toPx, toSize,
} from './compositor.ts';
import {
  type HeresyVisualTier, OBSIDIAN_CRIMSON_ABGR, drawObsidianHotTipGlow,
  drawObsidianRimGlowRing, isHeresyActive,
  renderHeresyArcCrackle, renderHeresyFinisherGlint, resolveHeresyRimAbgr,
} from './heresy_vfx.ts';

export const WAND_HERESY_RAIL_PEAK_OUTER_HALF_LOGICAL_PX = 8.8;
export const WAND_HERESY_RAIL_RING_COUNT = 3;
export const WAND_HERESY_FIREBALL_VOID_RADII_LOGICAL_PX: readonly [number, number, number] = [4.65, 5.35, 6.1];

export interface WandHeresyDartVisual {
  readonly tierIndex: 0 | 1 | 2; readonly x: number; readonly y: number;
  readonly angleRad: number; readonly progress: number;
}
export interface WandHeresyRingVisual {
  readonly tierIndex: 0 | 1 | 2; readonly x: number; readonly y: number;
  readonly pulsePhase: number; readonly intensity: number;
}
export interface WandHeresyFxVisual {
  readonly active: boolean; readonly darts: readonly WandHeresyDartVisual[]; readonly rings: readonly WandHeresyRingVisual[];
  readonly vortexActive: boolean; readonly vortexX: number; readonly vortexY: number; readonly vortexProgress: number;
  readonly glintActive: boolean; readonly glintProgress: number;
  readonly railActive: boolean; readonly railStartX: number; readonly railStartY: number;
  readonly railTargetX: number; readonly railTargetY: number; readonly railExitX: number; readonly railExitY: number;
  readonly railProgress: number;
  readonly smokeActive: boolean; readonly smokeX: number; readonly smokeY: number; readonly smokeProgress: number;
  readonly conductorTrailXY?: Float32Array | undefined;
  readonly conductorTrailCount?: number | undefined;
  readonly conductorTrailAlpha?: number | undefined;
  readonly tier: HeresyVisualTier; readonly simTimeMs: number; readonly seed: number;
}
export interface WandHeresyRailGeometry {
  readonly visible: boolean; readonly widthFactor: number; readonly alpha: number;
  readonly outerHalfPx: number; readonly voidHalfPx: number;
  readonly flareActive: boolean; readonly flareHalfHeightPx: number; readonly flareDepthPx: number;
}
export interface BeamImpactStarSample {
  readonly visible: boolean; readonly alpha: number; readonly radiusScale: number;
}
export interface WandConductorTrailVisual {
  readonly xy: Float32Array; readonly count: number; readonly alpha: number; readonly isCritOverdrive: boolean;
}

const INK_ABGR = hexToAbgr(INK_CONTOUR_HEX);
const SMOKE_PALETTE_ABGR = new Uint32Array([hexToAbgr('#d4d0de'), hexToAbgr('#9b93a8'), hexToAbgr('#6e687d'), hexToAbgr('#47405c')]);
const CHEVRON_SLOTS = new Float32Array([0.08, 0.28, 0.48, 0.68, 0.86]);
const RING_BASE_ALONG_PX = new Float32Array([18, 52, 96]);
const RING_SPEED_PX = new Float32Array([26, 44, 62]);
const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);

function drawClampedLine(
  compositor: DualBufferCompositor, x0: number, y0: number, x1: number, y1: number,
  abgr: number, alpha: number, minY: number, maxY: number,
): void {
  const dx = x1 - x0; const dy = y1 - y0;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps; const py = snapPx(y0 + dy * u);
    if (py < minY || py > maxY) continue;
    const px = snapPx(x0 + dx * u);
    if (alpha >= 0.96) compositor.putPixel(px, py, abgr);
    else compositor.blendPixel(px, py, abgr, alpha);
  }
}

// Symmetrical peak -> smooth collapse down to a 1px hot seam (0 abrupt cut-off, 0 pre-vanish extension jump)
export function sampleWandHeresyRailGeometry(progress: number): WandHeresyRailGeometry {
  const p = clamp01(progress);
  const decayU = p <= 0.42 ? 0 : clamp01((p - 0.42) / 0.58);
  const widthFactor = p <= 0.42 ? 1 : Math.max(0, Math.pow(1 - decayU, 1.35));
  const alpha = p <= 0.42 || decayU < 0.8 ? 1 : clamp01(1 - (decayU - 0.8) / 0.2);
  const visible = alpha > 0.04 && p < 0.999;
  const peakOuterHalfPx = toSize(WAND_HERESY_RAIL_PEAK_OUTER_HALF_LOGICAL_PX, 10);
  const outerHalfPx = !visible || widthFactor <= 0.07 ? 0 : Math.max(1, snapPx(peakOuterHalfPx * widthFactor));
  const voidHalfPx = outerHalfPx >= 9 ? snapPx(outerHalfPx * 0.52) : outerHalfPx >= 5 ? snapPx(outerHalfPx * 0.45) : outerHalfPx >= 3 ? 1 : 0;
  const flareActive = visible && widthFactor > 0.09;
  const flareHalfHeightPx = flareActive ? Math.max(5, snapPx((outerHalfPx + 10) * (0.64 + 0.36 * widthFactor))) : 0;
  const flareDepthPx = flareActive ? Math.max(5, snapPx(16 * widthFactor)) : 0;
  return { visible, widthFactor, alpha, outerHalfPx, voidHalfPx, flareActive, flareHalfHeightPx, flareDepthPx };
}

// Smooth post-beam/rail impact star fade-out (alpha: 1 -> 0 + gentle radius taper, 0 abrupt pop-off)
export function sampleTrackedBeamImpactStar(progress: number, extendU = 1): BeamImpactStarSample {
  const p = clamp01(progress);
  if (extendU < 0.68 || p >= 0.995) return { visible: false, alpha: 0, radiusScale: 0 };
  if (p <= 0.34) return { visible: true, alpha: 1, radiusScale: 1 };
  const u = clamp01((p - 0.34) / 0.64);
  const alpha = Math.pow(1 - u, 1.55);
  if (alpha <= 0.03) return { visible: false, alpha: 0, radiusScale: 0 };
  return { visible: true, alpha, radiusScale: 1 - 0.62 * Math.pow(u, 1.15) };
}

export function renderTrackedBeamImpactStar(
  compositor: DualBufferCompositor,
  input: {
    readonly x: number; readonly y: number; readonly progress: number; readonly extendU?: number | undefined;
    readonly baseCrossLogicalPx: number; readonly rimCol: number; readonly coreCol: number; readonly glowHex: string;
    readonly heresyTier: HeresyVisualTier; readonly oxPx: number; readonly oyPx: number;
  },
): void {
  const star = sampleTrackedBeamImpactStar(input.progress, input.extendU ?? 1);
  if (!star.visible) return;
  const maxY = INTERNAL_FLOOR_Y + input.oyPx;
  const minY = compositor.bufferOriginY + (compositor.height <= 300 ? 32 : 41) + input.oyPx;
  const tx = toPx(input.x) + input.oxPx;
  const ty = Math.min(maxY - 2, Math.max(minY + 2, toPx(input.y) + input.oyPx));
  const cross = Math.max(2, toSize(input.baseCrossLogicalPx * star.radiusScale, 2));
  const ortho = Math.max(2, snapPx(cross * 0.72));
  const hOn = isHeresyActive(input.heresyTier);
  if (!hOn) {
    drawClampedLine(compositor, tx - cross, ty - cross + 1, tx + cross, ty + cross + 1, INK_ABGR, star.alpha * 0.88, minY, maxY);
    drawClampedLine(compositor, tx - cross, ty + cross + 1, tx + cross, ty - cross + 1, INK_ABGR, star.alpha * 0.88, minY, maxY);
    drawClampedLine(compositor, tx - ortho, ty + 1, tx + ortho, ty + 1, INK_ABGR, star.alpha * 0.82, minY, maxY);
  }
  drawClampedLine(compositor, tx - cross, ty - cross, tx + cross, ty + cross, input.rimCol, star.alpha, minY, maxY);
  drawClampedLine(compositor, tx - cross, ty + cross, tx + cross, ty - cross, input.rimCol, star.alpha, minY, maxY);
  drawClampedLine(compositor, tx - ortho, ty, tx + ortho, ty, input.coreCol, star.alpha * 0.94, minY, maxY);
  drawClampedLine(compositor, tx, ty - ortho, tx, ty + ortho, input.coreCol, star.alpha * 0.94, minY, maxY);
  const coreHalf = star.radiusScale >= 0.65 ? 2 : star.radiusScale >= 0.4 ? 1 : 0;
  const coreCol = hOn ? OBSIDIAN_CRIMSON_ABGR.hotTip : input.coreCol;
  if (ty - coreHalf >= minY && ty + coreHalf <= maxY) {
    if (!hOn && coreHalf >= 1) compositor.fillRectAlpha(tx - coreHalf - 1, ty - coreHalf - 1, (coreHalf + 1) * 2 + 1, (coreHalf + 1) * 2 + 1, INK_ABGR, star.alpha * 0.72);
    compositor.fillRectAlpha(tx - coreHalf, ty - coreHalf, coreHalf * 2 + 1, coreHalf * 2 + 1, coreCol, star.alpha);
  }
  if (hOn) {
    drawObsidianRimGlowRing(compositor, tx, ty, Math.max(2, coreHalf + 1), toSize(15 * star.radiusScale, 4), input.heresyTier, 0.6 * star.alpha, maxY);
  } else {
    const glowR = toSize(14 * star.radiusScale, 3);
    const maxSafeR = Math.max(2, Math.min(glowR, maxY - ty));
    compositor.drawQuantizedGlow(tx, ty, maxSafeR, input.glowHex, 0.6 * star.alpha, 3);
  }
}

export function renderWandConductorTipTrail(
  compositor: DualBufferCompositor,
  pts: Float32Array | undefined,
  count: number,
  alpha: number,
  ox = 0,
  oy = 0,
  heresyTier: HeresyVisualTier = 'none',
  profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE,
): void {
  const safeAlpha = clamp01(alpha);
  if (!pts || count < 2 || safeAlpha <= 0.04) return;
  const oxPx = toPx(ox);
  const oyPx = toPx(oy);
  const maxY = INTERNAL_FLOOR_Y + oyPx;
  const minY = compositor.bufferOriginY + (compositor.height <= 300 ? 32 : 41) + oyPx;
  const hOn = isHeresyActive(heresyTier);
  const pal = resolveSlashPalette(profile, 'hero_overdrive');
  const outerCol = hOn ? OBSIDIAN_CRIMSON_ABGR.backGlowDeep : hexToAbgr('#0284c7');
  const rimCol = hOn ? resolveHeresyRimAbgr(heresyTier) : hexToAbgr(pal.rimHex);
  const midCol = hOn ? OBSIDIAN_CRIMSON_ABGR.backGlowBright : hexToAbgr('#bae6fd');
  const coreCol = hOn ? OBSIDIAN_CRIMSON_ABGR.voidCore : hexToAbgr('#ffffff');
  const tipCol = hOn ? OBSIDIAN_CRIMSON_ABGR.hotTip : hexToAbgr('#ffffff');
  const cg = heresyTier === 'arch_heresy' ? 0 : 23;
  const cb = heresyTier === 'arch_heresy' ? 40 : 43;

  for (let i = 1; i < count; i += 1) {
    const frac = i / Math.max(1, count - 1);
    const segAlpha = safeAlpha * (0.28 + 0.72 * frac);
    const x0 = toPx(pts[(i - 1) * 2] ?? 0) + oxPx; const y0 = toPx(pts[(i - 1) * 2 + 1] ?? 0) + oyPx;
    const x1 = toPx(pts[i * 2] ?? 0) + oxPx; const y1 = toPx(pts[i * 2 + 1] ?? 0) + oyPx;
    const dx = x1 - x0; const dy = y1 - y0; const len = Math.max(1, Math.hypot(dx, dy));
    const nx = -dy / len; const ny = dx / len;
    const halfW = frac >= 0.72 ? 2 : frac >= 0.35 ? 1 : 0;
    if (halfW >= 1) {
      drawClampedLine(compositor, x0 + nx * (halfW + 1), y0 + ny * (halfW + 1), x1 + nx * (halfW + 1), y1 + ny * (halfW + 1), outerCol, segAlpha * 0.85, minY, maxY);
      drawClampedLine(compositor, x0 - nx * (halfW + 1), y0 - ny * (halfW + 1), x1 - nx * (halfW + 1), y1 - ny * (halfW + 1), outerCol, segAlpha * 0.85, minY, maxY);
    }
    for (let o = -halfW; o <= halfW; o += 1) {
      const col = o === 0 && halfW >= 2 ? coreCol : Math.abs(o) === halfW ? rimCol : midCol;
      drawClampedLine(compositor, x0 + nx * o, y0 + ny * o, x1 + nx * o, y1 + ny * o, col, segAlpha, minY, maxY);
    }
    if (frac >= 0.55) {
      const midPx = snapPx((x0 + x1) * 0.5 + nx * (halfW + 1.5));
      const midPy = snapPx((y0 + y1) * 0.5 + ny * (halfW + 1.5));
      if (midPy >= minY && midPy <= maxY) {
        if (hOn) compositor.addLightPixel(midPx, midPy, 255, cg, cb, 0.36 * segAlpha);
        else compositor.addLightPixel(midPx, midPy, 72, 214, 255, 0.34 * segAlpha);
      }
    }
  }
  const tipX = toPx(pts[(count - 1) * 2] ?? 0) + oxPx;
  const tipY = Math.min(maxY, Math.max(minY, toPx(pts[(count - 1) * 2 + 1] ?? 0) + oyPx));
  compositor.fillRectAlpha(tipX - 1, tipY - 1, 2, 2, tipCol, safeAlpha);
  if (hOn) drawObsidianHotTipGlow(compositor, tipX, tipY, 0.52 * safeAlpha, 1, maxY);
  else compositor.drawQuantizedGlow(tipX, tipY, Math.max(2, Math.min(toSize(5), maxY - tipY)), pal.glowHex, 0.44 * safeAlpha, 2);
}

function renderConductorTipTrail(
  compositor: DualBufferCompositor, fx: WandHeresyFxVisual, ox: number, oy: number, tier: HeresyVisualTier,
): void {
  renderWandConductorTipTrail(compositor, fx.conductorTrailXY, fx.conductorTrailCount ?? 0, fx.conductorTrailAlpha ?? 0, ox, oy, tier);
}

function renderPrimingDart(
  compositor: DualBufferCompositor, dart: WandHeresyDartVisual,
  ox: number, oy: number, oxPx: number, oyPx: number, minY: number, maxY: number, tier: HeresyVisualTier, simTimeMs: number,
): void {
  const sx = toPx(dart.x) + oxPx; const sy = Math.min(maxY - 2, Math.max(minY + 2, toPx(dart.y) + oyPx));
  const cosA = Math.cos(dart.angleRad); const sinA = Math.sin(dart.angleRad);
  const perpX = -sinA; const perpY = cosA; const rimCol = resolveHeresyRimAbgr(tier);
  const voidLogicalR = WAND_HERESY_FIREBALL_VOID_RADII_LOGICAL_PX[dart.tierIndex] ?? 5.35;
  const voidRx = voidLogicalR * RENDER_SCALE;
  const voidRy = voidRx * 0.9;
  const coronaRx = voidRx + 3.2; const coronaRy = voidRy + 2.8;
  const wakeSteps = dart.tierIndex === 2 ? 7 : dart.tierIndex === 1 ? 6 : 5;
  const wakeSpacing = 4.4 + dart.tierIndex * 0.55;
  const phase = dart.progress * 32 + simTimeMs * 0.024;

  const drawClampedEllipse = (cx: number, cy: number, rx: number, ry: number, col: number): void => {
    const x0 = Math.floor(cx - rx - 0.5); const x1 = Math.ceil(cx + rx + 0.5);
    const y0 = Math.max(minY, Math.floor(cy - ry - 0.5)); const y1 = Math.min(maxY, Math.ceil(cy + ry + 0.5));
    const invRx = 1 / Math.max(0.5, rx); const invRy = 1 / Math.max(0.5, ry);
    for (let py = y0; py <= y1; py += 1) {
      const ny = (py - cy) * invRy; const ny2 = ny * ny;
      for (let px = x0; px <= x1; px += 1) {
        const nx = (px - cx) * invRx;
        if (nx * nx + ny2 <= 1) compositor.putPixel(px, py, col);
      }
    }
  };

  for (let i = wakeSteps; i >= 1; i -= 1) {
    const frac = i / (wakeSteps + 1);
    const sway = Math.sin(phase + i * 1.45) * (1.4 + frac * 2.4);
    const r = Math.max(1.8, (coronaRy - 0.8) * (1 - frac * 0.72));
    const wx = sx - cosA * (i * wakeSpacing) + perpX * sway;
    const wy = Math.min(maxY - 1, sy - sinA * (i * wakeSpacing) + perpY * sway);
    drawClampedEllipse(wx, wy, r + 1.2, r + 0.9, OBSIDIAN_CRIMSON_ABGR.backGlowDeep);
    drawClampedEllipse(wx, wy, r + 0.2, r * 0.86, i >= wakeSteps - 1 ? OBSIDIAN_CRIMSON_ABGR.backGlowMid : OBSIDIAN_CRIMSON_ABGR.backGlowBright);
    if (i <= wakeSteps - 2) drawClampedEllipse(wx + cosA * 0.6, wy + sinA * 0.6, Math.max(1.1, r * 0.58), Math.max(1.0, r * 0.5), i <= 2 ? OBSIDIAN_CRIMSON_ABGR.voidCore : rimCol);
  }

  drawClampedEllipse(sx - cosA * 0.5, sy - sinA * 0.5, coronaRx, coronaRy, OBSIDIAN_CRIMSON_ABGR.backGlowDeep);
  for (let l = 0; l < 4; l += 1) {
    const side = l % 2 === 0 ? 1 : -1;
    const lickFlicker = 0.65 + 0.35 * Math.sin(phase * 1.3 + l * 2.1);
    const lx = sx - cosA * (1.4 + l * 1.8) + perpX * (side * (coronaRy * 0.85 + lickFlicker * 1.8));
    const ly = sy - sinA * (1.4 + l * 1.8) + perpY * (side * (coronaRy * 0.85 + lickFlicker * 1.8));
    drawClampedEllipse(lx, ly, 2.2 + dart.tierIndex * 0.35, 1.6 + dart.tierIndex * 0.25, l < 2 ? OBSIDIAN_CRIMSON_ABGR.backGlowBright : OBSIDIAN_CRIMSON_ABGR.backGlowMid);
  }
  drawClampedEllipse(sx, sy, voidRx + 2.2, voidRy + 1.9, OBSIDIAN_CRIMSON_ABGR.backGlowMid);
  drawClampedEllipse(sx + cosA * 0.4, sy + sinA * 0.4, voidRx + 1.2, voidRy + 1.0, rimCol);

  drawClampedEllipse(sx + cosA * 0.4, sy + sinA * 0.4, voidRx + 0.25, voidRy + 0.2, OBSIDIAN_CRIMSON_ABGR.voidDeep);
  drawClampedEllipse(sx + cosA * 0.5, sy + sinA * 0.5, voidRx, voidRy, OBSIDIAN_CRIMSON_ABGR.voidCore);

  const crescentSteps = 12;
  for (let c = 0; c <= crescentSteps; c += 1) {
    const ang = dart.angleRad + ((c / crescentSteps) - 0.5) * 1.55;
    const fx = sx + Math.cos(ang) * (voidRx + 1.5);
    const fy = snapPx(sy + Math.sin(ang) * (voidRy + 1.3));
    if (fy >= minY && fy <= maxY) {
      compositor.putPixel(fx, fy, OBSIDIAN_CRIMSON_ABGR.hotTip);
      if (c >= 3 && c <= crescentSteps - 3) compositor.putPixel(fx + cosA, fy + sinA, OBSIDIAN_CRIMSON_ABGR.hotTip);
    }
  }
  const tipX = snapPx(sx + cosA * (voidRx + 2.6)); const tipY = Math.min(maxY, Math.max(minY, snapPx(sy + sinA * (voidRy + 2.2))));
  compositor.fillRect(tipX - 1, tipY - 1, 2, 2, OBSIDIAN_CRIMSON_ABGR.hotTip);
  if (dart.tierIndex === 2) {
    const cx = sx - cosA * 2; const cy = sy - sinA * 2;
    drawClampedLine(compositor, cx + perpX * (coronaRy + 2.2), cy + perpY * (coronaRy + 2.2), tipX, tipY, OBSIDIAN_CRIMSON_ABGR.hotTip, 0.94, minY, maxY);
    drawClampedLine(compositor, cx - perpX * (coronaRy + 2.2), cy - perpY * (coronaRy + 2.2), tipX, tipY, OBSIDIAN_CRIMSON_ABGR.hotTip, 0.94, minY, maxY);
  }

  const sparkCount = dart.tierIndex === 2 ? 4 : 3;
  for (let s = 0; s < sparkCount; s += 1) {
    const side = s % 2 === 0 ? 1 : -1;
    const drift = ((dart.progress * 3.8 + s * 0.37) % 1);
    const distBack = coronaRx + 4 + drift * (wakeSteps * wakeSpacing * 0.85);
    const lat = side * (coronaRy * 0.65 + drift * 5.5 + Math.sin(phase + s * 2.3) * 1.6);
    const ex = snapPx(sx - cosA * distBack + perpX * lat);
    const ey = snapPx(sy - sinA * distBack + perpY * lat);
    if (ey >= minY && ey <= maxY) {
      const col = s === 0 ? OBSIDIAN_CRIMSON_ABGR.hotTip : s % 2 === 1 ? rimCol : OBSIDIAN_CRIMSON_ABGR.backGlowBright;
      compositor.fillRectAlpha(ex, ey, s === 0 ? 2 : 1, s === 0 ? 2 : 1, col, 1 - drift * 0.65);
    }
  }

  drawObsidianHotTipGlow(compositor, tipX, tipY, dart.tierIndex === 2 ? 0.78 : 0.64, 1, maxY);
  drawObsidianRimGlowRing(compositor, sx, sy, Math.max(voidRx, voidRy) + 1.5, Math.max(voidRx, voidRy) + toSize(dart.tierIndex === 2 ? 12 : dart.tierIndex === 1 ? 10 : 8.5), tier, dart.tierIndex === 2 ? 0.62 : 0.5, maxY);
  const tailLogicalOff = (voidRx + 2.5) / RENDER_SCALE;
  renderHeresyArcCrackle(compositor, {
    mode: 'local',
    originX: dart.x - cosA * tailLogicalOff, originY: dart.y - sinA * tailLogicalOff,
    targetX: dart.x - cosA * (tailLogicalOff + 13 + dart.tierIndex * 3), targetY: dart.y - sinA * (tailLogicalOff + 13 + dart.tierIndex * 3),
    tier, seed: 0x6d11 + dart.tierIndex * 41, simTimeMs, lifeProgress: 0.14 + dart.progress * 0.68,
    forkCount: dart.tierIndex === 2 ? 2 : 1, offsetX: ox, offsetY: oy, clampAboveFloor: true,
  });
}

function renderPrimingRing(
  compositor: DualBufferCompositor, ring: WandHeresyRingVisual, oxPx: number, oyPx: number, minY: number, maxY: number, tier: HeresyVisualTier,
): void {
  const alpha = clamp01(ring.intensity); if (alpha <= 0.05) return;
  const cx = toPx(ring.x) + oxPx; const cy = Math.min(maxY - 2, Math.max(minY + 2, toPx(ring.y) + oyPx));
  const pulse = 0.5 + 0.5 * Math.sin(ring.pulsePhase);
  const r = toSize((ring.tierIndex === 2 ? 7.2 : ring.tierIndex === 1 ? 6.0 : 5.2) + pulse * 1.8, 4);
  const rimCol = resolveHeresyRimAbgr(tier); const steps = Math.max(24, r * 3);
  for (let i = 0; i < steps; i += 1) {
    const a = (i / steps) * Math.PI * 2; const ca = Math.cos(a); const sa = Math.sin(a);
    const pyO = snapPx(cy + sa * r); const pyI = snapPx(cy + sa * Math.max(1, r - 1.5));
    if (pyI >= minY && pyI <= maxY) compositor.blendPixel(cx + ca * Math.max(1, r - 1.5), pyI, OBSIDIAN_CRIMSON_ABGR.voidCore, alpha * 0.92);
    if (pyO >= minY && pyO <= maxY) compositor.blendPixel(cx + ca * r, pyO, i % 6 === 0 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, alpha);
  }
  drawObsidianRimGlowRing(compositor, cx, cy, Math.max(1.5, r - 1), r + toSize(3.5), tier, (0.38 + pulse * 0.16) * alpha, maxY);
}

function renderEclipseVortex(
  compositor: DualBufferCompositor, fx: WandHeresyFxVisual,
  ox: number, oy: number, oxPx: number, oyPx: number, minY: number, maxY: number, tier: HeresyVisualTier,
): void {
  const p = clamp01(fx.vortexProgress);
  const cx = toPx(fx.vortexX) + oxPx; const cy = Math.min(maxY - 2, Math.max(minY + 2, toPx(fx.vortexY) + oyPx));
  const rimCol = resolveHeresyRimAbgr(tier);
  const outerR = Math.max(5.5, (19.5 - p * 12.2) * RENDER_SCALE); const spin = p * Math.PI * 7.8;
  for (let arm = 0; arm < 4; arm += 1) {
    const baseAng = spin + arm * Math.PI * 0.5;
    for (let step = 0; step < 11; step += 1) {
      const frac = step / 10; const r = outerR * (1 - frac * 0.72); const a = baseAng + frac * 1.85;
      const px = snapPx(cx + Math.cos(a) * r); const py = snapPx(cy + Math.sin(a) * r);
      if (py < minY || py > maxY) continue;
      const col = step >= 8 ? OBSIDIAN_CRIMSON_ABGR.hotTip : step >= 4 ? rimCol : OBSIDIAN_CRIMSON_ABGR.backGlowBright;
      if (py + 1 <= maxY) compositor.putPixel(px, py + 1, OBSIDIAN_CRIMSON_ABGR.backGlowDeep);
      compositor.putPixel(px, py, col);
      if (step < 6 && py - 1 >= minY) compositor.putPixel(px - 1, py, step < 3 ? OBSIDIAN_CRIMSON_ABGR.voidCore : col);
    }
  }
  const ringR = Math.max(4, snapPx((5.2 + Math.sin(p * Math.PI) * 2.2) * RENDER_SCALE));
  const voidR = Math.max(2, snapPx(ringR * 0.68));
  const r2Outer = (ringR + 1) * (ringR + 1); const r2Rim = ringR * ringR; const r2Void = voidR * voidR;
  for (let dy = -(ringR + 1); dy <= ringR + 1; dy += 1) {
    const py = cy + dy; if (py < minY || py > maxY) continue;
    for (let dx = -(ringR + 1); dx <= ringR + 1; dx += 1) {
      const d2 = dx * dx + dy * dy; if (d2 > r2Outer) continue;
      compositor.putPixel(cx + dx, py, d2 <= r2Void ? OBSIDIAN_CRIMSON_ABGR.voidCore : d2 <= r2Rim ? rimCol : OBSIDIAN_CRIMSON_ABGR.backGlowMid);
    }
  }
  drawObsidianRimGlowRing(compositor, cx, cy, voidR + 1.5, ringR + toSize(6 + p * 6), tier, 0.44 + p * 0.28, maxY);
  if (p > 0.14) {
    renderHeresyArcCrackle(compositor, {
      mode: 'radial', originX: fx.vortexX, originY: fx.vortexY, radiusPx: 14 - p * 5,
      tier, seed: fx.seed ^ 0x41, simTimeMs: fx.simTimeMs, lifeProgress: p,
      forkCount: tier === 'arch_heresy' ? 2 : 1, offsetX: ox, offsetY: oy, clampAboveFloor: true,
    });
  }
  if (fx.glintActive) renderHeresyFinisherGlint(compositor, fx.vortexX, fx.vortexY, clamp01(fx.glintProgress), tier, ox, oy, fx.simTimeMs);
}

function renderRecoilRail(
  compositor: DualBufferCompositor, fx: WandHeresyFxVisual,
  ox: number, oy: number, oxPx: number, oyPx: number, minY: number, maxY: number, tier: HeresyVisualTier,
): void {
  const geom = sampleWandHeresyRailGeometry(fx.railProgress); if (!geom.visible) return;
  const x0 = toPx(fx.railStartX) + oxPx; const y0 = toPx(fx.railStartY) + oyPx;
  const x1 = toPx(fx.railExitX) + oxPx; const y1 = toPx(fx.railExitY) + oyPx;
  const dx = x1 - x0; const dy = y1 - y0; const len = Math.max(1, Math.hypot(dx, dy));
  const ux = dx / len; const uy = dy / len; const nx = -uy; const ny = ux;
  const rimCol = resolveHeresyRimAbgr(tier);
  const { outerHalfPx, voidHalfPx, alpha, widthFactor } = geom;

  if (outerHalfPx === 0) {
    drawClampedLine(compositor, x0, y0, x1, y1, OBSIDIAN_CRIMSON_ABGR.hotTip, alpha, minY, maxY);
    if (y0 - 1 >= minY && y0 + 1 <= maxY) compositor.fillRectAlpha(x0 - 1, y0 - 1, 3, 3, rimCol, alpha);
    drawObsidianHotTipGlow(compositor, x0, y0, 0.56 * alpha, 2, maxY);
    return;
  }

  const cOff = outerHalfPx + 1;
  drawClampedLine(compositor, x0 + nx * cOff, y0 + ny * cOff, x1 + nx * cOff, y1 + ny * cOff, OBSIDIAN_CRIMSON_ABGR.backGlowDeep, alpha, minY, maxY);
  drawClampedLine(compositor, x0 - nx * cOff, y0 - ny * cOff, x1 - nx * cOff, y1 - ny * cOff, OBSIDIAN_CRIMSON_ABGR.backGlowDeep, alpha, minY, maxY);
  const rimBandPx = Math.max(voidHalfPx + 1, snapPx(outerHalfPx * 0.72));
  const brightBandPx = Math.max(rimBandPx + 1, snapPx(outerHalfPx * 0.88));
  for (let w = -outerHalfPx; w <= outerHalfPx; w += 1) {
    const aw = Math.abs(w);
    const col = aw <= voidHalfPx ? (aw === voidHalfPx && voidHalfPx >= 3 ? OBSIDIAN_CRIMSON_ABGR.voidDeep : OBSIDIAN_CRIMSON_ABGR.voidCore)
      : aw <= rimBandPx ? rimCol : aw <= brightBandPx ? OBSIDIAN_CRIMSON_ABGR.backGlowBright : OBSIDIAN_CRIMSON_ABGR.backGlowMid;
    drawClampedLine(compositor, x0 + nx * w, y0 + ny * w, x1 + nx * w, y1 + ny * w, col, alpha, minY, maxY);
  }

  // Smooth 1px-stepped strictly outer crimson lightBuf bloom (0 void-core washout, 0 vertical comb striping)
  const bloomInt = (tier === 'arch_heresy' ? 0.62 : 0.48) * alpha * Math.max(0.35, widthFactor);
  if (bloomInt > 0.02) {
    const cg = tier === 'arch_heresy' ? 0 : 23; const cb = tier === 'arch_heresy' ? 40 : 43;
    const startW = Math.max(1, Math.ceil(voidHalfPx + 1.5));
    const endW = Math.max(startW + 1, outerHalfPx + toSize(5 * Math.max(0.35, widthFactor)));
    const midW = startW + (endW - startW) * 0.45; const steps = Math.max(8, Math.ceil(len));
    for (let i = 0; i <= steps; i += 1) {
      const u = i / steps; const bx = x0 + dx * u; const by = y0 + dy * u;
      for (let w = startW; w <= endW; w += 1) {
        const wt = (w <= midW ? 0.62 : 0.24) * bloomInt;
        const pyA = snapPx(by + ny * w); const pyB = snapPx(by - ny * w);
        if (pyA >= minY && pyA <= maxY) compositor.addLightPixel(bx + nx * w, pyA, 255, cg, cb, wt);
        if (pyB >= minY && pyB <= maxY) compositor.addLightPixel(bx - nx * w, pyB, 255, cg, cb, wt);
      }
    }
  }

  if (outerHalfPx >= 3) {
    const scroll = (fx.railProgress * 2.6) % 1; const chevWing = outerHalfPx + 2;
    const chevBack = Math.max(5, snapPx(10 * widthFactor)); const tipOff = voidHalfPx + 1;
    for (let i = 0; i < CHEVRON_SLOTS.length; i += 1) {
      const along = (((CHEVRON_SLOTS[i] ?? 0) + scroll) % 0.92 + 0.04) * Math.min(len, 420);
      const cx = x0 + ux * along; const cy = y0 + uy * along;
      for (let s = -1; s <= 1; s += 2) {
        drawClampedLine(compositor, cx + nx * (s * tipOff), cy + ny * (s * tipOff), cx - ux * chevBack + nx * (s * chevWing), cy - uy * chevBack + ny * (s * chevWing), OBSIDIAN_CRIMSON_ABGR.hotTip, alpha * 0.94, minY, maxY);
      }
    }
  }

  if (geom.flareActive) {
    const cupH = geom.flareHalfHeightPx; const cupD = geom.flareDepthPx; const centerBack = -3.2 * widthFactor;
    for (let s = -cupH; s <= cupH; s += 1) {
      const u = s / Math.max(1, cupH); const along = centerBack + cupD * u * u;
      const px = x0 + ux * along + nx * s; const py = y0 + uy * along + ny * s;
      if (py < minY || py > maxY) continue;
      compositor.blendPixel(px - ux * 2.2, py - uy * 2.2, OBSIDIAN_CRIMSON_ABGR.backGlowDeep, alpha);
      compositor.blendPixel(px - ux * 1.1, py - uy * 1.1, OBSIDIAN_CRIMSON_ABGR.backGlowMid, alpha);
      compositor.blendPixel(px, py, rimCol, alpha);
      if (Math.abs(u) <= 0.78) compositor.blendPixel(px + ux * 1.1, py + uy * 1.1, OBSIDIAN_CRIMSON_ABGR.hotTip, alpha);
    }
    const focusR = Math.max(2, snapPx(3.2 + widthFactor * 2.2));
    for (let fdy = -focusR; fdy <= focusR; fdy += 1) {
      const fy = snapPx(y0 + uy * 1.5 + fdy); if (fy < minY || fy > maxY) continue;
      for (let fdx = -focusR; fdx <= focusR; fdx += 1) {
        const d = Math.abs(fdx) + Math.abs(fdy); if (d > focusR) continue;
        compositor.blendPixel(x0 + ux * 1.5 + fdx, fy, d <= Math.max(1, focusR - 2) ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, alpha);
      }
    }
    for (let rIdx = 0; rIdx < WAND_HERESY_RAIL_RING_COUNT; rIdx += 1) {
      const along = (RING_BASE_ALONG_PX[rIdx] ?? 20) + fx.railProgress * (RING_SPEED_PX[rIdx] ?? 30);
      const rx = (2.8 - rIdx * 0.35) * widthFactor;
      const ry = outerHalfPx + (7.5 - rIdx * 1.4) * (0.65 + 0.35 * fx.railProgress);
      const rcx = x0 + ux * along; const rcy = y0 + uy * along;
      const rAlpha = alpha * (0.95 - rIdx * 0.16); const ringSteps = Math.max(52, snapPx((rx + ry) * 4.4));
      for (let k = 0; k < ringSteps; k += 1) {
        const ang = (k / ringSteps) * Math.PI * 2; const ca = Math.cos(ang) * rx; const sa = Math.sin(ang) * ry;
        const rpx = rcx + ux * ca + nx * sa; const rpy = rcy + uy * ca + ny * sa;
        if (rpy < minY || rpy > maxY) continue;
        if (rpy + 1 <= maxY) compositor.blendPixel(rpx, rpy + 1, INK_ABGR, rAlpha * 0.72);
        compositor.blendPixel(rpx, rpy, k % 8 === 0 ? OBSIDIAN_CRIMSON_ABGR.hotTip : rimCol, rAlpha);
      }
    }
    drawObsidianRimGlowRing(compositor, x0, y0, Math.max(2, voidHalfPx + 1.5), toSize(18 * Math.max(0.4, widthFactor)), tier, 0.62 * alpha, maxY);
  }

  renderTrackedBeamImpactStar(compositor, {
    x: fx.railTargetX, y: fx.railTargetY, progress: fx.railProgress, extendU: 1,
    baseCrossLogicalPx: 13, rimCol, coreCol: OBSIDIAN_CRIMSON_ABGR.hotTip,
    glowHex: '#ff172b', heresyTier: tier, oxPx, oyPx,
  });
  if (widthFactor > 0.16) {
    const rimOff = (outerHalfPx + 3.0) / RENDER_SCALE;
    for (let s = -1; s <= 1; s += 2) {
      renderHeresyArcCrackle(compositor, {
        mode: 'local', originX: fx.railStartX + nx * rimOff * s, originY: fx.railStartY + ny * rimOff * s,
        targetX: fx.railExitX + nx * rimOff * s, targetY: fx.railExitY + ny * rimOff * s,
        tier, seed: fx.seed ^ (s > 0 ? 0x91 : 0x3b), simTimeMs: fx.simTimeMs, lifeProgress: 0.1 + fx.railProgress * 0.9,
        forkCount: s < 0 && tier === 'arch_heresy' ? 2 : 1, alpha, offsetX: ox, offsetY: oy, clampAboveFloor: true,
      });
    }
  }
}

function renderMuzzleSmoke(
  compositor: DualBufferCompositor, fx: WandHeresyFxVisual, oxPx: number, oyPx: number, minY: number, maxY: number,
): void {
  const p = clamp01(fx.smokeProgress); const fade = clamp01(1 - p); if (fade <= 0.04) return;
  for (let i = 0; i < 9; i += 1) {
    const py = toPx(fx.smokeY - (p * 16 + i * 2.2)) + oyPx;
    if (py < minY || py > maxY) continue;
    const sway = Math.sin(p * 6.8 + i * 1.15) * (1.8 + i * 0.16);
    compositor.blendPixel(toPx(fx.smokeX + sway) + oxPx, py, SMOKE_PALETTE_ABGR[i % SMOKE_PALETTE_ABGR.length] ?? INK_ABGR, fade * (1 - i * 0.08));
  }
}

// Zero-alloc 640x360 Wand Heresy priming darts, eclipse vortex, Recoil Rail & muzzle smoke (0 sub-floor pixels, 0 void washout)
export function renderWandHeresyFx(
  compositor: DualBufferCompositor, fx: WandHeresyFxVisual | null | undefined, ox = 0, oy = 0,
): void {
  if (!fx || !fx.active) return;
  const tier: HeresyVisualTier = isHeresyActive(fx.tier) ? fx.tier : 'heresy';
  const oxPx = toPx(ox); const oyPx = toPx(oy);
  const maxY = INTERNAL_FLOOR_Y + oyPx;
  const minY = compositor.bufferOriginY + (compositor.height <= 300 ? 32 : 41) + oyPx;
  for (let i = 0; i < fx.rings.length; i += 1) { const r = fx.rings[i]; if (r) renderPrimingRing(compositor, r, oxPx, oyPx, minY, maxY, tier); }
  renderConductorTipTrail(compositor, fx, ox, oy, tier);
  if (fx.vortexActive) renderEclipseVortex(compositor, fx, ox, oy, oxPx, oyPx, minY, maxY, tier);
  for (let i = 0; i < fx.darts.length; i += 1) { const d = fx.darts[i]; if (d) renderPrimingDart(compositor, d, ox, oy, oxPx, oyPx, minY, maxY, tier, fx.simTimeMs); }
  if (fx.railActive) renderRecoilRail(compositor, fx, ox, oy, oxPx, oyPx, minY, maxY, tier);
  if (fx.smokeActive) renderMuzzleSmoke(compositor, fx, oxPx, oyPx, minY, maxY);
}
