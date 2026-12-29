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
  renderGauntletKnuckleCone,
  renderGauntletUppercutArc,
} from './gauntlet_fx.ts';
import {
  type HeresyVisualTier,
  OBSIDIAN_CRIMSON_ABGR,
  drawObsidianHotTipGlow,
  isHeresyActive,
  renderHeresyArcCrackle,
  resolveHeresyRimAbgr,
} from './heresy_vfx.ts';
import type { FacingDirection } from './skeleton_types.ts';
import { renderSpearThrustFx } from './thrust_fx.ts';

export type SlashArcStyle =
  | 'sword_horiz'
  | 'sword_backhand'
  | 'sword_deep_cleave'
  | 'sword_vertical_cleave'
  | 'axe_chop'
  | 'axe_diag_down'
  | 'axe_diag_up'
  | 'axe_low_rip'
  | 'axe_cleave'
  | 'greatsword_sweep'
  | 'greatsword_rising'
  | 'greatsword_overhead'
  | 'spear_thrust'
  | 'spear_impale'
  | 'gauntlet_jab'
  | 'gauntlet_uppercut'
  | 'graze_clip'
  | 'whiff_air';

export interface ActiveSlashArc {
  readonly style: SlashArcStyle;
  readonly originX: number;
  readonly originY: number;
  readonly facing: FacingDirection;
  readonly aimElevationRad: number;
  readonly progress: number;
  readonly isCrit: boolean;
  readonly radiusPx: number;
  readonly bladeLocked: boolean;
  readonly heresyTier?: HeresyVisualTier | undefined;
}

export function renderFinisherGlint(
  compositor: DualBufferCompositor,
  x: number,
  y: number,
  progress: number,
  offsetX = 0,
  offsetY = 0,
): void {
  const p = progress < 0 ? 0 : progress > 1 ? 1 : progress;
  const env = Math.sin(p * Math.PI);
  if (env <= 0.04) return;
  const cx = toPx(x) + toPx(offsetX);
  const cy = toPx(y) + toPx(offsetY);
  const arm = toSize(4 + env * 10, 3);
  const diag = toSize(1.5 + env * 4.5, 1);
  const core = hexToAbgr('#ffffff');
  const steel = hexToAbgr('#dce6f5');
  const gold = hexToAbgr('#f2c14e');

  compositor.drawLine(cx - arm, cy, cx + arm, cy, gold);
  compositor.drawLine(cx, cy - arm, cx, cy + arm, gold);
  compositor.drawLine(cx - diag, cy - diag, cx + diag, cy + diag, steel);
  compositor.drawLine(cx - diag, cy + diag, cx + diag, cy - diag, steel);
  compositor.fillRect(cx - 1, cy - 1, 3, 3, core);
  compositor.drawQuantizedGlow(cx, cy, toSize(9 + env * 8), '#f2c14e', 0.56 * env, 3);
}

export function renderEquipGlint(
  compositor: DualBufferCompositor,
  x: number,
  y: number,
  progress: number,
  isGauntletBurst: boolean,
  offsetX = 0,
  offsetY = 0,
  isCrimsonLightning = false,
): void {
  const p = progress < 0 ? 0 : progress > 1 ? 1 : progress;
  const env = Math.sin(p * Math.PI);
  if (env <= 0.05) return;
  const cx = toPx(x) + toPx(offsetX);
  const cy = toPx(y) + toPx(offsetY);
  const arm = toSize(2 + env * (isGauntletBurst || isCrimsonLightning ? 8 : 5), 2);
  const steel = hexToAbgr(isCrimsonLightning ? '#ff2a3c' : '#f2c14e');
  const accent = hexToAbgr(isCrimsonLightning ? '#ff8f99' : '#9fd3eb');
  compositor.drawLine(cx - arm, cy, cx + arm, cy, steel);
  compositor.drawLine(cx, cy - arm, cx, cy + arm, steel);
  if (isGauntletBurst || isCrimsonLightning) {
    const d = Math.max(1, snapPx(arm * 0.6));
    compositor.drawLine(cx - d, cy - d, cx + d, cy + d, accent);
    compositor.drawLine(cx - d, cy + d, cx + d, cy - d, accent);
  }
  compositor.putPixel(cx, cy, hexToAbgr('#ffffff'));
  compositor.drawQuantizedGlow(
    cx,
    cy,
    toSize(isGauntletBurst || isCrimsonLightning ? 12 : 8),
    isCrimsonLightning ? '#ff2a3c' : '#f2c14e',
    0.5 * env,
    2,
  );
}

export function renderMeleeSlashArc(
  compositor: DualBufferCompositor,
  arc: ActiveSlashArc,
  offsetX = 0,
  offsetY = 0,
): void {
  const p = arc.progress < 0 ? 0 : arc.progress > 1 ? 1 : arc.progress;
  const fade = Math.max(0, 1 - p);
  if (fade <= 0.05) return;

  const ox = toPx(arc.originX) + toPx(offsetX);
  const oy = toPx(arc.originY) + toPx(offsetY);
  const f = arc.facing;
  const aim = arc.aimElevationRad;

  if (arc.style === 'spear_thrust' || arc.style === 'spear_impale') {
    renderSpearThrustFx(compositor, {
      originX: arc.originX,
      originY: arc.originY,
      facing: f,
      axisAngleRad: aim,
      progress: p,
      isImpale: arc.style === 'spear_impale',
      isCrit: arc.isCrit,
      heresyTier: arc.heresyTier,
      offsetX,
      offsetY,
    });
    return;
  }

  if (arc.style === 'gauntlet_jab') {
    renderGauntletKnuckleCone(compositor, {
      originX: arc.originX,
      originY: arc.originY,
      facing: f,
      aimElevationRad: aim,
      progress: p,
      isCrit: arc.isCrit,
      heresyTier: arc.heresyTier,
      offsetX,
      offsetY,
    });
    return;
  }

  if (arc.style === 'gauntlet_uppercut') {
    renderGauntletUppercutArc(compositor, {
      originX: arc.originX,
      originY: arc.originY,
      facing: f,
      aimElevationRad: aim,
      progress: p,
      radiusPx: arc.radiusPx,
      heresyTier: arc.heresyTier,
      offsetX,
      offsetY,
    });
    return;
  }

  const isWhiff = arc.style === 'whiff_air';
  const isGraze = arc.style === 'graze_clip';
  const heresyTier: HeresyVisualTier = arc.heresyTier ?? 'none';
  const heresyOn = isHeresyActive(heresyTier) && !isWhiff;
  const isGreatswordOverhead = arc.style === 'greatsword_overhead';
  const heresyRim = resolveHeresyRimAbgr(heresyTier);
  const edgeCol = hexToAbgr(isWhiff ? '#8e889c' : isGraze ? '#d49a52' : '#ffffff');
  const midCol = hexToAbgr(
    isWhiff
      ? '#5c586b'
      : isGraze
        ? '#a36f33'
        : isGreatswordOverhead && arc.isCrit
          ? '#48d6ff'
          : arc.isCrit
            ? '#e8eef7'
            : '#c6d4e1',
  );
  const trailCol = hexToAbgr(
    isWhiff
      ? '#2e2b3b'
      : isGraze
        ? '#69441e'
        : isGreatswordOverhead && arc.isCrit
          ? '#29b6f6'
          : arc.isCrit
            ? '#f2c14e'
            : '#5e6b85',
  );
  const glowHex = isWhiff
    ? '#8e889c'
    : isGraze
      ? '#d49a52'
      : isGreatswordOverhead && arc.isCrit
        ? '#29b6f6'
        : arc.isCrit
          ? '#f2c14e'
          : '#c6d4e1';

  let startA = -0.68;
  let endA = 0.68;
  let squashY = 0.26;
  let bandPx = 6;
  let radiusX = arc.radiusPx;

  if (arc.style === 'sword_horiz') {
    startA = -1.72;
    endA = 0.54;
    squashY = 0.88;
    bandPx = 7;
    radiusX = arc.radiusPx * 1.08;
  } else if (arc.style === 'sword_backhand') {
    startA = 1.32;
    endA = -0.96;
    squashY = 0.9;
    bandPx = 7;
    radiusX = arc.radiusPx * 1.1;
  } else if (arc.style === 'sword_deep_cleave') {
    startA = -1.82;
    endA = 0.68;
    squashY = 0.94;
    bandPx = 11;
    radiusX = arc.radiusPx * 1.5;
  } else if (arc.style === 'greatsword_sweep') {
    startA = -1.28;
    endA = 1.12;
    squashY = 0.3;
    bandPx = 10;
    radiusX = arc.radiusPx * 1.08;
  } else if (arc.style === 'greatsword_rising') {
    startA = 0.88;
    endA = -1.32;
    squashY = 0.88;
    bandPx = 10;
  } else if (arc.style === 'greatsword_overhead') {
    startA = -1.78;
    endA = 0.88;
    squashY = 1.08;
    bandPx = 14;
    radiusX = arc.radiusPx * 1.05;
  } else if (arc.style === 'axe_chop' || arc.style === 'axe_cleave') {
    startA = -1.38;
    endA = 0.56;
    squashY = 0.84;
    bandPx = arc.style === 'axe_cleave' ? 10 : 8;
  } else if (arc.style === 'axe_low_rip') {
    startA = 0.72;
    endA = -1.06;
    squashY = 0.82;
    bandPx = 8;
  } else if (isGraze) {
    startA = -0.46;
    endA = 0.38;
    squashY = 0.34;
    bandPx = 4;
  } else {
    startA = -0.58;
    endA = 0.52;
    squashY = 0.28;
    bandPx = 4;
  }

  const scaledRadiusX = radiusX * RENDER_SCALE;
  const scaledBandPx = bandPx * RENDER_SCALE;
  const arcSpan = Math.abs(endA - startA);
  const steps = Math.max(112, Math.ceil(scaledRadiusX * arcSpan * 2.8));
  const leadCut = p * 0.38;
  const inkCol = hexToAbgr(INK_CONTOUR_HEX);
  const maxFloorY = isGreatswordOverhead ? INTERNAL_FLOOR_Y + toPx(offsetY) : Number.POSITIVE_INFINITY;

  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps;
    if (u < leadCut) continue;
    const normU = (u - leadCut) / Math.max(0.05, 1 - leadCut);
    const ang = startA + (endA - startA) * u + aim * (isGreatswordOverhead ? 0.18 : 0.55);
    const taper = Math.sin(normU * Math.PI);
    const thickness = Math.max(1, snapPx(scaledBandPx * Math.pow(taper, 0.72) * fade));
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang) * squashY;

    if (!isWhiff && thickness >= 2 && fade > 0.35) {
      const outY = oy + sinA * (scaledRadiusX + 1);
      if (snapPx(outY) <= maxFloorY) {
        compositor.putPixel(ox + cosA * (scaledRadiusX + 1) * f, outY, heresyOn ? OBSIDIAN_CRIMSON_ABGR.backGlowBright : inkCol);
      }
      if (heresyOn) {
        const bg1Y = oy + sinA * (scaledRadiusX + 2.3);
        const bg2Y = oy + sinA * (scaledRadiusX + 3.6);
        if (snapPx(bg1Y) <= maxFloorY) {
          compositor.putPixel(ox + cosA * (scaledRadiusX + 2.3) * f, bg1Y, OBSIDIAN_CRIMSON_ABGR.backGlowMid);
        }
        if (snapPx(bg2Y) <= maxFloorY) {
          compositor.ditherPixel(ox + cosA * (scaledRadiusX + 3.6) * f, bg2Y, OBSIDIAN_CRIMSON_ABGR.backGlowDeep, fade * 0.9);
          if (i % 2 === 0) {
            const cg = heresyTier === 'arch_heresy' ? 0 : 23;
            const cb = heresyTier === 'arch_heresy' ? 40 : 43;
            compositor.addLightPixel(ox + cosA * (scaledRadiusX + 2.3) * f, bg1Y, 255, cg, cb, 0.56 * fade);
            compositor.addLightPixel(ox + cosA * (scaledRadiusX + 3.6) * f, bg2Y, 255, cg, cb, 0.3 * fade);
          }
        }
      }
    }

    for (let b = 0; b < thickness; b += 1) {
      const r = scaledRadiusX - b;
      const wy = oy + sinA * r;
      if (snapPx(wy) > maxFloorY) continue;
      let col: number;
      if (heresyOn) {
        col = b === 0 && normU > 0.72 && fade > 0.35
          ? OBSIDIAN_CRIMSON_ABGR.hotTip
          : b <= 1
            ? heresyRim
            : b <= thickness * 0.72
              ? OBSIDIAN_CRIMSON_ABGR.voidCore
              : b <= thickness * 0.88
                ? OBSIDIAN_CRIMSON_ABGR.backGlowBright
                : OBSIDIAN_CRIMSON_ABGR.backGlowMid;
      } else {
        col = b <= 1 ? edgeCol : b <= thickness * 0.55 ? midCol : trailCol;
      }
      const alpha = b <= 1 ? Math.min(1, fade * 1.25) : Math.min(1, fade * (1.05 - (b / Math.max(1, thickness)) * 0.35));
      if (heresyOn && b <= thickness * 0.72 && alpha >= 0.85) compositor.putPixel(ox + cosA * r * f, wy, col);
      else compositor.ditherPixel(ox + cosA * r * f, wy, col, alpha);
    }
  }

  const midAng = (startA + endA) * 0.5 + aim * 0.55;
  if (heresyOn) {
    const endAng = endA - 0.12 + aim * (isGreatswordOverhead ? 0.18 : 0.55);
    const rx0 = ox + Math.cos(midAng) * (scaledRadiusX + 2) * f;
    const ry0 = Math.min(maxFloorY, oy + Math.sin(midAng) * (scaledRadiusX + 2) * squashY);
    const rx1 = ox + Math.cos(endAng) * (scaledRadiusX + 2) * f;
    const ry1 = Math.min(maxFloorY, oy + Math.sin(endAng) * (scaledRadiusX + 2) * squashY);
    drawObsidianHotTipGlow(compositor, rx1, ry1, 0.78 * fade, 2);
    renderHeresyArcCrackle(compositor, {
      mode: 'local',
      originX: (rx0 - toPx(offsetX)) / RENDER_SCALE,
      originY: (ry0 - toPx(offsetY)) / RENDER_SCALE,
      targetX: (rx1 - toPx(offsetX)) / RENDER_SCALE,
      targetY: (ry1 - toPx(offsetY)) / RENDER_SCALE,
      tier: heresyTier,
      seed: 0x67ea + snapPx(arc.originX),
      simTimeMs: p * 150,
      lifeProgress: 0.08 + p * 0.92,
      alpha: fade,
      offsetX,
      offsetY,
    });
    return;
  }
  const glowX = ox + Math.cos(midAng) * (scaledRadiusX * 0.85) * f;
  const glowY = oy + Math.sin(midAng) * (scaledRadiusX * 0.85) * squashY;
  compositor.drawQuantizedGlow(
    glowX,
    glowY,
    toSize(isWhiff ? 6 : arc.isCrit ? 14 : 9),
    glowHex,
    (isWhiff ? 0.18 : arc.isCrit ? 0.52 : 0.34) * fade,
    arc.isCrit ? 3 : 2,
  );
}
