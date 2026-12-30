import type { SeededRng } from '../../core/rng.ts';
import type { ActionHit } from '../../core/timing/action_schema.ts';
import { ARENA_FLOOR_Y } from '../../data/biomes.ts';
import { type PropSpringState, applyPropHitJolt } from '../physics/secondary_springs.ts';
import {
  ASTRAL_ORB_BASE_PALETTE,
  type AstralOrbBacklashPulseVisual,
  type AstralOrbCosmicMoteKind,
  type AstralOrbSphereKind,
} from '../render/astral_orb_fx.ts';
import { getSafeCeilingY } from '../render/clips/clip_contracts.ts';
import { INK_CONTOUR_HEX } from '../render/compositor.ts';
import { POOL_PRIORITY, type RenderPools } from '../render/pools.ts';
import type { SkeletonRig } from '../render/skeletons.ts';
import type { LanePreset, MeleeVerdict } from './battle_types.ts';
import { computeBacklashFloaterY } from './combat_fx_emitters.ts';

export const ASTRAL_ORB_NORMAL_FLIGHT_MS = 400;
export const ASTRAL_ORB_GRAZE_FLIGHT_MS = 340;
export const ASTRAL_ORB_WHIFF_FLIGHT_MS = 290;
export const ASTRAL_ORB_COMET_FLIGHT_MS = 280;
export const ASTRAL_ORB_HITSTOP_CREEP_SCALE = 0.08;
export const ASTRAL_ORB_BACKLASH_PINCH_START_MS = 70;
export const ASTRAL_ORB_BACKLASH_IMPLODE_MS = 250;
export const ASTRAL_ORB_BACKLASH_IMPLODE_DURATION_MS = 250;
export const ASTRAL_ORB_REFORM_DURATION_MS = 240;
export const ASTRAL_ORB_REFORM_SNAP_FRAC = 0.65;
export const ASTRAL_ORB_TORSO_CLEARANCE_PX = 4.0;
const ASTRAL_ORB_MAX_COSMIC_MOTES = 24;

export interface ActiveOrbReform {
  x: number;
  y: number;
  elapsedMs: number;
  readonly durationMs: number;
  readonly isCritOverdrive: boolean;
  snappedIn: boolean;
}

export interface ActiveOrbBurst {
  readonly x: number;
  readonly y: number;
  readonly radiusPx: number;
  readonly isCritOverdrive: boolean;
  readonly isHorizontalStarFlare: boolean;
  elapsedMs: number;
  readonly durationMs: number;
}

export interface ActiveOrbCosmicMote {
  readonly kind: AstralOrbCosmicMoteKind;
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

export interface ActiveOrbBacklashImplode {
  readonly x: number;
  readonly y: number;
  elapsedMs: number;
  readonly durationMs: number;
}

export interface ActiveOrbSmoke {
  readonly x: number;
  readonly y: number;
  elapsedMs: number;
  readonly durationMs: number;
}

export interface AstralOrbMoteCarrier {
  readonly spring: PropSpringState;
  phaseRad: number;
  backlashPinch: AstralOrbBacklashPulseVisual | null;
  backlashImplode: ActiveOrbBacklashImplode | null;
  readonly bursts: ActiveOrbBurst[];
  readonly cosmicMotes: ActiveOrbCosmicMote[];
  smokeCurl: ActiveOrbSmoke | null;
}

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);

export function resolveOrbHitWindow(
  verdict: MeleeVerdict, hitIndex: number, hit: ActionHit,
): { readonly launchActiveMs: number; readonly flightMs: number; readonly kind: AstralOrbSphereKind | 'crit_comet' } | null {
  if (verdict === 'Normal') {
    const flight = Math.min(ASTRAL_ORB_NORMAL_FLIGHT_MS, Math.max(120, hit.t - 80));
    return { launchActiveMs: Math.max(0, hit.t - flight), flightMs: flight, kind: 'orb_normal' };
  }
  if (verdict === 'Graze') {
    const flight = Math.min(ASTRAL_ORB_GRAZE_FLIGHT_MS, Math.max(120, hit.t - 80));
    return { launchActiveMs: Math.max(0, hit.t - flight), flightMs: flight, kind: 'orb_graze' };
  }
  if (verdict === 'Crit' && hitIndex < 2) {
    return { launchActiveMs: Math.max(0, hit.t - ASTRAL_ORB_COMET_FLIGHT_MS), flightMs: ASTRAL_ORB_COMET_FLIGHT_MS, kind: 'crit_comet' };
  }
  return null;
}

export function computeOrbSafeOverheadY(lanePreset: LanePreset, desiredY: number, marginBelowCeilingPx = 8): number {
  const minY = getSafeCeilingY(lanePreset) + marginBelowCeilingPx;
  return desiredY < minY ? minY : desiredY;
}

export function computeOrbMoteAlpha(ageMs: number, maxLifeMs: number): number {
  const u = clamp01(ageMs / Math.max(1, maxLifeMs));
  return u < 0.08 ? 0.65 + (u / 0.08) * 0.35 : Math.max(0, (1 - u) * (1 - u * 0.32));
}

export function pushOrbCosmicMote(
  state: AstralOrbMoteCarrier,
  mote: Omit<ActiveOrbCosmicMote, 'prevX' | 'prevY' | 'ageMs' | 'alpha'>,
): void {
  if (state.cosmicMotes.length >= ASTRAL_ORB_MAX_COSMIC_MOTES) state.cosmicMotes.shift();
  state.cosmicMotes.push({
    ...mote,
    prevX: mote.x,
    prevY: mote.y,
    ageMs: 0,
    alpha: computeOrbMoteAlpha(0, mote.maxLifeMs),
  });
}

// Steps orbiting cosmic motes, bursts, and dust ring at 0.08x pressurized micro-creep during active hitstop
export function stepAstralOrbHitstopParticles(
  state: AstralOrbMoteCarrier,
  dtMs: number,
  hitstopActive: boolean,
): void {
  if (!Number.isFinite(dtMs) || dtMs <= 0) return;
  const effScale = hitstopActive ? ASTRAL_ORB_HITSTOP_CREEP_SCALE : 1;
  if (hitstopActive) state.phaseRad = (state.phaseRad + dtMs * effScale * 0.001 * 2.8) % (Math.PI * 2);
  const posDtSec = dtMs * effScale * 0.001;

  for (let i = state.cosmicMotes.length - 1; i >= 0; i -= 1) {
    const m = state.cosmicMotes[i];
    if (!m) continue;
    const ageScale = hitstopActive
      ? (m.dissolving ? 0.34 : ASTRAL_ORB_HITSTOP_CREEP_SCALE)
      : (m.dissolving ? 1.35 : 1);
    m.ageMs += dtMs * ageScale;
    if (m.ageMs >= m.maxLifeMs) {
      state.cosmicMotes.splice(i, 1);
      continue;
    }
    m.prevX = m.x;
    m.prevY = m.y;
    const damp = Math.max(0, 1 - m.drag * posDtSec);
    m.vx *= damp;
    m.vy = m.vy * damp + m.gravity * posDtSec;
    m.x += m.vx * posDtSec;
    m.y = Math.min(ARENA_FLOOR_Y - 1, m.y + m.vy * posDtSec);
    m.alpha = computeOrbMoteAlpha(m.ageMs, m.maxLifeMs);
  }
  for (let i = state.bursts.length - 1; i >= 0; i -= 1) {
    const b = state.bursts[i];
    if (b) {
      b.elapsedMs += dtMs * effScale;
      if (b.elapsedMs >= b.durationMs) state.bursts.splice(i, 1);
    }
  }
  if (state.backlashImplode) {
    state.backlashImplode.elapsedMs += dtMs * effScale;
    if (state.backlashImplode.elapsedMs >= state.backlashImplode.durationMs) state.backlashImplode = null;
  }
  if (state.smokeCurl) {
    state.smokeCurl.elapsedMs += dtMs * effScale;
    if (state.smokeCurl.elapsedMs >= state.smokeCurl.durationMs) state.smokeCurl = null;
  }
}

export function spawnOrbWhiffGrayPuff(pools: RenderPools, rng: SeededRng, x: number, y: number): void {
  const colors = ['#b4aec2', '#8f889e', '#655e75', '#3e384d'] as const;
  pools.spawnCombatFx({
    priority: POOL_PRIORITY.HIGH, maxLifeMs: 240, layer: 'front', shape: 'ring', x, y,
    vx: 0, vy: -5, sizePx: 6, colorHex: '#736c82',
  });
  for (let i = 0; i < 12; i += 1) {
    const ang = (i / 12) * Math.PI * 2 + (rng.next() - 0.5) * 0.4;
    const spd = 10 + rng.next() * 20;
    pools.spawnCombatFx({
      priority: POOL_PRIORITY.NORMAL, maxLifeMs: 280 + rng.nextInt(0, 140), layer: 'front', shape: 'pixel',
      x: x + (rng.next() - 0.5) * 4, y: y + (rng.next() - 0.5) * 4,
      vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 14, gravityPxPerSec2: -10, dragPerSec: 2.3,
      sizePx: i < 6 ? 2 : 1, colorHex: colors[i % colors.length] ?? '#736c82',
    });
  }
  pools.spawnFloater({
    priority: POOL_PRIORITY.HIGH, maxLifeMs: 680, x: x + 4, y: y - 14, vy: -20, text: 'WHIFF',
    colorHex: '#9b93a8', outlineHex: INK_CONTOUR_HEX, dropShadowHex: INK_CONTOUR_HEX, variant: 'bold_5x7', scale: 1,
  });
}

export function spawnOrbGrazeWaveFx(
  state: AstralOrbMoteCarrier, pools: RenderPools, rng: SeededRng, x: number, y: number,
): void {
  pools.spawnCombatFx({
    priority: POOL_PRIORITY.HIGH, maxLifeMs: 210, layer: 'front', shape: 'ring', x, y,
    vx: 0, vy: 0, sizePx: 11, colorHex: ASTRAL_ORB_BASE_PALETTE.coreHex,
    lightColorHex: ASTRAL_ORB_BASE_PALETTE.glowHex, lightRadiusPx: 12, lightIntensity: 0.36, glowBands: 2,
  });
  for (let i = 0; i < 8; i += 1) {
    const ang = (i / 8) * Math.PI * 2 + (rng.next() - 0.5) * 0.3;
    const spd = 22 + rng.next() * 24;
    pools.spawnCombatFx({
      priority: POOL_PRIORITY.NORMAL, maxLifeMs: 185 + rng.nextInt(0, 95), layer: 'front',
      shape: i % 2 === 0 ? 'pixel' : 'shard', x, y,
      vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 8, gravityPxPerSec2: 65, dragPerSec: 2.2,
      sizePx: i % 2 === 0 ? 2 : 1, colorHex: i % 2 === 0 ? ASTRAL_ORB_BASE_PALETTE.dustHex : '#9b93a8',
      lightColorHex: i % 2 === 0 ? ASTRAL_ORB_BASE_PALETTE.glowHex : null, lightRadiusPx: 4, lightIntensity: 0.24, glowBands: 2,
    });
  }
  state.smokeCurl = { x: state.spring.x, y: state.spring.y - 4, elapsedMs: 0, durationMs: 420 };
}

export function spawnAstralOrbBacklashFx(
  state: AstralOrbMoteCarrier, pools: RenderPools, rng: SeededRng,
  orbX: number, orbY: number, attackerRig: SkeletonRig, damage: number,
): void {
  const facing = attackerRig.getFacing();
  applyPropHitJolt(state.spring, -108 * facing, -36);
  state.backlashPinch = null;
  state.backlashImplode = { x: orbX, y: orbY, elapsedMs: 0, durationMs: ASTRAL_ORB_BACKLASH_IMPLODE_DURATION_MS };
  state.smokeCurl = { x: orbX, y: orbY - 4, elapsedMs: 0, durationMs: 460 };
  for (let i = 0; i < 6; i += 1) {
    const ang = (i / 6) * Math.PI * 2 + (rng.next() - 0.5) * 0.35;
    const spd = 24 + rng.next() * 34;
    pushOrbCosmicMote(state, {
      kind: 'star_mote', x: orbX + (rng.next() - 0.5) * 3, y: orbY + (rng.next() - 0.5) * 3,
      vx: Math.cos(ang) * spd - 12 * facing, vy: Math.sin(ang) * spd - 12, gravity: 55, drag: 2.2,
      sizePx: i % 2 === 0 ? 2 : 1, isCritOverdrive: false, isBacklash: true,
      maxLifeMs: 240 + rng.nextInt(0, 90), dissolving: true,
    });
  }
  pools.spawnCombatFx({
    priority: POOL_PRIORITY.CORE_BURST, maxLifeMs: 220, layer: 'front', shape: 'ring', x: orbX, y: orbY,
    vx: 0, vy: 0, sizePx: 10, colorHex: '#dc2626', lightColorHex: '#991b1b', lightRadiusPx: 14, lightIntensity: 0.56, glowBands: 2,
  });
  const colors = ['#dc2626', '#ef4444', '#fca5a5', '#08070d', '#3e384d'] as const;
  for (let i = 0; i < 16; i += 1) {
    const ang = (i / 16) * Math.PI * 2 + (rng.next() - 0.5) * 0.3;
    const spd = 22 + rng.next() * 44;
    pools.spawnCombatFx({
      priority: i < 5 ? POOL_PRIORITY.CORE_BURST : POOL_PRIORITY.HIGH, maxLifeMs: 220 + rng.nextInt(0, 140),
      layer: 'front', shape: i % 3 === 0 ? 'spark_line' : 'pixel', x: orbX, y: orbY,
      vx: Math.cos(ang) * spd - 10 * facing, vy: Math.sin(ang) * spd - 14, gravityPxPerSec2: 80, dragPerSec: 2.4,
      sizePx: i % 2 === 0 ? 2 : 1, colorHex: colors[i % colors.length] ?? '#dc2626',
      lightColorHex: i < 9 ? '#dc2626' : null, lightRadiusPx: 6, lightIntensity: 0.34, glowBands: 2,
    });
  }
  pools.spawnFloater({
    priority: POOL_PRIORITY.CORE_BURST, maxLifeMs: 760, x: attackerRig.getRootX(),
    y: computeBacklashFloaterY(attackerRig), vy: -28, text: `-${damage}`,
    colorHex: '#e03c4b', outlineHex: INK_CONTOUR_HEX, dropShadowHex: INK_CONTOUR_HEX, variant: 'bold_5x7', scale: 1,
  });
}

export function spawnOrbGravityWellPullMote(
  pools: RenderPools, rng: SeededRng, cx: number, floorY: number, halfSpanPx: number,
): void {
  const spread = Math.max(10, halfSpanPx + 9);
  const dx = (rng.next() * 2 - 1) * spread;
  const heightAbove = 5 + rng.next() * 19;
  const maxLifeMs = 160 + rng.nextInt(0, 70);
  const lifeSec = maxLifeMs * 0.001;
  const targetDrop = Math.max(1, heightAbove - 2.5);
  pools.spawnCombatFx({
    priority: POOL_PRIORITY.NORMAL, maxLifeMs, layer: 'front', shape: 'pixel',
    x: cx + dx, y: floorY - heightAbove,
    vx: (-dx * 0.72) / lifeSec, vy: (targetDrop * 0.72) / lifeSec,
    gravityPxPerSec2: 0, dragPerSec: 1.4, sizePx: rng.next() > 0.45 ? 2 : 1,
    colorHex: rng.next() > 0.4 ? '#ecfccb' : '#67e8f9',
    lightColorHex: '#22d3ee', lightRadiusPx: 3, lightIntensity: 0.24, glowBands: 2,
  });
}
