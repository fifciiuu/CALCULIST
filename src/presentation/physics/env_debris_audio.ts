import { ARENA_FLOOR_Y, LOGICAL_ARENA_WIDTH, type BiomeId } from '../../data/biomes.ts';
import {
  HEROIC_GRAVITY_PX_S2,
  getBiomeSurfaceProfile,
  type SurfaceDebrisTag,
  type SurfaceMaterialId,
} from './physics_types.ts';
import { HITSTOP_CREEP_SCALE, SECONDARY_MICRO_STEP_MS, SECONDARY_MICRO_STEP_SEC } from './secondary_springs.ts';

export const DEBRIS_POOL_CAPACITY = 96;
export const DEBRIS_MAX_LIFETIME_MS = 700;
export const PHYSICS_AUDIO_MAX_PAN = 0.45;
export const PHYSICS_AUDIO_MIN_COOLDOWN_MS = 25;
export const PHYSICS_AUDIO_MAX_COOLDOWN_MS = 45;

export interface Vec2 { x: number; y: number; }
export interface AirFieldSampler { sampleAirVelocity(biomeId: BiomeId, x: number, y: number, out: Vec2): Vec2; }
export interface PhysicsRng {
  next(): number; range(min: number, max: number): number; int(min: number, max: number): number;
  signed(): number; getState(): number; reset(): void;
}

export const DEBRIS_BUFFER_LAYERS = ['color', 'light'] as const;
export type DebrisBufferLayer = (typeof DEBRIS_BUFFER_LAYERS)[number];
export const DEBRIS_VISUAL_KINDS = ['dust', 'smoke', 'chip', 'needle', 'spark', 'cinder', 'arcane_splinter'] as const;
export type DebrisVisualKind = (typeof DEBRIS_VISUAL_KINDS)[number];

const DEBRIS_TAG_TABLE: readonly SurfaceDebrisTag[] = [
  'cobble_chip', 'mortar_dust', 'stone_chip', 'marble_shard', 'loam_clod', 'pine_needle',
  'slate_flake', 'rune_spark', 'obsidian_shard', 'monolith_dust', 'basalt_cinder', 'volcanic_ash',
];

export interface DebrisSpawnInput {
  readonly kind: DebrisVisualKind; readonly tag: SurfaceDebrisTag;
  readonly x: number; readonly y: number; readonly vx: number; readonly vy: number;
  readonly lifetimeMs: number; readonly sizePx?: number | undefined;
  readonly gravityScale?: number | undefined; readonly windGain?: number | undefined;
  readonly buoyancyPxS2?: number | undefined; readonly restitution?: number | undefined;
  readonly bouncesRemaining?: number | undefined;
}

export interface DebrisSlotView {
  active: boolean; kind: DebrisVisualKind; buffer: DebrisBufferLayer; tag: SurfaceDebrisTag;
  x: number; y: number; vx: number; vy: number;
  ageMs: number; maxLifetimeMs: number; alpha: number; sizePx: number; bouncesRemaining: number;
}

export interface DebrisStepOptions {
  readonly dtMs: number; readonly biomeId: BiomeId;
  readonly envField?: AirFieldSampler | undefined;
  readonly inHitstop?: boolean | undefined; readonly ambientPhysics?: boolean | undefined;
}

export interface CeilingFallDescriptor {
  readonly delayMs: number; readonly x: number; readonly y: number; readonly vx: number; readonly vy: number;
  readonly kind: DebrisVisualKind; readonly tag: SurfaceDebrisTag; readonly buffer: DebrisBufferLayer;
  readonly lifetimeMs: number; readonly sizePx: number;
}

export const PHYSICS_AUDIO_EVENT_KINDS = ['impact', 'footstep', 'skid', 'bounce', 'vacuum_dip', 'light_snuff'] as const;
export type PhysicsAudioEventKind = (typeof PHYSICS_AUDIO_EVENT_KINDS)[number];

export interface PhysicsAudioEvent {
  readonly kind: PhysicsAudioEventKind; readonly worldX: number; readonly impactEnergy: number;
  readonly massRatio: number; readonly materialId: SurfaceMaterialId;
}

export interface CoalescedPhysicsAudioCommand {
  kind: PhysicsAudioEventKind; worldX: number; pan: number; impactEnergy: number; massRatio: number;
  materialId: SurfaceMaterialId; pitchScale: number; gainScale: number; weightScale: number; emittedAtMs: number;
}

export interface AmbientWindBedParams {
  biomeId: BiomeId; gain: number; lowpassHz: number; resonanceQ: number; modulationHz: number; channel: 'sfx';
}

const STEP_EPSILON_MS = 1e-6;
const MAX_DT_PER_CALL_MS = 1000;
const VOLCANIC_BIOME_ID: BiomeId = 'nethercore_volcanic_mountains';
const VOLCANIC_THERMAL_BUOYANCY_PX_S2 = -420;
const DEBRIS_AIR_DRAG_RATE = 2.6;

const AUDIO_COOLDOWN_MS: Readonly<Record<PhysicsAudioEventKind, number>> = {
  impact: 30, footstep: 40, skid: 35, bounce: 28, vacuum_dip: 45, light_snuff: 45,
};

const WIND_BED_BASE: Readonly<Record<BiomeId, { gain: number; lowpassHz: number; q: number; modHz: number }>> = {
  overworld_prison_cells: { gain: 0.025, lowpassHz: 320, q: 0.9, modHz: 0.24 },
  overworld_castle_keep: { gain: 0.036, lowpassHz: 460, q: 1.2, modHz: 0.36 },
  overworld_inquisition_sanctum: { gain: 0.028, lowpassHz: 380, q: 1.0, modHz: 0.22 },
  overworld_spruce_forest: { gain: 0.055, lowpassHz: 680, q: 1.8, modHz: 0.58 },
  nethercore_high_spire: { gain: 0.062, lowpassHz: 790, q: 2.1, modHz: 0.68 },
  nethercore_mid_tower: { gain: 0.044, lowpassHz: 520, q: 1.3, modHz: 0.44 },
  nethercore_tower_base: { gain: 0.02, lowpassHz: 260, q: 0.8, modHz: 0.18 },
  nethercore_volcanic_mountains: { gain: 0.058, lowpassHz: 580, q: 1.5, modHz: 0.52 },
};

const clamp = (v: number, min: number, max: number): number => (v < min ? min : v > max ? max : v);
const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);
const sanitizeFinite = (v: number, fallback: number): number => (Number.isFinite(v) ? v : fallback);

function mixSeed32(turnSeed: number, hitIndex: number): number {
  const s = Number.isFinite(turnSeed) ? turnSeed >>> 0 : 0;
  const h = Number.isFinite(hitIndex) ? hitIndex >>> 0 : 0;
  let x = (s ^ Math.imul(h + 0x9e3779b9, 0x85ebca6b)) >>> 0;
  x ^= x >>> 16; x = Math.imul(x, 0x7feb352d) >>> 0;
  x ^= x >>> 15; x = Math.imul(x, 0x846ca68b) >>> 0;
  x ^= x >>> 16;
  return x >>> 0;
}

export function createPhysicsRng(turnSeed: number, hitIndex: number): PhysicsRng {
  const initialState = mixSeed32(turnSeed, hitIndex);
  let state = initialState;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range(min: number, max: number): number {
      const lo = sanitizeFinite(min, 0);
      return lo + (sanitizeFinite(max, lo) - lo) * next();
    },
    int(min: number, max: number): number {
      const lo = Math.ceil(sanitizeFinite(min, 0));
      const hi = Math.floor(sanitizeFinite(max, lo));
      return hi <= lo ? lo : lo + Math.floor(next() * (hi - lo + 1));
    },
    signed(): number { return next() * 2 - 1; },
    getState(): number { return state; },
    reset(): void { state = initialState; },
  };
}

export function resolveDebrisBuffer(kind: DebrisVisualKind): DebrisBufferLayer {
  return kind === 'spark' || kind === 'cinder' || kind === 'arcane_splinter' ? 'light' : 'color';
}

const encodeKind = (kind: DebrisVisualKind): number => Math.max(0, DEBRIS_VISUAL_KINDS.indexOf(kind));
const decodeKind = (code: number): DebrisVisualKind => DEBRIS_VISUAL_KINDS[code] ?? 'dust';
const encodeTag = (tag: SurfaceDebrisTag): number => Math.max(0, DEBRIS_TAG_TABLE.indexOf(tag));
const decodeTag = (code: number): SurfaceDebrisTag => DEBRIS_TAG_TABLE[code] ?? 'mortar_dust';

export function createDebrisSlotView(): DebrisSlotView {
  return {
    active: false, kind: 'dust', buffer: 'color', tag: 'mortar_dust',
    x: 0, y: 0, vx: 0, vy: 0, ageMs: 0, maxLifetimeMs: 0, alpha: 0, sizePx: 1, bouncesRemaining: 0,
  };
}

export class DebrisPool {
  readonly floorY: number;

  private readonly active = new Uint8Array(DEBRIS_POOL_CAPACITY);
  private readonly kind = new Uint8Array(DEBRIS_POOL_CAPACITY);
  private readonly buffer = new Uint8Array(DEBRIS_POOL_CAPACITY);
  private readonly tag = new Uint8Array(DEBRIS_POOL_CAPACITY);
  private readonly x = new Float32Array(DEBRIS_POOL_CAPACITY);
  private readonly y = new Float32Array(DEBRIS_POOL_CAPACITY);
  private readonly vx = new Float32Array(DEBRIS_POOL_CAPACITY);
  private readonly vy = new Float32Array(DEBRIS_POOL_CAPACITY);
  private readonly ageMs = new Float32Array(DEBRIS_POOL_CAPACITY);
  private readonly maxLifetimeMs = new Float32Array(DEBRIS_POOL_CAPACITY);
  private readonly sizePx = new Float32Array(DEBRIS_POOL_CAPACITY);
  private readonly gravityScale = new Float32Array(DEBRIS_POOL_CAPACITY);
  private readonly windGain = new Float32Array(DEBRIS_POOL_CAPACITY);
  private readonly buoyancyPxS2 = new Float32Array(DEBRIS_POOL_CAPACITY);
  private readonly restitution = new Float32Array(DEBRIS_POOL_CAPACITY);
  private readonly bouncesRemaining = new Uint8Array(DEBRIS_POOL_CAPACITY);
  private readonly spawnSeq = new Uint32Array(DEBRIS_POOL_CAPACITY);

  private readonly scratchAir: Vec2 = { x: 0, y: 0 };
  private nextSeq = 1;
  private microAccumulatorMs = 0;
  private microStepCount = 0;

  constructor(floorY = ARENA_FLOOR_Y) {
    this.floorY = sanitizeFinite(floorY, ARENA_FLOOR_Y);
  }

  private allocateSlot(): number {
    for (let i = 0; i < DEBRIS_POOL_CAPACITY; i += 1) {
      if (this.active[i] === 0) return i;
    }
    let victim = 0; let bestProgress = -1; let oldestSeq = 0xffffffff;
    for (let i = 0; i < DEBRIS_POOL_CAPACITY; i += 1) {
      const progress = (this.ageMs[i] ?? 0) / Math.max(1, this.maxLifetimeMs[i] ?? 1);
      const seq = this.spawnSeq[i] ?? 0;
      if (progress > bestProgress + 1e-6 || (Math.abs(progress - bestProgress) <= 1e-6 && seq < oldestSeq)) {
        bestProgress = progress; oldestSeq = seq; victim = i;
      }
    }
    return victim;
  }

  spawn(input: DebrisSpawnInput): number {
    const slot = this.allocateSlot();
    this.active[slot] = 1;
    this.kind[slot] = encodeKind(input.kind);
    this.buffer[slot] = resolveDebrisBuffer(input.kind) === 'light' ? 1 : 0;
    this.tag[slot] = encodeTag(input.tag);
    this.x[slot] = sanitizeFinite(input.x, 0);
    this.y[slot] = Math.min(this.floorY, sanitizeFinite(input.y, this.floorY));
    this.vx[slot] = clamp(sanitizeFinite(input.vx, 0), -900, 900);
    this.vy[slot] = clamp(sanitizeFinite(input.vy, 0), -900, 900);
    this.ageMs[slot] = 0;
    this.maxLifetimeMs[slot] = clamp(sanitizeFinite(input.lifetimeMs, 360), 40, DEBRIS_MAX_LIFETIME_MS);
    this.sizePx[slot] = clamp(sanitizeFinite(input.sizePx ?? 2, 2), 1, 8);
    this.gravityScale[slot] = clamp(sanitizeFinite(input.gravityScale ?? 0.85, 0.85), 0, 2.0);
    this.windGain[slot] = clamp(sanitizeFinite(input.windGain ?? 0.6, 0.6), 0, 2.5);
    this.buoyancyPxS2[slot] = clamp(sanitizeFinite(input.buoyancyPxS2 ?? 0, 0), -800, 200);
    this.restitution[slot] = clamp(sanitizeFinite(input.restitution ?? 0.3, 0.3), 0, 0.85);
    this.bouncesRemaining[slot] = clamp(Math.floor(sanitizeFinite(input.bouncesRemaining ?? 0, 0)), 0, 1);
    this.spawnSeq[slot] = this.nextSeq;
    this.nextSeq = (this.nextSeq + 1) >>> 0;
    return slot;
  }

  spawnHeavyImpactPlume(x: number, y: number, biomeId: BiomeId, landingEk: number, rng: PhysicsRng): number {
    const surface = getBiomeSurfaceProfile(biomeId);
    const ekNorm = clamp01(sanitizeFinite(landingEk, 0) / 5000);
    const bx = sanitizeFinite(x, LOGICAL_ARENA_WIDTH * 0.5);
    const by = Math.min(this.floorY, sanitizeFinite(y, this.floorY));
    const ringCount = 6 + Math.floor(ekNorm * 4);
    const smokeCount = 4 + Math.floor(ekNorm * 2);
    const primaryTag = surface.debrisTags[0] ?? 'mortar_dust';
    const secondaryTag = surface.debrisTags[1] ?? primaryTag;
    let spawned = 0;

    for (let i = 0; i < ringCount; i += 1) {
      const side = i % 2 === 0 ? 1 : -1;
      const isChip = i % 3 === 0;
      this.spawn({
        kind: isChip ? 'chip' : 'dust', tag: isChip ? primaryTag : secondaryTag,
        x: bx + side * rng.range(1, 5), y: by - rng.range(0, 3),
        vx: side * rng.range(85, 195) * (0.75 + 0.5 * ekNorm), vy: -rng.range(18, 65),
        lifetimeMs: rng.range(240, 420), sizePx: isChip ? 2 : 3,
        gravityScale: isChip ? 0.95 : 0.35, windGain: isChip ? 0.35 : 0.85,
        restitution: surface.restitution, bouncesRemaining: isChip ? 1 : 0,
      });
      spawned += 1;
    }

    for (let i = 0; i < smokeCount; i += 1) {
      this.spawn({
        kind: 'smoke', tag: secondaryTag, x: bx + rng.range(-8, 8), y: by - rng.range(2, 6),
        vx: rng.range(-24, 24), vy: -rng.range(28, 56), lifetimeMs: rng.range(480, DEBRIS_MAX_LIFETIME_MS),
        sizePx: rng.range(3, 5), gravityScale: 0.04, windGain: 1.25, buoyancyPxS2: -90,
        restitution: 0, bouncesRemaining: 0,
      });
      spawned += 1;
    }

    if (biomeId === VOLCANIC_BIOME_ID) {
      const cinderCount = 2 + (ekNorm > 0.5 ? 1 : 0);
      for (let i = 0; i < cinderCount; i += 1) {
        this.spawn({
          kind: 'cinder', tag: 'basalt_cinder', x: bx + rng.range(-6, 6), y: by - rng.range(1, 4),
          vx: rng.range(-55, 55), vy: -rng.range(60, 125), lifetimeMs: rng.range(380, 640),
          sizePx: 2, gravityScale: 0.12, windGain: 1.15, buoyancyPxS2: -180,
          restitution: surface.restitution, bouncesRemaining: 0,
        });
        spawned += 1;
      }
    }
    return spawned;
  }

  spawnTwinVDigDebris(x: number, y: number, biomeId: BiomeId, direction: 1 | -1, rng: PhysicsRng): number {
    const surface = getBiomeSurfaceProfile(biomeId);
    const chipCount = rng.int(5, 10);
    const bx = sanitizeFinite(x, LOGICAL_ARENA_WIDTH * 0.5);
    const by = Math.min(this.floorY, sanitizeFinite(y, this.floorY));
    const chipTag = surface.debrisTags[0] ?? 'stone_chip';
    const isLoam = surface.id === 'forest_loam';

    for (let i = 0; i < chipCount; i += 1) {
      const armSign = i % 2 === 0 ? -direction : direction;
      const spreadBias = armSign === -direction ? 1.15 : 0.72;
      this.spawn({
        kind: isLoam && i % 3 === 0 ? 'needle' : 'chip',
        tag: isLoam && i % 3 === 0 ? 'pine_needle' : chipTag,
        x: bx + rng.range(-3, 3), y: by - rng.range(0, 2),
        vx: armSign * rng.range(48, 128) * spreadBias, vy: -rng.range(95, 190),
        lifetimeMs: rng.range(320, 640), sizePx: rng.range(1.5, 2.5),
        gravityScale: 1.0, windGain: 0.3, restitution: surface.restitution, bouncesRemaining: 1,
      });
    }
    return chipCount;
  }

  spawnSkidShedding(
    x: number, y: number, biomeId: BiomeId, skidDirection: 1 | -1, speedPxS: number, rng: PhysicsRng,
  ): number {
    const surface = getBiomeSurfaceProfile(biomeId);
    const bx = sanitizeFinite(x, LOGICAL_ARENA_WIDTH * 0.5);
    const by = Math.min(this.floorY, sanitizeFinite(y, this.floorY));
    const speedNorm = clamp01(Math.abs(sanitizeFinite(speedPxS, 0)) / 320);
    const dustCount = 2 + Math.floor(speedNorm * 2);
    const dustTag = surface.debrisTags[1] ?? surface.debrisTags[0] ?? 'mortar_dust';
    let spawned = 0;

    for (let i = 0; i < dustCount; i += 1) {
      const isNeedle = surface.id === 'forest_loam' && i === 0;
      this.spawn({
        kind: isNeedle ? 'needle' : 'dust', tag: isNeedle ? 'pine_needle' : dustTag,
        x: bx - skidDirection * rng.range(1, 5), y: by - rng.range(0, 3),
        vx: -skidDirection * rng.range(24, 85), vy: -rng.range(15, 52),
        lifetimeMs: rng.range(200, 420), sizePx: 2, gravityScale: 0.4, windGain: 0.9,
        restitution: surface.restitution, bouncesRemaining: 0,
      });
      spawned += 1;
    }

    if (surface.emitsMetalSparks && Math.abs(speedPxS) >= 60) {
      const sparkCount = 2 + Math.floor(speedNorm * 3);
      for (let i = 0; i < sparkCount; i += 1) {
        this.spawn({
          kind: 'spark', tag: 'rune_spark', x: bx - skidDirection * rng.range(0, 3), y: by - 1,
          vx: -skidDirection * rng.range(75, 195), vy: -rng.range(55, 135),
          lifetimeMs: rng.range(180, 420), sizePx: 1, gravityScale: 0.9, windGain: 0.2,
          restitution: surface.restitution, bouncesRemaining: 1,
        });
        spawned += 1;
      }
    }
    return spawned;
  }

  spawnWalkingOrStairSpecks(
    x: number, y: number, biomeId: BiomeId, count: number, isStairGrit: boolean, rng: PhysicsRng,
  ): number {
    const surface = getBiomeSurfaceProfile(biomeId);
    const safeCount = clamp(Math.floor(sanitizeFinite(count, 0)), 0, 8);
    const bx = sanitizeFinite(x, LOGICAL_ARENA_WIDTH * 0.5);
    const by = Math.min(this.floorY, sanitizeFinite(y, this.floorY));
    const tag = isStairGrit ? (surface.debrisTags[0] ?? 'stone_chip') : (surface.debrisTags[1] ?? surface.debrisTags[0] ?? 'mortar_dust');

    for (let i = 0; i < safeCount; i += 1) {
      this.spawn({
        kind: isStairGrit ? 'chip' : 'dust', tag,
        x: bx + rng.range(-3, 3), y: Math.max(this.floorY - 8, by - rng.range(0, 3)),
        vx: rng.range(-32, 32), vy: -rng.range(14, isStairGrit ? 58 : 34),
        lifetimeMs: rng.range(180, 380), sizePx: isStairGrit ? 1.5 : 2,
        gravityScale: isStairGrit ? 0.95 : 0.25, windGain: isStairGrit ? 0.25 : 0.85,
        restitution: surface.restitution, bouncesRemaining: isStairGrit ? 1 : 0,
      });
    }
    return safeCount;
  }

  spawnCeilingFallDescriptors(descriptors: readonly CeilingFallDescriptor[], biomeId: BiomeId): number {
    const surface = getBiomeSurfaceProfile(biomeId);
    let spawned = 0;
    for (let i = 0; i < descriptors.length; i += 1) {
      const d = descriptors[i];
      if (!d) continue;
      const isLightAirborne = d.kind === 'needle' || d.kind === 'cinder' || d.kind === 'dust';
      this.spawn({
        kind: d.kind, tag: d.tag, x: d.x, y: d.y, vx: d.vx, vy: d.vy,
        lifetimeMs: d.lifetimeMs, sizePx: d.sizePx,
        gravityScale: d.kind === 'cinder' ? 0.14 : isLightAirborne ? 0.28 : 0.72,
        windGain: isLightAirborne ? 1.05 : 0.35, buoyancyPxS2: d.kind === 'cinder' ? -160 : 0,
        restitution: surface.restitution, bouncesRemaining: d.kind === 'chip' ? 1 : 0,
      });
      spawned += 1;
    }
    return spawned;
  }

  step(options: DebrisStepOptions): void {
    if (options.ambientPhysics === false) return;
    const rawDt = clamp(sanitizeFinite(options.dtMs, 0), 0, MAX_DT_PER_CALL_MS);
    if (rawDt <= 0) return;

    this.microAccumulatorMs += rawDt * (options.inHitstop === true ? HITSTOP_CREEP_SCALE : 1);
    while (this.microAccumulatorMs + STEP_EPSILON_MS >= SECONDARY_MICRO_STEP_MS) {
      this.microAccumulatorMs -= SECONDARY_MICRO_STEP_MS;
      if (this.microAccumulatorMs < 0) this.microAccumulatorMs = 0;
      this.stepMicroTick(options.biomeId, options.envField);
    }
  }

  stepMicroTick(biomeId: BiomeId, envField?: AirFieldSampler): void {
    const h = SECONDARY_MICRO_STEP_SEC;
    const isVolcanic = biomeId === VOLCANIC_BIOME_ID;
    this.microStepCount += 1;

    for (let i = 0; i < DEBRIS_POOL_CAPACITY; i += 1) {
      if (this.active[i] !== 1) continue;
      const nextAge = (this.ageMs[i] ?? 0) + SECONDARY_MICRO_STEP_MS;
      if (nextAge >= (this.maxLifetimeMs[i] ?? DEBRIS_MAX_LIFETIME_MS)) {
        this.active[i] = 0;
        continue;
      }
      this.ageMs[i] = nextAge;

      let px = this.x[i] ?? 0; let py = this.y[i] ?? this.floorY;
      let pvx = this.vx[i] ?? 0; let pvy = this.vy[i] ?? 0;
      const wGain = this.windGain[i] ?? 0.5;
      const k = decodeKind(this.kind[i] ?? 0);

      let airVx = 0; let airVy = 0;
      if (envField !== undefined) {
        envField.sampleAirVelocity(biomeId, px, py, this.scratchAir);
        airVx = this.scratchAir.x; airVy = this.scratchAir.y;
      }

      const drag = DEBRIS_AIR_DRAG_RATE * wGain;
      const volcanicLift = isVolcanic && (k === 'smoke' || k === 'cinder' || k === 'dust') ? VOLCANIC_THERMAL_BUOYANCY_PX_S2 : 0;
      const ax = (airVx - pvx) * drag;
      const ay = HEROIC_GRAVITY_PX_S2 * (this.gravityScale[i] ?? 0.85) + (this.buoyancyPxS2[i] ?? 0) + volcanicLift + (airVy - pvy) * (drag * 0.55);

      pvx += ax * h; pvy += ay * h; px += pvx * h; py += pvy * h;
      if (py > this.floorY) {
        py = this.floorY;
        const bounces = this.bouncesRemaining[i] ?? 0;
        if (bounces > 0 && pvy > 25) {
          pvy = -pvy * (this.restitution[i] ?? 0.3); pvx *= 0.68; this.bouncesRemaining[i] = bounces - 1;
        } else {
          pvy = 0; pvx *= 0.72;
        }
      }
      this.x[i] = px; this.y[i] = py; this.vx[i] = pvx; this.vy[i] = pvy;
    }
  }

  readSlot(index: number, out?: DebrisSlotView): DebrisSlotView | null {
    if (index < 0 || index >= DEBRIS_POOL_CAPACITY || this.active[index] !== 1) return null;
    const view = out ?? createDebrisSlotView();
    const age = this.ageMs[index] ?? 0;
    const maxLife = Math.max(1, this.maxLifetimeMs[index] ?? DEBRIS_MAX_LIFETIME_MS);
    const u = clamp01(age / maxLife);
    view.active = true; view.kind = decodeKind(this.kind[index] ?? 0);
    view.buffer = this.buffer[index] === 1 ? 'light' : 'color';
    view.tag = decodeTag(this.tag[index] ?? 0);
    view.x = this.x[index] ?? 0; view.y = this.y[index] ?? this.floorY;
    view.vx = this.vx[index] ?? 0; view.vy = this.vy[index] ?? 0;
    view.ageMs = age; view.maxLifetimeMs = maxLife;
    view.alpha = u <= 0.7 ? 1 : 1 - (u - 0.7) / 0.3;
    view.sizePx = this.sizePx[index] ?? 2;
    view.bouncesRemaining = this.bouncesRemaining[index] ?? 0;
    return view;
  }

  getActiveCount(): number {
    let count = 0;
    for (let i = 0; i < DEBRIS_POOL_CAPACITY; i += 1) if (this.active[i] === 1) count += 1;
    return count;
  }

  getActiveCountByBuffer(layer: DebrisBufferLayer): number {
    const code = layer === 'light' ? 1 : 0;
    let count = 0;
    for (let i = 0; i < DEBRIS_POOL_CAPACITY; i += 1) if (this.active[i] === 1 && this.buffer[i] === code) count += 1;
    return count;
  }

  getMicroStepCount(): number { return this.microStepCount; }

  reset(): void {
    this.active.fill(0); this.ageMs.fill(0); this.bouncesRemaining.fill(0); this.spawnSeq.fill(0);
    this.nextSeq = 1; this.microAccumulatorMs = 0; this.microStepCount = 0;
  }
}

export function computeStereoPan(worldX: number): number {
  const norm = clamp(sanitizeFinite(worldX, LOGICAL_ARENA_WIDTH * 0.5) / LOGICAL_ARENA_WIDTH, 0, 1);
  return clamp((norm * 2 - 1) * PHYSICS_AUDIO_MAX_PAN, -PHYSICS_AUDIO_MAX_PAN, PHYSICS_AUDIO_MAX_PAN);
}

export function computeAudioPitchAndWeight(
  impactEnergy: number, massRatio: number,
): { readonly pitchScale: number; readonly gainScale: number; readonly weightScale: number } {
  const safeEnergy = Math.max(0, sanitizeFinite(impactEnergy, 0));
  const safeMass = Math.max(0.2, sanitizeFinite(massRatio, 1));
  const weightNorm = clamp01(clamp01((safeMass - 1.0) / 1.5) * 0.6 + clamp01((safeEnergy - 300) / 3700) * 0.4);
  return {
    pitchScale: clamp(1.0 - 0.18 * weightNorm, 0.82, 1.0),
    gainScale: clamp(0.32 + 0.68 * clamp01(safeEnergy / 3500), 0.25, 1.0),
    weightScale: 1.0 + 0.55 * weightNorm,
  };
}

export function computeAmbientWindBedParams(
  biomeId: BiomeId, airSpeedPxS: number, out?: AmbientWindBedParams,
): AmbientWindBedParams {
  const base = WIND_BED_BASE[biomeId];
  const speedNorm = clamp01(Math.abs(sanitizeFinite(airSpeedPxS, 0)) / 180);
  const res: AmbientWindBedParams = out ?? { biomeId, gain: 0, lowpassHz: 0, resonanceQ: 0, modulationHz: 0, channel: 'sfx' };
  res.biomeId = biomeId;
  res.gain = clamp(base.gain + speedNorm * 0.065, 0.015, 0.14);
  res.lowpassHz = clamp(base.lowpassHz + speedNorm * 420, 220, 1300);
  res.resonanceQ = clamp(base.q + speedNorm * 0.45, 0.7, 2.8);
  res.modulationHz = clamp(base.modHz + speedNorm * 0.42, 0.15, 1.4);
  res.channel = 'sfx';
  return res;
}

interface AudioCategorySlot {
  cooldownRemainingMs: number; hasPending: boolean; kind: PhysicsAudioEventKind;
  worldX: number; impactEnergy: number; massRatio: number; materialId: SurfaceMaterialId;
}

const isHitstopHeldKind = (kind: PhysicsAudioEventKind): boolean => kind === 'skid' || kind === 'bounce';

export function createPhysicsAudioCommand(): CoalescedPhysicsAudioCommand {
  return {
    kind: 'impact', worldX: LOGICAL_ARENA_WIDTH * 0.5, pan: 0, impactEnergy: 0, massRatio: 1,
    materialId: 'damp_cobble', pitchScale: 1, gainScale: 0.32, weightScale: 1, emittedAtMs: 0,
  };
}

export class PhysicsAudioCoalescer {
  private readonly slots: readonly AudioCategorySlot[];
  private readonly outputScratch: readonly CoalescedPhysicsAudioCommand[];
  private elapsedMs = 0;

  constructor() {
    this.slots = PHYSICS_AUDIO_EVENT_KINDS.map((kind) => ({
      cooldownRemainingMs: 0, hasPending: false, kind,
      worldX: LOGICAL_ARENA_WIDTH * 0.5, impactEnergy: 0, massRatio: 1, materialId: 'damp_cobble',
    }));
    this.outputScratch = PHYSICS_AUDIO_EVENT_KINDS.map(() => createPhysicsAudioCommand());
  }

  getCategoryCooldownMs(kind: PhysicsAudioEventKind): number { return AUDIO_COOLDOWN_MS[kind]; }

  submit(event: PhysicsAudioEvent): void {
    const idx = PHYSICS_AUDIO_EVENT_KINDS.indexOf(event.kind);
    const slot = idx >= 0 ? this.slots[idx] : undefined;
    if (!slot) return;
    const energy = Math.max(0, sanitizeFinite(event.impactEnergy, 0));
    if (!slot.hasPending || energy > slot.impactEnergy) {
      slot.hasPending = true;
      slot.worldX = sanitizeFinite(event.worldX, LOGICAL_ARENA_WIDTH * 0.5);
      slot.impactEnergy = energy;
      slot.massRatio = Math.max(0.2, sanitizeFinite(event.massRatio, 1));
      slot.materialId = event.materialId;
    }
  }

  flush(dtMs: number, inHitstop = false, outList?: CoalescedPhysicsAudioCommand[]): readonly CoalescedPhysicsAudioCommand[] {
    const safeDt = clamp(sanitizeFinite(dtMs, 0), 0, MAX_DT_PER_CALL_MS);
    this.elapsedMs += safeDt;
    if (outList !== undefined) outList.length = 0;
    let emittedCount = 0;

    for (let i = 0; i < this.slots.length; i += 1) {
      const slot = this.slots[i];
      if (!slot) continue;
      if (slot.cooldownRemainingMs > 0) slot.cooldownRemainingMs = Math.max(0, slot.cooldownRemainingMs - safeDt);
      if (!slot.hasPending || slot.cooldownRemainingMs > 0) continue;
      if (inHitstop && isHitstopHeldKind(slot.kind)) continue;

      const cmd = this.outputScratch[emittedCount];
      if (!cmd) continue;
      const s = computeAudioPitchAndWeight(slot.impactEnergy, slot.massRatio);
      cmd.kind = slot.kind; cmd.worldX = slot.worldX; cmd.pan = computeStereoPan(slot.worldX);
      cmd.impactEnergy = slot.impactEnergy; cmd.massRatio = slot.massRatio; cmd.materialId = slot.materialId;
      cmd.pitchScale = s.pitchScale; cmd.gainScale = s.gainScale; cmd.weightScale = s.weightScale;
      cmd.emittedAtMs = this.elapsedMs;

      slot.hasPending = false;
      slot.cooldownRemainingMs = AUDIO_COOLDOWN_MS[slot.kind];
      if (outList !== undefined) outList.push(cmd);
      emittedCount += 1;
    }
    return outList !== undefined ? outList : this.outputScratch.slice(0, emittedCount);
  }

  hasPendingEvent(kind: PhysicsAudioEventKind): boolean {
    const idx = PHYSICS_AUDIO_EVENT_KINDS.indexOf(kind);
    return idx >= 0 ? (this.slots[idx]?.hasPending ?? false) : false;
  }

  reset(): void {
    this.elapsedMs = 0;
    for (let i = 0; i < this.slots.length; i += 1) {
      const slot = this.slots[i];
      if (!slot) continue;
      slot.cooldownRemainingMs = 0; slot.hasPending = false; slot.impactEnergy = 0;
    }
  }
}
