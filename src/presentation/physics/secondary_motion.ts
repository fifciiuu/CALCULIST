import { ARENA_FLOOR_Y } from '../../data/biomes.ts';
import type { FacingDirection } from '../render/skeleton_types.ts';
import { HEROIC_GRAVITY_PX_S2 } from './physics_types.ts';
import {
  HITSTOP_CREEP_SCALE,
  SECONDARY_MICRO_STEP_HZ,
  SECONDARY_MICRO_STEP_MS,
  SECONDARY_MICRO_STEP_SEC,
} from './secondary_springs.ts';

export * from './secondary_springs.ts';

export const MAX_SECONDARY_FIGHTERS = 2;
export const MAX_SECONDARY_NODES_PER_FIGHTER = 16;
export const TOTAL_SECONDARY_NODE_SLOTS = MAX_SECONDARY_FIGHTERS * MAX_SECONDARY_NODES_PER_FIGHTER;
export const MAX_CHAINS_PER_FIGHTER = 8;
export const TOTAL_SECONDARY_CHAIN_SLOTS = MAX_SECONDARY_FIGHTERS * MAX_CHAINS_PER_FIGHTER;

export const VERLET_CLOTH_FPS = SECONDARY_MICRO_STEP_HZ;
export const VERLET_CLOTH_STEP_MS = SECONDARY_MICRO_STEP_MS;
export const VERLET_CLOTH_STEP_SEC = SECONDARY_MICRO_STEP_SEC;
export const VERLET_CLOTH_MICROSTEPS_PER_TICK = 1;
export const CLOTH_CHAIN_NODE_COUNT = 4;

export const SECONDARY_Z_LAYERS = ['back_cape', 'front_scarf'] as const;
export type SecondaryZLayer = (typeof SECONDARY_Z_LAYERS)[number];
export const SECONDARY_WEAR_STATES = ['complete', 'disheveled', 'tattered'] as const;
export type SecondaryWearState = (typeof SECONDARY_WEAR_STATES)[number];
export const SECONDARY_CHAIN_KINDS = ['cloth', 'ribbon', 'pendulum'] as const;
export type SecondaryChainKind = (typeof SECONDARY_CHAIN_KINDS)[number];
export type FighterSlotIndex = 0 | 1;

export interface ClothChainConfig {
  readonly fighterIndex: FighterSlotIndex;
  readonly anchorX: number; readonly anchorY: number;
  readonly segmentLengthPx?: number | undefined;
  readonly facing?: FacingDirection | undefined;
  readonly zLayer?: SecondaryZLayer | undefined;
  readonly wearState?: SecondaryWearState | undefined;
  readonly windGain?: number | undefined;
  readonly damping?: number | undefined;
  readonly gravityScale?: number | undefined;
}

export interface RibbonChainConfig {
  readonly fighterIndex: FighterSlotIndex;
  readonly anchorX: number; readonly anchorY: number;
  readonly nodeCount?: 2 | 3 | undefined;
  readonly segmentLengthPx?: number | undefined;
  readonly facing?: FacingDirection | undefined;
  readonly zLayer?: SecondaryZLayer | undefined;
  readonly windGain?: number | undefined;
  readonly damping?: number | undefined;
  readonly gravityScale?: number | undefined;
}

export interface PendulumChainConfig {
  readonly fighterIndex: FighterSlotIndex;
  readonly anchorX: number; readonly anchorY: number;
  readonly linkCount: 1 | 2 | 3;
  readonly linkLengthPx?: number | undefined;
  readonly facing?: FacingDirection | undefined;
  readonly zLayer?: SecondaryZLayer | undefined;
  readonly windGain?: number | undefined;
  readonly damping?: number | undefined;
  readonly gravityScale?: number | undefined;
  readonly initialAngleRad?: number | undefined;
}

export interface SecondaryStepOptions {
  readonly dtMs: number;
  readonly windX?: number | undefined; readonly windY?: number | undefined;
  readonly inHitstop?: boolean | undefined;
  readonly ambientPhysics?: boolean | undefined;
}

export interface SecondaryChainMeta {
  active: boolean; fighterIndex: FighterSlotIndex; kind: SecondaryChainKind; zLayer: SecondaryZLayer;
  nodeCount: number; wearState: SecondaryWearState; anchorX: number; anchorY: number; isTatteredSplitActive: boolean;
}

export interface SecondaryPoolStats {
  usedNodesFighter0: number; usedNodesFighter1: number; totalUsedNodes: number;
  maxNodesPerFighter: number; clothStepCount: number; microStepCount: number;
}

const KIND_CLOTH = 0; const KIND_RIBBON = 1; const KIND_PENDULUM = 2;
const Z_BACK_CAPE = 0; const Z_FRONT_SCARF = 1;
const WEAR_COMPLETE = 0; const WEAR_DISHEVELED = 1; const WEAR_TATTERED = 2;
const STEP_EPSILON_MS = 1e-6;
const MAX_DT_PER_CALL_MS = 1000;
const FLOOR_DRAPE_FRICTION = 0.42;
const MAX_NODE_SPEED_PX_S = 1100;
const MAX_PENDULUM_OMEGA_RAD_S = 22;
const MAX_PENDULUM_ANGLE_RAD = Math.PI * 0.9;
const MAX_ANCHOR_ACCEL_PX_S2 = 5500;

const clamp = (v: number, min: number, max: number): number => (v < min ? min : v > max ? max : v);
const sanitizeFinite = (v: number, fallback: number): number => (Number.isFinite(v) ? v : fallback);
const sanitizePositive = (v: number, fallback: number): number => (Number.isFinite(v) && v > 0 ? v : fallback);
const encodeZLayer = (z: SecondaryZLayer): number => (z === 'front_scarf' ? Z_FRONT_SCARF : Z_BACK_CAPE);
const decodeZLayer = (code: number): SecondaryZLayer => (code === Z_FRONT_SCARF ? 'front_scarf' : 'back_cape');
const encodeWear = (w: SecondaryWearState): number => (w === 'tattered' ? WEAR_TATTERED : w === 'disheveled' ? WEAR_DISHEVELED : WEAR_COMPLETE);
const decodeWear = (code: number): SecondaryWearState => (code === WEAR_TATTERED ? 'tattered' : code === WEAR_DISHEVELED ? 'disheveled' : 'complete');
const decodeKind = (code: number): SecondaryChainKind => (code === KIND_PENDULUM ? 'pendulum' : code === KIND_RIBBON ? 'ribbon' : 'cloth');

export class SecondaryMotionPool {
  readonly floorY: number;

  private readonly nodeX = new Float32Array(TOTAL_SECONDARY_NODE_SLOTS);
  private readonly nodeY = new Float32Array(TOTAL_SECONDARY_NODE_SLOTS);
  private readonly nodePrevX = new Float32Array(TOTAL_SECONDARY_NODE_SLOTS);
  private readonly nodePrevY = new Float32Array(TOTAL_SECONDARY_NODE_SLOTS);
  private readonly nodeImpX = new Float32Array(TOTAL_SECONDARY_NODE_SLOTS);
  private readonly nodeImpY = new Float32Array(TOTAL_SECONDARY_NODE_SLOTS);
  private readonly nodeRestLen = new Float32Array(TOTAL_SECONDARY_NODE_SLOTS);
  private readonly nodeAngle = new Float32Array(TOTAL_SECONDARY_NODE_SLOTS);
  private readonly nodeOmega = new Float32Array(TOTAL_SECONDARY_NODE_SLOTS);
  private readonly nodeHemSplitX = new Float32Array(TOTAL_SECONDARY_NODE_SLOTS);
  private readonly nodeHemSplitY = new Float32Array(TOTAL_SECONDARY_NODE_SLOTS);
  private readonly nodeActive = new Uint8Array(TOTAL_SECONDARY_NODE_SLOTS);

  private readonly chainActive = new Uint8Array(TOTAL_SECONDARY_CHAIN_SLOTS);
  private readonly chainFighter = new Uint8Array(TOTAL_SECONDARY_CHAIN_SLOTS);
  private readonly chainKind = new Uint8Array(TOTAL_SECONDARY_CHAIN_SLOTS);
  private readonly chainZLayer = new Uint8Array(TOTAL_SECONDARY_CHAIN_SLOTS);
  private readonly chainStartSlot = new Uint8Array(TOTAL_SECONDARY_CHAIN_SLOTS);
  private readonly chainNodeCount = new Uint8Array(TOTAL_SECONDARY_CHAIN_SLOTS);
  private readonly chainWear = new Uint8Array(TOTAL_SECONDARY_CHAIN_SLOTS);
  private readonly chainFacing = new Int8Array(TOTAL_SECONDARY_CHAIN_SLOTS);
  private readonly chainAnchorX = new Float32Array(TOTAL_SECONDARY_CHAIN_SLOTS);
  private readonly chainAnchorY = new Float32Array(TOTAL_SECONDARY_CHAIN_SLOTS);
  private readonly chainPrevAnchorX = new Float32Array(TOTAL_SECONDARY_CHAIN_SLOTS);
  private readonly chainAnchorVx = new Float32Array(TOTAL_SECONDARY_CHAIN_SLOTS);
  private readonly chainInitAnchorX = new Float32Array(TOTAL_SECONDARY_CHAIN_SLOTS);
  private readonly chainInitAnchorY = new Float32Array(TOTAL_SECONDARY_CHAIN_SLOTS);
  private readonly chainInitAngle = new Float32Array(TOTAL_SECONDARY_CHAIN_SLOTS);
  private readonly chainWindGain = new Float32Array(TOTAL_SECONDARY_CHAIN_SLOTS);
  private readonly chainDamping = new Float32Array(TOTAL_SECONDARY_CHAIN_SLOTS);
  private readonly chainGravityScale = new Float32Array(TOTAL_SECONDARY_CHAIN_SLOTS);

  private readonly fighterNodesUsed = new Uint8Array(MAX_SECONDARY_FIGHTERS);
  private readonly fighterChainsUsed = new Uint8Array(MAX_SECONDARY_FIGHTERS);

  private microAccumulatorMs = 0;
  private microStepCount = 0;
  private clothStepCount = 0;

  constructor(floorY = ARENA_FLOOR_Y) {
    this.floorY = sanitizeFinite(floorY, ARENA_FLOOR_Y);
  }

  private allocateChain(
    fighterIndex: number, kind: number, requestedNodes: number, zLayer: SecondaryZLayer,
    wear: SecondaryWearState, facing: FacingDirection, anchorX: number, anchorY: number,
    initAngle: number, windGain: number, damping: number, gravityScale: number, segLen: number,
  ): number {
    if (fighterIndex !== 0 && fighterIndex !== 1) return -1;
    if (requestedNodes <= 0 || requestedNodes > MAX_SECONDARY_NODES_PER_FIGHTER) return -1;
    const usedNodes = this.fighterNodesUsed[fighterIndex] ?? MAX_SECONDARY_NODES_PER_FIGHTER;
    const usedChains = this.fighterChainsUsed[fighterIndex] ?? MAX_CHAINS_PER_FIGHTER;
    if (usedNodes + requestedNodes > MAX_SECONDARY_NODES_PER_FIGHTER || usedChains >= MAX_CHAINS_PER_FIGHTER) return -1;

    const h = fighterIndex * MAX_CHAINS_PER_FIGHTER + usedChains;
    const start = fighterIndex * MAX_SECONDARY_NODES_PER_FIGHTER + usedNodes;
    this.fighterNodesUsed[fighterIndex] = usedNodes + requestedNodes;
    this.fighterChainsUsed[fighterIndex] = usedChains + 1;

    this.chainActive[h] = 1; this.chainFighter[h] = fighterIndex; this.chainKind[h] = kind;
    this.chainZLayer[h] = encodeZLayer(zLayer); this.chainStartSlot[h] = start; this.chainNodeCount[h] = requestedNodes;
    this.chainWear[h] = encodeWear(wear); this.chainFacing[h] = facing < 0 ? -1 : 1;
    this.chainInitAnchorX[h] = sanitizeFinite(anchorX, 0);
    this.chainInitAnchorY[h] = Math.min(this.floorY, sanitizeFinite(anchorY, this.floorY - 24));
    this.chainInitAngle[h] = clamp(sanitizeFinite(initAngle, 0), -MAX_PENDULUM_ANGLE_RAD, MAX_PENDULUM_ANGLE_RAD);
    this.chainWindGain[h] = windGain; this.chainDamping[h] = damping; this.chainGravityScale[h] = gravityScale;

    for (let i = 0; i < requestedNodes; i += 1) {
      this.nodeRestLen[start + i] = kind === KIND_PENDULUM ? segLen : i === 0 ? 0 : segLen;
    }
    this.initChainNodesRest(h);
    return h;
  }

  private initChainNodesRest(h: number): void {
    const start = this.chainStartSlot[h] ?? 0;
    const count = this.chainNodeCount[h] ?? 0;
    const kind = this.chainKind[h] ?? KIND_CLOTH;
    const facing = (this.chainFacing[h] ?? 1) < 0 ? -1 : 1;
    const ax = this.chainInitAnchorX[h] ?? 0;
    const ay = Math.min(this.floorY, this.chainInitAnchorY[h] ?? this.floorY);
    const initAngle = this.chainInitAngle[h] ?? 0;

    this.chainAnchorX[h] = ax; this.chainAnchorY[h] = ay;
    this.chainPrevAnchorX[h] = ax; this.chainAnchorVx[h] = 0;

    let px = ax; let py = ay;
    for (let i = 0; i < count; i += 1) {
      const slot = start + i;
      const len = this.nodeRestLen[slot] ?? 6;
      let nx = px; let ny = py; let angle = 0;

      if (kind === KIND_PENDULUM) {
        angle = clamp(initAngle, -MAX_PENDULUM_ANGLE_RAD, MAX_PENDULUM_ANGLE_RAD);
        nx = px + Math.sin(angle) * len;
        ny = py + Math.cos(angle) * len;
        if (ny > this.floorY) {
          const cosA = clamp((this.floorY - py) / Math.max(1e-4, len), -1, 1);
          angle = (angle !== 0 ? (angle > 0 ? 1 : -1) : -facing) * Math.acos(cosA);
          nx = px + Math.sin(angle) * len;
          ny = this.floorY;
        }
      } else if (i > 0) {
        const roomY = Math.max(0, this.floorY - py);
        if (roomY >= len) { nx = px - facing * 0.5; ny = py + len; }
        else { nx = px - facing * Math.max(0.5, Math.sqrt(Math.max(0, len * len - roomY * roomY))); ny = this.floorY; }
      }

      const clampedY = Math.min(this.floorY, ny);
      this.nodeX[slot] = nx; this.nodeY[slot] = clampedY;
      this.nodePrevX[slot] = nx; this.nodePrevY[slot] = clampedY;
      this.nodeImpX[slot] = 0; this.nodeImpY[slot] = 0;
      this.nodeAngle[slot] = angle; this.nodeOmega[slot] = 0;
      this.nodeHemSplitX[slot] = 0; this.nodeHemSplitY[slot] = 0;
      this.nodeActive[slot] = 1;
      px = nx; py = clampedY;
    }
  }

  registerClothChain(cfg: ClothChainConfig): number {
    return this.allocateChain(
      cfg.fighterIndex, KIND_CLOTH, CLOTH_CHAIN_NODE_COUNT, cfg.zLayer ?? 'back_cape',
      cfg.wearState ?? 'complete', cfg.facing ?? 1, cfg.anchorX, cfg.anchorY, 0,
      clamp(sanitizePositive(cfg.windGain ?? 1.0, 1.0), 0.1, 4.0),
      clamp(sanitizePositive(cfg.damping ?? 0.88, 0.88), 0.5, 0.99),
      clamp(sanitizePositive(cfg.gravityScale ?? 0.65, 0.65), 0.1, 2.5),
      clamp(sanitizePositive(cfg.segmentLengthPx ?? 6.5, 6.5), 2, 24),
    );
  }

  registerRibbonChain(cfg: RibbonChainConfig): number {
    return this.allocateChain(
      cfg.fighterIndex, KIND_RIBBON, cfg.nodeCount === 2 ? 2 : 3, cfg.zLayer ?? 'front_scarf',
      'complete', cfg.facing ?? 1, cfg.anchorX, cfg.anchorY, 0,
      clamp(sanitizePositive(cfg.windGain ?? 1.35, 1.35), 0.1, 4.0),
      clamp(sanitizePositive(cfg.damping ?? 0.97, 0.97), 0.5, 0.995),
      clamp(sanitizePositive(cfg.gravityScale ?? 0.45, 0.45), 0.05, 2.0),
      clamp(sanitizePositive(cfg.segmentLengthPx ?? 4.5, 4.5), 1.5, 18),
    );
  }

  registerPendulumChain(cfg: PendulumChainConfig): number {
    return this.allocateChain(
      cfg.fighterIndex, KIND_PENDULUM, clamp(Math.floor(sanitizeFinite(cfg.linkCount, 1)), 1, 3),
      cfg.zLayer ?? 'front_scarf', 'complete', cfg.facing ?? 1, cfg.anchorX, cfg.anchorY,
      cfg.initialAngleRad ?? 0,
      clamp(sanitizePositive(cfg.windGain ?? 0.35, 0.35), 0, 3.0),
      clamp(sanitizePositive(cfg.damping ?? 3.8, 3.8), 0.4, 24),
      clamp(sanitizePositive(cfg.gravityScale ?? 1.0, 1.0), 0.2, 3.0),
      clamp(sanitizePositive(cfg.linkLengthPx ?? 6.0, 6.0), 2, 24),
    );
  }

  setChainAnchor(h: number, anchorX: number, anchorY: number, facing?: FacingDirection): void {
    if (h < 0 || h >= TOTAL_SECONDARY_CHAIN_SLOTS || this.chainActive[h] !== 1) return;
    const ax = sanitizeFinite(anchorX, this.chainAnchorX[h] ?? 0);
    const ay = Math.min(this.floorY, sanitizeFinite(anchorY, this.chainAnchorY[h] ?? this.floorY));
    const prevAx = this.chainAnchorX[h] ?? ax;
    const prevAy = this.chainAnchorY[h] ?? ay;
    this.chainAnchorX[h] = ax;
    this.chainAnchorY[h] = ay;
    if (facing !== undefined) this.chainFacing[h] = facing < 0 ? -1 : 1;
    if (this.chainKind[h] !== KIND_PENDULUM && (Math.abs(ax - prevAx) > 1e-6 || Math.abs(ay - prevAy) > 1e-6)) {
      this.pinChainToLiveAnchor(h);
    }
  }

  snapChainToRest(h: number, anchorX: number, anchorY: number, facing: FacingDirection): void {
    if (h < 0 || h >= TOTAL_SECONDARY_CHAIN_SLOTS || this.chainActive[h] !== 1) return;
    this.chainInitAnchorX[h] = sanitizeFinite(anchorX, this.chainAnchorX[h] ?? 0);
    this.chainInitAnchorY[h] = Math.min(this.floorY, sanitizeFinite(anchorY, this.chainAnchorY[h] ?? this.floorY));
    this.chainFacing[h] = facing < 0 ? -1 : 1;
    this.initChainNodesRest(h);
  }

  private pinChainToLiveAnchor(h: number): void {
    const start = this.chainStartSlot[h] ?? 0;
    const count = this.chainNodeCount[h] ?? 0;
    if (count < 2) return;
    const ax = this.chainAnchorX[h] ?? 0;
    const ay = Math.min(this.floorY, this.chainAnchorY[h] ?? this.floorY);
    const facing = (this.chainFacing[h] ?? 1) < 0 ? -1 : 1;
    const maxStep = MAX_NODE_SPEED_PX_S * SECONDARY_MICRO_STEP_SEC;

    this.nodeX[start] = ax; this.nodeY[start] = ay;
    this.nodePrevX[start] = ax; this.nodePrevY[start] = ay;

    for (let i = 1; i < count; i += 1) {
      const aSlot = start + i - 1; const bSlot = start + i;
      const restLen = this.nodeRestLen[bSlot] ?? 5;
      const x1 = this.nodeX[aSlot] ?? ax; const y1 = this.nodeY[aSlot] ?? ay;
      let x2 = this.nodeX[bSlot] ?? x1; let y2 = this.nodeY[bSlot] ?? y1;
      const dx = x2 - x1; const dy = y2 - y1;
      const dist = Math.hypot(dx, dy);
      if (dist > restLen) {
        const inv = 1 / dist;
        let nx = x1 + dx * inv * restLen;
        let ny = Math.min(this.floorY, y1 + dy * inv * restLen);
        if (ny < y1 && Math.abs(nx - x1) < restLen * 0.45) {
          ny = Math.min(this.floorY, y1 + restLen * 0.35);
          nx = x1 - facing * Math.sqrt(Math.max(0, restLen * restLen - (ny - y1) * (ny - y1)));
        }
        const corrX = nx - x2; const corrY = ny - y2;
        x2 = nx; y2 = ny;
        this.nodePrevX[bSlot] = (this.nodePrevX[bSlot] ?? x2) + corrX * 0.9;
        this.nodePrevY[bSlot] = Math.min(this.floorY, (this.nodePrevY[bSlot] ?? y2) + corrY * 0.9);
      } else if (dist < 1e-5) {
        x2 = x1 - facing * 0.5; y2 = Math.min(this.floorY, y1 + restLen * 0.5);
      }
      if (y2 > this.floorY) y2 = this.floorY;
      const vx = x2 - (this.nodePrevX[bSlot] ?? x2);
      const vy = y2 - (this.nodePrevY[bSlot] ?? y2);
      const vMag = Math.hypot(vx, vy);
      if (vMag > maxStep && vMag > 1e-6) {
        const s = maxStep / vMag;
        this.nodePrevX[bSlot] = x2 - vx * s;
        this.nodePrevY[bSlot] = Math.min(this.floorY, y2 - vy * s);
      }
      this.nodeX[bSlot] = x2; this.nodeY[bSlot] = y2;
    }
  }

  setChainWearState(h: number, wearState: SecondaryWearState): void {
    if (h < 0 || h >= TOTAL_SECONDARY_CHAIN_SLOTS || this.chainActive[h] !== 1) return;
    this.chainWear[h] = encodeWear(wearState);
    if (wearState !== 'tattered') {
      const start = this.chainStartSlot[h] ?? 0;
      const count = this.chainNodeCount[h] ?? 0;
      for (let i = 0; i < count; i += 1) { this.nodeHemSplitX[start + i] = 0; this.nodeHemSplitY[start + i] = 0; }
    }
  }

  injectShockwaveImpulse(originX: number, originY: number, impulseStrength: number, radiusPx: number): void {
    const ox = sanitizeFinite(originX, 0);
    const oy = sanitizeFinite(originY, this.floorY);
    const strength = clamp(sanitizeFinite(impulseStrength, 0), -1200, 1200);
    const radius = sanitizePositive(radiusPx, 0);
    if (strength === 0 || radius <= 0) return;

    for (let c = 0; c < TOTAL_SECONDARY_CHAIN_SLOTS; c += 1) {
      if (this.chainActive[c] !== 1) continue;
      const start = this.chainStartSlot[c] ?? 0;
      const count = this.chainNodeCount[c] ?? 0;
      const facing = (this.chainFacing[c] ?? 1) < 0 ? -1 : 1;
      const firstDynamic = this.chainKind[c] === KIND_PENDULUM ? 0 : 1;
      for (let i = firstDynamic; i < count; i += 1) {
        const slot = start + i;
        const dx = (this.nodeX[slot] ?? 0) - ox;
        const dy = (this.nodeY[slot] ?? 0) - oy;
        const dist = Math.hypot(dx, dy);
        if (dist >= radius) continue;
        const falloff = 1 - dist / radius;
        const gain = strength * falloff * falloff;
        const inv = dist > 1e-4 ? 1 / dist : 1 / Math.hypot(-facing, -0.35);
        const ux = dist > 1e-4 ? dx * inv : -facing * inv;
        const uy = dist > 1e-4 ? dy * inv : -0.35 * inv;
        this.nodeImpX[slot] = (this.nodeImpX[slot] ?? 0) + ux * gain;
        this.nodeImpY[slot] = (this.nodeImpY[slot] ?? 0) + uy * gain;
      }
    }
  }

  clearFighter(fighterIndex?: FighterSlotIndex): void {
    const startF = fighterIndex === undefined ? 0 : fighterIndex;
    const endF = fighterIndex === undefined ? MAX_SECONDARY_FIGHTERS - 1 : fighterIndex;
    for (let f = startF; f <= endF; f += 1) {
      this.fighterNodesUsed[f] = 0; this.fighterChainsUsed[f] = 0;
      for (let c = 0; c < MAX_CHAINS_PER_FIGHTER; c += 1) this.chainActive[f * MAX_CHAINS_PER_FIGHTER + c] = 0;
      const nStart = f * MAX_SECONDARY_NODES_PER_FIGHTER;
      for (let n = 0; n < MAX_SECONDARY_NODES_PER_FIGHTER; n += 1) {
        this.nodeActive[nStart + n] = 0; this.nodeImpX[nStart + n] = 0; this.nodeImpY[nStart + n] = 0;
        this.nodeHemSplitX[nStart + n] = 0; this.nodeHemSplitY[nStart + n] = 0;
      }
    }
    if (fighterIndex === undefined) this.resetCounters();
  }

  reset(fighterIndex?: FighterSlotIndex): void {
    const startF = fighterIndex === undefined ? 0 : fighterIndex;
    const endF = fighterIndex === undefined ? MAX_SECONDARY_FIGHTERS - 1 : fighterIndex;
    for (let c = 0; c < TOTAL_SECONDARY_CHAIN_SLOTS; c += 1) {
      if (this.chainActive[c] !== 1) continue;
      const f = this.chainFighter[c] ?? 0;
      if (f >= startF && f <= endF) this.initChainNodesRest(c);
    }
    if (fighterIndex === undefined) this.resetCounters();
  }

  private resetCounters(): void {
    this.microAccumulatorMs = 0;
    this.microStepCount = 0;
    this.clothStepCount = 0;
  }

  step(options: SecondaryStepOptions): void {
    if (options.ambientPhysics === false) {
      this.nodeImpX.fill(0); this.nodeImpY.fill(0);
      return;
    }
    const rawDt = clamp(sanitizeFinite(options.dtMs, 0), 0, MAX_DT_PER_CALL_MS);
    if (rawDt <= 0) return;

    const windX = clamp(sanitizeFinite(options.windX ?? 0, 0), -600, 600);
    const windY = clamp(sanitizeFinite(options.windY ?? 0, 0), -600, 600);
    this.microAccumulatorMs += rawDt * (options.inHitstop === true ? HITSTOP_CREEP_SCALE : 1);

    // Smooth native-Hz 1/120s Verlet cloth, ribbon & pendulum stepping for 30-144 Hz parity
    while (this.microAccumulatorMs + STEP_EPSILON_MS >= SECONDARY_MICRO_STEP_MS) {
      this.microAccumulatorMs -= SECONDARY_MICRO_STEP_MS;
      if (this.microAccumulatorMs < 0) this.microAccumulatorMs = 0;
      this.microStepCount += 1;
      this.clothStepCount += 1;

      for (let c = 0; c < TOTAL_SECONDARY_CHAIN_SLOTS; c += 1) {
        if (this.chainActive[c] !== 1) continue;
        const kind = this.chainKind[c];
        if (kind === KIND_CLOTH) this.stepVerletChain(c, SECONDARY_MICRO_STEP_SEC, windX, windY, 5, true);
        else if (kind === KIND_RIBBON) this.stepVerletChain(c, SECONDARY_MICRO_STEP_SEC, windX, windY, 3, false);
        else if (kind === KIND_PENDULUM) this.stepPendulumChain(c, SECONDARY_MICRO_STEP_SEC, windX, windY);
      }
    }
  }

  private stepVerletChain(h: number, dt: number, windX: number, windY: number, iters: number, isCloth: boolean): void {
    const start = this.chainStartSlot[h] ?? 0;
    const count = this.chainNodeCount[h] ?? 0;
    if (count < 2) return;

    const ax = this.chainAnchorX[h] ?? 0;
    const ay = Math.min(this.floorY, this.chainAnchorY[h] ?? this.floorY);
    const facing = (this.chainFacing[h] ?? 1) < 0 ? -1 : 1;
    const windGain = this.chainWindGain[h] ?? 1;
    const baseDamp = this.chainDamping[h] ?? 0.9;
    const gravScale = this.chainGravityScale[h] ?? 0.65;
    const wear = this.chainWear[h] ?? WEAR_COMPLETE;

    const massInv = isCloth && wear === WEAR_TATTERED ? 1.48 : isCloth && wear === WEAR_DISHEVELED ? 1.15 : 1.0;
    const windMult = isCloth && wear === WEAR_TATTERED ? 1.72 : isCloth && wear === WEAR_DISHEVELED ? 1.2 : 1.0;
    const clothStepDamp = Math.pow(clamp(baseDamp, 0.5, 0.995), 0.1);
    const drag = isCloth ? (wear === WEAR_TATTERED ? clamp(clothStepDamp * 0.996, 0.9, 0.998) : clothStepDamp) : baseDamp;

    this.nodePrevX[start] = ax; this.nodePrevY[start] = ay;
    this.nodeX[start] = ax; this.nodeY[start] = ay;
    this.nodeImpX[start] = 0; this.nodeImpY[start] = 0;
    this.nodeHemSplitX[start] = 0; this.nodeHemSplitY[start] = 0;

    const dtSq = dt * dt;
    const maxStepDist = MAX_NODE_SPEED_PX_S * dt;
    const flutterBase = this.microStepCount * 0.115 + h * 1.7;

    for (let i = 1; i < count; i += 1) {
      const slot = start + i;
      const x = this.nodeX[slot] ?? ax; const y = this.nodeY[slot] ?? ay;
      let vx = (x - (this.nodePrevX[slot] ?? x)) * drag + (this.nodeImpX[slot] ?? 0) * massInv * dt;
      let vy = (y - (this.nodePrevY[slot] ?? y)) * drag + (this.nodeImpY[slot] ?? 0) * massInv * dt;
      this.nodeImpX[slot] = 0; this.nodeImpY[slot] = 0;

      const stepMag = Math.hypot(vx, vy);
      if (stepMag > maxStepDist && stepMag > 1e-6) { const s = maxStepDist / stepMag; vx *= s; vy *= s; }

      const fAmp = isCloth && wear === WEAR_TATTERED ? 220 * (i / (count - 1)) : isCloth && wear === WEAR_DISHEVELED ? 35 : 0;
      const fx = fAmp > 0 ? Math.sin(flutterBase + i * 1.9) * fAmp : 0;
      const fy = fAmp > 0 ? Math.cos(flutterBase * 1.3 + i * 2.1) * (fAmp * 0.35) : 0;
      const nx = x + vx + (windX * windGain * windMult + fx) * massInv * dtSq;
      let ny = y + vy + (HEROIC_GRAVITY_PX_S2 * gravScale + windY * windGain * windMult + fy) * massInv * dtSq;
      let nextPrevX = x; let nextPrevY = y;

      if (ny > this.floorY) {
        ny = this.floorY;
        nextPrevX = nx - (nx - x) * FLOOR_DRAPE_FRICTION;
        nextPrevY = this.floorY;
      }
      this.nodePrevX[slot] = nextPrevX; this.nodePrevY[slot] = nextPrevY;
      this.nodeX[slot] = nx; this.nodeY[slot] = ny;
    }

    for (let iter = 0; iter < iters; iter += 1) {
      this.nodeX[start] = ax; this.nodeY[start] = ay;
      for (let i = 1; i < count; i += 1) {
        const aSlot = start + i - 1; const bSlot = start + i;
        const restLen = this.nodeRestLen[bSlot] ?? 5;
        let x1 = this.nodeX[aSlot] ?? ax; let y1 = this.nodeY[aSlot] ?? ay;
        let x2 = this.nodeX[bSlot] ?? ax; let y2 = this.nodeY[bSlot] ?? ay;
        let dx = x2 - x1; let dy = y2 - y1;
        let dist = Math.hypot(dx, dy);
        if (dist < 1e-5) { dx = -facing * 0.01; dy = y1 >= this.floorY - 0.5 ? 0 : 0.01; dist = Math.hypot(dx, dy); }
        const diff = (dist - restLen) / dist;
        if (i === 1) { x2 -= dx * diff; y2 -= dy * diff; }
        else { x1 += dx * diff * 0.45; y1 += dy * diff * 0.45; x2 -= dx * diff * 0.55; y2 -= dy * diff * 0.55; }

        if (y1 > this.floorY) y1 = this.floorY;
        if (y2 >= this.floorY - 1e-3) {
          y2 = this.floorY;
          const curDx = x2 - x1; const curDy = y2 - y1;
          if ((Math.hypot(curDx, curDy) < restLen * 0.92 || curDx * facing > 0.25) && Math.abs(curDy) < restLen * 0.55) {
            const horiz = Math.sqrt(Math.max(0, restLen * restLen - curDy * curDy));
            x2 = x1 - facing * horiz;
          }
        }
        this.nodeX[aSlot] = x1; this.nodeY[aSlot] = y1; this.nodeX[bSlot] = x2; this.nodeY[bSlot] = y2;
      }
    }

    // Final unidirectional root-to-tip clamp ensuring 0.00px root weld and bounded stretch
    this.nodeX[start] = ax; this.nodeY[start] = ay;
    for (let i = 1; i < count; i += 1) {
      const aSlot = start + i - 1; const bSlot = start + i;
      const restLen = this.nodeRestLen[bSlot] ?? 5;
      const x1 = this.nodeX[aSlot] ?? ax; const y1 = this.nodeY[aSlot] ?? ay;
      let x2 = this.nodeX[bSlot] ?? x1; let y2 = this.nodeY[bSlot] ?? y1;
      const dx = x2 - x1; const dy = y2 - y1;
      const dist = Math.hypot(dx, dy);
      if (dist > restLen * 1.02 && dist > 1e-5) {
        const s = (restLen * 1.02) / dist;
        x2 = x1 + dx * s;
        y2 = Math.min(this.floorY, y1 + dy * s);
        this.nodeX[bSlot] = x2; this.nodeY[bSlot] = y2;
      }
    }

    if (isCloth) {
      for (let i = 1; i < count; i += 1) {
        const slot = start + i;
        if (wear === WEAR_TATTERED && i >= 2) {
          const w = i === count - 1 ? 1.0 : 0.55;
          this.nodeHemSplitX[slot] = (Math.sin(flutterBase * 1.45 + i * 2.3) * 2.4 + clamp(windX * 0.012, -2.5, 2.5)) * w;
          this.nodeHemSplitY[slot] = Math.min(Math.cos(flutterBase * 1.7 + i * 1.6) * 1.6 * w, this.floorY - (this.nodeY[slot] ?? this.floorY));
        } else {
          this.nodeHemSplitX[slot] = 0; this.nodeHemSplitY[slot] = 0;
        }
      }
    }
  }

  private stepPendulumChain(h: number, dt: number, windX: number, windY: number): void {
    const start = this.chainStartSlot[h] ?? 0;
    const count = this.chainNodeCount[h] ?? 0;
    if (count < 1) return;

    const ax = this.chainAnchorX[h] ?? 0;
    const ay = Math.min(this.floorY, this.chainAnchorY[h] ?? this.floorY);
    const currVx = clamp((ax - (this.chainPrevAnchorX[h] ?? ax)) / dt, -1400, 1400);
    const anchorAccelX = clamp((currVx - (this.chainAnchorVx[h] ?? 0)) / dt, -MAX_ANCHOR_ACCEL_PX_S2, MAX_ANCHOR_ACCEL_PX_S2);
    this.chainPrevAnchorX[h] = ax; this.chainAnchorVx[h] = currVx;

    const facing = (this.chainFacing[h] ?? 1) < 0 ? -1 : 1;
    const windGain = this.chainWindGain[h] ?? 0.35;
    const grav = HEROIC_GRAVITY_PX_S2 * (this.chainGravityScale[h] ?? 1.0);
    const dampFactor = Math.exp(-(this.chainDamping[h] ?? 3.8) * dt);

    let pivotX = ax; let pivotY = ay; let parentAlpha = 0;
    for (let i = 0; i < count; i += 1) {
      const slot = start + i;
      const len = Math.max(2, this.nodeRestLen[slot] ?? 6);
      let theta = this.nodeAngle[slot] ?? 0;
      let omega = this.nodeOmega[slot] ?? 0;
      const sinT = Math.sin(theta); const cosT = Math.cos(theta);
      const deltaOmega = ((this.nodeImpX[slot] ?? 0) * cosT - (this.nodeImpY[slot] ?? 0) * sinT) / Math.max(4, len);
      this.nodeImpX[slot] = 0; this.nodeImpY[slot] = 0;

      const alpha =
        -(grav / len) * sinT - (anchorAccelX / len) * cosT +
        ((windX * windGain * cosT - windY * windGain * sinT) / Math.max(4, len)) +
        (i > 0 ? -parentAlpha * 0.28 : 0);

      omega = clamp((omega + alpha * dt + deltaOmega) * dampFactor, -MAX_PENDULUM_OMEGA_RAD_S, MAX_PENDULUM_OMEGA_RAD_S);
      theta = clamp(theta + omega * dt, -MAX_PENDULUM_ANGLE_RAD, MAX_PENDULUM_ANGLE_RAD);

      let tipX = pivotX + Math.sin(theta) * len;
      let tipY = pivotY + Math.cos(theta) * len;
      if (tipY > this.floorY) {
        const cosClamped = clamp((this.floorY - pivotY) / len, -1, 1);
        theta = clamp((Math.abs(theta) > 1e-4 ? (theta > 0 ? 1 : -1) : -facing) * Math.acos(cosClamped), -MAX_PENDULUM_ANGLE_RAD, MAX_PENDULUM_ANGLE_RAD);
        omega *= 0.35;
        tipX = pivotX + Math.sin(theta) * len; tipY = this.floorY;
      }

      this.nodePrevX[slot] = this.nodeX[slot] ?? tipX; this.nodePrevY[slot] = this.nodeY[slot] ?? tipY;
      this.nodeX[slot] = tipX; this.nodeY[slot] = tipY;
      this.nodeAngle[slot] = theta; this.nodeOmega[slot] = omega;
      parentAlpha = alpha; pivotX = tipX; pivotY = tipY;
    }
  }

  private readNodePairBuffer(h: number, srcX: Float32Array, srcY: Float32Array, outXY: Float32Array, outOffset: number): number {
    if (h < 0 || h >= TOTAL_SECONDARY_CHAIN_SLOTS || this.chainActive[h] !== 1) return 0;
    const start = this.chainStartSlot[h] ?? 0;
    const n = Math.min(this.chainNodeCount[h] ?? 0, Math.max(0, Math.floor((outXY.length - outOffset) * 0.5)));
    for (let i = 0; i < n; i += 1) {
      outXY[outOffset + i * 2] = srcX[start + i] ?? 0;
      outXY[outOffset + i * 2 + 1] = srcY[start + i] ?? 0;
    }
    return n;
  }

  readChainNodes(h: number, outXY: Float32Array, outOffset = 0): number {
    return this.readNodePairBuffer(h, this.nodeX, this.nodeY, outXY, outOffset);
  }

  readClothHemSplitOffsets(h: number, outXY: Float32Array, outOffset = 0): number {
    return this.readNodePairBuffer(h, this.nodeHemSplitX, this.nodeHemSplitY, outXY, outOffset);
  }

  getChainMeta(h: number, out?: SecondaryChainMeta): SecondaryChainMeta | null {
    if (h < 0 || h >= TOTAL_SECONDARY_CHAIN_SLOTS || this.chainActive[h] !== 1) return null;
    const kind = decodeKind(this.chainKind[h] ?? 0);
    const wearState = decodeWear(this.chainWear[h] ?? 0);
    const meta: SecondaryChainMeta = out ?? {
      active: false, fighterIndex: 0, kind: 'cloth', zLayer: 'back_cape',
      nodeCount: 0, wearState: 'complete', anchorX: 0, anchorY: 0, isTatteredSplitActive: false,
    };
    meta.active = true; meta.fighterIndex = (this.chainFighter[h] ?? 0) === 1 ? 1 : 0;
    meta.kind = kind; meta.zLayer = decodeZLayer(this.chainZLayer[h] ?? 0);
    meta.nodeCount = this.chainNodeCount[h] ?? 0; meta.wearState = wearState;
    meta.anchorX = this.chainAnchorX[h] ?? 0; meta.anchorY = this.chainAnchorY[h] ?? 0;
    meta.isTatteredSplitActive = kind === 'cloth' && wearState === 'tattered';
    return meta;
  }

  getUsedNodeCount(fighterIndex: FighterSlotIndex): number {
    return this.fighterNodesUsed[fighterIndex] ?? 0;
  }

  getRemainingNodeCapacity(fighterIndex: FighterSlotIndex): number {
    return MAX_SECONDARY_NODES_PER_FIGHTER - (this.fighterNodesUsed[fighterIndex] ?? 0);
  }

  getPoolStats(out?: SecondaryPoolStats): SecondaryPoolStats {
    const f0 = this.fighterNodesUsed[0] ?? 0;
    const f1 = this.fighterNodesUsed[1] ?? 0;
    const stats: SecondaryPoolStats = out ?? {
      usedNodesFighter0: 0, usedNodesFighter1: 0, totalUsedNodes: 0,
      maxNodesPerFighter: MAX_SECONDARY_NODES_PER_FIGHTER, clothStepCount: 0, microStepCount: 0,
    };
    stats.usedNodesFighter0 = f0; stats.usedNodesFighter1 = f1; stats.totalUsedNodes = f0 + f1;
    stats.maxNodesPerFighter = MAX_SECONDARY_NODES_PER_FIGHTER;
    stats.clothStepCount = this.clothStepCount; stats.microStepCount = this.microStepCount;
    return stats;
  }
}
