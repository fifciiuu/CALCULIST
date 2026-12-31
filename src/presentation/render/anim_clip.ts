import type { ActionScript } from '../../core/timing/action_schema.ts';
import type { DefenderCue } from '../physics/physics_types.ts';
import type { AnchorTrack, VerdictClipKey, WeaponCue } from './clips/clip_contracts.ts';
import type { FacingDirection } from './skeleton_types.ts';
import type { SlashArcStyle } from './slash_fx.ts';
import type { WeaponPerspectiveState } from './weapon_states.ts';

export const WEAPON_CLIP_PHASES = [
  'dashCarry',
  'anticipation',
  'swingArc',
  'contact',
  'followThrough',
  'crouch',
  'backHop',
  'land',
] as const;

export type WeaponClipPhase = (typeof WEAPON_CLIP_PHASES)[number];

export type AnimEasingId =
  | 'linear'
  | 'easeInQuad'
  | 'easeOutQuad'
  | 'easeInOutCubic'
  | 'easeOutExpo';

export const DEFAULT_TIP_TRAIL_CAPACITY = 12;

export interface WeaponAnimKeyframe {
  readonly tMs: number;
  readonly phase: WeaponClipPhase;
  readonly easing?: AnimEasingId | undefined;
  readonly rootOffsetX: number;
  readonly pelvisDropPx: number;
  readonly torsoLeanRad: number;
  readonly headNodRad: number;
  readonly weaponPivotLocalX: number;
  readonly weaponPivotLocalY: number;
  readonly offHandLocalX?: number | undefined;
  readonly offHandLocalY?: number | undefined;
  readonly weaponAngleRad: number;
  readonly wristNeutralOffsetRad?: number | undefined;
  readonly gripMainDist: number;
  readonly gripOffDist: number | null;
  readonly handSlide: number;
  readonly perspectiveState: WeaponPerspectiveState;
  readonly trailActive: boolean;
  readonly flipWeaponEdge?: boolean | undefined;
  readonly singleHandWeapon?: boolean | undefined;
  readonly allowFloorContact?: boolean | undefined;
  readonly allowFloorBurial?: boolean | undefined;
  readonly allowOverheadReach?: boolean | undefined;
  readonly allowFullExtension?: boolean | undefined;
  readonly expressiveSwing?: boolean | undefined;
  readonly clothSwayBias: number;
}

export interface ClipContactHold {
  readonly hitIndex: number;
  readonly startMs: number;
  readonly endMs: number;
  readonly bypassBridgeMs: number;
}

export interface ClipWarpCue {
  readonly kind: 'crossup' | 'return';
  readonly startMs: number;
  readonly durationMs: number;
  readonly fromTarget: 'dash' | 'home' | 'crossup';
  readonly toTarget: 'dash' | 'home' | 'crossup';
  readonly fromFacing: FacingDirection;
  readonly toFacing: FacingDirection;
  readonly seed: number;
}

export interface ClipGlintWindow {
  readonly startMs: number;
  readonly endMs: number;
  readonly airPullIntervalMs?: number | undefined;
}

export interface ClipSlashCue {
  readonly tMs: number;
  readonly style: SlashArcStyle;
  readonly hitIndex?: number | undefined;
  readonly radiusScale?: number | undefined;
  readonly maxLifeMs?: number | undefined;
  readonly offsetY?: number | undefined;
  readonly anchorMode?: 'hand_main' | 'static' | undefined;
}

export interface ClipShoveCue {
  readonly hitIndex: number;
  readonly direction: 1 | -1;
  readonly desktopTargetPx: number;
  readonly portraitTargetPx: number;
  readonly returnToHome?: boolean | undefined;
  readonly reserveCrossupRoom?: boolean | undefined;
  readonly holdAfterSkid?: boolean | undefined;
}

export interface WeaponAnimClip {
  readonly id: string;
  readonly durationMs: number;
  readonly verdictKey?: VerdictClipKey | undefined;
  readonly keyframes: readonly WeaponAnimKeyframe[];
  readonly weaponCues?: readonly WeaponCue[] | undefined;
  readonly anchorTrack?: AnchorTrack | undefined;
  readonly defenderCues?: readonly DefenderCue[] | undefined;
  readonly contactHolds?: readonly ClipContactHold[] | undefined;
  readonly warpCues?: readonly ClipWarpCue[] | undefined;
  readonly glintWindows?: readonly ClipGlintWindow[] | undefined;
  readonly slashCues?: readonly ClipSlashCue[] | undefined;
  readonly shoveCues?: readonly ClipShoveCue[] | undefined;
  readonly hitSlashStyles?: readonly (SlashArcStyle | null)[] | undefined;
}

export interface SampledWeaponAnimClip {
  readonly tMs: number;
  readonly phase: WeaponClipPhase;
  readonly segmentProgress: number;
  readonly rootOffsetX: number;
  readonly pelvisDropPx: number;
  readonly torsoLeanRad: number;
  readonly headNodRad: number;
  readonly weaponPivotLocalX: number;
  readonly weaponPivotLocalY: number;
  readonly offHandLocalX: number | null;
  readonly offHandLocalY: number | null;
  readonly weaponAngleRad: number;
  readonly wristNeutralOffsetRad: number;
  readonly gripMainDist: number;
  readonly gripOffDist: number | null;
  readonly handSlide: number;
  readonly perspectiveState: WeaponPerspectiveState;
  readonly trailActive: boolean;
  readonly flipWeaponEdge: boolean;
  readonly singleHandWeapon: boolean;
  readonly allowFloorContact: boolean;
  readonly allowFloorBurial: boolean;
  readonly allowOverheadReach: boolean;
  readonly allowFullExtension: boolean;
  readonly expressiveSwing: boolean;
  readonly clothSwayBias: number;
}

export interface WeaponTipTrailSample {
  tipX: number;
  tipY: number;
  baseX: number;
  baseY: number;
  active: boolean;
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

export function evaluateEasing(easing: AnimEasingId, rawT: number): number {
  const t = clamp01(Number.isFinite(rawT) ? rawT : 0);
  if (easing === 'linear') return t;
  if (easing === 'easeInQuad') return t * t;
  if (easing === 'easeOutQuad') return 1 - (1 - t) * (1 - t);
  if (easing === 'easeInOutCubic') {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) * 0.5;
  }
  return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function toSampledFromKey(kf: WeaponAnimKeyframe, tMs: number, progress: number): SampledWeaponAnimClip {
  return {
    tMs,
    phase: kf.phase,
    segmentProgress: progress,
    rootOffsetX: kf.rootOffsetX,
    pelvisDropPx: kf.pelvisDropPx,
    torsoLeanRad: kf.torsoLeanRad,
    headNodRad: kf.headNodRad,
    weaponPivotLocalX: kf.weaponPivotLocalX,
    weaponPivotLocalY: kf.weaponPivotLocalY,
    offHandLocalX: kf.offHandLocalX ?? null,
    offHandLocalY: kf.offHandLocalY ?? null,
    weaponAngleRad: kf.weaponAngleRad,
    wristNeutralOffsetRad: kf.wristNeutralOffsetRad ?? 0,
    gripMainDist: kf.gripMainDist,
    gripOffDist: kf.gripOffDist,
    handSlide: kf.handSlide,
    perspectiveState: kf.perspectiveState,
    trailActive: kf.trailActive,
    flipWeaponEdge: kf.flipWeaponEdge === true,
    singleHandWeapon: kf.singleHandWeapon === true,
    allowFloorContact: kf.allowFloorContact === true || kf.allowFloorBurial === true,
    allowFloorBurial: kf.allowFloorBurial === true,
    allowOverheadReach: kf.allowOverheadReach !== false,
    allowFullExtension: kf.allowFullExtension !== false,
    expressiveSwing: kf.expressiveSwing === true,
    clothSwayBias: kf.clothSwayBias,
  };
}

export function sampleAnimClip(clip: WeaponAnimClip, rawTMs: number): SampledWeaponAnimClip {
  const keys = clip.keyframes;
  const first = keys[0];
  if (!first) {
    return {
      tMs: 0,
      phase: 'dashCarry',
      segmentProgress: 0,
      rootOffsetX: 0,
      pelvisDropPx: 0,
      torsoLeanRad: 0,
      headNodRad: 0,
      weaponPivotLocalX: 0,
      weaponPivotLocalY: -18,
      offHandLocalX: null,
      offHandLocalY: null,
      weaponAngleRad: 0,
      wristNeutralOffsetRad: 0,
      gripMainDist: 0,
      gripOffDist: null,
      handSlide: 0,
      perspectiveState: 'profile',
      trailActive: false,
      flipWeaponEdge: false,
      singleHandWeapon: false,
      allowFloorContact: false,
      allowFloorBurial: false,
      allowOverheadReach: true,
      allowFullExtension: true,
      expressiveSwing: false,
      clothSwayBias: 0,
    };
  }

  const last = keys[keys.length - 1] ?? first;
  const safeT = Number.isFinite(rawTMs) ? rawTMs : first.tMs;
  if (keys.length === 1 || safeT <= first.tMs) return toSampledFromKey(first, first.tMs, 0);
  if (safeT >= last.tMs) return toSampledFromKey(last, last.tMs, 1);

  let segIdx = 0;
  for (let i = 0; i < keys.length - 1; i += 1) {
    const kNext = keys[i + 1];
    if (kNext && safeT <= kNext.tMs) {
      segIdx = i;
      break;
    }
  }

  const a = keys[segIdx] ?? first;
  const b = keys[segIdx + 1] ?? last;
  const span = Math.max(1e-5, b.tMs - a.tMs);
  const rawU = clamp01((safeT - a.tMs) / span);
  const easedU = evaluateEasing(b.easing ?? 'linear', rawU);

  const gripOffDist =
    a.gripOffDist !== null && b.gripOffDist !== null
      ? lerp(a.gripOffDist, b.gripOffDist, easedU)
      : b.gripOffDist ?? a.gripOffDist;

  const offHandLocalX =
    a.offHandLocalX !== undefined && b.offHandLocalX !== undefined
      ? lerp(a.offHandLocalX, b.offHandLocalX, easedU)
      : (b.offHandLocalX ?? a.offHandLocalX ?? null);
  const offHandLocalY =
    a.offHandLocalY !== undefined && b.offHandLocalY !== undefined
      ? lerp(a.offHandLocalY, b.offHandLocalY, easedU)
      : (b.offHandLocalY ?? a.offHandLocalY ?? null);

  return {
    tMs: safeT,
    phase: rawU < 0.999 ? a.phase : b.phase,
    segmentProgress: rawU,
    rootOffsetX: lerp(a.rootOffsetX, b.rootOffsetX, easedU),
    pelvisDropPx: lerp(a.pelvisDropPx, b.pelvisDropPx, easedU),
    torsoLeanRad: lerp(a.torsoLeanRad, b.torsoLeanRad, easedU),
    headNodRad: lerp(a.headNodRad, b.headNodRad, easedU),
    weaponPivotLocalX: lerp(a.weaponPivotLocalX, b.weaponPivotLocalX, easedU),
    weaponPivotLocalY: lerp(a.weaponPivotLocalY, b.weaponPivotLocalY, easedU),
    offHandLocalX,
    offHandLocalY,
    weaponAngleRad: lerp(a.weaponAngleRad, b.weaponAngleRad, easedU),
    wristNeutralOffsetRad: lerp(a.wristNeutralOffsetRad ?? 0, b.wristNeutralOffsetRad ?? 0, easedU),
    gripMainDist: lerp(a.gripMainDist, b.gripMainDist, easedU),
    gripOffDist,
    handSlide: lerp(a.handSlide, b.handSlide, easedU),
    perspectiveState: rawU < 0.5 ? a.perspectiveState : b.perspectiveState,
    trailActive: a.trailActive || (rawU >= 0.999 && b.trailActive),
    flipWeaponEdge: rawU < 0.5 ? a.flipWeaponEdge === true : b.flipWeaponEdge === true,
    singleHandWeapon: a.singleHandWeapon === true || (rawU >= 0.999 && b.singleHandWeapon === true),
    allowFloorContact:
      a.allowFloorContact === true ||
      a.allowFloorBurial === true ||
      (rawU >= 0.5 && (b.allowFloorContact === true || b.allowFloorBurial === true)),
    allowFloorBurial: a.allowFloorBurial === true || (rawU >= 0.5 && b.allowFloorBurial === true),
    allowOverheadReach: a.allowOverheadReach !== false || b.allowOverheadReach !== false,
    allowFullExtension: a.allowFullExtension !== false || b.allowFullExtension !== false,
    expressiveSwing: a.expressiveSwing === true || b.expressiveSwing === true,
    clothSwayBias: lerp(a.clothSwayBias, b.clothSwayBias, easedU),
  };
}

export function resolveDefenderCueHitIndex(cue: DefenderCue, script: ActionScript): number {
  if (cue.hitIndex !== undefined) return cue.hitIndex;
  const activeStartMs = script.windupMs + script.dashMs;
  for (let i = 0; i < script.hits.length; i += 1) {
    const h = script.hits[i];
    if (h && activeStartMs + h.t >= cue.tMs) return i;
  }
  return Math.max(0, script.hits.length - 1);
}

export function compileResolvedActionTimeline(
  script: ActionScript,
  clip: WeaponAnimClip | null,
  isHitDodged: (hitIndex: number) => boolean,
): { readonly script: ActionScript; readonly clip: WeaponAnimClip | null } {
  if (!clip) return { script, clip: null };
  const holds = clip.contactHolds ?? [];
  const bypassed: { readonly startMs: number; readonly endMs: number; readonly shiftMs: number }[] = [];
  for (let i = 0; i < holds.length; i += 1) {
    const h = holds[i];
    if (!h || !isHitDodged(h.hitIndex)) continue;
    const shiftMs = h.endMs - h.startMs - h.bypassBridgeMs;
    if (shiftMs > 0) bypassed.push({ startMs: h.startMs, endMs: h.endMs, shiftMs });
  }
  bypassed.sort((a, b) => a.startMs - b.startMs);

  const rawCues = clip.defenderCues;
  const keptCues = rawCues
    ? rawCues.filter((c) => !isHitDodged(resolveDefenderCueHitIndex(c, script)))
    : undefined;
  const cuesChanged = rawCues !== undefined && keptCues !== undefined && keptCues.length !== rawCues.length;
  const rawSlashCues = clip.slashCues;
  const keptSlashCues = rawSlashCues
    ? rawSlashCues.filter((sc) => sc.hitIndex === undefined || !isHitDodged(sc.hitIndex))
    : undefined;
  const slashCuesChanged =
    rawSlashCues !== undefined && keptSlashCues !== undefined && keptSlashCues.length !== rawSlashCues.length;
  if (bypassed.length === 0 && !cuesChanged && !slashCuesChanged) return { script, clip };

  const shiftTime = (tMs: number): number => {
    let delta = 0;
    for (let i = 0; i < bypassed.length; i += 1) {
      const b = bypassed[i]!;
      if (tMs >= b.endMs) delta += b.shiftMs;
    }
    return Math.max(0, tMs - delta);
  };
  const totalShiftMs = bypassed.reduce((sum, b) => sum + b.shiftMs, 0);
  const activeStartMs = script.windupMs + script.dashMs;

  const resolvedScript: ActionScript =
    totalShiftMs > 0
      ? {
          ...script,
          activeMs: Math.max(1, script.activeMs - totalShiftMs),
          hits: script.hits.map((h) => ({
            ...h,
            t: Math.max(0, shiftTime(activeStartMs + h.t) - activeStartMs),
          })),
        }
      : script;

  const keyframes =
    totalShiftMs > 0
      ? clip.keyframes
          .filter((kf) => !bypassed.some((b) => kf.tMs > b.startMs && kf.tMs < b.endMs))
          .map((kf) => ({ ...kf, tMs: shiftTime(kf.tMs) }))
      : clip.keyframes;

  const anchorTrack =
    totalShiftMs > 0 && clip.anchorTrack
      ? {
          keyframes: clip.anchorTrack.keyframes.map((ak) => ({
            ...ak,
            tMs: shiftTime(ak.tMs),
          })),
        }
      : clip.anchorTrack;

  const defenderCues = keptCues
    ? keptCues.map((c) => ({
        ...c,
        hitIndex: resolveDefenderCueHitIndex(c, script),
        tMs: shiftTime(c.tMs),
      }))
    : undefined;

  const contactHolds =
    totalShiftMs > 0 && clip.contactHolds
      ? clip.contactHolds
          .filter((h) => !isHitDodged(h.hitIndex))
          .map((h) => ({ ...h, startMs: shiftTime(h.startMs), endMs: shiftTime(h.endMs) }))
      : clip.contactHolds;

  const glintWindows =
    totalShiftMs > 0 && clip.glintWindows
      ? clip.glintWindows.map((g) => ({ ...g, startMs: shiftTime(g.startMs), endMs: shiftTime(g.endMs) }))
      : clip.glintWindows;

  const slashCues = keptSlashCues
    ? keptSlashCues.map((sc) => ({ ...sc, tMs: totalShiftMs > 0 ? shiftTime(sc.tMs) : sc.tMs }))
    : undefined;

  return {
    script: resolvedScript,
    clip: {
      ...clip,
      durationMs: Math.max(1, clip.durationMs - totalShiftMs),
      keyframes,
      anchorTrack,
      defenderCues,
      contactHolds,
      glintWindows,
      slashCues,
    },
  };
}

// Zero-allocation fixed-capacity ring buffer storing blade-tip history for Dead Cells crescent smears
export class WeaponTipTrailBuffer {
  private readonly capacity: number;
  private readonly tipX: Float64Array;
  private readonly tipY: Float64Array;
  private readonly baseX: Float64Array;
  private readonly baseY: Float64Array;
  private readonly active: Uint8Array;
  private readonly view: WeaponTipTrailSample = { tipX: 0, tipY: 0, baseX: 0, baseY: 0, active: false };
  private head = 0;
  private count = 0;

  constructor(capacity: number = DEFAULT_TIP_TRAIL_CAPACITY) {
    this.capacity = Math.max(2, Math.floor(capacity));
    this.tipX = new Float64Array(this.capacity);
    this.tipY = new Float64Array(this.capacity);
    this.baseX = new Float64Array(this.capacity);
    this.baseY = new Float64Array(this.capacity);
    this.active = new Uint8Array(this.capacity);
  }

  getCapacity(): number {
    return this.capacity;
  }

  getCount(): number {
    return this.count;
  }

  clear(): void {
    this.head = 0;
    this.count = 0;
    this.active.fill(0);
  }

  push(tipX: number, tipY: number, baseX: number, baseY: number, active: boolean): void {
    const slot = this.head;
    this.tipX[slot] = tipX;
    this.tipY[slot] = tipY;
    this.baseX[slot] = baseX;
    this.baseY[slot] = baseY;
    this.active[slot] = active ? 1 : 0;
    this.head = (slot + 1) % this.capacity;
    if (this.count < this.capacity) this.count += 1;
  }

  getSampleFromNewest(index: number, out: WeaponTipTrailSample): boolean {
    if (index < 0 || index >= this.count) return false;
    const slot = (this.head - 1 - index + this.capacity * 2) % this.capacity;
    out.tipX = this.tipX[slot] ?? 0;
    out.tipY = this.tipY[slot] ?? 0;
    out.baseX = this.baseX[slot] ?? 0;
    out.baseY = this.baseY[slot] ?? 0;
    out.active = (this.active[slot] ?? 0) === 1;
    return true;
  }

  forEachChronological(
    callback: (sample: Readonly<WeaponTipTrailSample>, index: number, total: number) => void,
  ): void {
    const total = this.count;
    if (total === 0) return;
    const start = (this.head - total + this.capacity) % this.capacity;
    for (let i = 0; i < total; i += 1) {
      const slot = (start + i) % this.capacity;
      this.view.tipX = this.tipX[slot] ?? 0;
      this.view.tipY = this.tipY[slot] ?? 0;
      this.view.baseX = this.baseX[slot] ?? 0;
      this.view.baseY = this.baseY[slot] ?? 0;
      this.view.active = (this.active[slot] ?? 0) === 1;
      callback(this.view, i, total);
    }
  }

  toReadonlySamples(): readonly WeaponTipTrailSample[] {
    const result: WeaponTipTrailSample[] = [];
    this.forEachChronological((s) => {
      result.push({ tipX: s.tipX, tipY: s.tipY, baseX: s.baseX, baseY: s.baseY, active: s.active });
    });
    return result;
  }
}
