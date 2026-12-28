import type { WeaponId } from '../../core/combat/combat_types.ts';
import type { SeededRng } from '../../core/rng.ts';
import { ARENA_FLOOR_Y } from '../../data/biomes.ts';
import { type DualBufferCompositor, INK_CONTOUR_HEX, hexToAbgr, toPx } from './compositor.ts';
import type { SkeletonArchetypeId } from './skeleton_types.ts';

export const BLOOD_POOL_CAPACITY = 96;
export const BLOOD_MAX_LIFE_MS = 550;
export const BLOOD_HITSTOP_CREEP_SCALE = 0.08;

export type BloodHitVerdict = 'Normal' | 'Crit' | 'Graze' | 'Whiff' | 'Backlash';

export interface BloodSprayRequest {
  readonly weaponId: WeaponId;
  readonly verdict: BloodHitVerdict;
  readonly targetArchetype: SkeletonArchetypeId;
  readonly dmgWeight: number;
  readonly isFinalHit: boolean;
  readonly originX: number;
  readonly originY: number;
  readonly dirX: number;
  readonly dirY?: number | undefined;
  readonly blocked?: boolean | undefined;
  readonly dodged?: boolean | undefined;
  readonly floorY?: number | undefined;
}

export interface BloodDropletView {
  readonly x: number;
  readonly y: number;
  readonly prevX: number;
  readonly prevY: number;
  readonly vx: number;
  readonly vy: number;
  readonly ageMs: number;
  readonly maxLifeMs: number;
  readonly sizePx: number;
  readonly isStreak: boolean;
  readonly settled: boolean;
  readonly colorHex: string;
}

const ORGANIC_BLOOD_HEX = ['#7f1d1d', '#b91c1c', '#dc2626'] as const;
const CLOCKWORK_OIL_HEX = ['#1c1917', '#3f3a36', '#292524', '#b8894c'] as const;
const PALETTE_HEX_LIST = ['#7f1d1d', '#b91c1c', '#dc2626', '#1c1917', '#3f3a36', '#292524', '#b8894c'] as const;
const PALETTE_ABGR = new Uint32Array(PALETTE_HEX_LIST.map((h) => hexToAbgr(h)));
const CONTRAST_INK_ABGR = hexToAbgr(INK_CONTOUR_HEX);

export function isBloodEnabledWeapon(weaponId: WeaponId): boolean {
  return weaponId !== 'wand' && weaponId !== 'tome' && weaponId !== 'astral_orb';
}

export function resolveBloodWeaponScale(weaponId: WeaponId, verdict: BloodHitVerdict, isFinalHit: boolean): number {
  if (!isBloodEnabledWeapon(weaponId)) return 0;
  if (weaponId === 'gauntlets') return verdict === 'Crit' && isFinalHit ? 0.85 : 0.5;
  return 1.0;
}

export function resolveBloodPaletteHex(archetypeId: SkeletonArchetypeId): readonly string[] {
  return archetypeId === 'ClockworkConstruct' ? CLOCKWORK_OIL_HEX : ORGANIC_BLOOD_HEX;
}

export function resolveBloodDropPlan(
  weaponId: WeaponId,
  verdict: BloodHitVerdict,
  dmgWeight: number,
  isFinalHit: boolean,
): { readonly dropletCount: number; readonly streakCount: number; readonly speedScale: number } {
  if (verdict === 'Whiff' || verdict === 'Backlash') return { dropletCount: 0, streakCount: 0, speedScale: 0 };
  const scale = resolveBloodWeaponScale(weaponId, verdict, isFinalHit);
  if (scale <= 0) return { dropletCount: 0, streakCount: 0, speedScale: 0 };

  const w = Number.isFinite(dmgWeight) ? dmgWeight : 1;
  let baseDrops = 9;
  let baseStreaks = 2;
  let speedScale = 1.05;

  if (verdict === 'Graze') {
    baseDrops = 3;
    baseStreaks = 0;
    speedScale = 0.6;
  } else if (verdict === 'Crit' && (w >= 0.5 || isFinalHit)) {
    baseDrops = 14;
    baseStreaks = 3;
    speedScale = 1.42;
  } else if (w < 0.3) {
    baseDrops = 5;
    baseStreaks = 0;
    speedScale = 0.88;
  } else if (w >= 0.5 && verdict !== 'Normal') {
    baseDrops = 13;
    baseStreaks = 2;
    speedScale = 1.32;
  }

  return {
    dropletCount: Math.max(1, Math.floor(baseDrops * scale + 0.5)),
    streakCount: Math.floor(baseStreaks * scale + 0.25),
    speedScale,
  };
}

function computeBloodTailAlpha(ageMs: number, maxLifeMs: number): number {
  if (maxLifeMs <= 0) return 0;
  const u = ageMs / maxLifeMs;
  if (u <= 0.65) return 1;
  return u >= 1 ? 0 : 1 - (u - 0.65) / 0.35;
}

// Zero-allocation fixed-capacity wound blood/oil spray pool rendered strictly into colorBuf (0 lightBuf glow)
export class BloodSprayPool {
  readonly capacity: number;
  private readonly active: Uint8Array;
  private readonly x: Float64Array;
  private readonly y: Float64Array;
  private readonly prevX: Float64Array;
  private readonly prevY: Float64Array;
  private readonly vx: Float64Array;
  private readonly vy: Float64Array;
  private readonly gravity: Float64Array;
  private readonly ageMs: Float64Array;
  private readonly maxLifeMs: Float64Array;
  private readonly floorY: Float64Array;
  private readonly sizePx: Uint8Array;
  private readonly isStreak: Uint8Array;
  private readonly settled: Uint8Array;
  private readonly colorIdx: Uint8Array;
  private cursor = 0;
  private activeCount = 0;
  private stepListener: ((dtMs: number, hitstopActive: boolean) => void) | null = null;

  constructor(capacity = BLOOD_POOL_CAPACITY) {
    this.capacity = Math.max(16, Math.floor(capacity));
    this.active = new Uint8Array(this.capacity);
    this.x = new Float64Array(this.capacity);
    this.y = new Float64Array(this.capacity);
    this.prevX = new Float64Array(this.capacity);
    this.prevY = new Float64Array(this.capacity);
    this.vx = new Float64Array(this.capacity);
    this.vy = new Float64Array(this.capacity);
    this.gravity = new Float64Array(this.capacity);
    this.ageMs = new Float64Array(this.capacity);
    this.maxLifeMs = new Float64Array(this.capacity);
    this.floorY = new Float64Array(this.capacity);
    this.sizePx = new Uint8Array(this.capacity);
    this.isStreak = new Uint8Array(this.capacity);
    this.settled = new Uint8Array(this.capacity);
    this.colorIdx = new Uint8Array(this.capacity);
  }

  getActiveCount(): number {
    return this.activeCount;
  }

  setStepListener(listener: ((dtMs: number, hitstopActive: boolean) => void) | null): void {
    this.stepListener = listener;
  }

  clear(): void {
    this.active.fill(0);
    this.cursor = 0;
    this.activeCount = 0;
  }

  private allocSlot(): number {
    for (let i = 0; i < this.capacity; i += 1) {
      const idx = (this.cursor + i) % this.capacity;
      if ((this.active[idx] ?? 0) === 0) {
        this.active[idx] = 1;
        this.activeCount += 1;
        this.cursor = (idx + 1) % this.capacity;
        return idx;
      }
    }
    const evict = this.cursor;
    this.cursor = (evict + 1) % this.capacity;
    return evict;
  }

  spawnSpray(rng: SeededRng, req: BloodSprayRequest): number {
    if (req.blocked || req.dodged) return 0;
    const plan = resolveBloodDropPlan(req.weaponId, req.verdict, req.dmgWeight, req.isFinalHit);
    if (plan.dropletCount <= 0) return 0;

    const isMech = req.targetArchetype === 'ClockworkConstruct';
    const floor = req.floorY ?? ARENA_FLOOR_Y;
    const baseAng = Math.atan2(Number.isFinite(req.dirY) ? (req.dirY as number) : -0.26, req.dirX >= 0 ? 1 : -1);
    const total = plan.dropletCount;

    for (let i = 0; i < total; i += 1) {
      const slot = this.allocSlot();
      const spread = (rng.next() - 0.5) * (req.verdict === 'Graze' ? 0.55 : 0.94);
      const ang = baseAng + spread;
      const spd = (48 + rng.next() * 94) * plan.speedScale;
      const ox = req.originX + (rng.next() - 0.5) * 4;
      const oy = Math.min(floor - 1, req.originY + (rng.next() - 0.5) * 5);
      const streak = i < plan.streakCount ? 1 : 0;
      const size = req.verdict === 'Graze' ? 1 : req.verdict === 'Crit' && req.isFinalHit && i % 4 === 0 ? 3 : i % 2 === 0 ? 2 : 1;
      const maxLife = Math.min(BLOOD_MAX_LIFE_MS, (req.verdict === 'Graze' ? 240 : streak ? 290 : 350) + rng.nextInt(0, 175));

      this.x[slot] = ox;
      this.y[slot] = oy;
      this.prevX[slot] = ox;
      this.prevY[slot] = oy;
      this.vx[slot] = Math.cos(ang) * spd;
      this.vy[slot] = Math.sin(ang) * spd - (18 + rng.next() * 28) * plan.speedScale;
      this.gravity[slot] = 340 + rng.next() * 120;
      this.ageMs[slot] = 0;
      this.maxLifeMs[slot] = maxLife;
      this.floorY[slot] = floor;
      this.sizePx[slot] = size;
      this.isStreak[slot] = streak;
      this.settled[slot] = 0;
      this.colorIdx[slot] = isMech ? (i % 5 === 4 ? 6 : 3 + (i % 3)) : i % 3;
    }
    return total;
  }

  step(dtMs: number, hitstopActive = false): void {
    const rawDt = Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 0;
    if (rawDt <= 0) return;
    this.stepListener?.(rawDt, hitstopActive);
    if (this.activeCount === 0) return;
    const effDt = hitstopActive ? rawDt * BLOOD_HITSTOP_CREEP_SCALE : rawDt;
    const dtSec = effDt * 0.001;
    const dragFactor = Math.max(0, 1 - 1.7 * dtSec);

    for (let i = 0; i < this.capacity; i += 1) {
      if ((this.active[i] ?? 0) === 0) continue;
      const nextAge = (this.ageMs[i] ?? 0) + effDt;
      if (nextAge >= (this.maxLifeMs[i] ?? BLOOD_MAX_LIFE_MS)) {
        this.active[i] = 0;
        this.activeCount = Math.max(0, this.activeCount - 1);
        continue;
      }
      this.ageMs[i] = nextAge;
      const cx = this.x[i] ?? 0;
      const cy = this.y[i] ?? 0;
      this.prevX[i] = cx;
      this.prevY[i] = cy;

      if ((this.settled[i] ?? 0) === 1) {
        this.vx[i] = (this.vx[i] ?? 0) * Math.max(0, 1 - 10 * dtSec);
        this.x[i] = cx + (this.vx[i] ?? 0) * dtSec;
        continue;
      }

      const nvx = (this.vx[i] ?? 0) * dragFactor;
      const nvy = (this.vy[i] ?? 0) + (this.gravity[i] ?? 380) * dtSec;
      const nx = cx + nvx * dtSec;
      const ny = cy + nvy * dtSec;
      const floor = this.floorY[i] ?? ARENA_FLOOR_Y;

      if (ny >= floor) {
        this.x[i] = nx;
        this.y[i] = floor;
        this.vx[i] = nvx * 0.25;
        this.vy[i] = 0;
        this.settled[i] = 1;
      } else {
        this.x[i] = nx;
        this.y[i] = ny;
        this.vx[i] = nvx;
        this.vy[i] = nvy;
      }
    }
  }

  forEachActive(cb: (drop: BloodDropletView) => void): void {
    if (this.activeCount === 0) return;
    for (let i = 0; i < this.capacity; i += 1) {
      if ((this.active[i] ?? 0) === 0) continue;
      const cIdx = this.colorIdx[i] ?? 0;
      cb({
        x: this.x[i] ?? 0,
        y: this.y[i] ?? 0,
        prevX: this.prevX[i] ?? 0,
        prevY: this.prevY[i] ?? 0,
        vx: this.vx[i] ?? 0,
        vy: this.vy[i] ?? 0,
        ageMs: this.ageMs[i] ?? 0,
        maxLifeMs: this.maxLifeMs[i] ?? BLOOD_MAX_LIFE_MS,
        sizePx: this.sizePx[i] ?? 1,
        isStreak: (this.isStreak[i] ?? 0) === 1,
        settled: (this.settled[i] ?? 0) === 1,
        colorHex: PALETTE_HEX_LIST[cIdx] ?? '#7f1d1d',
      });
    }
  }

  render(compositor: DualBufferCompositor, offsetX = 0, offsetY = 0): void {
    if (this.activeCount === 0) return;
    const oxPx = toPx(offsetX);
    const oyPx = toPx(offsetY);
    for (let i = 0; i < this.capacity; i += 1) {
      if ((this.active[i] ?? 0) === 0) continue;
      const alpha = computeBloodTailAlpha(this.ageMs[i] ?? 0, this.maxLifeMs[i] ?? BLOOD_MAX_LIFE_MS);
      if (alpha <= 0.004) continue;
      const abgr = PALETTE_ABGR[this.colorIdx[i] ?? 0] ?? PALETTE_ABGR[0]!;
      const sx = toPx(this.x[i] ?? 0) + oxPx;
      const sy = toPx(this.y[i] ?? 0) + oyPx;
      const settled = (this.settled[i] ?? 0) === 1;
      const streak = (this.isStreak[i] ?? 0) === 1 && !settled;
      const size = settled ? 1 : (this.sizePx[i] ?? 1);

      if (streak) {
        const px0 = toPx(this.prevX[i] ?? 0) + oxPx;
        const py0 = toPx(this.prevY[i] ?? 0) + oyPx;
        compositor.drawLineAlpha(px0, py0 + 1, sx, sy + 1, CONTRAST_INK_ABGR, alpha * 0.72);
        compositor.drawLineAlpha(px0, py0, sx, sy, abgr, alpha);
      } else if (settled) {
        compositor.blendPixel(sx, sy, abgr, alpha * 0.85);
        compositor.blendPixel(sx + 1, sy, CONTRAST_INK_ABGR, alpha * 0.5);
      } else if (size <= 1) {
        compositor.blendPixel(sx, sy + 1, CONTRAST_INK_ABGR, alpha * 0.65);
        compositor.blendPixel(sx, sy, abgr, alpha);
      } else {
        const half = size >> 1;
        compositor.fillRectAlpha(sx - half, sy - half + 1, size, size, CONTRAST_INK_ABGR, alpha * 0.65);
        compositor.fillRectAlpha(sx - half, sy - half, size, size, abgr, alpha);
      }
    }
  }
}
