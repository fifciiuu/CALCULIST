import type { WeaponId } from '../../core/combat/combat_types.ts';
import { ARENA_FLOOR_Y } from '../../data/biomes.ts';
import type { FacingDirection, SkeletonArchetypeId } from '../render/skeleton_types.ts';
import {
  BIOME_SURFACE_PROFILES,
  type DefenderCue,
  type DefenderCueTargetSocket,
  FLOOR_IMPALEMENT_MIN_DWELL_MS,
  HEROIC_GRAVITY_PX_S2,
  PULL_TREMOR_MAX_AMP_PX,
  PULL_TREMOR_MAX_MS,
  PULL_TREMOR_MIN_AMP_PX,
  PULL_TREMOR_MIN_MS,
  SKELETON_ANATOMY_PROFILES,
  type SurfaceDebrisTag,
  type SurfaceMaterialId,
  WEAPON_PHYSICS_PROFILES,
  resolveHeroGuardCategory,
} from './physics_types.ts';

export const X_GUARD_TREMOR_HZ = 27;
export const CLOCKWORK_KNEE_SINK_SCALE = 0.55;
export const COLOSSAL_MAX_KNEE_SINK_PX = 3;
export const FLOOR_BURIAL_MIN_PX = 3;
export const FLOOR_BURIAL_MAX_PX = 14;
export const FLOOR_BURIAL_DEFAULT_PRY_MS = 90;
export const BODY_PIN_MIN_MS = 180;
export const BODY_PIN_MAX_MS = 260;
export const MELEE_PARRY_MIN_DEG = 10;
export const MELEE_PARRY_MAX_DEG = 18;
export const SPARK_FLOOR_RESTITUTION = 0.35;

const TAU = Math.PI * 2;
const DEG_TO_RAD = Math.PI / 180;
const SPARK_DEFAULT_GRAVITY_PX_S2 = HEROIC_GRAVITY_PX_S2 * 0.72;

export type DefenderCueArchetypeAdapter =
  | 'physical_martial'
  | 'hero_hilted_hafted'
  | 'hero_brawler_martial'
  | 'hero_arcane_ward_pane'
  | 'clockwork_shield_plate'
  | 'hover_ward_pane'
  | 'colossal_single_knee_brace';

export interface SampleDefenderCueOptions {
  readonly isHeroDefending?: boolean | undefined;
  readonly defenderWeaponId?: WeaponId | undefined;
}

export interface DefenderCueSample {
  active: boolean;
  normalizedT: number;
  offsetX: number;
  offsetY: number;
  tremorPx: number;
  kneeSinkPx: number;
  torsoPitchRad: number;
  guardBroken: boolean;
  emitsSilverDome: false;
  emitsSilverGhosts: false;
  emitsRawSparks: boolean;
  emitsCrackingWardPane: boolean;
  emitsBootDust: boolean;
  archetypeAdapter: DefenderCueArchetypeAdapter;
  targetSocket: DefenderCueTargetSocket;
}

export interface FloorBurialInput {
  readonly weaponId: WeaponId;
  readonly surfaceId: SurfaceMaterialId;
  readonly impactEnergyJ: number;
  readonly allowFloorBurial: boolean;
  readonly requestedDwellMs?: number | undefined;
  readonly pryDurationMs?: number | undefined;
}

export interface FloorBurialParams {
  readonly allowed: boolean;
  readonly weaponId: WeaponId;
  readonly surfaceId: SurfaceMaterialId;
  readonly penetrationPx: number;
  readonly dwellMs: number;
  readonly pryDurationMs: number;
  readonly totalDurationMs: number;
  readonly muStatic: number;
  readonly surfaceHardness: number;
  readonly emitsMetalSparks: boolean;
  readonly emitsSoilClods: boolean;
  readonly debrisTags: readonly SurfaceDebrisTag[];
}

export type FloorBurialPhase = 'inactive' | 'buried_dwell' | 'pry_tremor' | 'freed';

export interface FloorBurialSample {
  phase: FloorBurialPhase;
  buriedDepthPx: number;
  pryTremorPx: number;
  twinVDebrisTrigger: boolean;
  emitsSparks: boolean;
  emitsClods: boolean;
  freed: boolean;
}

export interface PinnedShaftTwangInput {
  readonly mode: 'body_pin' | 'floor_pin';
  readonly durationMs?: number | undefined;
  readonly initialAmplitudeRad?: number | undefined;
  readonly dampingRatio?: number | undefined;
  readonly angularFreqRadS?: number | undefined;
  readonly hangingMassKg?: number | undefined;
}

export interface PinnedShaftTwangSample {
  active: boolean;
  angleOffsetRad: number;
  envelopeRad: number;
  gravitySagRad: number;
  motionBlurIntensity: number;
  dwellMs: number;
}

export interface MeleeParryReboundSample {
  active: boolean;
  reboundAngleRad: number;
  peakReboundRad: number;
  peakReboundDeg: number;
  durationMs: number;
}

export interface ImpactSparkArcInput {
  readonly originX: number;
  readonly originY: number;
  readonly strikeTangentVx: number;
  readonly strikeTangentVy: number;
  readonly scatterVx?: number | undefined;
  readonly scatterVy?: number | undefined;
  readonly tangentInheritance?: number | undefined;
  readonly floorY?: number | undefined;
  readonly gravityPxS2?: number | undefined;
}

export interface ImpactSparkArcSample {
  x: number;
  y: number;
  vx: number;
  vy: number;
  bounced: boolean;
  bounceTimeMs: number;
  settled: boolean;
}

const clamp = (v: number, min: number, max: number): number => (v < min ? min : v > max ? max : v);
const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);
const sanitizeFinite = (v: number, fallback: number): number => (Number.isFinite(v) ? v : fallback);
const sanitizeNonNegative = (v: number): number => (Number.isFinite(v) && v > 0 ? v : 0);
const sanitizePositive = (v: number, fallback: number): number => (Number.isFinite(v) && v > 0 ? v : fallback);
const easeOutQuad = (t: number): number => { const u = clamp01(t); return 1 - (1 - u) * (1 - u); };
const easeInOutQuad = (t: number): number => { const u = clamp01(t); return u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) * 0.5; };

function resolveCueAdapter(archetype: SkeletonArchetypeId, opts?: SampleDefenderCueOptions): DefenderCueArchetypeAdapter {
  if (archetype === 'FloatingCaster') return 'hover_ward_pane';
  if (archetype === 'ClockworkConstruct') return 'clockwork_shield_plate';
  if (archetype === 'ColossalPinnacle') return 'colossal_single_knee_brace';
  if (opts?.isHeroDefending && opts.defenderWeaponId !== undefined) {
    const cat = resolveHeroGuardCategory(opts.defenderWeaponId);
    return cat === 'hilted_hafted' ? 'hero_hilted_hafted' : cat === 'brawler_martial' ? 'hero_brawler_martial' : 'hero_arcane_ward_pane';
  }
  return 'physical_martial';
}

function writeCueFields(
  s: DefenderCueSample,
  active: boolean,
  normalizedT: number,
  offsetX: number,
  offsetY: number,
  tremorPx: number,
  kneeSinkPx: number,
  torsoPitchRad: number,
  guardBroken: boolean,
  emitsRawSparks: boolean,
  emitsCrackingWardPane: boolean,
  emitsBootDust: boolean,
): DefenderCueSample {
  s.active = active;
  s.normalizedT = normalizedT;
  s.offsetX = offsetX;
  s.offsetY = offsetY;
  s.tremorPx = tremorPx;
  s.kneeSinkPx = kneeSinkPx;
  s.torsoPitchRad = torsoPitchRad;
  s.guardBroken = guardBroken;
  s.emitsRawSparks = emitsRawSparks;
  s.emitsCrackingWardPane = emitsCrackingWardPane;
  s.emitsBootDust = emitsBootDust;
  return s;
}

export function sampleDefenderCue(
  cue: DefenderCue,
  elapsedMs: number,
  defenderArchetype: SkeletonArchetypeId,
  defenderFacing: FacingDirection,
  opts?: SampleDefenderCueOptions,
  out?: DefenderCueSample,
): DefenderCueSample {
  const adapter = resolveCueAdapter(defenderArchetype, opts);
  const targetSocket: DefenderCueTargetSocket = cue.targetSocket ?? 'weaponContactSocket';
  const sample: DefenderCueSample = out ?? {
    active: false, normalizedT: 0, offsetX: 0, offsetY: 0, tremorPx: 0, kneeSinkPx: 0, torsoPitchRad: 0,
    guardBroken: false, emitsSilverDome: false, emitsSilverGhosts: false, emitsRawSparks: false,
    emitsCrackingWardPane: false, emitsBootDust: false, archetypeAdapter: adapter, targetSocket,
  };
  sample.emitsSilverDome = false;
  sample.emitsSilverGhosts = false;
  sample.archetypeAdapter = adapter;
  sample.targetSocket = targetSocket;

  const dur = sanitizePositive(cue.durationMs, 120);
  const localMs = sanitizeFinite(elapsedMs, 0) - sanitizeFinite(cue.tMs, 0);
  if (localMs < 0 || localMs > dur) {
    return writeCueFields(sample, false, localMs < 0 ? 0 : 1, 0, 0, 0, 0, 0, false, false, false, false);
  }

  const u = clamp01(localMs / dur);
  const press = clamp(sanitizeFinite(cue.pressForce ?? 1, 1), 0.25, 2.5);
  const facing: 1 | -1 = defenderFacing < 0 ? -1 : 1;
  const retreatSign: 1 | -1 = facing === 1 ? -1 : 1;
  const isHover = SKELETON_ANATOMY_PROFILES[defenderArchetype].locomotionStyle === 'hover_spring';
  const usesWardPane = adapter === 'hover_ward_pane' || adapter === 'hero_arcane_ward_pane';
  const horizScale =
    defenderArchetype === 'ColossalPinnacle' ? 0.45 : defenderArchetype === 'ClockworkConstruct' ? 0.68 : defenderArchetype === 'HeavyBrute' ? 0.78 : 1;

  let offsetX = 0;
  let offsetY = 0;
  let tremorPx = 0;
  let rawKneeSink = 0;
  let torsoPitchRad = 0;
  let guardBroken = false;
  let emitsRawSparks = false;
  let emitsCrackingWardPane = false;
  let emitsBootDust = false;

  if (cue.kind === 'failed_sidestep') {
    const commitAmp = clamp(9.5 + (press - 1) * 2.0, 8, 12);
    const env = u < 0.65 ? easeOutQuad(u / 0.65) : 1 - 0.22 * easeInOutQuad((u - 0.65) / 0.35);
    offsetX = retreatSign * commitAmp * env;
    rawKneeSink = 1.8 * env;
    torsoPitchRad = -0.24 * env;
    emitsBootDust = !isHover && u >= 0.35 && u <= 0.74;
  } else if (cue.kind === 'desperate_guard_break') {
    const broken = u >= 0.82;
    const holdT = clamp01(u / 0.82);
    guardBroken = broken;
    tremorPx = broken ? 0 : facing * Math.sin(localMs * 0.001 * 26 * TAU) * 1.0;
    offsetX = retreatSign * (broken ? 4.5 + 3.5 * easeOutQuad((u - 0.82) / 0.18) : 2.8 * holdT) * horizScale;
    rawKneeSink = (1.6 + 1.8 * press) * holdT;
    torsoPitchRad = broken ? -0.32 : 0.12 - 0.18 * holdT;
    emitsRawSparks = u >= 0.12 && u <= 0.94;
    emitsCrackingWardPane = usesWardPane && u >= 0.1;
    emitsBootDust = !isHover && u >= 0.2 && u <= 0.85;
  } else if (cue.kind === 'x_guard_clash') {
    const broken = u >= 0.86;
    const lockT = clamp01(u / 0.86);
    guardBroken = broken;
    tremorPx = broken ? 0 : facing * Math.sin(localMs * 0.001 * X_GUARD_TREMOR_HZ * TAU) * 1.0;
    offsetX = retreatSign * (2.5 + (broken ? 5.0 * easeOutQuad((u - 0.86) / 0.14) : 2.2 * lockT)) * horizScale;
    rawKneeSink = (3.4 + 3.0 * press) * easeInOutQuad(lockT);
    torsoPitchRad = broken ? -0.34 : 0.18 - 0.28 * lockT;
    emitsRawSparks = u >= 0.08 && u <= 0.95;
    emitsCrackingWardPane = usesWardPane && u >= 0.08;
    emitsBootDust = !isHover && u >= 0.16 && u <= 0.88;
  } else if (cue.kind === 'resist_dig_in') {
    const snagMs = clamp(dur * 0.45, PULL_TREMOR_MIN_MS, PULL_TREMOR_MAX_MS);
    const amp = clamp(PULL_TREMOR_MIN_AMP_PX + 0.55 * press, PULL_TREMOR_MIN_AMP_PX, PULL_TREMOR_MAX_AMP_PX);
    tremorPx = localMs <= snagMs ? facing * Math.sin(localMs * 0.001 * 28 * TAU) * amp : 0;
    offsetX = retreatSign * 2.2 * easeOutQuad(u) * horizScale;
    rawKneeSink = 2.4 * Math.sin(u * Math.PI * 0.85);
    torsoPitchRad = -0.2 * easeOutQuad(u);
    emitsBootDust = !isHover && u >= 0.06 && u <= 0.86;
  } else if (cue.kind === 'shield_eyes_brace') {
    const env = Math.sin(u * Math.PI);
    offsetX = retreatSign * 3.6 * env * horizScale;
    rawKneeSink = 1.5 * env;
    torsoPitchRad = -0.25 * env;
    emitsCrackingWardPane = usesWardPane && u >= 0.12 && u <= 0.85;
    emitsBootDust = !isHover && u >= 0.1 && u <= 0.45;
  } else if (cue.kind === 'scramble_rise') {
    const rem = 1 - easeOutQuad(u);
    offsetX = retreatSign * 2.4 * rem * horizScale;
    rawKneeSink = 5.2 * rem;
    torsoPitchRad = 0.28 * rem;
    emitsBootDust = !isHover && u >= 0.14 && u <= 0.56;
  } else if (cue.kind === 'air_flail_catch') {
    offsetY = -Math.sin(u * Math.PI) * (6 + 3.5 * press);
    offsetX = retreatSign * 5.0 * Math.sin(u * Math.PI * 0.7) * horizScale;
    torsoPitchRad = Math.sin(u * Math.PI * 3) * 0.24;
  } else if (cue.kind === 'panic_backpedal') {
    offsetX = retreatSign * (10 + 4 * press) * easeOutQuad(u) * horizScale;
    rawKneeSink = 1.6 * Math.abs(Math.sin(u * Math.PI * 2));
    torsoPitchRad = -0.22 * Math.sin(u * Math.PI);
    emitsBootDust = !isHover && ((u >= 0.12 && u <= 0.34) || (u >= 0.52 && u <= 0.74));
  } else if (cue.kind === 'ground_drag_yank') {
    const snagMs = clamp(52, PULL_TREMOR_MIN_MS, Math.min(PULL_TREMOR_MAX_MS, dur * 0.55));
    const amp = clamp(PULL_TREMOR_MIN_AMP_PX + 0.5 * press, PULL_TREMOR_MIN_AMP_PX, PULL_TREMOR_MAX_AMP_PX);
    if (localMs < snagMs) {
      tremorPx = facing * Math.sin((localMs / snagMs) * Math.PI * 4) * amp;
      rawKneeSink = 2.6 * easeOutQuad(localMs / snagMs);
      torsoPitchRad = -0.22;
      emitsBootDust = !isHover;
    } else {
      const dragU = clamp01((localMs - snagMs) / Math.max(1, dur - snagMs));
      offsetX = facing * (16 + 8 * press) * easeOutQuad(dragU) * horizScale;
      rawKneeSink = 2.6 * (1 - dragU * 0.45);
      torsoPitchRad = -0.26 * (1 - dragU * 0.3);
      emitsBootDust = !isHover && dragU <= 0.85;
    }
  } else {
    const liftSplit = 0.42;
    const peakLift = 12 + 5 * press;
    if (u < liftSplit) {
      const lu = u / liftSplit;
      offsetX = facing * 4.5 * easeOutQuad(lu);
      offsetY = -peakLift * easeOutQuad(lu);
      torsoPitchRad = 0.16 * lu;
    } else {
      const tu = (u - liftSplit) / (1 - liftSplit);
      offsetX = facing * 4.5 * (1 - tu) + retreatSign * (22 + 9 * press) * easeOutQuad(tu) * horizScale;
      offsetY = -peakLift * Math.max(0, 1 - tu * tu);
      torsoPitchRad = -0.34 * Math.sin(tu * Math.PI);
      emitsBootDust = !isHover && tu >= 0.88;
    }
  }

  let kneeSinkPx = rawKneeSink;
  if (adapter === 'hover_ward_pane') {
    kneeSinkPx = 0;
    if (rawKneeSink > 0 && offsetY >= 0) offsetY = Math.min(8, rawKneeSink * 0.85);
    emitsBootDust = false;
  } else if (adapter === 'clockwork_shield_plate') {
    kneeSinkPx = rawKneeSink * CLOCKWORK_KNEE_SINK_SCALE;
  } else if (adapter === 'colossal_single_knee_brace') {
    kneeSinkPx = Math.min(COLOSSAL_MAX_KNEE_SINK_PX, rawKneeSink * 0.35);
  }

  return writeCueFields(
    sample, true, u, offsetX, offsetY, tremorPx, kneeSinkPx, torsoPitchRad,
    guardBroken, emitsRawSparks, emitsCrackingWardPane, emitsBootDust,
  );
}

export function solveFloorBurialParams(input: FloorBurialInput): FloorBurialParams {
  const weapon = WEAPON_PHYSICS_PROFILES[input.weaponId];
  const surface = BIOME_SURFACE_PROFILES[input.surfaceId];
  const shared = {
    weaponId: input.weaponId, surfaceId: input.surfaceId, muStatic: surface.muStatic,
    surfaceHardness: surface.hardness, emitsMetalSparks: surface.emitsMetalSparks,
    emitsSoilClods: !surface.emitsMetalSparks, debrisTags: surface.debrisTags,
  };
  if (!input.allowFloorBurial) {
    return { allowed: false, ...shared, penetrationPx: 0, dwellMs: 0, pryDurationMs: 0, totalDurationMs: 0 };
  }

  const safeEnergy = sanitizeNonNegative(input.impactEnergyJ);
  const rawDepth = (3.0 + Math.sqrt(safeEnergy / 120) * (0.7 + weapon.massKg / 10)) * (1.35 - 0.72 * clamp01(surface.hardness));
  const minDwell = Math.max(FLOOR_IMPALEMENT_MIN_DWELL_MS, weapon.floorImpalementMinDwellMs);
  const dwellMs = Math.max(minDwell, sanitizeNonNegative(input.requestedDwellMs ?? minDwell));
  const pryDurationMs = clamp(sanitizePositive(input.pryDurationMs ?? FLOOR_BURIAL_DEFAULT_PRY_MS, FLOOR_BURIAL_DEFAULT_PRY_MS), 70, 120);

  return {
    allowed: true,
    ...shared,
    penetrationPx: clamp(rawDepth, FLOOR_BURIAL_MIN_PX, FLOOR_BURIAL_MAX_PX),
    dwellMs,
    pryDurationMs,
    totalDurationMs: dwellMs + pryDurationMs,
  };
}

export function sampleFloorBurial(
  params: FloorBurialParams,
  elapsedMs: number,
  out?: FloorBurialSample,
): FloorBurialSample {
  const s: FloorBurialSample = out ?? {
    phase: 'inactive', buriedDepthPx: 0, pryTremorPx: 0, twinVDebrisTrigger: false,
    emitsSparks: false, emitsClods: false, freed: false,
  };
  const safeMs = sanitizeFinite(elapsedMs, -1);
  if (!params.allowed || safeMs < 0) {
    s.phase = 'inactive'; s.buriedDepthPx = 0; s.pryTremorPx = 0;
    s.twinVDebrisTrigger = false; s.emitsSparks = false; s.emitsClods = false; s.freed = false;
    return s;
  }
  if (safeMs >= params.totalDurationMs) {
    s.phase = 'freed'; s.buriedDepthPx = 0; s.pryTremorPx = 0;
    s.twinVDebrisTrigger = false; s.emitsSparks = false; s.emitsClods = false; s.freed = true;
    return s;
  }
  if (safeMs < params.dwellMs) {
    s.phase = 'buried_dwell'; s.buriedDepthPx = params.penetrationPx; s.pryTremorPx = 0;
    s.twinVDebrisTrigger = safeMs <= 65; s.emitsSparks = params.emitsMetalSparks && safeMs <= 85;
    s.emitsClods = params.emitsSoilClods && safeMs <= 105; s.freed = false;
    return s;
  }

  const pryU = clamp01((safeMs - params.dwellMs) / Math.max(1, params.pryDurationMs));
  const tugAmp = clamp(1.0 + 0.82 * (params.muStatic / 1.2), 1.0, 2.0);
  const releaseU = pryU > 0.55 ? easeOutQuad((pryU - 0.55) / 0.45) : 0;
  s.phase = 'pry_tremor';
  s.buriedDepthPx = params.penetrationPx * (1 - releaseU);
  s.pryTremorPx = pryU < 0.8 ? Math.sin(pryU * Math.PI * 6) * tugAmp : 0;
  s.twinVDebrisTrigger = pryU >= 0.72;
  s.emitsSparks = params.emitsMetalSparks && pryU >= 0.15 && pryU <= 0.85;
  s.emitsClods = params.emitsSoilClods && pryU >= 0.15 && pryU <= 0.9;
  s.freed = false;
  return s;
}

// Closed-form damped harmonic: dTheta(t) = A0 * exp(-zeta * wn * t) * sin(wn * t)
export function sampleDampedHarmonicRad(
  elapsedMs: number,
  amplitudeRad: number,
  dampingRatio: number,
  angularFreqRadS: number,
): number {
  const safeMs = sanitizeNonNegative(elapsedMs);
  if (safeMs <= 0) return 0;
  const amp = sanitizeFinite(amplitudeRad, 0);
  const zeta = sanitizeNonNegative(dampingRatio);
  const wn = sanitizeNonNegative(angularFreqRadS);
  if (amp === 0 || wn === 0) return 0;
  const tSec = safeMs * 0.001;
  return amp * Math.exp(-zeta * wn * tSec) * Math.sin(wn * tSec);
}

export function samplePinnedShaftTwang(
  input: PinnedShaftTwangInput,
  elapsedMs: number,
  out?: PinnedShaftTwangSample,
): PinnedShaftTwangSample {
  const isFloor = input.mode === 'floor_pin';
  const rawDur = sanitizePositive(input.durationMs ?? (isFloor ? 560 : 220), isFloor ? 560 : 220);
  const dwellMs = isFloor ? Math.max(FLOOR_IMPALEMENT_MIN_DWELL_MS, rawDur) : clamp(rawDur, BODY_PIN_MIN_MS, BODY_PIN_MAX_MS);
  const amp = sanitizePositive(input.initialAmplitudeRad ?? (isFloor ? 0.26 : 0.22), 0.22);
  const zeta = clamp(sanitizePositive(input.dampingRatio ?? (isFloor ? 0.18 : 0.24), 0.2), 0.05, 0.95);
  const wn = sanitizePositive(input.angularFreqRadS ?? (isFloor ? 54 : 68), 60);
  const safeMs = sanitizeFinite(elapsedMs, -1);

  const s: PinnedShaftTwangSample = out ?? { active: false, angleOffsetRad: 0, envelopeRad: 0, gravitySagRad: 0, motionBlurIntensity: 0, dwellMs };
  s.dwellMs = dwellMs;
  if (safeMs < 0 || safeMs > dwellMs) {
    s.active = false; s.angleOffsetRad = 0; s.envelopeRad = 0; s.gravitySagRad = 0; s.motionBlurIntensity = 0;
    return s;
  }

  const env = amp * Math.exp(-zeta * wn * safeMs * 0.001);
  const osc = sampleDampedHarmonicRad(safeMs, amp, zeta, wn);
  const sag = isFloor
    ? clamp(0.04 + sanitizeNonNegative(input.hangingMassKg ?? 75) * 0.0009, 0.04, 0.14) * easeOutQuad(clamp01(safeMs / Math.max(1, dwellMs * 0.65)))
    : 0;
  s.active = true;
  s.angleOffsetRad = osc + sag;
  s.envelopeRad = env;
  s.gravitySagRad = sag;
  s.motionBlurIntensity = clamp01(env / 0.18);
  return s;
}

export function sampleMeleeParryRebound(
  weaponId: WeaponId,
  elapsedMs: number,
  strikeSign: 1 | -1 = 1,
  out?: MeleeParryReboundSample,
): MeleeParryReboundSample {
  const profile = WEAPON_PHYSICS_PROFILES[weaponId];
  const inertiaFactor = clamp01((profile.massKg * (0.65 + profile.comRatio) - 1.0) / 10.0);
  const peakDeg = clamp(MELEE_PARRY_MAX_DEG - inertiaFactor * (MELEE_PARRY_MAX_DEG - MELEE_PARRY_MIN_DEG), MELEE_PARRY_MIN_DEG, MELEE_PARRY_MAX_DEG);
  const peakRad = peakDeg * DEG_TO_RAD;
  const durationMs = 125 + inertiaFactor * 65;
  const zeta = 0.34 + inertiaFactor * 0.12;
  const wn = (Math.PI * 2.15) / (durationMs * 0.001);
  const peakPhase = Math.atan(1 / zeta);
  const a0 = peakRad / Math.max(1e-6, Math.exp(-zeta * peakPhase) / Math.sqrt(1 + zeta * zeta));
  const dir: 1 | -1 = strikeSign < 0 ? -1 : 1;
  const safeMs = sanitizeFinite(elapsedMs, -1);

  const s: MeleeParryReboundSample = out ?? { active: false, reboundAngleRad: 0, peakReboundRad: peakRad, peakReboundDeg: peakDeg, durationMs };
  s.peakReboundRad = peakRad;
  s.peakReboundDeg = peakDeg;
  s.durationMs = durationMs;
  if (safeMs <= 0 || safeMs >= durationMs) {
    s.active = false; s.reboundAngleRad = 0;
    return s;
  }
  s.active = true;
  s.reboundAngleRad = -dir * sampleDampedHarmonicRad(safeMs, a0, zeta, wn);
  return s;
}

export function sampleImpactSparkArc(
  input: ImpactSparkArcInput,
  elapsedMs: number,
  out?: ImpactSparkArcSample,
): ImpactSparkArcSample {
  const floorY = sanitizeFinite(input.floorY ?? ARENA_FLOOR_Y, ARENA_FLOOR_Y);
  const g = sanitizePositive(input.gravityPxS2 ?? SPARK_DEFAULT_GRAVITY_PX_S2, SPARK_DEFAULT_GRAVITY_PX_S2);
  const inherit = clamp(sanitizeFinite(input.tangentInheritance ?? 0.65, 0.65), 0, 1);
  const x0 = sanitizeFinite(input.originX, 0);
  const y0 = Math.min(floorY, sanitizeFinite(input.originY, floorY));
  const vx0 = sanitizeFinite(input.strikeTangentVx, 0) * inherit + sanitizeFinite(input.scatterVx ?? 0, 0);
  const vy0 = sanitizeFinite(input.strikeTangentVy, 0) * inherit + sanitizeFinite(input.scatterVy ?? 0, 0);
  const tSec = sanitizeNonNegative(elapsedMs) * 0.001;
  const dyFloor = floorY - y0;
  const tBounceSec = dyFloor <= 0 && vy0 >= 0 ? 0 : Math.max(0, (-vy0 + Math.sqrt(Math.max(0, vy0 * vy0 + 2 * g * dyFloor))) / g);

  const s: ImpactSparkArcSample = out ?? { x: x0, y: y0, vx: vx0, vy: vy0, bounced: false, bounceTimeMs: tBounceSec * 1000, settled: false };
  s.bounceTimeMs = tBounceSec * 1000;

  if (tSec < tBounceSec) {
    s.x = x0 + vx0 * tSec; s.y = Math.min(floorY, y0 + vy0 * tSec + 0.5 * g * tSec * tSec);
    s.vx = vx0; s.vy = vy0 + g * tSec; s.bounced = false; s.settled = false;
    return s;
  }

  const impactVy = Math.max(0, vy0 + g * tBounceSec);
  const xAtBounce = x0 + vx0 * tBounceSec;
  const vx1 = vx0 * 0.72;
  const vy1 = -impactVy * SPARK_FLOOR_RESTITUTION;
  const tSecondAirSec = vy1 < -1e-3 ? (-2 * vy1) / g : 0;
  const dtAfter = tSec - tBounceSec;

  if (tSecondAirSec > 0 && dtAfter < tSecondAirSec) {
    s.x = xAtBounce + vx1 * dtAfter; s.y = Math.min(floorY, floorY + vy1 * dtAfter + 0.5 * g * dtAfter * dtAfter);
    s.vx = vx1; s.vy = vy1 + g * dtAfter; s.bounced = true; s.settled = false;
    return s;
  }

  s.x = xAtBounce + vx1 * tSecondAirSec; s.y = floorY; s.vx = 0; s.vy = 0; s.bounced = true; s.settled = true;
  return s;
}
