import { ARENA_FLOOR_Y } from '../../../data/biomes.ts';
import type {
  AnimEasingId,
  WeaponAnimClip,
  WeaponAnimKeyframe,
  WeaponClipPhase,
} from '../anim_clip.ts';
import { ARCHETYPE_SPECS } from '../skeleton_specs.ts';
import type { SkeletonArchetypeId } from '../skeleton_types.ts';
import type { WeaponPerspectiveState } from '../weapon_states.ts';
import { BOW_CRIT_CLIP } from './bow_clips.ts';
import { type ContractLanePreset, getSafeCeilingY } from './clip_contracts.ts';

export const BOW_HERESY_PREFIX_END_MS = 995;
export const BOW_HERESY_ARROW1_LAUNCH_MS = 540;
export const BOW_HERESY_HIT1_ABS_MS = 800;
export const BOW_HERESY_ARROW2_LAUNCH_MS = 970;
export const BOW_HERESY_HIT2_ABS_MS = 1230;
export const BOW_HERESY_TRISHOT_DRAW_START_MS = 1120;
export const BOW_HERESY_TRISHOT_RELEASE_MS = 1520;
export const BOW_HERESY_RAIN_SPLIT_MS = 1880;
export const BOW_HERESY_RAIN_FIRST_LAND_MS = 2090;
export const BOW_HERESY_HIT3_ABS_MS = 2090;
export const BOW_HERESY_CROUCH_START_MS = 1940;
export const BOW_HERESY_LEAP_START_MS = 2100;
export const BOW_HERESY_HOVER_START_MS = 2520;
export const BOW_HERESY_OVERDRAW_START_MS = 2560;
export const BOW_HERESY_GLINT_START_MS = 2860;
export const BOW_HERESY_GLINT_END_MS = 3200;
export const BOW_HERESY_NUKE_RELEASE_MS = 3220;
export const BOW_HERESY_NUKE_FLIGHT_MS = 160;
export const BOW_HERESY_RAIN_LAST_LAND_MS = 3270;
export const BOW_HERESY_DROP_START_MS = 3320;
export const BOW_HERESY_HIT4_ABS_MS = 3380;
export const BOW_HERESY_LAND_MS = 3500;
export const BOW_HERESY_COMPRESS_END_MS = 3600;
export const BOW_HERESY_BACKHOP_START_MS = 3600;
export const BOW_HERESY_BACKHOP_END_MS = 3940;
export const BOW_HERESY_HOME_COMPRESS_END_MS = 4060;
export const BOW_HERESY_DURATION_MS = 5600;

export const BOW_HERESY_HOVER_LIFT_DESKTOP_PX = 110;
export const BOW_HERESY_HOVER_LIFT_PORTRAIT_PX = 90;
export const BOW_HERESY_BLAST_DURATION_MS = 360;
export const BOW_HERESY_CRATER_DURATION_MS = 920;
export const BOW_HERESY_CATCH_FOOTING_MS = 340;
export const BOW_HERESY_SKIP_PEAK_DESKTOP_PX = 9.5;
export const BOW_HERESY_SKIP_PEAK_PORTRAIT_PX = 6.5;
export const BOW_HERESY_BOUNCE_TRAVEL_FRAC = 0.55;
export const BOW_HERESY_HIT2_SNAP_DESKTOP_PX: Readonly<Record<SkeletonArchetypeId, number>> = { Humanoid: 18, ClockworkConstruct: 18, FloatingCaster: 18, HeavyBrute: 11, ColossalPinnacle: 5 };
export const BOW_HERESY_HIT2_SNAP_PORTRAIT_PX: Readonly<Record<SkeletonArchetypeId, number>> = { Humanoid: 9, ClockworkConstruct: 9, FloatingCaster: 9, HeavyBrute: 6, ColossalPinnacle: 3 };
export const BOW_HERESY_RAIN_PUSH_DESKTOP_PX: Readonly<Record<SkeletonArchetypeId, number>> = { Humanoid: 32, ClockworkConstruct: 32, FloatingCaster: 32, HeavyBrute: 20, ColossalPinnacle: 10 };
export const BOW_HERESY_RAIN_PUSH_PORTRAIT_PX: Readonly<Record<SkeletonArchetypeId, number>> = { Humanoid: 16, ClockworkConstruct: 16, FloatingCaster: 16, HeavyBrute: 10, ColossalPinnacle: 5 };
export const BOW_HERESY_SKID_TARGET_DESKTOP_PX: Readonly<Record<SkeletonArchetypeId, number>> = { Humanoid: 62, ClockworkConstruct: 62, FloatingCaster: 62, HeavyBrute: 34, ColossalPinnacle: 16 };
export const BOW_HERESY_SKID_TARGET_PORTRAIT_PX: Readonly<Record<SkeletonArchetypeId, number>> = { Humanoid: 28, ClockworkConstruct: 28, FloatingCaster: 28, HeavyBrute: 16, ColossalPinnacle: 8 };

export interface BowHeresyHoverPlan {
  readonly safeCeilingY: number; readonly maxSafeLiftPx: number;
  readonly hoverLiftPx: number; readonly hoverOffsetX: number;
}
export interface BowHeresyRainWaveEntry {
  readonly index: number; readonly waveIndex: number; readonly launchMs: number;
  readonly flightMs: number; readonly arrivalMs: number; readonly laneFrac: number; readonly hitsBody: boolean;
}
export interface BowHeresyNukeCurveSample {
  readonly posU: number; readonly speedRatio: number; readonly isHanging: boolean;
}

const clampUnit = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);

export function computeBowHeresyHoverPlan(input: {
  readonly attackerArchetype: SkeletonArchetypeId; readonly lanePreset: ContractLanePreset;
}): BowHeresyHoverPlan {
  const safeCeilingY = getSafeCeilingY(input.lanePreset); const spec = ARCHETYPE_SPECS[input.attackerArchetype];
  const headroom = spec.pelvisHeightPx + spec.torsoLengthPx + spec.neckLengthPx + spec.headRyPx + spec.crownExtraPx + (spec.isFloating ? spec.hoverBasePx : 0) + 10;
  const maxSafeLiftPx = Math.max(24, ARENA_FLOOR_Y - safeCeilingY - headroom);
  const rawLift = input.lanePreset === 'portrait' ? BOW_HERESY_HOVER_LIFT_PORTRAIT_PX : BOW_HERESY_HOVER_LIFT_DESKTOP_PX;
  return { safeCeilingY, maxSafeLiftPx, hoverLiftPx: Math.min(rawLift, maxSafeLiftPx), hoverOffsetX: input.lanePreset === 'portrait' ? 38 : 76 };
}

export function sampleBowHeresyLeapProgress(rawU: number): number {
  const u = clampUnit(rawU);
  return 1 - Math.pow(1 - u, 4);
}

// Fast linear-accelerating 1.5x Sky-Nuke trajectory (160ms total flight, 1.22x speed ratio, zero mid-air stall)
export function sampleBowHeresyNukeCurve(rawU: number): BowHeresyNukeCurveSample {
  const u = clampUnit(rawU);
  return { posU: 0.9 * u + 0.1 * u * u, speedRatio: 0.9 + 0.2 * u, isHanging: false };
}

const RAIN_MISS_FRACS: readonly number[] = [-1.0, -0.88, -0.76, -0.64, -0.52, -0.4, -0.29, -0.21, 0.38, 0.58, 0.79, 1.0];

export function computeBowHeresyRainWaveSchedule(count = 30): readonly BowHeresyRainWaveEntry[] {
  const entries: BowHeresyRainWaveEntry[] = [];
  const leadFlight = BOW_HERESY_RAIN_FIRST_LAND_MS - BOW_HERESY_RAIN_SPLIT_MS;
  const firstFollowLaunch = BOW_HERESY_RAIN_SPLIT_MS + 34;
  const lastLaunch = BOW_HERESY_RAIN_LAST_LAND_MS - leadFlight;
  const span = Math.max(1, lastLaunch - firstFollowLaunch);
  let missCursor = 0;
  let bodyCursor = 0;
  for (let i = 0; i < count; i += 1) {
    if (i === 0) {
      entries.push({
        index: 0, waveIndex: 0, launchMs: BOW_HERESY_RAIN_SPLIT_MS, flightMs: leadFlight,
        arrivalMs: BOW_HERESY_RAIN_FIRST_LAND_MS, laneFrac: 0, hitsBody: true,
      });
      continue;
    }
    const waveIndex = Math.floor(i / 3);
    const followU = count > 2 ? (i - 1) / (count - 2) : 1;
    const jitter = i === count - 1 ? 0 : (((i * 11) % 3) - 1) * 9;
    const rawLaunch = Math.floor(firstFollowLaunch + followU * span + jitter);
    const flightMs = i === count - 1 ? leadFlight : 196 + ((i * 17) % 22);
    const launchMs = Math.max(BOW_HERESY_RAIN_FIRST_LAND_MS + 20 - flightMs, Math.min(BOW_HERESY_RAIN_LAST_LAND_MS - flightMs, rawLaunch));
    const arrivalMs = i === count - 1 ? BOW_HERESY_RAIN_LAST_LAND_MS : launchMs + flightMs;
    const hitsBody = i === count - 1 || (i % 5 !== 1 && i % 5 !== 3);
    const laneFrac = hitsBody
      ? (((bodyCursor++ * 5) % 7) - 3) * 0.06
      : RAIN_MISS_FRACS[(missCursor++ * 5) % RAIN_MISS_FRACS.length]!;
    entries.push({ index: i, waveIndex, launchMs: arrivalMs - flightMs, flightMs, arrivalMs, laneFrac, hitsBody });
  }
  return entries;
}

const HUMANOID_UPPER_ARM = 8.4;
const HUMANOID_FORE_ARM = 8.2;
const HUMANOID_PELVIS_H = 18;
const HUMANOID_TORSO_L = 12;
const HUMANOID_FRONT_SH_X = -4.8;
const HUMANOID_BACK_SH_X = 4.3;
const HUMANOID_SH_Y = 1.2;

interface BowHeresyKeyInput {
  readonly tMs: number;
  readonly phase: WeaponClipPhase;
  readonly easing?: AnimEasingId | undefined;
  readonly rootOffsetX: number;
  readonly pelvisDropPx: number;
  readonly torsoLeanRad: number;
  readonly headNodRad: number;
  readonly frontShAngRad: number;
  readonly elbowFlexRad: number;
  readonly wristOffsetRad?: number | undefined;
  readonly bowArmPitchRad: number;
  readonly bowElbowFlexRad: number;
  readonly perspectiveState?: WeaponPerspectiveState | undefined;
  readonly trailActive: boolean;
  readonly allowOverheadReach?: boolean | undefined;
  readonly allowFullExtension?: boolean | undefined;
  readonly expressiveSwing?: boolean | undefined;
  readonly clothSwayBias: number;
}

// Forward-kinematics warbow builder supporting full-arm behind-torso high aerial overdraw (VIOL 0)
function bowHeresyKf(k: BowHeresyKeyInput): WeaponAnimKeyframe {
  const pelvisY = -HUMANOID_PELVIS_H + k.pelvisDropPx;
  const chestX = k.rootOffsetX + Math.sin(k.torsoLeanRad) * HUMANOID_TORSO_L;
  const chestY = pelvisY - Math.cos(k.torsoLeanRad) * HUMANOID_TORSO_L;
  const shX = chestX + HUMANOID_FRONT_SH_X;
  const shY = chestY + HUMANOID_SH_Y;

  const shAng = Math.max(-2.35, Math.min(2.55, k.frontShAngRad));
  const elbowFlex = Math.max(0.26, Math.min(2.36, k.elbowFlexRad));
  const effForeAng = shAng + elbowFlex;
  const mainX = shX + Math.sin(shAng) * HUMANOID_UPPER_ARM + Math.sin(effForeAng) * HUMANOID_FORE_ARM;
  const mainY = shY + Math.cos(shAng) * HUMANOID_UPPER_ARM + Math.cos(effForeAng) * HUMANOID_FORE_ARM;
  const foreAxis = Math.PI * 0.5 - effForeAng;
  const clampedWrist = Math.max(-0.14, Math.min(0.14, k.wristOffsetRad ?? 0));
  const weaponAngleRad = foreAxis + clampedWrist;

  const backShX = chestX + HUMANOID_BACK_SH_X;
  const backShY = chestY + HUMANOID_SH_Y;
  const bowFlex = Math.max(0.22, Math.min(1.86, k.bowElbowFlexRad));
  const bowDist = Math.sqrt(
    HUMANOID_UPPER_ARM * HUMANOID_UPPER_ARM +
      HUMANOID_FORE_ARM * HUMANOID_FORE_ARM +
      2 * HUMANOID_UPPER_ARM * HUMANOID_FORE_ARM * Math.cos(bowFlex),
  );
  const offX = backShX + Math.cos(k.bowArmPitchRad) * bowDist - k.rootOffsetX;
  const offY = backShY + Math.sin(k.bowArmPitchRad) * bowDist;

  return {
    tMs: k.tMs,
    phase: k.phase,
    easing: k.easing,
    rootOffsetX: k.rootOffsetX,
    pelvisDropPx: k.pelvisDropPx,
    torsoLeanRad: k.torsoLeanRad,
    headNodRad: k.headNodRad,
    weaponPivotLocalX: mainX - k.rootOffsetX,
    weaponPivotLocalY: mainY,
    offHandLocalX: offX,
    offHandLocalY: offY,
    weaponAngleRad,
    gripMainDist: 0,
    gripOffDist: null,
    handSlide: 0,
    perspectiveState: k.perspectiveState ?? 'profile',
    trailActive: k.trailActive,
    allowFloorContact: false,
    allowFloorBurial: false,
    allowOverheadReach: k.allowOverheadReach ?? true,
    allowFullExtension: k.allowFullExtension ?? true,
    expressiveSwing: k.expressiveSwing,
    clothSwayBias: k.clothSwayBias,
  };
}

function bowHeresyIdleAnchorKf(tMs: number, phase: WeaponClipPhase, easing?: AnimEasingId): WeaponAnimKeyframe {
  return bowHeresyKf({
    tMs,
    phase,
    easing,
    rootOffsetX: 0,
    pelvisDropPx: 1.9,
    torsoLeanRad: 0.05,
    headNodRad: 0.02,
    frontShAngRad: 0.18,
    elbowFlexRad: 1.38,
    bowArmPitchRad: 0.34,
    bowElbowFlexRad: 0.28,
    trailActive: false,
    allowFullExtension: false,
    clothSwayBias: 0.14,
  });
}

const BOW_HERESY_PREFIX_KEYS: readonly WeaponAnimKeyframe[] = BOW_CRIT_CLIP.keyframes.filter(
  (k) => k.tMs <= BOW_HERESY_PREFIX_END_MS,
);

const BOW_HERESY_POST_PREFIX_KEYS: readonly WeaponAnimKeyframe[] = [
  bowHeresyKf({
    tMs: BOW_HERESY_TRISHOT_DRAW_START_MS, phase: 'anticipation', easing: 'easeOutQuad',
    rootOffsetX: -0.3, pelvisDropPx: 2.05, torsoLeanRad: -0.02, headNodRad: -0.14,
    frontShAngRad: 1.04, elbowFlexRad: 0.5, bowArmPitchRad: -0.34, bowElbowFlexRad: 1.56,
    trailActive: false, expressiveSwing: true, clothSwayBias: 0.45,
  }),
  bowHeresyKf({
    tMs: 1310, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: -0.6, pelvisDropPx: 2.15, torsoLeanRad: -0.09, headNodRad: -0.26,
    frontShAngRad: -0.38, elbowFlexRad: 1.88, bowArmPitchRad: -0.68, bowElbowFlexRad: 0.34,
    trailActive: false, expressiveSwing: true, clothSwayBias: 1.15,
  }),
  bowHeresyKf({
    tMs: 1500, phase: 'anticipation', easing: 'easeOutQuad',
    rootOffsetX: -0.85, pelvisDropPx: 2.25, torsoLeanRad: -0.14, headNodRad: -0.3,
    frontShAngRad: -0.78, elbowFlexRad: 2.18, bowArmPitchRad: -0.82, bowElbowFlexRad: 0.24,
    trailActive: false, expressiveSwing: true, clothSwayBias: 1.65,
  }),
  bowHeresyKf({
    tMs: BOW_HERESY_TRISHOT_RELEASE_MS + 15, phase: 'swingArc', easing: 'easeOutExpo',
    rootOffsetX: -1.1, pelvisDropPx: 2.3, torsoLeanRad: -0.16, headNodRad: -0.3,
    frontShAngRad: -0.94, elbowFlexRad: 1.98, bowArmPitchRad: -0.84, bowElbowFlexRad: 0.24,
    trailActive: true, expressiveSwing: true, clothSwayBias: 2.1,
  }),
  bowHeresyKf({
    tMs: 1760, phase: 'followThrough', easing: 'easeOutQuad',
    rootOffsetX: -0.45, pelvisDropPx: 2.1, torsoLeanRad: -0.04, headNodRad: -0.18,
    frontShAngRad: -0.54, elbowFlexRad: 1.72, bowArmPitchRad: -0.44, bowElbowFlexRad: 0.36,
    trailActive: false, expressiveSwing: true, clothSwayBias: 1.1,
  }),
  bowHeresyKf({
    tMs: BOW_HERESY_CROUCH_START_MS, phase: 'crouch', easing: 'easeInOutCubic',
    rootOffsetX: -0.2, pelvisDropPx: 2.9, torsoLeanRad: 0.14, headNodRad: 0.08,
    frontShAngRad: 0.24, elbowFlexRad: 1.44, bowArmPitchRad: 0.3, bowElbowFlexRad: 0.52,
    trailActive: false, allowFullExtension: false, clothSwayBias: 0.65,
  }),
  bowHeresyKf({
    tMs: BOW_HERESY_LEAP_START_MS, phase: 'crouch', easing: 'easeInOutCubic',
    rootOffsetX: -0.1, pelvisDropPx: 4.1, torsoLeanRad: 0.18, headNodRad: 0.06,
    frontShAngRad: 0.18, elbowFlexRad: 1.54, bowArmPitchRad: 0.36, bowElbowFlexRad: 0.62,
    trailActive: false, allowFullExtension: false, clothSwayBias: 1.2,
  }),
  bowHeresyKf({
    tMs: 2310, phase: 'swingArc', easing: 'easeOutQuad',
    rootOffsetX: 0, pelvisDropPx: 1.4, torsoLeanRad: 0.16, headNodRad: 0.18,
    frontShAngRad: 0.68, elbowFlexRad: 1.18, bowArmPitchRad: 0.34, bowElbowFlexRad: 0.56,
    trailActive: true, expressiveSwing: true, clothSwayBias: 2.8,
  }),
  bowHeresyKf({
    tMs: BOW_HERESY_HOVER_START_MS, phase: 'anticipation', easing: 'easeOutQuad',
    rootOffsetX: 0, pelvisDropPx: 1.6, torsoLeanRad: 0.2, headNodRad: 0.24,
    frontShAngRad: 0.85, elbowFlexRad: 0.62, bowArmPitchRad: 0.36, bowElbowFlexRad: 1.38,
    trailActive: false, expressiveSwing: true, clothSwayBias: 1.6,
  }),
  bowHeresyKf({
    tMs: 2650, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: -0.25, pelvisDropPx: 1.72, torsoLeanRad: 0.22, headNodRad: 0.26,
    frontShAngRad: -0.68, elbowFlexRad: 1.56, bowArmPitchRad: 0.4, bowElbowFlexRad: 0.48,
    trailActive: false, expressiveSwing: true, clothSwayBias: 2.0,
  }),
  bowHeresyKf({
    tMs: 2790, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: -0.55, pelvisDropPx: 1.82, torsoLeanRad: 0.24, headNodRad: 0.28,
    frontShAngRad: -1.58, elbowFlexRad: 1.04, bowArmPitchRad: 0.48, bowElbowFlexRad: 0.28,
    trailActive: false, expressiveSwing: true, clothSwayBias: 2.45,
  }),
  bowHeresyKf({
    tMs: 2960, phase: 'anticipation', easing: 'easeInOutCubic',
    rootOffsetX: -0.78, pelvisDropPx: 1.88, torsoLeanRad: 0.25, headNodRad: 0.3,
    frontShAngRad: -1.78, elbowFlexRad: 0.3, bowArmPitchRad: 0.5, bowElbowFlexRad: 0.24,
    trailActive: false, expressiveSwing: true, clothSwayBias: 2.9,
  }),
  bowHeresyKf({
    tMs: BOW_HERESY_GLINT_END_MS, phase: 'anticipation', easing: 'linear',
    rootOffsetX: -0.9, pelvisDropPx: 1.92, torsoLeanRad: 0.25, headNodRad: 0.31,
    frontShAngRad: -1.78, elbowFlexRad: 0.28, bowArmPitchRad: 0.5, bowElbowFlexRad: 0.22,
    trailActive: false, expressiveSwing: true, clothSwayBias: 3.25,
  }),
  bowHeresyKf({
    tMs: BOW_HERESY_NUKE_RELEASE_MS + 20, phase: 'swingArc', easing: 'easeOutExpo',
    rootOffsetX: -1.1, pelvisDropPx: 2.0, torsoLeanRad: 0.16, headNodRad: 0.24,
    frontShAngRad: -1.8, elbowFlexRad: 0.28, bowArmPitchRad: 0.44, bowElbowFlexRad: 0.24,
    trailActive: true, expressiveSwing: true, clothSwayBias: 3.5,
  }),
  bowHeresyKf({
    tMs: BOW_HERESY_DROP_START_MS, phase: 'followThrough', easing: 'easeOutQuad',
    rootOffsetX: -0.5, pelvisDropPx: 1.8, torsoLeanRad: 0.14, headNodRad: 0.2,
    frontShAngRad: -1.28, elbowFlexRad: 0.96, bowArmPitchRad: 0.38, bowElbowFlexRad: 0.34,
    trailActive: false, expressiveSwing: true, clothSwayBias: 2.1,
  }),
  bowHeresyKf({
    tMs: 3420, phase: 'followThrough', easing: 'easeInOutCubic',
    rootOffsetX: -0.15, pelvisDropPx: 1.7, torsoLeanRad: 0.14, headNodRad: 0.12,
    frontShAngRad: -0.35, elbowFlexRad: 1.48, bowArmPitchRad: 0.38, bowElbowFlexRad: 0.42,
    trailActive: false, expressiveSwing: true, clothSwayBias: 1.35,
  }),
  bowHeresyKf({
    tMs: BOW_HERESY_LAND_MS, phase: 'land', easing: 'easeInOutCubic',
    rootOffsetX: 0, pelvisDropPx: 3.8, torsoLeanRad: 0.18, headNodRad: 0.08,
    frontShAngRad: 0.14, elbowFlexRad: 1.48, bowArmPitchRad: 0.4, bowElbowFlexRad: 0.4,
    trailActive: false, allowFullExtension: false, clothSwayBias: 0.9,
  }),
  bowHeresyKf({
    tMs: BOW_HERESY_BACKHOP_START_MS, phase: 'crouch', easing: 'easeOutQuad',
    rootOffsetX: 0, pelvisDropPx: 3.4, torsoLeanRad: 0.16, headNodRad: 0.05,
    frontShAngRad: 0.16, elbowFlexRad: 1.46, bowArmPitchRad: 0.38, bowElbowFlexRad: 0.36,
    trailActive: false, allowFullExtension: false, clothSwayBias: 0.6,
  }),
  bowHeresyKf({
    tMs: 3770, phase: 'backHop', easing: 'easeInOutCubic',
    rootOffsetX: 0, pelvisDropPx: 1.5, torsoLeanRad: 0.14, headNodRad: 0.04,
    frontShAngRad: -0.18, elbowFlexRad: 1.52, bowArmPitchRad: 0.32, bowElbowFlexRad: 0.38,
    trailActive: false, expressiveSwing: true, clothSwayBias: -1.8,
  }),
  bowHeresyKf({
    tMs: BOW_HERESY_BACKHOP_END_MS, phase: 'land', easing: 'easeInOutCubic',
    rootOffsetX: 0, pelvisDropPx: 3.2, torsoLeanRad: 0.12, headNodRad: 0.04,
    frontShAngRad: 0.14, elbowFlexRad: 1.44, bowArmPitchRad: 0.36, bowElbowFlexRad: 0.32,
    trailActive: false, allowFullExtension: false, clothSwayBias: 0.75,
  }),
  bowHeresyKf({
    tMs: BOW_HERESY_HOME_COMPRESS_END_MS, phase: 'land', easing: 'easeOutQuad',
    rootOffsetX: 0, pelvisDropPx: 2.1, torsoLeanRad: 0.06, headNodRad: 0.02,
    frontShAngRad: 0.18, elbowFlexRad: 1.38, bowArmPitchRad: 0.34, bowElbowFlexRad: 0.28,
    trailActive: false, allowFullExtension: false, clothSwayBias: 0.25,
  }),
  bowHeresyIdleAnchorKf(4600, 'land', 'easeInOutCubic'),
  bowHeresyIdleAnchorKf(BOW_HERESY_DURATION_MS, 'land', 'easeOutQuad'),
];

export const BOW_HERESY_CRIT_CLIP: WeaponAnimClip = {
  id: 'bow_heresy_crit',
  verdictKey: 'heresy_crit',
  durationMs: BOW_HERESY_DURATION_MS,
  weaponCues: [{ tMs: 0, mainSlot: 'bow', swapSpeed: 'standard', swapFx: 'none' }],
  anchorTrack: {
    keyframes: [
      { tMs: 0, laneT: 0 },
      { tMs: BOW_HERESY_DURATION_MS, laneT: 0 },
    ],
  },
  keyframes: [...BOW_HERESY_PREFIX_KEYS, ...BOW_HERESY_POST_PREFIX_KEYS],
};
