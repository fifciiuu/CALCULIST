import {
  DEFAULT_HERO_VFX_PROFILE,
  type HeroVfxProfile,
  type ResolvedSlashPalette,
  type SlashVisualTier,
  resolveSlashPalette,
} from './clips/clip_contracts.ts';
import {
  type DualBufferCompositor,
  INK_CONTOUR_HEX,
  INTERNAL_FLOOR_Y,
  RENDER_SCALE,
  hexToAbgr,
  snapPx,
  toPx,
  toSize,
} from './compositor.ts';
import {
  type HeresyVisualTier,
  OBSIDIAN_CRIMSON_ABGR,
  drawObsidianHotTipGlow,
  isHeresyActive,
  renderHeresyArcCrackle,
  resolveHeresyRimAbgr,
  resolveSlashPalette as resolveHeresySlashPalette,
} from './heresy_vfx.ts';
import type { FacingDirection } from './skeleton_types.ts';
import type { ActiveSlashArc, SlashArcStyle } from './slash_fx.ts';

export type PerspectiveSlashPlane =
  | 'diagonal_down'
  | 'diagonal_up'
  | 'horizontal_z'
  | 'sword_vertical_cleave'
  | 'axe_diag_down'
  | 'axe_diag_up'
  | 'axe_clash_drop'
  | 'axe_vertical_crush'
  | 'greatsword_horizontal_z'
  | 'greatsword_rising_z'
  | 'spear_broadside_z'
  | 'graze_skim'
  | 'whiff_z';

export interface PerspectiveSlashGeometry {
  readonly plane: PerspectiveSlashPlane;
  readonly perspectiveTiltRad: number;
  readonly depthSquash: number;
  readonly startThetaRad: number;
  readonly endThetaRad: number;
  readonly radiusScale: number;
  readonly bandPx: number;
  readonly nearSign: 1 | -1;
}

export interface PerspectiveSlashPoint {
  readonly x: number;
  readonly y: number;
  readonly zFactor: number;
  readonly thicknessPx: number;
}

const PERSPECTIVE_SWING_SPECS: Readonly<Record<PerspectiveSlashPlane, PerspectiveSlashGeometry>> = {
  diagonal_down: {
    plane: 'diagonal_down',
    perspectiveTiltRad: 0.44,
    depthSquash: 0.46,
    startThetaRad: -2.18,
    endThetaRad: 1.04,
    radiusScale: 1.16,
    bandPx: 8,
    nearSign: 1,
  },
  diagonal_up: {
    plane: 'diagonal_up',
    perspectiveTiltRad: -0.44,
    depthSquash: 0.46,
    startThetaRad: -2.02,
    endThetaRad: 1.12,
    radiusScale: 1.18,
    bandPx: 9,
    nearSign: 1,
  },
  horizontal_z: {
    plane: 'horizontal_z',
    perspectiveTiltRad: 0.03,
    depthSquash: 0.34,
    startThetaRad: -2.28,
    endThetaRad: 1.16,
    radiusScale: 1.44,
    bandPx: 11,
    nearSign: 1,
  },
  sword_vertical_cleave: {
    plane: 'sword_vertical_cleave',
    perspectiveTiltRad: 1.54,
    depthSquash: 0.36,
    startThetaRad: -2.92,
    endThetaRad: 0.38,
    radiusScale: 1.24,
    bandPx: 12,
    nearSign: -1,
  },
  axe_diag_down: {
    plane: 'axe_diag_down',
    perspectiveTiltRad: 0.56,
    depthSquash: 0.52,
    startThetaRad: -2.24,
    endThetaRad: 1.08,
    radiusScale: 1.18,
    bandPx: 10,
    nearSign: 1,
  },
  axe_diag_up: {
    plane: 'axe_diag_up',
    perspectiveTiltRad: -0.54,
    depthSquash: 0.5,
    startThetaRad: -2.08,
    endThetaRad: 1.14,
    radiusScale: 1.16,
    bandPx: 10,
    nearSign: 1,
  },
  axe_clash_drop: {
    plane: 'axe_clash_drop',
    perspectiveTiltRad: 0.34,
    depthSquash: 0.78,
    startThetaRad: -2.56,
    endThetaRad: -0.28,
    radiusScale: 1.08,
    bandPx: 11,
    nearSign: -1,
  },
  axe_vertical_crush: {
    plane: 'axe_vertical_crush',
    perspectiveTiltRad: 1.48,
    depthSquash: 0.34,
    startThetaRad: -1.96,
    endThetaRad: 1.18,
    radiusScale: 1.04,
    bandPx: 12,
    nearSign: 1,
  },
  greatsword_horizontal_z: {
    plane: 'greatsword_horizontal_z',
    perspectiveTiltRad: 0.05,
    depthSquash: 0.3,
    startThetaRad: -2.34,
    endThetaRad: 1.24,
    radiusScale: 1.34,
    bandPx: 13,
    nearSign: 1,
  },
  greatsword_rising_z: {
    plane: 'greatsword_rising_z',
    perspectiveTiltRad: -0.14,
    depthSquash: 0.34,
    startThetaRad: -2.18,
    endThetaRad: 1.22,
    radiusScale: 1.3,
    bandPx: 13,
    nearSign: 1,
  },
  spear_broadside_z: {
    plane: 'spear_broadside_z',
    perspectiveTiltRad: -0.06,
    depthSquash: 0.28,
    startThetaRad: -2.45,
    endThetaRad: 1.22,
    radiusScale: 1.28,
    bandPx: 11,
    nearSign: 1,
  },
  graze_skim: {
    plane: 'graze_skim',
    perspectiveTiltRad: 0.36,
    depthSquash: 0.36,
    startThetaRad: -0.82,
    endThetaRad: 0.64,
    radiusScale: 0.88,
    bandPx: 4,
    nearSign: 1,
  },
  whiff_z: {
    plane: 'whiff_z',
    perspectiveTiltRad: 0.4,
    depthSquash: 0.38,
    startThetaRad: -1.32,
    endThetaRad: 0.78,
    radiusScale: 0.94,
    bandPx: 4,
    nearSign: 1,
  },
};

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

export function isPerspectiveSlashStyle(style: SlashArcStyle): boolean {
  return (
    style === 'sword_horiz' ||
    style === 'sword_backhand' ||
    style === 'sword_deep_cleave' ||
    style === 'sword_vertical_cleave' ||
    style === 'axe_diag_down' ||
    style === 'axe_diag_up' ||
    style === 'axe_clash_drop' ||
    style === 'axe_cleave' ||
    style === 'greatsword_sweep' ||
    style === 'greatsword_rising' ||
    style === 'spear_broadside_sweep' ||
    style === 'graze_clip' ||
    style === 'whiff_air'
  );
}

export function resolvePerspectiveSlashGeometry(style: SlashArcStyle): PerspectiveSlashGeometry {
  if (style === 'sword_backhand') return PERSPECTIVE_SWING_SPECS.diagonal_up;
  if (style === 'sword_deep_cleave') return PERSPECTIVE_SWING_SPECS.horizontal_z;
  if (style === 'sword_vertical_cleave') return PERSPECTIVE_SWING_SPECS.sword_vertical_cleave;
  if (style === 'axe_diag_down') return PERSPECTIVE_SWING_SPECS.axe_diag_down;
  if (style === 'axe_diag_up') return PERSPECTIVE_SWING_SPECS.axe_diag_up;
  if (style === 'axe_clash_drop') return PERSPECTIVE_SWING_SPECS.axe_clash_drop;
  if (style === 'axe_cleave') return PERSPECTIVE_SWING_SPECS.axe_vertical_crush;
  if (style === 'greatsword_sweep') return PERSPECTIVE_SWING_SPECS.greatsword_horizontal_z;
  if (style === 'greatsword_rising') return PERSPECTIVE_SWING_SPECS.greatsword_rising_z;
  if (style === 'spear_broadside_sweep') return PERSPECTIVE_SWING_SPECS.spear_broadside_z;
  if (style === 'graze_clip') return PERSPECTIVE_SWING_SPECS.graze_skim;
  if (style === 'whiff_air') return PERSPECTIVE_SWING_SPECS.whiff_z;
  return PERSPECTIVE_SWING_SPECS.diagonal_down;
}

export function samplePerspectiveEllipsePoint(
  originX: number,
  originY: number,
  facing: FacingDirection,
  radiusX: number,
  thetaRad: number,
  tiltRad: number,
  depthSquash: number,
  bandPx: number,
  taper: number,
  fade: number,
  nearSign: 1 | -1 = 1,
): PerspectiveSlashPoint {
  const cosT = Math.cos(thetaRad);
  const sinT = Math.sin(thetaRad);
  const ex = cosT * radiusX;
  const ey = sinT * radiusX * depthSquash;
  const cTilt = Math.cos(tiltRad);
  const sTilt = Math.sin(tiltRad);
  const lx = ex * cTilt - ey * sTilt;
  const ly = ex * sTilt + ey * cTilt;
  const zFactor = clamp01(0.5 + 0.5 * sinT * nearSign);
  const depthScale = 0.44 + 0.76 * zFactor;
  const thicknessPx = Math.max(1, snapPx(bandPx * depthScale * Math.pow(clamp01(taper), 0.72) * clamp01(fade)));
  return {
    x: originX + lx * facing,
    y: originY + ly,
    zFactor,
    thicknessPx,
  };
}

export function renderPerspectiveSlash(
  compositor: DualBufferCompositor,
  arc: ActiveSlashArc,
  offsetX = 0,
  offsetY = 0,
  heroVfxProfile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE,
): void {
  const p = clamp01(Number.isFinite(arc.progress) ? arc.progress : 0);
  const fade = Math.max(0, 1 - p);
  if (fade <= 0.04) return;

  const geom = resolvePerspectiveSlashGeometry(arc.style);
  const isWhiff = arc.style === 'whiff_air';
  const isGraze = arc.style === 'graze_clip';
  const heresyTier: HeresyVisualTier = arc.heresyTier ?? 'none';
  const heresyOn = isHeresyActive(heresyTier) && !isWhiff;
  const tier: SlashVisualTier = isWhiff ? 'whiff' : isGraze ? 'graze' : arc.isCrit ? 'hero_overdrive' : 'base';
  const pal: ResolvedSlashPalette = heresyOn
    ? resolveHeresySlashPalette(heresyTier, tier, heroVfxProfile)
    : resolveSlashPalette(heroVfxProfile, tier);

  const ox = toPx(Number.isFinite(arc.originX) ? arc.originX : 0) + toPx(offsetX);
  const oy = toPx(Number.isFinite(arc.originY) ? arc.originY : 0) + toPx(offsetY);
  const facing = arc.facing;
  const safeRadius = Math.max(8, Number.isFinite(arc.radiusPx) ? arc.radiusPx : 24) * geom.radiusScale * RENDER_SCALE;
  const scaledBandPx = (geom.bandPx + (arc.isCrit && !isWhiff && !isGraze ? 2 : 0)) * RENDER_SCALE;
  const tilt = geom.perspectiveTiltRad + (Number.isFinite(arc.aimElevationRad) ? arc.aimElevationRad : 0) * 0.45;
  const cTilt = Math.cos(tilt);
  const sTilt = Math.sin(tilt);

  const inkAbgr = hexToAbgr(INK_CONTOUR_HEX);
  const coreAbgr = hexToAbgr(pal.coreHex);
  const midAbgr = hexToAbgr(pal.midHex);
  const rimAbgr = heresyOn ? resolveHeresyRimAbgr(heresyTier) : hexToAbgr(pal.rimHex);
  const trailAbgr = hexToAbgr(pal.trailHex);
  const hotTipAbgr = OBSIDIAN_CRIMSON_ABGR.hotTip;

  const arcSpan = Math.abs(geom.endThetaRad - geom.startThetaRad);
  const steps = Math.max(108, Math.ceil(safeRadius * arcSpan * 2.7));
  const leadCut = p * 0.42;
  const maxFloorY = INTERNAL_FLOOR_Y + toPx(offsetY);

  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps;
    if (u < leadCut) continue;
    const normU = (u - leadCut) / Math.max(0.05, 1 - leadCut);
    const theta = geom.startThetaRad + (geom.endThetaRad - geom.startThetaRad) * u;
    const taper = Math.sin(normU * Math.PI);
    const sample = samplePerspectiveEllipsePoint(
      ox,
      oy,
      facing,
      safeRadius,
      theta,
      tilt,
      geom.depthSquash,
      scaledBandPx,
      taper,
      fade,
      geom.nearSign,
    );

    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const isNearEdge = sample.zFactor >= 0.46;

    if (!isWhiff && isNearEdge && sample.thicknessPx >= 2 && fade > 0.28) {
      const outEx = cosT * (safeRadius + 1);
      const outEy = sinT * (safeRadius + 1) * geom.depthSquash;
      const outLx = outEx * cTilt - outEy * sTilt;
      const outLy = outEx * sTilt + outEy * cTilt;
      if (snapPx(oy + outLy) <= maxFloorY) {
        compositor.putPixel(ox + outLx * facing, oy + outLy, heresyOn ? OBSIDIAN_CRIMSON_ABGR.backGlowBright : inkAbgr);
      }
      if (heresyOn) {
        const bg1Ex = cosT * (safeRadius + 2.2);
        const bg1Ey = sinT * (safeRadius + 2.2) * geom.depthSquash;
        const bg1Lx = bg1Ex * cTilt - bg1Ey * sTilt;
        const bg1Ly = bg1Ex * sTilt + bg1Ey * cTilt;
        if (snapPx(oy + bg1Ly) <= maxFloorY) {
          compositor.putPixel(ox + bg1Lx * facing, oy + bg1Ly, OBSIDIAN_CRIMSON_ABGR.backGlowMid);
        }
        const bg2Ex = cosT * (safeRadius + 3.6);
        const bg2Ey = sinT * (safeRadius + 3.6) * geom.depthSquash;
        const bg2Lx = bg2Ex * cTilt - bg2Ey * sTilt;
        const bg2Ly = bg2Ex * sTilt + bg2Ey * cTilt;
        if (snapPx(oy + bg2Ly) <= maxFloorY) {
          compositor.ditherPixel(ox + bg2Lx * facing, oy + bg2Ly, OBSIDIAN_CRIMSON_ABGR.backGlowDeep, fade * 0.92);
          if (i % 2 === 0) {
            const cr = 255;
            const cg = heresyTier === 'arch_heresy' ? 0 : 23;
            const cb = heresyTier === 'arch_heresy' ? 40 : 43;
            const lw = (heresyTier === 'arch_heresy' ? 0.64 : 0.5) * fade;
            compositor.addLightPixel(ox + bg1Lx * facing, oy + bg1Ly, cr, cg, cb, lw);
            compositor.addLightPixel(ox + bg2Lx * facing, oy + bg2Ly, cr, cg, cb, lw * 0.55);
          }
        }
      }

      const inR = Math.max(2, safeRadius - sample.thicknessPx);
      const inEx = cosT * inR;
      const inEy = sinT * inR * geom.depthSquash;
      const inLy = inEx * sTilt + inEy * cTilt;
      if (snapPx(oy + inLy) <= maxFloorY) {
        compositor.putPixel(ox + (inEx * cTilt - inEy * sTilt) * facing, oy + inLy, heresyOn ? OBSIDIAN_CRIMSON_ABGR.backGlowMid : inkAbgr);
      }
      if (heresyOn && inR > 3) {
        const in2Ex = cosT * (inR - 1.4);
        const in2Ey = sinT * (inR - 1.4) * geom.depthSquash;
        const in2Ly = in2Ex * sTilt + in2Ey * cTilt;
        if (snapPx(oy + in2Ly) <= maxFloorY) {
          compositor.ditherPixel(ox + (in2Ex * cTilt - in2Ey * sTilt) * facing, oy + in2Ly, OBSIDIAN_CRIMSON_ABGR.backGlowDeep, fade * 0.85);
        }
      }
    }

    for (let b = 0; b < sample.thicknessPx; b += 1) {
      const r = Math.max(2, safeRadius - b);
      const bx = cosT * r;
      const by = sinT * r * geom.depthSquash;
      const lx = bx * cTilt - by * sTilt;
      const ly = bx * sTilt + by * cTilt;
      const wx = ox + lx * facing;
      const wy = oy + ly;
      if (snapPx(wy) > maxFloorY) continue;

      let col: number;
      if (heresyOn) {
        if (!isNearEdge) {
          col = b <= 1 ? OBSIDIAN_CRIMSON_ABGR.backGlowBright : OBSIDIAN_CRIMSON_ABGR.voidCore;
        } else if (b === 0) {
          col = normU > 0.72 && fade > 0.3 ? hotTipAbgr : rimAbgr;
        } else if (b === 1) {
          col = rimAbgr;
        } else if (b <= sample.thicknessPx * 0.72) {
          col = b <= sample.thicknessPx * 0.54 ? OBSIDIAN_CRIMSON_ABGR.voidCore : OBSIDIAN_CRIMSON_ABGR.voidDeep;
        } else {
          col = b <= sample.thicknessPx * 0.86 ? rimAbgr : OBSIDIAN_CRIMSON_ABGR.backGlowBright;
        }
      } else if (!isNearEdge) {
        col = b <= 1 ? trailAbgr : inkAbgr;
      } else if (tier === 'hero_overdrive') {
        col = b <= 1 ? coreAbgr : b <= 2 ? midAbgr : b <= sample.thicknessPx * 0.68 ? rimAbgr : trailAbgr;
      } else {
        col = b <= 1 ? coreAbgr : b <= sample.thicknessPx * 0.55 ? midAbgr : trailAbgr;
      }

      const depthAlpha = isNearEdge ? 1.0 : 0.64;
      const bandAlpha = b <= 1 ? 1.2 : 1.0 - (b / Math.max(1, sample.thicknessPx)) * 0.36;
      const alpha = clamp01(fade * depthAlpha * bandAlpha);
      if (isNearEdge && (heresyOn ? b <= sample.thicknessPx * 0.86 : b <= 1) && alpha >= 0.78 && !isWhiff) {
        compositor.putPixel(wx, wy, col);
      } else {
        compositor.ditherPixel(wx, wy, col, alpha);
      }
    }
  }

  if (heresyOn) {
    const rimStart = samplePerspectiveEllipsePoint(ox, oy, facing, safeRadius + 2, geom.startThetaRad + (geom.endThetaRad - geom.startThetaRad) * 0.52, tilt, geom.depthSquash, scaledBandPx, 1, fade, geom.nearSign);
    const rimEnd = samplePerspectiveEllipsePoint(ox, oy, facing, safeRadius + 2, geom.endThetaRad - 0.12, tilt, geom.depthSquash, scaledBandPx, 1, fade, geom.nearSign);
    const clampedEndY = Math.min(maxFloorY, rimEnd.y);
    drawObsidianHotTipGlow(compositor, rimEnd.x, clampedEndY, 0.78 * fade, 2, maxFloorY);
    renderHeresyArcCrackle(compositor, {
      mode: 'local',
      originX: (rimStart.x - toPx(offsetX)) / RENDER_SCALE,
      originY: (Math.min(maxFloorY, rimStart.y) - toPx(offsetY)) / RENDER_SCALE,
      targetX: (rimEnd.x - toPx(offsetX)) / RENDER_SCALE,
      targetY: (clampedEndY - toPx(offsetY)) / RENDER_SCALE,
      tier: heresyTier,
      seed: 0x51a5 + snapPx(arc.originX),
      simTimeMs: p * 140,
      lifeProgress: 0.08 + p * 0.92,
      alpha: fade,
      offsetX,
      offsetY,
    });
    return;
  }

  const nearTheta = geom.startThetaRad + (geom.endThetaRad - geom.startThetaRad) * 0.66;
  const glowPt = samplePerspectiveEllipsePoint(
    ox,
    oy,
    facing,
    safeRadius * 0.92,
    nearTheta,
    tilt,
    geom.depthSquash,
    scaledBandPx,
    1,
    fade,
    geom.nearSign,
  );
  const glowRadius = toSize(isWhiff ? 5 : isGraze ? 8 : tier === 'hero_overdrive' ? 16 : 10);
  const glowIntensity = (isWhiff ? 0.16 : isGraze ? 0.34 : tier === 'hero_overdrive' ? 0.58 : 0.34) * fade;
  compositor.drawQuantizedGlow(glowPt.x, glowPt.y, glowRadius, pal.glowHex, glowIntensity, tier === 'hero_overdrive' ? 3 : 2);

  if (
    tier === 'hero_overdrive' &&
    (geom.plane === 'horizontal_z' ||
      geom.plane === 'axe_vertical_crush' ||
      geom.plane === 'greatsword_rising_z') &&
    fade > 0.35
  ) {
    const tipPt = samplePerspectiveEllipsePoint(
      ox,
      oy,
      facing,
      safeRadius * 0.98,
      geom.endThetaRad - 0.18,
      tilt,
      geom.depthSquash,
      scaledBandPx,
      1,
      fade,
      geom.nearSign,
    );
    const arm = toSize(5 * fade, 3);
    const goldAbgr = hexToAbgr(pal.glintHex);
    compositor.drawLine(tipPt.x - arm, tipPt.y, tipPt.x + arm, tipPt.y, goldAbgr);
    compositor.drawLine(tipPt.x, tipPt.y - arm, tipPt.x, tipPt.y + arm, goldAbgr);
    compositor.putPixel(tipPt.x, tipPt.y, coreAbgr);
  }
}
