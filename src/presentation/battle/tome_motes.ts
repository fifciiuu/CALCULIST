import type { SeededRng } from '../../core/rng.ts';
import { ARENA_FLOOR_Y } from '../../data/biomes.ts';
import { type PropSpringState, applyPropHitJolt } from '../physics/secondary_springs.ts';
import { INK_CONTOUR_HEX } from '../render/compositor.ts';
import { POOL_PRIORITY, type RenderPools } from '../render/pools.ts';
import {
  TOME_BASE_PALETTE,
  type TomeBacklashGlyphVisual,
  type TomeRunicMoteKind,
} from '../render/tome_fx.ts';
import type { SkeletonRig } from '../render/skeletons.ts';
import { computeBacklashFloaterY } from './combat_fx_emitters.ts';

export const TOME_HITSTOP_CREEP_SCALE = 0.08;
export const TOME_BACKLASH_OVERLOAD_START_MS = 70;
export const TOME_BACKLASH_DETONATE_MS = 250;
export const TOME_BACKLASH_DETONATE_DURATION_MS = 240;

const TOME_MAX_ACTIVE_MOTES = 22;

export interface ActiveTomeMote {
  readonly kind: TomeRunicMoteKind;
  readonly sealHitIndex: number;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  readonly gravity: number;
  readonly drag: number;
  readonly sizePx: number;
  readonly isCritOverdrive: boolean;
  readonly isBacklash: boolean;
  ageMs: number;
  readonly maxLifeMs: number;
  alpha: number;
  dissolving: boolean;
}

export interface ActiveTomeBurst {
  readonly x: number;
  readonly y: number;
  readonly radiusPx: number;
  readonly isCritOverdrive: boolean;
  elapsedMs: number;
  readonly durationMs: number;
}

export interface ActiveTomeBacklashDetonate {
  readonly x: number;
  readonly y: number;
  elapsedMs: number;
  readonly durationMs: number;
}

export interface TomeMoteCarrier {
  readonly spring: PropSpringState;
  springDetached: boolean;
  backlashOverload: TomeBacklashGlyphVisual | null;
  backlashDetonate: ActiveTomeBacklashDetonate | null;
  readonly motes: ActiveTomeMote[];
  readonly bursts: ActiveTomeBurst[];
}

export function computeTomeMoteAlpha(ageMs: number, maxLifeMs: number): number {
  const u = Math.max(0, Math.min(1, ageMs / Math.max(1, maxLifeMs)));
  if (u < 0.08) return 0.62 + (u / 0.08) * 0.38;
  return Math.max(0, (1 - u) * (1 - u * 0.35));
}

export function pushTomeMote(
  state: TomeMoteCarrier,
  mote: Omit<ActiveTomeMote, 'prevX' | 'prevY' | 'ageMs' | 'alpha'>,
): void {
  if (state.motes.length >= TOME_MAX_ACTIVE_MOTES) state.motes.shift();
  state.motes.push({
    ...mote,
    prevX: mote.x,
    prevY: mote.y,
    ageMs: 0,
    alpha: computeTomeMoteAlpha(0, mote.maxLifeMs),
  });
}

export function burstSealTrailMotes(
  state: TomeMoteCarrier,
  rng: SeededRng,
  sealHitIndex: number,
  cx: number,
  cy: number,
  isCritOverdrive: boolean,
): void {
  for (let i = 0; i < state.motes.length; i += 1) {
    const m = state.motes[i];
    if (!m || m.sealHitIndex !== sealHitIndex || m.dissolving) continue;
    const ang = Math.atan2(m.y - cy, m.x - cx) + (rng.next() - 0.5) * 0.7;
    const kick = 22 + rng.next() * 26;
    m.vx = Math.cos(ang) * kick;
    m.vy = Math.sin(ang) * kick - 10;
    m.dissolving = true;
    m.ageMs = Math.max(m.ageMs, m.maxLifeMs * 0.35);
    m.alpha = computeTomeMoteAlpha(m.ageMs, m.maxLifeMs);
  }
  const scatterCount = isCritOverdrive ? 6 : 5;
  for (let i = 0; i < scatterCount; i += 1) {
    const ang = (i / scatterCount) * Math.PI * 2 + (rng.next() - 0.5) * 0.45;
    const spd = 28 + rng.next() * 34;
    pushTomeMote(state, {
      kind: i % 3 === 0 ? 'ink_mote' : 'seal_scatter',
      sealHitIndex: -1,
      x: cx + (rng.next() - 0.5) * 4,
      y: cy + (rng.next() - 0.5) * 4,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - 12,
      gravity: 75,
      drag: 2.2,
      sizePx: i % 2 === 0 ? 2 : 1,
      isCritOverdrive,
      isBacklash: false,
      maxLifeMs: 210 + rng.nextInt(0, 90),
      dissolving: true,
    });
  }
}

// Steps drifting ink motes, page-glints, and bursts at 0.08x pressurized micro-creep during active hitstop
export function stepTomeHitstopParticles(state: TomeMoteCarrier, dtMs: number, hitstopActive: boolean): void {
  if (!Number.isFinite(dtMs) || dtMs <= 0) return;
  const posDtSec = dtMs * (hitstopActive ? TOME_HITSTOP_CREEP_SCALE : 1) * 0.001;

  for (let i = state.motes.length - 1; i >= 0; i -= 1) {
    const m = state.motes[i];
    if (!m) continue;
    const ageScale = hitstopActive
      ? (m.dissolving ? 0.34 : TOME_HITSTOP_CREEP_SCALE)
      : (m.dissolving ? 1.35 : 1);
    m.ageMs += dtMs * ageScale;
    if (m.ageMs >= m.maxLifeMs) {
      state.motes.splice(i, 1);
      continue;
    }
    m.prevX = m.x;
    m.prevY = m.y;
    const damp = Math.max(0, 1 - m.drag * posDtSec);
    m.vx *= damp;
    m.vy = m.vy * damp + m.gravity * posDtSec;
    m.x += m.vx * posDtSec;
    m.y = Math.min(ARENA_FLOOR_Y - 1, m.y + m.vy * posDtSec);
    m.alpha = computeTomeMoteAlpha(m.ageMs, m.maxLifeMs);
  }

  for (let i = state.bursts.length - 1; i >= 0; i -= 1) {
    const b = state.bursts[i];
    if (!b) continue;
    b.elapsedMs += hitstopActive ? dtMs * TOME_HITSTOP_CREEP_SCALE : dtMs;
    if (b.elapsedMs >= b.durationMs) state.bursts.splice(i, 1);
  }

  if (state.backlashDetonate) {
    state.backlashDetonate.elapsedMs += hitstopActive ? dtMs * TOME_HITSTOP_CREEP_SCALE : dtMs;
    if (state.backlashDetonate.elapsedMs >= state.backlashDetonate.durationMs) state.backlashDetonate = null;
  }
}

export function spawnTomeWhiffInkSmoke(pools: RenderPools, rng: SeededRng, x: number, y: number): void {
  const colors = ['#b4aec2', '#8f889e', '#655e75', '#3e384d'] as const;
  pools.spawnCombatFx({
    priority: POOL_PRIORITY.HIGH, maxLifeMs: 240, layer: 'front', shape: 'ring', x, y,
    vx: 0, vy: -5, sizePx: 6, colorHex: '#736c82',
  });
  for (let i = 0; i < 12; i += 1) {
    const ang = (i / 12) * Math.PI * 2 + (rng.next() - 0.5) * 0.4;
    const spd = 12 + rng.next() * 22;
    pools.spawnCombatFx({
      priority: POOL_PRIORITY.NORMAL, maxLifeMs: 290 + rng.nextInt(0, 150), layer: 'front', shape: 'pixel',
      x: x + (rng.next() - 0.5) * 4, y: y + (rng.next() - 0.5) * 4,
      vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 16, gravityPxPerSec2: -12, dragPerSec: 2.4,
      sizePx: i < 6 ? 2 : 1, colorHex: colors[i % colors.length] ?? '#736c82',
    });
  }
  pools.spawnFloater({
    priority: POOL_PRIORITY.HIGH, maxLifeMs: 680, x: x + 4, y: y - 14, vy: -20, text: 'WHIFF',
    colorHex: '#9b93a8', outlineHex: INK_CONTOUR_HEX, dropShadowHex: INK_CONTOUR_HEX, variant: 'bold_5x7', scale: 1,
  });
}

export function spawnTomeGrazeFractureFx(pools: RenderPools, rng: SeededRng, x: number, y: number): void {
  pools.spawnCombatFx({
    priority: POOL_PRIORITY.HIGH, maxLifeMs: 190, layer: 'front', shape: 'ring', x, y,
    vx: 0, vy: 0, sizePx: 11, colorHex: TOME_BASE_PALETTE.sigilCoreHex,
    lightColorHex: TOME_BASE_PALETTE.sigilGlowHex, lightRadiusPx: 12, lightIntensity: 0.42, glowBands: 2,
  });
  for (let i = 0; i < 10; i += 1) {
    const ang = i < 4 ? (i - 1.5) * 0.28 : (i / 10) * Math.PI * 2 + (rng.next() - 0.5) * 0.35;
    const spd = (i < 4 ? 48 : 24) + rng.next() * 28;
    const isAsh = i >= 6;
    pools.spawnCombatFx({
      priority: POOL_PRIORITY.NORMAL, maxLifeMs: 185 + rng.nextInt(0, 110), layer: 'front',
      shape: isAsh ? 'pixel' : 'shard', x, y,
      vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 10, gravityPxPerSec2: isAsh ? 40 : 155, dragPerSec: 2.2,
      sizePx: isAsh ? 2 : 1,
      colorHex: isAsh ? '#d8cbb4' : i % 2 === 0 ? TOME_BASE_PALETTE.sigilGoldHex : TOME_BASE_PALETTE.sigilCoreHex,
      lightColorHex: isAsh ? null : TOME_BASE_PALETTE.sigilGlowHex, lightRadiusPx: 5, lightIntensity: 0.28, glowBands: 2,
    });
  }
}

export function spawnTomeBacklashPageFlareFx(
  pools: RenderPools,
  rng: SeededRng,
  bookX: number,
  bookY: number,
  attackerRig: SkeletonRig,
  damage: number,
  state?: TomeMoteCarrier,
): void {
  const facing = attackerRig.getFacing();
  const flareY = bookY - 5;
  if (state) {
    state.springDetached = true;
    state.backlashOverload = null;
    state.backlashDetonate = { x: bookX, y: flareY, elapsedMs: 0, durationMs: TOME_BACKLASH_DETONATE_DURATION_MS };
    applyPropHitJolt(state.spring, -95 * facing, -26);
    for (let i = 0; i < 6; i += 1) {
      const ang = (i / 6) * Math.PI * 2 + (rng.next() - 0.5) * 0.4;
      const spd = 24 + rng.next() * 34;
      pushTomeMote(state, {
        kind: i % 2 === 0 ? 'ink_mote' : 'ember',
        sealHitIndex: -1,
        x: bookX + (rng.next() - 0.5) * 4,
        y: flareY + (rng.next() - 0.5) * 3,
        vx: Math.cos(ang) * spd - 10 * facing,
        vy: Math.sin(ang) * spd - 14,
        gravity: i % 2 === 0 ? -12 : 65,
        drag: 2.2,
        sizePx: i % 2 === 0 ? 2 : 1,
        isCritOverdrive: false,
        isBacklash: true,
        maxLifeMs: 250 + rng.nextInt(0, 90),
        dissolving: true,
      });
    }
  }
  pools.spawnCombatFx({
    priority: POOL_PRIORITY.CORE_BURST, maxLifeMs: 210, layer: 'front', shape: 'ring', x: bookX, y: flareY,
    vx: 0, vy: 0, sizePx: 9, colorHex: '#dc2626', lightColorHex: '#991b1b', lightRadiusPx: 14, lightIntensity: 0.52, glowBands: 2,
  });
  const smokeColors = ['#08070d', '#1a0812', '#3e384d'] as const;
  const glyphColors = ['#dc2626', '#991b1b', '#fbbf24'] as const;
  for (let i = 0; i < 16; i += 1) {
    const isSmoke = i % 3 === 0;
    const ang = (i / 16) * Math.PI * 2 + (rng.next() - 0.5) * 0.3;
    const spd = (isSmoke ? 16 : 26) + rng.next() * (isSmoke ? 26 : 42);
    pools.spawnCombatFx({
      priority: i < 5 ? POOL_PRIORITY.CORE_BURST : POOL_PRIORITY.HIGH, maxLifeMs: (isSmoke ? 280 : 215) + rng.nextInt(0, 130),
      layer: 'front', shape: isSmoke ? 'pixel' : i % 2 === 0 ? 'spark_line' : 'shard', x: bookX, y: flareY,
      vx: Math.cos(ang) * spd - 8 * facing, vy: Math.sin(ang) * spd - (isSmoke ? 18 : 14),
      gravityPxPerSec2: isSmoke ? -14 : 95, dragPerSec: isSmoke ? 2.6 : 2.2,
      sizePx: isSmoke || i % 4 === 1 ? 2 : 1,
      colorHex: isSmoke ? (smokeColors[i % smokeColors.length] ?? '#1a0812') : (glyphColors[i % glyphColors.length] ?? '#dc2626'),
      lightColorHex: isSmoke ? null : '#dc2626', lightRadiusPx: isSmoke ? 0 : 6, lightIntensity: isSmoke ? 0 : 0.34, glowBands: 2,
    });
  }
  pools.spawnFloater({
    priority: POOL_PRIORITY.CORE_BURST, maxLifeMs: 760, x: attackerRig.getRootX(),
    y: computeBacklashFloaterY(attackerRig), vy: -28, text: `-${damage}`,
    colorHex: '#e03c4b', outlineHex: INK_CONTOUR_HEX, dropShadowHex: INK_CONTOUR_HEX, variant: 'bold_5x7', scale: 1,
  });
}
