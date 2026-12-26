import type { WeaponId } from '../../core/combat/combat_types.ts';
import { ARENA_FLOOR_Y, LOGICAL_ARENA_WIDTH } from '../../data/biomes.ts';
import type { FacingDirection, SkeletonArchetypeId } from '../render/skeleton_types.ts';
import { sampleDampedHarmonicRad } from './contact_solver.ts';
import {
  type CoulombSkidParams, type CoulombSkidSample, sampleCoulombSkid, solveCoulombSkidParams,
} from './kinematics_solver.ts';
import {
  BIOME_SURFACE_PROFILES, FORCE_TIER_BETA, HEROIC_GRAVITY_PX_S2, PIXELS_PER_METER,
  WEAPON_PHYSICS_PROFILES, type ForceTier, type SurfaceMaterialId,
} from './physics_types.ts';

const TAU = Math.PI * 2;
const DEG_TO_RAD = Math.PI / 180;

export const RANGED_WEAPON_IDS = ['wand', 'tome', 'bow', 'throwing_daggers', 'astral_orb'] as const;
export type RangedWeaponId = (typeof RANGED_WEAPON_IDS)[number];
export const SOLID_RICOCHET_PROJECTILES = ['arrow', 'dagger', 'javelin'] as const;
export type SolidRicochetProjectileKind = (typeof SOLID_RICOCHET_PROJECTILES)[number];
export const ARCANE_SHATTER_PROJECTILES = ['wand_bolt', 'tome_rune'] as const;
export type ArcaneShatterProjectileKind = (typeof ARCANE_SHATTER_PROJECTILES)[number];
export type DomeProjectileKind = SolidRicochetProjectileKind | ArcaneShatterProjectileKind;
export type BallisticProjectileMode = 'tangent' | 'spin';

export const DEFAULT_BOW_LIMB_FLEX_K_PX = 6.0;
export const DEFAULT_BOW_HALF_SPAN_PX = 14.0;
export const BOW_STRING_RELEASE_WN_RAD_S = 140;
export const BOW_STRING_RELEASE_ZETA = 0.16;
export const BOW_STRING_RELEASE_DURATION_MS = 260;
export const BOW_SNAP_CURL_DURATION_MS = 240;

export const DOME_RICOCHET_RESTITUTION = 0.45;
export const DOME_RICOCHET_SPIN_MIN_DEG_PER_60HZ = 35;
export const DOME_RICOCHET_SPIN_MAX_DEG_PER_60HZ = 65;
export const DOME_RICOCHET_SPIN_MIN_RAD_S = DOME_RICOCHET_SPIN_MIN_DEG_PER_60HZ * 60 * DEG_TO_RAD;
export const DOME_RICOCHET_SPIN_MAX_RAD_S = DOME_RICOCHET_SPIN_MAX_DEG_PER_60HZ * 60 * DEG_TO_RAD;
export const DOME_RICOCHET_FADE_MS = 220;
export const DOME_RICOCHET_MAX_FADE_MS = 260;
export const DOME_FLOOR_BOUNCE_RESTITUTION = 0.36;

export const DESKTOP_RUNWAY_BOUNDS = { minX: 0, maxX: LOGICAL_ARENA_WIDTH } as const;
export const PORTRAIT_RUNWAY_BOUNDS = { minX: 80, maxX: 400 } as const;
export const RANGED_CAST_BASE_IMPULSE_PX_S: Readonly<Record<RangedWeaponId, number>> = {
  throwing_daggers: 38, wand: 46, bow: 48, tome: 54, astral_orb: 58,
};
export const WAND_HERESY_RAIL_IMPULSE_MULT = 1.58;
export const DROPPED_PROP_MAX_BOUNCES = 3;
export const ORB_SHARD_FADE_MS = 240;

const PROJECTILE_MASS_KG: Readonly<Record<DomeProjectileKind, number>> = {
  arrow: 0.12, dagger: 0.4, javelin: 1.6, wand_bolt: 0.08, tome_rune: 0.1,
};

export interface BowTensionInput {
  readonly gripX: number; readonly gripY: number; readonly aimAngleRad: number; readonly draw: number;
  readonly handMainX: number; readonly handMainY: number;
  readonly halfSpanPx?: number | undefined; readonly kBowPx?: number | undefined; readonly braceOffsetPx?: number | undefined;
}
export interface BowTensionState {
  drawClamped: number; limbFlexPx: number;
  upperTipX: number; upperTipY: number; lowerTipX: number; lowerTipY: number;
  nockX: number; nockY: number; upperStringLenPx: number; lowerStringLenPx: number; stringHalfAngleRad: number;
}
export interface BowStringReleaseSample {
  active: boolean; isSnapped: boolean; standingWaveOffsetPx: number; envelopePx: number; harmonicRad: number;
  upperCurlProgress: number; lowerCurlProgress: number;
  upperDetachedEndOffsetX: number; upperDetachedEndOffsetY: number;
  lowerDetachedEndOffsetX: number; lowerDetachedEndOffsetY: number; durationMs: number;
}
export interface BallisticProjectileInput {
  readonly startX: number; readonly startY: number; readonly targetX: number; readonly targetY: number;
  readonly flightMs: number; readonly mode: BallisticProjectileMode;
  readonly arcHeightPx?: number | undefined; readonly gravityScale?: number | undefined;
  readonly initialAngleRad?: number | undefined; readonly spinOmegaRadS?: number | undefined; readonly floorY?: number | undefined;
}
export interface BallisticProjectileParams {
  readonly startX: number; readonly startY: number; readonly targetX: number; readonly targetY: number;
  readonly flightMs: number; readonly flightSec: number; readonly mode: BallisticProjectileMode;
  readonly vx: number; readonly vy0: number; readonly gravityPxS2: number;
  readonly initialAngleRad: number; readonly spinOmegaRadS: number; readonly floorY: number;
}
export interface BallisticProjectileSample {
  x: number; y: number; vx: number; vy: number; speedPxS: number;
  angleRad: number; progress: number; arrived: boolean; motionBlurStreakPx: number;
}
export interface DomeRicochetInput {
  readonly projectileKind: DomeProjectileKind; readonly impactX: number; readonly impactY: number;
  readonly incomingVx: number; readonly incomingVy: number; readonly normalX: number; readonly normalY: number;
  readonly surfaceId?: SurfaceMaterialId | undefined; readonly initialAngleRad?: number | undefined;
  readonly impactSeed?: number | undefined; readonly fadeDurationMs?: number | undefined; readonly floorY?: number | undefined;
}
export interface DomeRicochetParams {
  readonly projectileKind: DomeProjectileKind; readonly isArcaneShatter: boolean; readonly recommendedShardCount: 3 | 4;
  readonly impactX: number; readonly impactY: number;
  readonly normalX: number; readonly normalY: number; readonly tangentX: number; readonly tangentY: number;
  readonly vxOut: number; readonly vyOut: number; readonly spinOmegaRadS: number; readonly initialAngleRad: number;
  readonly gravityPxS2: number; readonly floorY: number; readonly floorRestitution: number;
  readonly bounceTimeMs: number; readonly bounceTimeSec: number; readonly xAtBounce: number;
  readonly vxAfterBounce: number; readonly vyAfterBounce: number; readonly secondAirSec: number;
  readonly preBounceEnergy: number; readonly bounceEnergy: number;
  readonly fadeDurationMs: number; readonly totalDurationMs: number;
}
export interface DomeRicochetSample {
  x: number; y: number; vx: number; vy: number; angleRad: number; alpha: number;
  bounceTriggered: boolean; bounceTimeMs: number; bounceEnergy: number; expired: boolean;
}
export interface CastRecoilInput {
  readonly weaponId: RangedWeaponId; readonly tier: ForceTier; readonly archetype: SkeletonArchetypeId;
  readonly totalMassKg: number; readonly surfaceId: SurfaceMaterialId;
  readonly casterX: number; readonly fireDirection: FacingDirection;
  readonly minBoundX?: number | undefined; readonly maxBoundX?: number | undefined;
  readonly bodyHalfWidthPx?: number | undefined; readonly shotImpulseOverridePxS?: number | undefined;
}
export interface CastRecoilParams {
  readonly weaponId: RangedWeaponId; readonly tier: ForceTier;
  readonly fireDirection: 1 | -1; readonly recoilDirection: 1 | -1;
  readonly casterX: number; readonly minBoundX: number; readonly maxBoundX: number;
  readonly effectiveImpulsePxS: number; readonly skid: CoulombSkidParams;
}
export interface CastRecoilSample {
  offsetX: number; worldX: number; vx: number; bootDigInActive: boolean; settled: boolean; totalDurationMs: number;
}
export interface DroppedPropInput {
  readonly weaponId: WeaponId; readonly surfaceId: SurfaceMaterialId;
  readonly startX: number; readonly startY: number; readonly facing: FacingDirection;
  readonly vx0?: number | undefined; readonly vy0?: number | undefined;
  readonly initialAngleRad?: number | undefined; readonly floorY?: number | undefined;
}
export interface DroppedPropBounceSegment {
  readonly startTimeSec: number; readonly endTimeSec: number;
  readonly startX: number; readonly startY: number; readonly vx: number; readonly vy: number;
}
export interface DroppedPropParams {
  readonly weaponId: WeaponId; readonly surfaceId: SurfaceMaterialId; readonly facing: 1 | -1;
  readonly massKg: number; readonly comRatio: number; readonly comBias: number;
  readonly floorY: number; readonly gravityPxS2: number; readonly initialAngleRad: number;
  readonly bounceCount: number; readonly bounceTimesMs: readonly number[];
  readonly bounceEnergies: readonly number[]; readonly segments: readonly DroppedPropBounceSegment[];
  readonly settleX: number; readonly settleTimeMs: number;
}
export interface DroppedPropSample {
  x: number; y: number; vx: number; vy: number; angleRad: number; tipPitchDownRad: number;
  bounceIndex: number; bounceEnergy: number; settled: boolean;
}
export interface AstralOrbShatterInput {
  readonly originX: number; readonly originY: number; readonly burstSpeedPxS?: number | undefined;
  readonly surfaceId?: SurfaceMaterialId | undefined; readonly seed?: number | undefined; readonly floorY?: number | undefined;
}
export interface AstralOrbShardSample {
  x: number; y: number; vx: number; vy: number; angleRad: number; alpha: number;
  bounced: boolean; bounceTimeMs: number; expired: boolean;
}
export interface TomeFlutterPageInput {
  readonly originX: number; readonly originY: number; readonly driftDirection: FacingDirection;
  readonly seed?: number | undefined; readonly floorY?: number | undefined;
}
export interface TomeFlutterPageSample {
  x: number; y: number; angleRad: number; alpha: number; settled: boolean;
}

const clamp = (v: number, min: number, max: number): number => (v < min ? min : v > max ? max : v);
const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);
const sanitizeFinite = (v: number, fallback: number): number => (Number.isFinite(v) ? v : fallback);
const sanitizeNonNegative = (v: number): number => (Number.isFinite(v) && v > 0 ? v : 0);
const sanitizePositive = (v: number, fallback: number): number => (Number.isFinite(v) && v > 0 ? v : fallback);

function hashUnit01(seed: number): number {
  let h = (Math.floor(sanitizeFinite(seed, 0) * 1000) ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function solveFloorDropSec(y0: number, vy0: number, floorY: number, g: number): number {
  const dy = floorY - y0;
  return dy <= 0 && vy0 >= 0 ? 0 : Math.max(0, (-vy0 + Math.sqrt(Math.max(0, vy0 * vy0 + 2 * g * dy))) / g);
}

export function solveBowTensionState(input: BowTensionInput, out?: BowTensionState): BowTensionState {
  const gripX = sanitizeFinite(input.gripX, 0); const gripY = sanitizeFinite(input.gripY, 0);
  const aimRad = sanitizeFinite(input.aimAngleRad, 0);
  const drawClamped = clamp01(sanitizeFinite(input.draw, 0));
  const halfSpan = sanitizePositive(input.halfSpanPx ?? DEFAULT_BOW_HALF_SPAN_PX, DEFAULT_BOW_HALF_SPAN_PX);
  const kBow = sanitizePositive(input.kBowPx ?? DEFAULT_BOW_LIMB_FLEX_K_PX, DEFAULT_BOW_LIMB_FLEX_K_PX);
  const limbFlexPx = kBow * drawClamped * drawClamped;
  const backShift = sanitizeNonNegative(input.braceOffsetPx ?? 3.5) + limbFlexPx;
  const nockX = sanitizeFinite(input.handMainX, gripX); const nockY = sanitizeFinite(input.handMainY, gripY);
  const cosA = Math.cos(aimRad); const sinA = Math.sin(aimRad);
  const perpSign = cosA < 0 ? -1 : 1;
  const upX = perpSign * sinA; const upY = -perpSign * cosA;
  const flexedHalfSpan = Math.sqrt(Math.max(1, halfSpan * halfSpan - limbFlexPx * limbFlexPx * 0.35));
  const upperTipX = gripX - cosA * backShift + upX * flexedHalfSpan;
  const upperTipY = gripY - sinA * backShift + upY * flexedHalfSpan;
  const lowerTipX = gripX - cosA * backShift - upX * flexedHalfSpan;
  const lowerTipY = gripY - sinA * backShift - upY * flexedHalfSpan;
  const udx = upperTipX - nockX; const udy = upperTipY - nockY;
  const ldx = lowerTipX - nockX; const ldy = lowerTipY - nockY;
  const upperStringLenPx = Math.hypot(udx, udy); const lowerStringLenPx = Math.hypot(ldx, ldy);
  const denom = upperStringLenPx * lowerStringLenPx;
  const stringHalfAngleRad = Math.acos(denom > 1e-9 ? clamp((udx * ldx + udy * ldy) / denom, -1, 1) : 1) * 0.5;
  const s: BowTensionState = out ?? {
    drawClamped: 0, limbFlexPx: 0, upperTipX: 0, upperTipY: 0, lowerTipX: 0, lowerTipY: 0,
    nockX: 0, nockY: 0, upperStringLenPx: 0, lowerStringLenPx: 0, stringHalfAngleRad: 0,
  };
  s.drawClamped = drawClamped; s.limbFlexPx = limbFlexPx;
  s.upperTipX = upperTipX; s.upperTipY = upperTipY; s.lowerTipX = lowerTipX; s.lowerTipY = lowerTipY;
  s.nockX = nockX; s.nockY = nockY;
  s.upperStringLenPx = upperStringLenPx; s.lowerStringLenPx = lowerStringLenPx; s.stringHalfAngleRad = stringHalfAngleRad;
  return s;
}

export function sampleBowStringRelease(
  elapsedMs: number, releaseDraw: number, isSnapped = false, out?: BowStringReleaseSample,
): BowStringReleaseSample {
  const draw = clamp01(sanitizeFinite(releaseDraw, 0));
  const safeMs = sanitizeFinite(elapsedMs, -1);
  const durationMs = isSnapped ? BOW_SNAP_CURL_DURATION_MS : BOW_STRING_RELEASE_DURATION_MS;
  const s: BowStringReleaseSample = out ?? {
    active: false, isSnapped, standingWaveOffsetPx: 0, envelopePx: 0, harmonicRad: 0,
    upperCurlProgress: 0, lowerCurlProgress: 0,
    upperDetachedEndOffsetX: 0, upperDetachedEndOffsetY: 0,
    lowerDetachedEndOffsetX: 0, lowerDetachedEndOffsetY: 0, durationMs,
  };
  s.isSnapped = isSnapped; s.durationMs = durationMs;

  if (safeMs < 0 || (!isSnapped && (draw <= 0 || safeMs > durationMs))) {
    s.active = false; s.standingWaveOffsetPx = 0; s.envelopePx = 0; s.harmonicRad = 0;
    s.upperCurlProgress = 0; s.lowerCurlProgress = 0;
    s.upperDetachedEndOffsetX = 0; s.upperDetachedEndOffsetY = 0;
    s.lowerDetachedEndOffsetX = 0; s.lowerDetachedEndOffsetY = 0;
    return s;
  }

  if (isSnapped) {
    const u = clamp01(safeMs / durationMs);
    const curl = 1 - (1 - u) * (1 - u);
    const whipScale = Math.max(0.35, draw);
    const whip = sampleDampedHarmonicRad(safeMs, 3.5 * whipScale, 0.24, 95);
    const arcX = -Math.sin(curl * Math.PI) * 4.0 * whipScale;
    const tipReach = DEFAULT_BOW_HALF_SPAN_PX * 0.85 * curl;
    s.active = safeMs <= durationMs; s.standingWaveOffsetPx = 0; s.envelopePx = 0; s.harmonicRad = whip * 0.1;
    s.upperCurlProgress = curl; s.lowerCurlProgress = curl;
    s.upperDetachedEndOffsetX = arcX + whip * 0.5; s.upperDetachedEndOffsetY = -tipReach;
    s.lowerDetachedEndOffsetX = arcX - whip * 0.5; s.lowerDetachedEndOffsetY = tipReach;
    return s;
  }

  const ampPx = 5.5 * draw;
  s.active = true;
  s.standingWaveOffsetPx = sampleDampedHarmonicRad(safeMs, ampPx, BOW_STRING_RELEASE_ZETA, BOW_STRING_RELEASE_WN_RAD_S);
  s.envelopePx = ampPx * Math.exp(-BOW_STRING_RELEASE_ZETA * BOW_STRING_RELEASE_WN_RAD_S * safeMs * 0.001);
  s.harmonicRad = sampleDampedHarmonicRad(safeMs, 0.35 * draw, BOW_STRING_RELEASE_ZETA, BOW_STRING_RELEASE_WN_RAD_S);
  s.upperCurlProgress = 0; s.lowerCurlProgress = 0;
  s.upperDetachedEndOffsetX = 0; s.upperDetachedEndOffsetY = 0;
  s.lowerDetachedEndOffsetX = 0; s.lowerDetachedEndOffsetY = 0;
  return s;
}

export function solveBallisticProjectileParams(input: BallisticProjectileInput): BallisticProjectileParams {
  const floorY = sanitizeFinite(input.floorY ?? ARENA_FLOOR_Y, ARENA_FLOOR_Y);
  const startX = sanitizeFinite(input.startX, 0); const startY = Math.min(floorY, sanitizeFinite(input.startY, floorY));
  const targetX = sanitizeFinite(input.targetX, startX); const targetY = Math.min(floorY, sanitizeFinite(input.targetY, startY));
  const flightMs = sanitizePositive(input.flightMs, 180); const flightSec = flightMs * 0.001;
  const vx = (targetX - startX) / flightSec;
  const gravScale = sanitizeNonNegative(input.gravityScale ?? 1);
  const gravityPxS2 =
    input.arcHeightPx !== undefined && Number.isFinite(input.arcHeightPx) && input.arcHeightPx > 0
      ? (8 * input.arcHeightPx * gravScale) / (flightSec * flightSec)
      : HEROIC_GRAVITY_PX_S2 * (input.gravityScale !== undefined ? gravScale : 0.45);
  const vy0 = (targetY - startY) / flightSec - 0.5 * gravityPxS2 * flightSec;
  const initialAngleRad = sanitizeFinite(input.initialAngleRad ?? Math.atan2(vy0, vx), 0);
  const defaultSpin = (vx < 0 ? -1 : 1) * 26;
  const spinOmegaRadS = input.mode === 'spin' ? sanitizeFinite(input.spinOmegaRadS ?? defaultSpin, defaultSpin) : 0;
  return {
    startX, startY, targetX, targetY, flightMs, flightSec,
    mode: input.mode, vx, vy0, gravityPxS2, initialAngleRad, spinOmegaRadS, floorY,
  };
}

export function sampleBallisticProjectile(
  params: BallisticProjectileParams, elapsedMs: number, out?: BallisticProjectileSample,
): BallisticProjectileSample {
  const safeMs = sanitizeFinite(elapsedMs, 0);
  const clampedMs = clamp(safeMs, 0, params.flightMs);
  const tSec = clampedMs * 0.001; const arrived = safeMs >= params.flightMs;
  const x = arrived ? params.targetX : params.startX + params.vx * tSec;
  const y = Math.min(params.floorY, arrived ? params.targetY : params.startY + params.vy0 * tSec + 0.5 * params.gravityPxS2 * tSec * tSec);
  const vy = params.vy0 + params.gravityPxS2 * tSec; const speedPxS = Math.hypot(params.vx, vy);
  const angleRad = params.mode === 'spin'
    ? params.initialAngleRad + params.spinOmegaRadS * tSec
    : speedPxS > 1e-6 ? Math.atan2(vy, params.vx) : params.initialAngleRad;
  const s: BallisticProjectileSample = out ?? {
    x: 0, y: 0, vx: 0, vy: 0, speedPxS: 0, angleRad: 0, progress: 0, arrived: false, motionBlurStreakPx: 0,
  };
  s.x = x; s.y = y; s.vx = params.vx; s.vy = vy; s.speedPxS = speedPxS;
  s.angleRad = angleRad; s.progress = clamp01(clampedMs / params.flightMs); s.arrived = arrived;
  s.motionBlurStreakPx = clamp((speedPxS - 180) / 85, 0, 14);
  return s;
}

export function solveDomeRicochetParams(input: DomeRicochetInput): DomeRicochetParams {
  const floorY = sanitizeFinite(input.floorY ?? ARENA_FLOOR_Y, ARENA_FLOOR_Y);
  const impactX = sanitizeFinite(input.impactX, 0); const impactY = Math.min(floorY, sanitizeFinite(input.impactY, floorY));
  const vxIn = sanitizeFinite(input.incomingVx, 120); const vyIn = sanitizeFinite(input.incomingVy, 0);
  let nx = sanitizeFinite(input.normalX, -1); let ny = sanitizeFinite(input.normalY, 0);
  const nLen = Math.hypot(nx, ny);
  if (nLen > 1e-6) { nx /= nLen; ny /= nLen; } else {
    const inLen = Math.hypot(vxIn, vyIn);
    nx = inLen > 1e-6 ? -vxIn / inLen : -1; ny = inLen > 1e-6 ? -vyIn / inLen : 0;
  }
  let dotIn = vxIn * nx + vyIn * ny;
  if (dotIn > 0) { nx = -nx; ny = -ny; dotIn = -dotIn; }
  // Exact curved-dome reflection: v_out = e * (v_in - 2 * dot(v_in, n) * n)
  const vxOut = DOME_RICOCHET_RESTITUTION * (vxIn - 2 * dotIn * nx);
  const vyOut = DOME_RICOCHET_RESTITUTION * (vyIn - 2 * dotIn * ny);
  let tangentX = -ny; let tangentY = nx;
  if (vxOut * tangentX + vyOut * tangentY < 0) { tangentX = -tangentX; tangentY = -tangentY; }
  const kindHash =
    input.projectileKind === 'arrow' ? 11 : input.projectileKind === 'dagger' ? 23 : input.projectileKind === 'javelin' ? 37 : 53;
  const spinU = hashUnit01((input.impactSeed ?? 0) * 1.37 + kindHash + Math.atan2(vyIn, Math.abs(vxIn)) * 3.1);
  const spinMag = DOME_RICOCHET_SPIN_MIN_RAD_S + spinU * (DOME_RICOCHET_SPIN_MAX_RAD_S - DOME_RICOCHET_SPIN_MIN_RAD_S);
  const torqueCross = nx * vyIn - ny * vxIn;
  const spinSign = Math.abs(torqueCross) > 1e-4 ? (torqueCross >= 0 ? 1 : -1) : vxOut >= 0 ? 1 : -1;
  const g = HEROIC_GRAVITY_PX_S2;
  const surface = input.surfaceId !== undefined ? BIOME_SURFACE_PROFILES[input.surfaceId] : undefined;
  const floorRestitution = clamp(surface !== undefined ? surface.restitution : DOME_FLOOR_BOUNCE_RESTITUTION, 0.15, 0.5);
  const bounceTimeSec = solveFloorDropSec(impactY, vyOut, floorY, g); const bounceTimeMs = bounceTimeSec * 1000;
  const xAtBounce = impactX + vxOut * bounceTimeSec; const impactVy = Math.max(0, vyOut + g * bounceTimeSec);
  const vxAfterBounce = vxOut * 0.62; const vyAfterBounce = -impactVy * floorRestitution;
  const secondAirSec = vyAfterBounce < -1e-3 ? (-2 * vyAfterBounce) / g : 0;
  const massKg = PROJECTILE_MASS_KG[input.projectileKind];
  const preSpeedM = Math.hypot(vxOut, impactVy) / PIXELS_PER_METER;
  const postSpeedM = Math.hypot(vxAfterBounce, vyAfterBounce) / PIXELS_PER_METER;
  const fadeDurationMs = clamp(sanitizePositive(input.fadeDurationMs ?? DOME_RICOCHET_FADE_MS, DOME_RICOCHET_FADE_MS), 160, DOME_RICOCHET_MAX_FADE_MS);
  return {
    projectileKind: input.projectileKind,
    isArcaneShatter: input.projectileKind === 'wand_bolt' || input.projectileKind === 'tome_rune',
    recommendedShardCount: input.projectileKind === 'tome_rune' ? 4 : 3,
    impactX, impactY, normalX: nx, normalY: ny, tangentX, tangentY,
    vxOut, vyOut, spinOmegaRadS: spinSign * spinMag,
    initialAngleRad: sanitizeFinite(input.initialAngleRad ?? Math.atan2(vyIn, vxIn), 0),
    gravityPxS2: g, floorY, floorRestitution, bounceTimeMs, bounceTimeSec,
    xAtBounce, vxAfterBounce, vyAfterBounce, secondAirSec,
    preBounceEnergy: 0.5 * massKg * preSpeedM * preSpeedM,
    bounceEnergy: 0.5 * massKg * postSpeedM * postSpeedM,
    fadeDurationMs, totalDurationMs: bounceTimeMs + fadeDurationMs,
  };
}

function sampleSingleBounceFade(
  x0: number, y0: number, vx0: number, vy0: number, xAtBounce: number, vx1: number, vy1: number,
  g: number, floorY: number, bounceTimeSec: number, secondAirSec: number, fadeDurationMs: number,
  bounceEnergy: number, initAngle: number, spinOmega: number, postSpinScale: number,
  elapsedMs: number, out?: DomeRicochetSample,
): DomeRicochetSample {
  const safeMs = sanitizeNonNegative(elapsedMs);
  const tSec = safeMs * 0.001;
  const bounceTimeMs = bounceTimeSec * 1000;
  const s: DomeRicochetSample = out ?? {
    x: x0, y: y0, vx: vx0, vy: vy0, angleRad: initAngle, alpha: 1,
    bounceTriggered: false, bounceTimeMs, bounceEnergy: 0, expired: false,
  };
  s.bounceTimeMs = bounceTimeMs;

  if (tSec < bounceTimeSec) {
    s.x = x0 + vx0 * tSec; s.y = Math.min(floorY, y0 + vy0 * tSec + 0.5 * g * tSec * tSec);
    s.vx = vx0; s.vy = vy0 + g * tSec; s.angleRad = initAngle + spinOmega * tSec;
    s.alpha = 1; s.bounceTriggered = false; s.bounceEnergy = 0; s.expired = false;
    return s;
  }

  const dtAfterSec = tSec - bounceTimeSec;
  const fadeU = clamp01((safeMs - bounceTimeMs) / Math.max(1, fadeDurationMs));
  const angleAtBounce = initAngle + spinOmega * bounceTimeSec;
  if (secondAirSec > 0 && dtAfterSec < secondAirSec) {
    s.x = xAtBounce + vx1 * dtAfterSec;
    s.y = Math.min(floorY, floorY + vy1 * dtAfterSec + 0.5 * g * dtAfterSec * dtAfterSec);
    s.vx = vx1; s.vy = vy1 + g * dtAfterSec;
    s.angleRad = angleAtBounce + spinOmega * postSpinScale * dtAfterSec;
  } else {
    s.x = xAtBounce + vx1 * secondAirSec; s.y = floorY; s.vx = 0; s.vy = 0;
    s.angleRad = angleAtBounce + spinOmega * postSpinScale * secondAirSec;
  }
  s.alpha = 1 - fadeU; s.bounceTriggered = true; s.bounceEnergy = bounceEnergy; s.expired = fadeU >= 1;
  return s;
}

function sampleSingleBounceFromLaunch(
  x0: number, y0: number, vx0: number, vy0: number, g: number, floorY: number,
  horizDamp: number, floorRest: number, fadeMs: number, massKg: number,
  initAngle: number, spinOmega: number, postSpinScale: number, elapsedMs: number, out?: DomeRicochetSample,
): DomeRicochetSample {
  const bounceSec = solveFloorDropSec(y0, vy0, floorY, g);
  const vx1 = vx0 * horizDamp;
  const vy1 = -Math.max(0, vy0 + g * bounceSec) * floorRest;
  const secondAirSec = vy1 < -1e-3 ? (-2 * vy1) / g : 0;
  const postSpeedM = Math.hypot(vx1, vy1) / PIXELS_PER_METER;
  return sampleSingleBounceFade(
    x0, y0, vx0, vy0, x0 + vx0 * bounceSec, vx1, vy1, g, floorY,
    bounceSec, secondAirSec, fadeMs, 0.5 * massKg * postSpeedM * postSpeedM,
    initAngle, spinOmega, postSpinScale, elapsedMs, out,
  );
}

export function sampleDomeRicochet(
  params: DomeRicochetParams, elapsedMs: number, out?: DomeRicochetSample,
): DomeRicochetSample {
  return sampleSingleBounceFade(
    params.impactX, params.impactY, params.vxOut, params.vyOut,
    params.xAtBounce, params.vxAfterBounce, params.vyAfterBounce,
    params.gravityPxS2, params.floorY, params.bounceTimeSec, params.secondAirSec,
    params.fadeDurationMs, params.bounceEnergy, params.initialAngleRad, params.spinOmegaRadS, 0.65,
    elapsedMs, out,
  );
}

export function sampleArcaneDomeShatterShard(
  params: DomeRicochetParams, shardIndex: number, shardCount: number, elapsedMs: number, out?: DomeRicochetSample,
): DomeRicochetSample {
  const count = Math.floor(clamp(sanitizeFinite(shardCount, params.recommendedShardCount), 3, 4));
  const idx = Math.floor(clamp(sanitizeFinite(shardIndex, 0), 0, count - 1));
  const fanNorm = count > 1 ? (idx / (count - 1)) * 2 - 1 : 0;
  const speedBase = Math.max(55, Math.hypot(params.vxOut, params.vyOut));
  const speed = speedBase * (0.78 + 0.14 * idx);
  const tanWeight = 0.55 + 0.25 * fanNorm;
  const rawDirX = params.normalX * 0.45 + params.tangentX * tanWeight + (params.vxOut / speedBase) * 0.35;
  const rawDirY = params.normalY * 0.45 + params.tangentY * tanWeight + (params.vyOut / speedBase) * 0.35;
  const dirLen = Math.hypot(rawDirX, rawDirY);
  const ux = dirLen > 1e-6 ? rawDirX / dirLen : params.normalX;
  const uy = dirLen > 1e-6 ? rawDirY / dirLen : params.normalY;
  const cosR = Math.cos(fanNorm * 0.38); const sinR = Math.sin(fanNorm * 0.38);

  return sampleSingleBounceFromLaunch(
    params.impactX, params.impactY,
    (ux * cosR - uy * sinR) * speed, (ux * sinR + uy * cosR) * speed - (28 + idx * 10),
    params.gravityPxS2, params.floorY, 0.6, params.floorRestitution, params.fadeDurationMs,
    PROJECTILE_MASS_KG[params.projectileKind] / count,
    params.initialAngleRad + idx * 0.8, params.spinOmegaRadS * (idx % 2 === 0 ? 0.9 : -0.85), 0.65,
    elapsedMs, out,
  );
}

export function solveCastRecoilParams(input: CastRecoilInput): CastRecoilParams {
  const fireDirection: 1 | -1 = input.fireDirection < 0 ? -1 : 1;
  const recoilDirection: 1 | -1 = fireDirection === 1 ? -1 : 1;
  const minB = sanitizeFinite(input.minBoundX ?? DESKTOP_RUNWAY_BOUNDS.minX, DESKTOP_RUNWAY_BOUNDS.minX);
  const maxB = sanitizeFinite(input.maxBoundX ?? DESKTOP_RUNWAY_BOUNDS.maxX, DESKTOP_RUNWAY_BOUNDS.maxX);
  const lo = Math.min(minB, maxB); const hi = Math.max(minB, maxB);
  const casterX = clamp(sanitizeFinite(input.casterX, (lo + hi) * 0.5), lo, hi);
  const baseImpulse =
    input.shotImpulseOverridePxS !== undefined
      ? sanitizeNonNegative(input.shotImpulseOverridePxS)
      : RANGED_CAST_BASE_IMPULSE_PX_S[input.weaponId];
  const railMult = input.weaponId === 'wand' && input.tier === 'heresy' ? WAND_HERESY_RAIL_IMPULSE_MULT : 1;
  const effectiveImpulsePxS = baseImpulse * FORCE_TIER_BETA[input.tier] * railMult;

  // Pre-scale FORCE_TIER_BETA under tier:'normal' to reuse Coulomb dig-in & runway clamp without getting-hit skip-bounce
  const skid = solveCoulombSkidParams({
    archetype: input.archetype, totalMassKg: input.totalMassKg, pushImpulsePxS: effectiveImpulsePxS,
    tier: 'normal', surfaceId: input.surfaceId, startX: casterX,
    boundX: recoilDirection < 0 ? lo : hi, direction: recoilDirection, bodyHalfWidthPx: input.bodyHalfWidthPx,
  });

  return {
    weaponId: input.weaponId, tier: input.tier, fireDirection, recoilDirection,
    casterX, minBoundX: lo, maxBoundX: hi, effectiveImpulsePxS, skid,
  };
}

const RECOIL_SCRATCH: CoulombSkidSample = {
  offsetX: 0, offsetY: 0, vx: 0, vy: 0, phase: 'settled',
  bootDigInActive: false, decelerationPxS2: 0, totalDurationMs: 0,
};

export function sampleCastRecoil(
  params: CastRecoilParams, elapsedMs: number, out?: CastRecoilSample,
): CastRecoilSample {
  const skidSample = sampleCoulombSkid(params.skid, elapsedMs, RECOIL_SCRATCH);
  const s: CastRecoilSample = out ?? {
    offsetX: 0, worldX: params.casterX, vx: 0, bootDigInActive: false, settled: true, totalDurationMs: 0,
  };
  s.offsetX = skidSample.offsetX; s.worldX = params.casterX + skidSample.offsetX;
  s.vx = skidSample.vx; s.bootDigInActive = skidSample.bootDigInActive;
  s.settled = skidSample.phase === 'settled'; s.totalDurationMs = skidSample.totalDurationMs;
  return s;
}

export function solveDroppedPropParams(input: DroppedPropInput): DroppedPropParams {
  const profile = WEAPON_PHYSICS_PROFILES[input.weaponId];
  const surface = BIOME_SURFACE_PROFILES[input.surfaceId];
  const floorY = sanitizeFinite(input.floorY ?? ARENA_FLOOR_Y, ARENA_FLOOR_Y);
  const facing: 1 | -1 = input.facing < 0 ? -1 : 1;
  const g = HEROIC_GRAVITY_PX_S2;
  const bounceRest = clamp(surface.restitution * (0.65 + 0.35 * surface.hardness) * (1.04 - 0.025 * profile.massKg), 0.12, 0.52);
  const horizDamp = clamp(1 - 0.3 * surface.muKinetic, 0.45, 0.82);

  const segments: DroppedPropBounceSegment[] = [];
  const bounceTimesMs: number[] = [];
  const bounceEnergies: number[] = [];
  let curT = 0;
  let curX = sanitizeFinite(input.startX, 0);
  let curY = Math.min(floorY, sanitizeFinite(input.startY, floorY - 24));
  let curVx = sanitizeFinite(input.vx0 ?? facing * 34, facing * 34);
  let curVy = sanitizeFinite(input.vy0 ?? -55, -55);

  for (let b = 0; b < DROPPED_PROP_MAX_BOUNCES; b += 1) {
    const dt = b === 0 ? solveFloorDropSec(curY, curVy, floorY, g) : curVy < -1e-3 ? (-2 * curVy) / g : 0;
    const endT = curT + dt;
    segments.push({ startTimeSec: curT, endTimeSec: endT, startX: curX, startY: curY, vx: curVx, vy: curVy });

    const impVy = b === 0 ? Math.max(0, curVy + g * dt) : Math.abs(curVy);
    const speedM = Math.hypot(curVx, impVy) / PIXELS_PER_METER;
    bounceTimesMs.push(endT * 1000);
    bounceEnergies.push(0.5 * profile.massKg * speedM * speedM);

    const nextVy = -impVy * bounceRest;
    curT = endT; curX += curVx * dt; curY = floorY; curVx *= horizDamp; curVy = nextVy;
    if (Math.abs(nextVy) < 20) break;
  }

  return {
    weaponId: input.weaponId, surfaceId: input.surfaceId, facing,
    massKg: profile.massKg, comRatio: profile.comRatio, comBias: profile.comRatio - 0.5,
    floorY, gravityPxS2: g, initialAngleRad: sanitizeFinite(input.initialAngleRad ?? 0, 0),
    bounceCount: bounceTimesMs.length, bounceTimesMs, bounceEnergies,
    segments, settleX: curX, settleTimeMs: curT * 1000,
  };
}

export function sampleDroppedProp(
  params: DroppedPropParams, elapsedMs: number, out?: DroppedPropSample,
): DroppedPropSample {
  const safeMs = sanitizeNonNegative(elapsedMs);
  const tSec = safeMs * 0.001;
  const s: DroppedPropSample = out ?? {
    x: params.settleX, y: params.floorY, vx: 0, vy: 0,
    angleRad: 0, tipPitchDownRad: 0, bounceIndex: 0, bounceEnergy: 0, settled: true,
  };

  if (params.segments.length === 0 || safeMs >= params.settleTimeMs) {
    s.x = params.settleX; s.y = params.floorY; s.vx = 0; s.vy = 0;
    s.tipPitchDownRad = 0; s.angleRad = 0; s.bounceIndex = params.bounceCount;
    s.bounceEnergy = params.bounceEnergies[Math.max(0, params.bounceCount - 1)] ?? 0; s.settled = true;
    return s;
  }

  let segIdx = params.segments.length - 1;
  for (let i = 0; i < params.segments.length; i += 1) {
    const seg = params.segments[i];
    if (seg !== undefined && tSec < seg.endTimeSec) { segIdx = i; break; }
  }
  const seg = params.segments[segIdx]!;
  const dt = Math.max(0, tSec - seg.startTimeSec);
  const segU = clamp01(dt / Math.max(1e-4, seg.endTimeSec - seg.startTimeSec));
  const decay = Math.pow(0.52, segIdx);
  const tipTorque = params.comBias * 2.35 * (1 + 0.1 * Math.sqrt(params.massKg));
  const tipPitchDownRad =
    segIdx === 0
      ? clamp(tipTorque * (1 - Math.exp(-tSec * 6.5)), -0.35, 1.15)
      : clamp(tipTorque * decay * Math.sin(segU * Math.PI) * 0.7, -0.25, 0.85);
  const flatTumble = (1 - Math.min(1, Math.abs(params.comBias) * 3.2)) * 0.45 * decay * Math.sin(tSec * 11);

  s.x = seg.startX + seg.vx * dt;
  s.y = Math.min(params.floorY, seg.startY + seg.vy * dt + 0.5 * params.gravityPxS2 * dt * dt);
  s.vx = seg.vx; s.vy = seg.vy + params.gravityPxS2 * dt;
  s.tipPitchDownRad = tipPitchDownRad;
  s.angleRad = params.initialAngleRad * Math.exp(-tSec * 4) + params.facing * (tipPitchDownRad + flatTumble);
  s.bounceIndex = segIdx;
  s.bounceEnergy = segIdx > 0 ? (params.bounceEnergies[segIdx - 1] ?? 0) : 0;
  s.settled = false;
  return s;
}

const ORB_SCRATCH: DomeRicochetSample = {
  x: 0, y: 0, vx: 0, vy: 0, angleRad: 0, alpha: 1, bounceTriggered: false, bounceTimeMs: 0, bounceEnergy: 0, expired: false,
};

export function sampleAstralOrbShatterShard(
  input: AstralOrbShatterInput, shardIndex: number, shardCount: number, elapsedMs: number, out?: AstralOrbShardSample,
): AstralOrbShardSample {
  const floorY = sanitizeFinite(input.floorY ?? ARENA_FLOOR_Y, ARENA_FLOOR_Y);
  const ox = sanitizeFinite(input.originX, 0); const oy = Math.min(floorY, sanitizeFinite(input.originY, floorY - 24));
  const count = Math.max(1, Math.floor(sanitizePositive(shardCount, 6)));
  const idx = Math.floor(clamp(sanitizeFinite(shardIndex, 0), 0, count - 1));
  const jitter = hashUnit01((input.seed ?? 0) * 1.9 + idx * 17.3);
  const angle = (idx / count) * TAU + (jitter - 0.5) * 0.35;
  const speed = sanitizePositive(input.burstSpeedPxS ?? 125, 125) * (0.72 + 0.45 * jitter);
  const surface = input.surfaceId !== undefined ? BIOME_SURFACE_PROFILES[input.surfaceId] : undefined;
  const rest = clamp(surface !== undefined ? surface.restitution : 0.42, 0.15, 0.52);
  const b = sampleSingleBounceFromLaunch(
    ox, oy, Math.cos(angle) * speed, Math.sin(angle) * speed - 40,
    HEROIC_GRAVITY_PX_S2, floorY, 0.58, rest, ORB_SHARD_FADE_MS, 0,
    angle, (idx % 2 === 0 ? 1 : -1) * (10 + jitter * 12), 0.55, elapsedMs, ORB_SCRATCH,
  );
  const s: AstralOrbShardSample = out ?? {
    x: 0, y: 0, vx: 0, vy: 0, angleRad: 0, alpha: 1, bounced: false, bounceTimeMs: 0, expired: false,
  };
  s.x = b.x; s.y = b.y; s.vx = b.vx; s.vy = b.vy; s.angleRad = b.angleRad;
  s.alpha = b.alpha; s.bounced = b.bounceTriggered; s.bounceTimeMs = b.bounceTimeMs; s.expired = b.expired;
  return s;
}

export function sampleTomeFlutterPage(
  input: TomeFlutterPageInput, pageIndex: number, pageCount: number, elapsedMs: number, out?: TomeFlutterPageSample,
): TomeFlutterPageSample {
  const floorY = sanitizeFinite(input.floorY ?? ARENA_FLOOR_Y, ARENA_FLOOR_Y);
  const ox = sanitizeFinite(input.originX, 0); const oy = Math.min(floorY, sanitizeFinite(input.originY, floorY - 28));
  const count = Math.max(1, Math.floor(sanitizePositive(pageCount, 4)));
  const idx = Math.floor(clamp(sanitizeFinite(pageIndex, 0), 0, count - 1));
  const dir: 1 | -1 = input.driftDirection < 0 ? -1 : 1;
  const h = hashUnit01((input.seed ?? 0) * 2.3 + idx * 13.7);
  const fallSpeedPxS = 30 + h * 16;
  const tSec = sanitizeNonNegative(elapsedMs) * 0.001;
  const settleSec = Math.max(0, floorY - oy) / fallSpeedPxS;
  const activeT = Math.min(tSec, settleSec);
  const y = Math.min(floorY, oy + fallSpeedPxS * activeT);
  const altFade = clamp01((floorY - y) / 14);
  const postSettleSec = Math.max(0, tSec - settleSec);
  const swayPhase = (4.6 + h * 2.2) * activeT + (idx / count) * TAU + h * 1.4;
  const s: TomeFlutterPageSample = out ?? { x: ox, y, angleRad: 0, alpha: 1, settled: false };
  s.x = ox + dir * (10 + h * 14) * activeT + (altFade <= 0 ? 0 : dir * Math.sin(swayPhase) * (6 + h * 5) * altFade);
  s.y = y; s.angleRad = altFade <= 0 ? 0 : dir * Math.cos(swayPhase) * 0.42 * altFade;
  s.alpha = postSettleSec <= 0.35 ? 1 : clamp01(1 - (postSettleSec - 0.35) / 0.35); s.settled = tSec >= settleSec;
  return s;
}
