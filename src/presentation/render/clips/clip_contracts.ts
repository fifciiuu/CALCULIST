import type { WeaponId } from '../../../core/combat/combat_types.ts';
import { ARENA_FLOOR_Y, LOGICAL_ARENA_WIDTH } from '../../../data/biomes.ts';
import { RUNWAY_EDGE_MARGIN_PX } from '../../physics/physics_types.ts';
import type { FacingDirection } from '../skeleton_types.ts';

export const VERDICT_CLIP_KEYS = [
  'normal',
  'crit',
  'graze',
  'whiff',
  'backlash',
  'heresy_normal',
  'heresy_crit',
  'victory_flourish',
  'intro_breach',
  'surrender',
] as const;

export type VerdictClipKey = (typeof VERDICT_CLIP_KEYS)[number];
export type ReservedVerdictClipKey = 'heresy_normal' | 'heresy_crit' | 'intro_breach' | 'surrender';
export type ActionScriptId = string;
export type ScriptOverrideMap = Partial<Readonly<Record<VerdictClipKey, ActionScriptId>>>;
export type ContractEasingId = 'linear' | 'easeInQuad' | 'easeOutQuad' | 'easeInOutCubic' | 'easeOutExpo';
export type WeaponCueSwapSpeed = 'standard' | 'heresy_quick';
export type WeaponCueSwapFx = 'none' | 'glow_gold' | 'heresy_crimson';
export type AnchorLaneTarget = number | 'standoff' | 'crossup';
export type ContractLanePreset = 'desktop' | 'portrait';
export type HeroTrailFlavor = 'steel_crescent' | 'ember_ribbon' | 'sanguine_arc' | 'astral_streak' | 'gilded_flare';
export type SlashVisualTier = 'base' | 'hero_overdrive' | 'graze' | 'whiff';

export const PORTRAIT_LANE_WIDTH_PX = 320;
export const PORTRAIT_LANE_LEFT_X = (LOGICAL_ARENA_WIDTH - PORTRAIT_LANE_WIDTH_PX) * 0.5;
export const PORTRAIT_LANE_RIGHT_X = PORTRAIT_LANE_LEFT_X + PORTRAIT_LANE_WIDTH_PX;
export const SAFE_CEILING_DESKTOP_Y = 48;
export const SAFE_CEILING_PORTRAIT_Y = 64;
export const DEFAULT_FIGHTER_HEADROOM_PX = 46;

export interface ActionScriptResolutionInput {
  readonly key: VerdictClipKey;
  readonly weaponDefaults: ScriptOverrideMap;
  readonly actorOverrides?: ScriptOverrideMap | undefined;
  readonly skinOverrides?: ScriptOverrideMap | undefined;
}

export interface PinnedWorldWeaponCue {
  readonly weaponId: WeaponId;
  readonly worldX: number;
  readonly worldY: number;
  readonly angleRad: number;
  readonly buriedDepthPx?: number | undefined;
  readonly isActorRelative?: boolean | undefined;
  readonly gripShiftPx?: number | undefined;
}

export interface WeaponCue {
  readonly tMs: number;
  readonly mainSlot?: WeaponId | null | undefined;
  readonly offSlot?: WeaponId | null | undefined;
  readonly holsterSlot?: WeaponId | null | undefined;
  readonly pinnedWorldWeapon?: PinnedWorldWeaponCue | null | undefined;
  readonly swapSpeed?: WeaponCueSwapSpeed | undefined;
  readonly swapFx?: WeaponCueSwapFx | undefined;
}

export interface ResolvedWeaponPresentation {
  readonly mainSlot: WeaponId | null;
  readonly offSlot: WeaponId | null;
  readonly holsterSlot: WeaponId | null;
  readonly pinnedWorldWeapon: PinnedWorldWeaponCue | null;
  readonly swapSpeed: WeaponCueSwapSpeed;
  readonly swapFx: WeaponCueSwapFx;
  readonly activeCueIndex: number;
}

export interface AnchorKeyframe {
  readonly tMs: number;
  readonly laneT: AnchorLaneTarget;
  readonly yOffsetPx?: number | undefined;
  readonly easing?: ContractEasingId | undefined;
}

export interface AnchorTrack {
  readonly keyframes: readonly AnchorKeyframe[];
}

export interface AnchorResolveContext {
  readonly attackerHomeX: number;
  readonly dashX: number;
  readonly targetFootX: number;
  readonly targetBodyHalfW: number;
  readonly attackerBodyHalfW?: number | undefined;
  readonly facing: FacingDirection;
  readonly lanePreset: ContractLanePreset;
  readonly floorY?: number | undefined;
  readonly safeCeilingY?: number | undefined;
}

export interface ResolvedAnchorPosition {
  readonly worldX: number;
  readonly yOffsetPx: number;
  readonly airborneLiftPx: number;
  readonly clampedToCeiling: boolean;
  readonly clampedToRunway: boolean;
}

export interface HeroBaseVfxPalette {
  readonly coreHex: string;
  readonly edgeHex: string;
  readonly trailHex: string;
  readonly glowHex: string;
}

export interface HeroVfxProfile {
  readonly heroId: string;
  readonly basePalette: HeroBaseVfxPalette;
  readonly critRim: string;
  readonly critGlow: string;
  readonly trailFlavor: HeroTrailFlavor;
  readonly finisherGlintHex: string;
}

export interface ResolvedSlashPalette {
  readonly tier: SlashVisualTier;
  readonly coreHex: string;
  readonly midHex: string;
  readonly rimHex: string;
  readonly trailHex: string;
  readonly glowHex: string;
  readonly glintHex: string;
}

export const UNIVERSAL_READABILITY_SIGNALS = {
  hitFlashPhysical: '#ffffff',
  hitFlashMagic: '#3fd2e8',
  hitFlashTrue: '#e03c4b',
  silverBlockHex: '#dce8f5',
  goldenWardHex: '#f2c14e',
  dodgeGhostTints: ['#dce8f5', '#b8cae0', '#92a8c4'] as const,
} as const;

export const DEFAULT_HERO_VFX_PROFILE: HeroVfxProfile = {
  heroId: 'vagrant_bladesman',
  basePalette: {
    coreHex: '#f0f5fc',
    edgeHex: '#c6d4e1',
    trailHex: '#5e6b85',
    glowHex: '#aebfd6',
  },
  critRim: '#48d6ff',
  critGlow: '#29b6f6',
  trailFlavor: 'steel_crescent',
  finisherGlintHex: '#f2c14e',
};

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function evalEasing(easing: ContractEasingId, rawT: number): number {
  const t = clamp01(Number.isFinite(rawT) ? rawT : 0);
  if (easing === 'linear') return t;
  if (easing === 'easeInQuad') return t * t;
  if (easing === 'easeOutQuad') return 1 - (1 - t) * (1 - t);
  if (easing === 'easeInOutCubic') return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) * 0.5;
  return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
}

export function resolveActionScriptId(input: ActionScriptResolutionInput): ActionScriptId | null {
  return (
    input.skinOverrides?.[input.key] ??
    input.actorOverrides?.[input.key] ??
    input.weaponDefaults[input.key] ??
    null
  );
}

export function verdictToContractClipKey(
  verdict: 'Normal' | 'Crit' | 'Graze' | 'Whiff' | 'Backlash',
  isHeresy = false,
): VerdictClipKey {
  if (verdict === 'Normal') return isHeresy ? 'heresy_normal' : 'normal';
  if (verdict === 'Crit') return isHeresy ? 'heresy_crit' : 'crit';
  if (verdict === 'Graze') return 'graze';
  if (verdict === 'Whiff') return 'whiff';
  return 'backlash';
}

export function resolveWeaponPresentation(
  cues: readonly WeaponCue[] | undefined,
  elapsedMs: number,
  fallbackMainSlot: WeaponId | null = null,
  fallbackHolsterSlot: WeaponId | null = null,
): ResolvedWeaponPresentation {
  let mainSlot: WeaponId | null = fallbackMainSlot;
  let offSlot: WeaponId | null = null;
  let holsterSlot: WeaponId | null = fallbackHolsterSlot;
  let pinnedWorldWeapon: PinnedWorldWeaponCue | null = null;
  let swapSpeed: WeaponCueSwapSpeed = 'standard';
  let swapFx: WeaponCueSwapFx = 'none';
  let activeCueIndex = -1;

  if (!cues || cues.length === 0) {
    return { mainSlot, offSlot, holsterSlot, pinnedWorldWeapon, swapSpeed, swapFx, activeCueIndex };
  }

  const safeMs = Number.isFinite(elapsedMs) ? elapsedMs : 0;
  for (let i = 0; i < cues.length; i += 1) {
    const cue = cues[i];
    if (!cue || cue.tMs > safeMs) continue;
    if (cue.mainSlot !== undefined) mainSlot = cue.mainSlot;
    if (cue.offSlot !== undefined) offSlot = cue.offSlot;
    if (cue.holsterSlot !== undefined) holsterSlot = cue.holsterSlot;
    if (cue.pinnedWorldWeapon !== undefined) pinnedWorldWeapon = cue.pinnedWorldWeapon;
    swapSpeed = cue.swapSpeed ?? 'standard';
    swapFx = cue.swapFx ?? 'none';
    activeCueIndex = i;
  }

  return { mainSlot, offSlot, holsterSlot, pinnedWorldWeapon, swapSpeed, swapFx, activeCueIndex };
}

export function getSafeCeilingY(lanePreset: ContractLanePreset): number {
  return lanePreset === 'portrait' ? SAFE_CEILING_PORTRAIT_Y : SAFE_CEILING_DESKTOP_Y;
}

export function resolveAnchorTargetX(
  target: AnchorLaneTarget,
  ctx: AnchorResolveContext,
): { readonly x: number; readonly clamped: boolean } {
  const halfW = Math.max(6, ctx.attackerBodyHalfW ?? 9);
  const leftBound = (ctx.lanePreset === 'portrait' ? PORTRAIT_LANE_LEFT_X : 0) + RUNWAY_EDGE_MARGIN_PX + halfW;
  const rightBound = (ctx.lanePreset === 'portrait' ? PORTRAIT_LANE_RIGHT_X : LOGICAL_ARENA_WIDTH) - RUNWAY_EDGE_MARGIN_PX - halfW;

  let rawX: number;
  if (target === 'standoff') {
    rawX =
      ctx.facing === 1
        ? Math.max(ctx.attackerHomeX + 12, ctx.dashX - 24)
        : Math.min(ctx.attackerHomeX - 12, ctx.dashX + 24);
  } else if (target === 'crossup') {
    rawX = ctx.targetFootX + ctx.facing * (ctx.targetBodyHalfW + halfW + 14);
  } else {
    const t = Number.isFinite(target) ? target : 0;
    rawX = ctx.attackerHomeX + (ctx.dashX - ctx.attackerHomeX) * t;
  }

  const clampedX = clamp(rawX, leftBound, rightBound);
  return { x: clampedX, clamped: Math.abs(clampedX - rawX) > 1e-5 };
}

function clampYOffsetBeneathCeiling(
  rawYOffsetPx: number,
  ctx: AnchorResolveContext,
): { readonly yOffsetPx: number; readonly clamped: boolean } {
  const safeOffset = Number.isFinite(rawYOffsetPx) ? rawYOffsetPx : 0;
  const floorY = ctx.floorY ?? ARENA_FLOOR_Y;
  const ceilingY = ctx.safeCeilingY ?? getSafeCeilingY(ctx.lanePreset);
  const minYOffset = Math.min(0, ceilingY + DEFAULT_FIGHTER_HEADROOM_PX - floorY);
  const clampedOffset = clamp(safeOffset, minYOffset, 0);
  return { yOffsetPx: clampedOffset, clamped: Math.abs(clampedOffset - safeOffset) > 1e-5 };
}

export function sampleAnchorTrack(
  track: AnchorTrack | undefined,
  elapsedMs: number,
  ctx: AnchorResolveContext,
): ResolvedAnchorPosition {
  const keys = track?.keyframes;
  const first = keys?.[0];
  if (!keys || !first) {
    return {
      worldX: ctx.attackerHomeX,
      yOffsetPx: 0,
      airborneLiftPx: 0,
      clampedToCeiling: false,
      clampedToRunway: false,
    };
  }

  const safeMs = Number.isFinite(elapsedMs) ? elapsedMs : first.tMs;
  const last = keys[keys.length - 1] ?? first;

  let rawX: number;
  let clampedToRunway = false;
  let rawYOffset: number;

  if (keys.length === 1 || safeMs <= first.tMs) {
    const r = resolveAnchorTargetX(first.laneT, ctx);
    rawX = r.x;
    clampedToRunway = r.clamped;
    rawYOffset = first.yOffsetPx ?? 0;
  } else if (safeMs >= last.tMs) {
    const r = resolveAnchorTargetX(last.laneT, ctx);
    rawX = r.x;
    clampedToRunway = r.clamped;
    rawYOffset = last.yOffsetPx ?? 0;
  } else {
    let seg = 0;
    for (let i = 0; i < keys.length - 1; i += 1) {
      const next = keys[i + 1];
      if (next && safeMs <= next.tMs) {
        seg = i;
        break;
      }
    }
    const a = keys[seg] ?? first;
    const b = keys[seg + 1] ?? last;
    const u = evalEasing(b.easing ?? 'linear', (safeMs - a.tMs) / Math.max(1e-5, b.tMs - a.tMs));
    const ax = resolveAnchorTargetX(a.laneT, ctx);
    const bx = resolveAnchorTargetX(b.laneT, ctx);
    rawX = ax.x + (bx.x - ax.x) * u;
    clampedToRunway = ax.clamped || bx.clamped;
    rawYOffset = (a.yOffsetPx ?? 0) + ((b.yOffsetPx ?? 0) - (a.yOffsetPx ?? 0)) * u;
  }

  const yRes = clampYOffsetBeneathCeiling(rawYOffset, ctx);
  return {
    worldX: rawX,
    yOffsetPx: yRes.yOffsetPx,
    airborneLiftPx: Math.max(0, -yRes.yOffsetPx),
    clampedToCeiling: yRes.clamped,
    clampedToRunway,
  };
}

export function resolveSlashPalette(
  profile: HeroVfxProfile = DEFAULT_HERO_VFX_PROFILE,
  tier: SlashVisualTier = 'base',
): ResolvedSlashPalette {
  if (tier === 'whiff') {
    return {
      tier,
      coreHex: '#9c96ad',
      midHex: '#6c667d',
      rimHex: '#524d63',
      trailHex: '#2e2b3b',
      glowHex: '#8e889c',
      glintHex: '#c6d4e1',
    };
  }
  if (tier === 'graze') {
    return {
      tier,
      coreHex: '#f0d7a8',
      midHex: '#d49a52',
      rimHex: '#a36f33',
      trailHex: '#5e3b19',
      glowHex: '#d49a52',
      glintHex: '#f2c14e',
    };
  }
  if (tier === 'hero_overdrive') {
    return {
      tier,
      coreHex: '#ffffff',
      midHex: '#f8fafc',
      rimHex: profile.critRim,
      trailHex: profile.critGlow,
      glowHex: profile.critGlow,
      glintHex: profile.finisherGlintHex,
    };
  }
  return {
    tier: 'base',
    coreHex: profile.basePalette.coreHex,
    midHex: profile.basePalette.edgeHex,
    rimHex: profile.basePalette.edgeHex,
    trailHex: profile.basePalette.trailHex,
    glowHex: profile.basePalette.glowHex,
    glintHex: profile.finisherGlintHex,
  };
}
