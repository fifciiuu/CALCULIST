import type { SeededRng } from '../../core/rng.ts';
import {
  DEFAULT_HERO_VFX_PROFILE,
  type HeroVfxProfile,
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
import { renderControlledFinisherGlint } from './flourish_fx.ts';
import {
  type HeresyVisualTier,
  OBSIDIAN_CRIMSON_ABGR,
  drawObsidianHotTipGlow,
  drawObsidianRimGlowSegment,
  isHeresyActive,
  renderHeresyArcCrackle,
  resolveHeresyRimAbgr,
} from './heresy_vfx.ts';
import { POOL_PRIORITY, type RenderPools } from './pools.ts';
import type { FacingDirection } from './skeleton_types.ts';

export const GAUNTLET_NORMAL_CONE_PALETTE = {
  leadHex: '#f6ebd4',
  midHex: '#b8733b',
  bronzeHex: '#8c5230',
  umberHex: '#4a2d20',
  deepHex: '#2a1d17',
  glowHex: '#c9884a',
} as const;

export const GAUNTLET_CHEST_SLAM_IMPACT_MS = 460;
export const GAUNTLET_CHEST_SLAM_END_MS = 920;
export const GAUNTLET_CHEST_SLAM_SPARK_COUNT = 12;
export const GAUNTLET_SHOULDER_ROLL_GLINT_START_MS = 1120;
export const GAUNTLET_SHOULDER_ROLL_GLINT_END_MS = 1480;

export interface GauntletConeFxInput {
  readonly originX: number;
  readonly originY: number;
  readonly facing: FacingDirection;
  readonly aimElevationRad: number;
  readonly progress: number;
  readonly isCrit: boolean;
  readonly heresyTier?: HeresyVisualTier | undefined;
  readonly offsetX?: number | undefined;
  readonly offsetY?: number | undefined;
  readonly heroVfx?: HeroVfxProfile | undefined;
}

export interface GauntletUppercutFxInput {
  readonly originX: number;
  readonly originY: number;
  readonly facing: FacingDirection;
  readonly aimElevationRad: number;
  readonly progress: number;
  readonly radiusPx: number;
  readonly heresyTier?: HeresyVisualTier | undefined;
  readonly offsetX?: number | undefined;
  readonly offsetY?: number | undefined;
  readonly heroVfx?: HeroVfxProfile | undefined;
}

export interface GauntletFlourishFxInput {
  readonly elapsedMs: number;
  readonly durationMs: number;
  readonly clashCenterX: number;
  readonly clashCenterY: number;
  readonly leadKnuckleX: number;
  readonly leadKnuckleY: number;
  readonly facing: FacingDirection;
  readonly glintHex?: string | undefined;
}

export interface GauntletSlamSparkSample {
  readonly x: number;
  readonly y: number;
  readonly prevX: number;
  readonly prevY: number;
  readonly colorHex: string;
  readonly backingHex: string;
  readonly sizePx: number;
  readonly alpha: number;
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

// 4-Layer Hierarchy knuckle shock-cone: forged iron-umber/warm-ivory Normal vs HERO_OVERDRIVE Crit
export function renderGauntletKnuckleCone(
  compositor: DualBufferCompositor,
  input: GauntletConeFxInput,
): void {
  const p = clamp01(Number.isFinite(input.progress) ? input.progress : 0);
  const fade = Math.max(0, 1 - p);
  if (fade <= 0.05) return;

  const dx = Math.cos(input.aimElevationRad) * input.facing;
  const dy = Math.sin(input.aimElevationRad);
  const ox = toPx(input.originX + dx * 2.5) + toPx(input.offsetX ?? 0);
  const oy = toPx(input.originY + dy * 2.5) + toPx(input.offsetY ?? 0);
  const px = -dy;
  const py = dx;

  const coneLen = (input.isCrit ? 14 : 13) * (0.82 + p * 0.18) * RENDER_SCALE;
  const halfSpread = (input.isCrit ? 6.0 : 5.4) * RENDER_SCALE;
  const ink = hexToAbgr(INK_CONTOUR_HEX);

  const heresyTier: HeresyVisualTier = input.heresyTier ?? 'none';
  const heresyOn = isHeresyActive(heresyTier);
  const overdrive = resolveSlashPalette(input.heroVfx ?? DEFAULT_HERO_VFX_PROFILE, 'hero_overdrive');
  const leadCol = heresyOn ? OBSIDIAN_CRIMSON_ABGR.hotTip : hexToAbgr(input.isCrit ? overdrive.coreHex : GAUNTLET_NORMAL_CONE_PALETTE.leadHex);
  const midCol = heresyOn ? OBSIDIAN_CRIMSON_ABGR.voidCore : hexToAbgr(input.isCrit ? overdrive.midHex : GAUNTLET_NORMAL_CONE_PALETTE.midHex);
  const rimCol = heresyOn ? resolveHeresyRimAbgr(heresyTier) : hexToAbgr(input.isCrit ? overdrive.rimHex : GAUNTLET_NORMAL_CONE_PALETTE.bronzeHex);
  const deepCol = heresyOn ? OBSIDIAN_CRIMSON_ABGR.backGlowMid : hexToAbgr(input.isCrit ? overdrive.trailHex : GAUNTLET_NORMAL_CONE_PALETTE.umberHex);

  const frontX = ox + dx * coneLen;
  const frontY = oy + dy * coneLen;

  for (let s = -halfSpread; s <= halfSpread; s += 0.55) {
    const r = Math.abs(s) / halfSpread;
    const tipBack = r * 4.8 * RENDER_SCALE;
    const sx = ox + px * (s * 0.42);
    const sy = oy + py * (s * 0.42);
    const ex = frontX + px * s - dx * tipBack;
    const ey = frontY + py * s - dy * tipBack;
    const bodyCol = heresyOn ? (r < 0.5 ? midCol : r < 0.82 ? rimCol : deepCol) : (r < 0.34 ? midCol : r < 0.72 ? rimCol : deepCol);
    compositor.drawLineAlpha(sx, sy, ex, ey, bodyCol, Math.min(1, fade * 1.15));
    if (r < 0.88) {
      const lx = ex - dx * 2.4 * RENDER_SCALE;
      const ly = ey - dy * 2.4 * RENDER_SCALE;
      compositor.drawLineAlpha(lx, ly, ex, ey, heresyOn && r > 0.35 ? rimCol : leadCol, Math.min(1, fade * 1.25));
      compositor.putPixel(snapPx(ex + dx), snapPx(ey + dy), heresyOn ? OBSIDIAN_CRIMSON_ABGR.backGlowDeep : ink);
    }
  }

  for (const edgeSign of [-1, 1] as const) {
    const baseX = ox + px * (edgeSign * (halfSpread * 0.46 + 1));
    const baseY = oy + py * (edgeSign * (halfSpread * 0.46 + 1));
    const edgeX = frontX + px * (edgeSign * (halfSpread + 1)) - dx * 4.8 * RENDER_SCALE;
    const edgeY = frontY + py * (edgeSign * (halfSpread + 1)) - dy * 4.8 * RENDER_SCALE;
    compositor.drawLine(baseX, baseY, edgeX, edgeY, heresyOn ? OBSIDIAN_CRIMSON_ABGR.backGlowDeep : ink);
  }

  if (heresyOn) {
    drawObsidianRimGlowSegment(compositor, ox, oy, frontX, frontY, Math.max(1.5, halfSpread * 0.55), halfSpread + toSize(3), heresyTier, 0.52 * fade);
    drawObsidianHotTipGlow(compositor, frontX, frontY, 0.68 * fade, 2);
    renderHeresyArcCrackle(compositor, {
      mode: 'local', originX: input.originX, originY: input.originY,
      targetX: input.originX + dx * 15, targetY: input.originY + dy * 15,
      tier: heresyTier, seed: 0xfa57 + snapPx(input.originX), simTimeMs: p * 120, lifeProgress: 0.08 + p * 0.92,
      alpha: fade, offsetX: input.offsetX, offsetY: input.offsetY,
    });
    return;
  }

  if (input.isCrit) {
    compositor.drawQuantizedGlow(
      ox + dx * (coneLen * 0.55),
      oy + dy * (coneLen * 0.55),
      toSize(10),
      overdrive.glowHex,
      0.54 * fade,
      3,
    );
  } else {
    compositor.drawQuantizedGlow(
      ox + dx * (coneLen * 0.52),
      oy + dy * (coneLen * 0.52),
      toSize(7),
      GAUNTLET_NORMAL_CONE_PALETTE.glowHex,
      0.24 * fade,
      2,
    );
  }
}

// Rising Right Uppercut HERO_OVERDRIVE arc anchored directly on target chin/hurtbox
export function renderGauntletUppercutArc(
  compositor: DualBufferCompositor,
  input: GauntletUppercutFxInput,
): void {
  const p = clamp01(Number.isFinite(input.progress) ? input.progress : 0);
  const fade = Math.max(0, 1 - p);
  if (fade <= 0.05) return;

  const ox = toPx(input.originX) + toPx(input.offsetX ?? 0);
  const oy = toPx(input.originY) + toPx(input.offsetY ?? 0);
  const f = input.facing;
  const radiusX = Math.max(18, input.radiusPx) * RENDER_SCALE;
  const arcCx = ox - radiusX * 0.72 * f;
  const heresyTier: HeresyVisualTier = input.heresyTier ?? 'none';
  const heresyOn = isHeresyActive(heresyTier);
  const overdrive = resolveSlashPalette(input.heroVfx ?? DEFAULT_HERO_VFX_PROFILE, 'hero_overdrive');
  const coreCol = heresyOn ? resolveHeresyRimAbgr(heresyTier) : hexToAbgr(overdrive.coreHex);
  const midCol = heresyOn ? OBSIDIAN_CRIMSON_ABGR.voidCore : hexToAbgr(overdrive.midHex);
  const rimCol = heresyOn ? OBSIDIAN_CRIMSON_ABGR.backGlowBright : hexToAbgr(overdrive.rimHex);
  const trailCol = heresyOn ? OBSIDIAN_CRIMSON_ABGR.backGlowMid : hexToAbgr(overdrive.trailHex);
  const inkCol = heresyOn ? OBSIDIAN_CRIMSON_ABGR.backGlowDeep : hexToAbgr(INK_CONTOUR_HEX);

  const startA = 0.72;
  const endA = -1.68;
  const squashY = 1.08;
  const bandPx = 10 * RENDER_SCALE;
  const steps = Math.max(112, Math.ceil(radiusX * Math.abs(endA - startA) * 2.8));
  const leadCut = p * 0.36;
  const maxFloorY = INTERNAL_FLOOR_Y + toPx(input.offsetY ?? 0);

  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps;
    if (u < leadCut) continue;
    const normU = (u - leadCut) / Math.max(0.05, 1 - leadCut);
    const ang = startA + (endA - startA) * u + input.aimElevationRad * 0.25;
    const taper = Math.sin(normU * Math.PI);
    const thickness = Math.max(1, snapPx(bandPx * Math.pow(taper, 0.7) * fade));
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang) * squashY;

    if (thickness >= 2 && fade > 0.3) {
      const outY = oy + sinA * (radiusX + 1);
      if (snapPx(outY) <= maxFloorY) {
        compositor.putPixel(arcCx + cosA * (radiusX + 1) * f, outY, inkCol);
      }
    }

    for (let b = 0; b < thickness; b += 1) {
      const r = radiusX - b;
      const wy = oy + sinA * r;
      if (snapPx(wy) > maxFloorY) continue;
      const col = heresyOn
        ? (b === 0 && normU > 0.72 ? OBSIDIAN_CRIMSON_ABGR.hotTip : b <= 1 ? coreCol : b <= thickness * 0.74 ? midCol : b <= thickness * 0.88 ? rimCol : trailCol)
        : (b <= 1 ? coreCol : b <= thickness * 0.42 ? midCol : b <= thickness * 0.74 ? rimCol : trailCol);
      const alpha = b <= 1 ? Math.min(1, fade * 1.28) : Math.min(1, fade * (1.08 - (b / Math.max(1, thickness)) * 0.32));
      if (heresyOn && b <= thickness * 0.74 && alpha >= 0.85) compositor.putPixel(arcCx + cosA * r * f, wy, col);
      else compositor.ditherPixel(arcCx + cosA * r * f, wy, col, alpha);
    }
  }

  for (let s = -1; s <= 1; s += 1) {
    const sx = ox - toSize(4) * f + s * toSize(4);
    const sy0 = Math.min(maxFloorY, oy + toPx(6 - p * 8));
    const sy1 = sy0 - (12 + (s === 0 ? 5 : 0)) * RENDER_SCALE * fade;
    compositor.drawLineAlpha(sx, sy0, sx, sy1, s === 0 ? (heresyOn ? OBSIDIAN_CRIMSON_ABGR.hotTip : coreCol) : (heresyOn ? coreCol : rimCol), fade);
  }

  if (heresyOn) {
    drawObsidianRimGlowSegment(compositor, ox - toPx(3) * f, oy, ox - toPx(3) * f, oy - radiusX * 0.9, 2, toSize(5), heresyTier, 0.56 * fade);
    drawObsidianHotTipGlow(compositor, ox - toPx(3) * f, oy - radiusX * 0.9, 0.72 * fade, 2);
    renderHeresyArcCrackle(compositor, {
      mode: 'local', originX: input.originX, originY: input.originY,
      targetX: input.originX, targetY: input.originY - 22,
      tier: heresyTier, seed: 0x099e + snapPx(input.originX), simTimeMs: p * 160, lifeProgress: 0.08 + p * 0.92,
      alpha: fade, offsetX: input.offsetX, offsetY: input.offsetY,
    });
    return;
  }

  compositor.drawQuantizedGlow(ox - toPx(3) * f, oy - radiusX * 0.45, toSize(16), overdrive.glowHex, 0.62 * fade, 3);
}

export function sampleGauntletChestSlamSparks(
  input: GauntletFlourishFxInput,
): readonly GauntletSlamSparkSample[] {
  const elapsed = Number.isFinite(input.elapsedMs) ? input.elapsedMs : -1;
  if (elapsed < GAUNTLET_CHEST_SLAM_IMPACT_MS || elapsed > GAUNTLET_CHEST_SLAM_END_MS) return [];
  const u = clamp01(
    (elapsed - GAUNTLET_CHEST_SLAM_IMPACT_MS) /
      (GAUNTLET_CHEST_SLAM_END_MS - GAUNTLET_CHEST_SLAM_IMPACT_MS),
  );
  const fade = Math.max(0, 1 - u);
  if (fade <= 0.04) return [];

  const result: GauntletSlamSparkSample[] = [];
  const palette = ['#fef3c7', '#f59e0b', '#fef3c7', '#fbbf24'] as const;
  const prevU = Math.max(0, u - 0.14);

  for (let i = 0; i < GAUNTLET_CHEST_SLAM_SPARK_COUNT; i += 1) {
    const ang = (i / GAUNTLET_CHEST_SLAM_SPARK_COUNT) * Math.PI * 2 + (i % 2 === 0 ? 0.12 : -0.14);
    const speedPx = 11 + (i % 4) * 3.8 + (i % 3) * 1.6;
    const gravityPx = 12 + (i % 3) * 3.5;
    const dx = Math.cos(ang) * (2.5 + speedPx * u);
    const dy = Math.sin(ang) * (2.5 + speedPx * u) - 3.5 * u;
    const x = input.clashCenterX + dx;
    const y = input.clashCenterY + dy + gravityPx * u * u;
    const prevDx = Math.cos(ang) * (2.0 + speedPx * prevU);
    const prevDy = Math.sin(ang) * (2.0 + speedPx * prevU) - 3.5 * prevU;
    const prevX = input.clashCenterX + prevDx;
    const prevY = input.clashCenterY + prevDy + gravityPx * prevU * prevU;
    result.push({
      x,
      y,
      prevX,
      prevY,
      colorHex: palette[i % palette.length] ?? '#fef3c7',
      backingHex: INK_CONTOUR_HEX,
      sizePx: i % 3 === 0 ? 2 : 1,
      alpha: clamp01(fade * (i % 2 === 0 ? 1.12 : 0.96)),
    });
  }
  return result;
}

// High-contrast Chest Knuckle-Slam sparks with #08070d backing on colorBuf + hot center lightBuf flash
export function renderGauntletFlourishFx(
  compositor: DualBufferCompositor,
  input: GauntletFlourishFxInput,
  offsetX = 0,
  offsetY = 0,
): void {
  const elapsed = Number.isFinite(input.elapsedMs) ? input.elapsedMs : -1;
  const duration = Math.max(1, Number.isFinite(input.durationMs) ? input.durationMs : 1850);
  if (elapsed < 0 || elapsed > duration) return;

  const oxPx = toPx(offsetX);
  const oyPx = toPx(offsetY);
  const sparks = sampleGauntletChestSlamSparks(input);
  if (sparks.length > 0) {
    const u = clamp01(
      (elapsed - GAUNTLET_CHEST_SLAM_IMPACT_MS) /
        (GAUNTLET_CHEST_SLAM_END_MS - GAUNTLET_CHEST_SLAM_IMPACT_MS),
    );
    const fade = Math.max(0, 1 - u);
    const cx = toPx(input.clashCenterX) + oxPx;
    const cy = toPx(input.clashCenterY) + oyPx;
    const ink = hexToAbgr(INK_CONTOUR_HEX);

    if (u < 0.42) {
      const flashU = 1 - u / 0.42;
      const arm = toSize(3 + flashU * 7, 3);
      const ivory = hexToAbgr('#fef3c7');
      const amber = hexToAbgr('#f59e0b');
      compositor.fillRect(cx - 2, cy - 2, 5, 5, ink);
      compositor.drawLineAlpha(cx - arm, cy, cx + arm, cy, amber, flashU);
      compositor.drawLineAlpha(cx, cy - arm, cx, cy + arm, amber, flashU);
      compositor.fillRect(cx - 1, cy - 1, 3, 3, ivory);
      compositor.drawQuantizedGlow(cx, cy, toSize(12 + flashU * 7), '#f59e0b', 0.72 * flashU, 3);
      compositor.drawQuantizedGlow(cx, cy, toSize(6 + flashU * 3), '#fef3c7', 0.65 * flashU, 2);
    }

    for (let i = 0; i < sparks.length; i += 1) {
      const sp = sparks[i];
      if (!sp) continue;
      const sx = toPx(sp.x) + oxPx;
      const sy = toPx(sp.y) + oyPx;
      if (sp.sizePx >= 2) {
        if (sp.alpha >= 0.35) compositor.fillRect(sx - 1, sy - 1, 4, 4, ink);
        else compositor.fillRectAlpha(sx - 1, sy - 1, 4, 4, ink, sp.alpha * 0.92);
      } else {
        compositor.putPixel(sx - 1, sy, ink);
        compositor.putPixel(sx + 1, sy, ink);
        compositor.putPixel(sx, sy - 1, ink);
        compositor.putPixel(sx, sy + 1, ink);
      }
    }

    for (let i = 0; i < sparks.length; i += 1) {
      const sp = sparks[i];
      if (!sp) continue;
      const sx = toPx(sp.x) + oxPx;
      const sy = toPx(sp.y) + oyPx;
      const col = hexToAbgr(sp.colorHex);
      if (sp.sizePx >= 2) {
        if (sp.alpha >= 0.72) compositor.fillRect(sx, sy, 2, 2, col);
        else compositor.fillRectAlpha(sx, sy, 2, 2, col, sp.alpha);
      } else if (sp.alpha >= 0.72) {
        compositor.drawLine(toPx(sp.prevX) + oxPx, toPx(sp.prevY) + oyPx, sx, sy, col);
      } else {
        compositor.drawLineAlpha(toPx(sp.prevX) + oxPx, toPx(sp.prevY) + oyPx, sx, sy, col, sp.alpha);
      }
    }
    compositor.drawQuantizedGlow(cx, cy, toSize(10), '#f59e0b', 0.34 * fade, 2);
  }

  if (
    elapsed >= GAUNTLET_SHOULDER_ROLL_GLINT_START_MS &&
    elapsed <= GAUNTLET_SHOULDER_ROLL_GLINT_END_MS
  ) {
    const u =
      (elapsed - GAUNTLET_SHOULDER_ROLL_GLINT_START_MS) /
      (GAUNTLET_SHOULDER_ROLL_GLINT_END_MS - GAUNTLET_SHOULDER_ROLL_GLINT_START_MS);
    renderControlledFinisherGlint(
      compositor,
      input.leadKnuckleX,
      input.leadKnuckleY,
      u,
      offsetX,
      offsetY,
      input.glintHex ?? '#f2c14e',
    );
  }
}

// Two-layer anvil-drop dust plume strictly above ARENA_FLOOR_Y (low ground wave + rising billow)
export function spawnAnvilDropDustPlume(
  pools: RenderPools,
  rng: SeededRng,
  x: number,
  floorY: number,
  landingEk: number,
): void {
  const scale = Math.max(0.65, Math.min(1.45, 0.75 + landingEk / 2400));
  const waveCount = Math.max(8, snapPx(10 * scale));
  const billowCount = Math.max(6, snapPx(8 * scale));

  pools.spawnCombatFx({
    priority: POOL_PRIORITY.HIGH,
    maxLifeMs: 220,
    layer: 'back',
    shape: 'ring',
    x,
    y: floorY - 1,
    vx: 0,
    vy: 0,
    sizePx: snapPx(11 * scale),
    colorHex: '#d8d4cc',
    lightColorHex: '#f5b855',
    lightRadiusPx: 10,
    lightIntensity: 0.26,
    glowBands: 2,
  });

  for (let i = 0; i < waveCount; i += 1) {
    const side = i % 2 === 0 ? -1 : 1;
    pools.spawnCombatFx({
      priority: POOL_PRIORITY.HIGH,
      maxLifeMs: 260 + rng.nextInt(0, 120),
      layer: 'back',
      shape: 'pixel',
      x: x + side * (2 + rng.next() * 5),
      y: floorY - 1 - rng.next() * 2,
      vx: side * (46 + rng.next() * 38) * scale,
      vy: -(6 + rng.next() * 12),
      gravityPxPerSec2: 88,
      dragPerSec: 3.1,
      sizePx: i % 3 === 0 ? 2 : 1,
      colorHex: i % 2 === 0 ? '#d8d4cc' : '#a8a2b3',
    });
  }

  for (let j = 0; j < billowCount; j += 1) {
    const side = j % 2 === 0 ? -1 : 1;
    pools.spawnCombatFx({
      priority: POOL_PRIORITY.NORMAL,
      maxLifeMs: 360 + rng.nextInt(0, 140),
      layer: 'front',
      shape: 'pixel',
      x: x + side * (3 + rng.next() * 9),
      y: floorY - 2 - rng.next() * 3,
      vx: side * (16 + rng.next() * 20),
      vy: -(24 + rng.next() * 24) * scale,
      gravityPxPerSec2: 64,
      dragPerSec: 2.5,
      sizePx: j % 2 === 0 ? 2 : 1,
      colorHex: j % 3 === 0 ? '#e8e4dc' : '#8d8699',
    });
  }
}
