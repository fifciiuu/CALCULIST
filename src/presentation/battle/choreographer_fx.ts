import type { DamageType, WeaponId } from '../../core/combat/combat_types.ts';
import type { ActionHit, ActionScript } from '../../core/timing/action_schema.ts';
import { getWeaponById } from '../../data/weapons.ts';
import { GLOW_SWAP_STANDARD_MS } from '../physics/anatomy_constraints.ts';
import {
  type FlinchFootworkSample,
  type FlinchHitWeight,
  sampleFlinchFootwork,
} from '../physics/footwork_solver.ts';
import {
  type AirborneParams,
  type AirborneSample,
  computeLandingFeedback,
  computeLandingKineticEnergy,
  computeTotalMassKg,
  sampleAirborneTrajectory,
  solveAirborneParams,
} from '../physics/kinematics_solver.ts';
import {
  APEX_STALL_GRAVITY_SCALE,
  APEX_STALL_VELOCITY_PX_S,
  FORCE_TIER_BETA,
  HEROIC_GRAVITY_PX_S2,
  LAUNCH_MASS_EXPONENT,
  REFERENCE_MASS_KG,
} from '../physics/physics_types.ts';
import type { WeaponClipRegistrySlot } from '../render/clips/clip_registry.ts';
import { snapPx } from '../render/compositor.ts';
import {
  type MeleePosePhase,
  type MeleeWeaponId,
  evaluateDefenderReactionPose,
  evaluateMeleeActionPose,
  evaluateMeleeStancePose,
  isMeleeWeaponId,
} from '../render/melee_poses.ts';
import {
  ARCHETYPE_SPECS,
  type JointPose,
  type SkeletonArchetypeId,
  type SkeletonRig,
} from '../render/skeletons.ts';
import type { DodgeGhostState, MeleeActionRequest, MeleeVerdict } from './battle_types.ts';
import {
  BLADE_FX_SPARK_TAIL_MS,
  resolveSlashStyle,
  spawnAirPullParticle,
  spawnBladeDissolveSparks,
  spawnDamageFloater,
  spawnGroundDustFx,
  spawnImpactSparksFx,
} from './combat_fx_emitters.ts';
import {
  DEATH_FREEZE_MS,
  DODGE_GHOST_DECAY_MS,
  type ProgressiveDodgeTracker,
  type TragicCollapseTracker,
  stepProgressiveDodge,
  stepTragicCollapse,
} from './dodge_death.ts';

export const HIT_FLASH_DURATION_MS = 80;
export const RAPID_HIT_FLASH_DECAY_MS = 45;
export const RAPID_HIT_DARK_GAP_MS = 16;
export const LETHAL_HITSTOP_MS = DEATH_FREEZE_MS;
export const MAX_SHAKE_PX = 7;
export const POST_RETURN_STANDUP_DELAY_MS = 200;
export const EQUIP_SWAP_DURATION_MS = GLOW_SWAP_STANDARD_MS;
export const VICTORY_FLOURISH_DURATION_MS = 900;
export const LAUNCH_LANDING_COMPRESS_MS = 135;

export {
  BLADE_FX_SPARK_TAIL_MS,
  DODGE_GHOST_DECAY_MS,
  resolveSlashStyle,
  spawnAirPullParticle,
  spawnBladeDissolveSparks,
  spawnDamageFloater,
  spawnGroundDustFx,
  spawnImpactSparksFx,
};

export interface HitFlashTracker {
  lockedToHitstop: boolean;
  postFreezeRemainingMs: number;
  maxPostFreezeMs: number;
  darkGapRemainingMs: number;
  damageType: DamageType;
}

export interface FlinchTracker {
  tier: 0 | 1 | 2 | 3;
  hitWeight: FlinchHitWeight;
  elapsedMs: number;
  durationMs: number;
  remainingMs: number;
  knockbackDir: 1 | -1;
  totalMassKg: number;
  basePose: JointPose | null;
  soleDustFired: boolean;
  heelDustFired: boolean;
  triggerCount: number;
  readonly sampleScratch: FlinchFootworkSample;
}

export interface VerticalLaunchTracker {
  active: boolean;
  phase: 'air' | 'landing_compress' | 'floor_down' | 'stand_up';
  elapsedMs: number;
  airDurationMs: number;
  peakHeightPx: number;
  landingEk: number;
  postReturnWaitMs: number;
  standUpDurationMs: number;
  lethal: boolean;
  airborneParams: AirborneParams | null;
  readonly airborneScratch: AirborneSample;
}

export function createHitFlashTracker(): HitFlashTracker {
  return {
    lockedToHitstop: false,
    postFreezeRemainingMs: 0,
    maxPostFreezeMs: HIT_FLASH_DURATION_MS,
    darkGapRemainingMs: 0,
    damageType: 'PHYSICAL',
  };
}

export function createFlinchTracker(): FlinchTracker {
  return {
    tier: 0,
    hitWeight: 'normal',
    elapsedMs: 0,
    durationMs: 0,
    remainingMs: 0,
    knockbackDir: 1,
    totalMassKg: 75,
    basePose: null,
    soleDustFired: false,
    heelDustFired: false,
    triggerCount: 0,
    sampleScratch: sampleFlinchFootwork('Humanoid', 'normal', 0, 210, 1, 75),
  };
}

export function clearFlinchTracker(flinch: FlinchTracker): void {
  flinch.tier = 0; flinch.elapsedMs = 0; flinch.durationMs = 0; flinch.remainingMs = 0;
  flinch.basePose = null; flinch.soleDustFired = false; flinch.heelDustFired = false;
}

export function createVerticalLaunchTracker(): VerticalLaunchTracker {
  return {
    active: false,
    phase: 'air',
    elapsedMs: 0,
    airDurationMs: 480,
    peakHeightPx: 18,
    landingEk: 0,
    postReturnWaitMs: 0,
    standUpDurationMs: 180,
    lethal: false,
    airborneParams: null,
    airborneScratch: {
      offsetY: 0,
      vy: 0,
      phase: 'landed',
      bodyPitchRad: 0,
      impactVelocityPxS: 0,
      landingEk: 0,
      totalDurationMs: 0,
    },
  };
}

export interface LiveActionState {
  readonly request: MeleeActionRequest;
  readonly script: ActionScript;
  readonly clipSlot: WeaponClipRegistrySlot | null;
  readonly damageType: DamageType;
  readonly hitDamages: readonly number[];
  readonly dashX: number;
  readonly totalDurationMs: number;
  elapsedMs: number;
  firedHitIndices: Set<number>;
  whiffVisualFired: boolean;
  pushOffDustFired: boolean;
  landingDustFired: boolean;
  dashDustFired: boolean;
  heroReturnedHome: boolean;
  returningHome: boolean;
  airPullAccumMs: number;
  lastPoseKey: string;
}

export function createLiveActionState(
  request: MeleeActionRequest,
  script: ActionScript,
  clipSlot: WeaponClipRegistrySlot | null,
  damageType: DamageType,
  rawDamage: number,
  dashX: number,
  totalDurationMs: number,
): LiveActionState {
  return {
    request,
    script,
    clipSlot,
    damageType,
    hitDamages: splitDamageByWeights(rawDamage, script.hits),
    dashX,
    totalDurationMs,
    elapsedMs: 0,
    firedHitIndices: new Set<number>(),
    whiffVisualFired: false,
    pushOffDustFired: false,
    landingDustFired: false,
    dashDustFired: false,
    heroReturnedHome: false,
    returningHome: false,
    airPullAccumMs: 0,
    lastPoseKey: '',
  };
}

export function triggerHitFlash(
  tracker: HitFlashTracker,
  damageType: DamageType,
  lockToHitstop: boolean,
  isRapidSetupHit: boolean,
): void {
  const wasActive = tracker.lockedToHitstop || tracker.postFreezeRemainingMs > 0;
  const decayMs = isRapidSetupHit ? RAPID_HIT_FLASH_DECAY_MS : HIT_FLASH_DURATION_MS;
  tracker.damageType = damageType;
  tracker.lockedToHitstop = lockToHitstop;
  tracker.maxPostFreezeMs = decayMs;
  tracker.postFreezeRemainingMs = decayMs;
  tracker.darkGapRemainingMs = isRapidSetupHit && wasActive ? RAPID_HIT_DARK_GAP_MS : 0;
}

export function stepHitFlash(
  tracker: HitFlashTracker,
  displayDtMs: number,
  simDtMs: number,
  hitstopActive: boolean,
): void {
  if (tracker.darkGapRemainingMs > 0 && displayDtMs > 0) {
    tracker.darkGapRemainingMs = Math.max(0, tracker.darkGapRemainingMs - displayDtMs);
    return;
  }
  if (hitstopActive && tracker.lockedToHitstop) return;
  if (!hitstopActive && tracker.lockedToHitstop) tracker.lockedToHitstop = false;
  if (simDtMs > 0 && tracker.postFreezeRemainingMs > 0) {
    tracker.postFreezeRemainingMs = Math.max(0, tracker.postFreezeRemainingMs - simDtMs);
  }
}

export function getScriptForVerdict(weaponId: WeaponId, verdict: MeleeVerdict): ActionScript {
  const def = getWeaponById(weaponId);
  if (verdict === 'Crit') return def.critScript;
  if (verdict === 'Graze') return def.grazeScript;
  if (verdict === 'Whiff') return def.whiffScript;
  if (verdict === 'Backlash') return def.backlashScript;
  return def.normalScript;
}

export function getFinisherGlintDurationMs(weaponId: WeaponId): number {
  if (weaponId === 'greatsword') return 500;
  if (weaponId === 'axe') return 400;
  if (weaponId === 'gauntlets' || weaponId === 'wand') return 390;
  return 380;
}

export function splitDamageByWeights(totalDamage: number, hits: readonly ActionHit[]): readonly number[] {
  if (hits.length === 0) return [];
  const safeTotal = Math.max(hits.length, Math.floor(totalDamage));
  const parts: number[] = [];
  let sum = 0;
  for (let i = 0; i < hits.length; i += 1) {
    const h = hits[i];
    if (!h) continue;
    if (i === hits.length - 1) parts.push(Math.max(1, safeTotal - sum));
    else {
      const part = Math.max(1, Math.floor(safeTotal * h.dmgWeight));
      parts.push(part);
      sum += part;
    }
  }
  return parts;
}

export function getHopHeightForArchetype(archetypeId: SkeletonArchetypeId): number {
  if (archetypeId === 'FloatingCaster') return 3.5;
  if (archetypeId === 'Humanoid') return 14;
  if (archetypeId === 'ClockworkConstruct') return 9;
  if (archetypeId === 'HeavyBrute') return 8;
  return 5;
}

export function getLaunchProfile(
  archetypeId: SkeletonArchetypeId,
): { readonly peakHeightPx: number; readonly airDurationMs: number } {
  if (archetypeId === 'ColossalPinnacle') return { peakHeightPx: 4, airDurationMs: 250 };
  if (archetypeId === 'HeavyBrute') return { peakHeightPx: 11, airDurationMs: 390 };
  return { peakHeightPx: 18, airDurationMs: 510 };
}

export function solveGauntletVerticalLaunchParams(
  archetypeId: SkeletonArchetypeId,
  totalMassKg: number,
): AirborneParams {
  const targetPeak = getLaunchProfile(archetypeId).peakHeightPx;
  const gAscent = HEROIC_GRAVITY_PX_S2;
  const gApexUp = APEX_STALL_GRAVITY_SCALE * gAscent;
  const hApex = (APEX_STALL_VELOCITY_PX_S * APEX_STALL_VELOCITY_PX_S) / (2 * gApexUp);
  const vy0Mag =
    targetPeak > hApex
      ? Math.sqrt(
          APEX_STALL_VELOCITY_PX_S * APEX_STALL_VELOCITY_PX_S + 2 * gAscent * (targetPeak - hApex),
        )
      : Math.sqrt(2 * gApexUp * Math.max(0.5, targetPeak));
  const liftImpulsePxS =
    (vy0Mag * Math.pow(Math.max(1, totalMassKg) / REFERENCE_MASS_KG, LAUNCH_MASS_EXPONENT)) /
    FORCE_TIER_BETA.crit;
  return solveAirborneParams({ totalMassKg, liftImpulsePxS, tier: 'crit' });
}

export function resolveHitFlashHex(tracker: HitFlashTracker): string | null {
  if (tracker.darkGapRemainingMs > 0) return null;
  if (!tracker.lockedToHitstop && tracker.postFreezeRemainingMs <= 0) return null;
  if (tracker.damageType === 'MAGIC') return '#3fd2e8';
  if (tracker.damageType === 'TRUE') {
    return tracker.lockedToHitstop || tracker.postFreezeRemainingMs > tracker.maxPostFreezeMs * 0.5
      ? '#ffffff'
      : '#e03c4b';
  }
  return '#ffffff';
}

export function resolveStrikeSwingAngle(weaponId: MeleeWeaponId, verdict: MeleeVerdict, hitIndex: number): number {
  if (weaponId === 'spear' || weaponId === 'greatsword' || weaponId === 'axe') return 0;
  if (weaponId === 'gauntlets') return verdict === 'Crit' && hitIndex === 3 ? -0.9 : 0;
  if (weaponId === 'sword' && verdict === 'Crit' && hitIndex === 1) return -0.35;
  return 0.62;
}

export interface BackHopStepContext {
  readonly attackerRig: SkeletonRig;
  readonly attackerHomeX: number;
  readonly dashX: number;
  readonly dashMs: number;
  readonly request: MeleeActionRequest;
  readonly recU: number;
  readonly idleIdx: number;
  readonly aimElevationRad: number;
  readonly pushOffDustFired: boolean;
  readonly landingDustFired: boolean;
  readonly setPhasePose: (phase: MeleePosePhase, hitIndex: number, idleIdx: number, blendMs: number) => void;
  readonly onGroundDust: (x: number, count: number, colorHex: string) => void;
}

export interface BackHopStepResult {
  readonly pushOffDustFired: boolean;
  readonly landingDustFired: boolean;
  readonly heroReturnedHome: boolean;
}

export function stepCoiledBackHopReturn(ctx: BackHopStepContext): BackHopStepResult {
  ctx.attackerRig.setFacing(1);
  if (ctx.dashMs <= 0) {
    ctx.attackerRig.setRootX(ctx.attackerHomeX);
    ctx.attackerRig.setAirborneLiftPx(0);
    ctx.attackerRig.setLegOverride(null);
    ctx.setPhasePose('idle', 0, ctx.idleIdx, 70);
    return { pushOffDustFired: ctx.pushOffDustFired, landingDustFired: ctx.landingDustFired, heroReturnedHome: true };
  }

  const crouchEnd = 0.14;
  const airEnd = 0.82;
  const arch = ctx.attackerRig.getArchetypeId();
  const portraitScale = Math.max(0.38, Math.min(1, Math.abs(ctx.dashX - ctx.attackerHomeX) / 58));
  const maxLift = getHopHeightForArchetype(arch) * portraitScale;

  if (ctx.recU < crouchEnd) {
    ctx.attackerRig.setRootX(ctx.dashX);
    ctx.attackerRig.setAirborneLiftPx(0);
    ctx.attackerRig.setLegOverride({ phase: 'crouch_load', phaseProgress: ctx.recU / crouchEnd });
    if (!ctx.pushOffDustFired) ctx.onGroundDust(ctx.dashX, 5, '#9b93a8');
    ctx.setPhasePose('backhop_crouch', 0, ctx.idleIdx, 40);
    return { pushOffDustFired: true, landingDustFired: ctx.landingDustFired, heroReturnedHome: false };
  }

  if (ctx.recU < airEnd) {
    const airU = (ctx.recU - crouchEnd) / (airEnd - crouchEnd);
    const easedX = 1 - (1 - airU) * (1 - airU);
    ctx.attackerRig.setRootX(ctx.dashX + (ctx.attackerHomeX - ctx.dashX) * easedX);
    const isFloating = ARCHETYPE_SPECS[arch].isFloating;
    ctx.attackerRig.setAirborneLiftPx(isFloating ? Math.sin(airU * Math.PI) * maxLift : 4 * airU * (1 - airU) * maxLift);
    if (airU < 0.22) {
      ctx.attackerRig.setLegOverride({ phase: 'toe_off', phaseProgress: airU / 0.22 });
    } else if (airU < 0.72) {
      ctx.attackerRig.setLegOverride({ phase: 'air_tuck', phaseProgress: (airU - 0.22) / 0.5 });
    } else {
      ctx.attackerRig.setLegOverride({ phase: 'landing_reach', phaseProgress: (airU - 0.72) / 0.28 });
    }
    ctx.setPhasePose('backhop_air', 0, ctx.idleIdx, 50);
    return { pushOffDustFired: ctx.pushOffDustFired, landingDustFired: ctx.landingDustFired, heroReturnedHome: false };
  }

  const landU = (ctx.recU - airEnd) / (1 - airEnd);
  const attackerMass = computeTotalMassKg(arch, 'medium', ctx.request.weaponId);
  const hopImpactVy = Math.sqrt(2 * 680 * Math.max(1, maxLift));
  const landingEk = computeLandingKineticEnergy(attackerMass, hopImpactVy);

  ctx.attackerRig.setRootX(ctx.attackerHomeX);
  ctx.attackerRig.setAirborneLiftPx(0);
  ctx.attackerRig.setLegOverride(
    ctx.recU > 0.96 ? null : { phase: 'landing_compress', phaseProgress: landU, landingEk },
  );
  if (!ctx.landingDustFired) ctx.onGroundDust(ctx.attackerHomeX, 7, '#9b93a8');
  ctx.setPhasePose(ctx.recU > 0.92 ? 'idle' : 'backhop_land', 0, ctx.idleIdx, 68);
  return { pushOffDustFired: ctx.pushOffDustFired, landingDustFired: true, heroReturnedHome: true };
}

export interface DefenderReactionContext {
  readonly rig: SkeletonRig;
  readonly homeX: number;
  readonly weaponId: WeaponId | null;
  readonly idleIdx: number;
  readonly heroReturnedHome: boolean;
  readonly attackerReturningHome: boolean;
  readonly flinch: FlinchTracker;
  readonly launch: VerticalLaunchTracker;
  readonly dodge: ProgressiveDodgeTracker;
  readonly collapse: TragicCollapseTracker;
  readonly dodgeGhosts: DodgeGhostState[];
  readonly onGroundDust: (x: number, count: number, colorHex: string) => void;
  readonly onAnvilDust?: ((x: number, landingEk: number) => void) | undefined;
  readonly onCameraShake: (ampPx: number, durationMs: number) => void;
  readonly onStartCollapse: (groundedFlat?: boolean) => void;
}

export function stepDefenderReactionState(ctx: DefenderReactionContext, simDt: number): void {
  const { rig, homeX, weaponId, idleIdx, dodge, launch, collapse, flinch } = ctx;

  if (dodge.active) {
    stepProgressiveDodge(
      dodge,
      rig,
      homeX,
      weaponId,
      ctx.dodgeGhosts,
      ctx.attackerReturningHome,
      idleIdx,
      simDt,
      ctx.onGroundDust,
    );
    return;
  }

  if (launch.active) {
    launch.elapsedMs += simDt;
    rig.setRootX(homeX);
    const arch = rig.getArchetypeId();
    if (launch.phase === 'air') {
      const airSample = launch.airborneParams
        ? sampleAirborneTrajectory(launch.airborneParams, launch.elapsedMs, launch.airborneScratch)
        : null;
      const u = Math.min(1, launch.elapsedMs / Math.max(1, launch.airDurationMs));
      const liftPx = airSample ? Math.max(0, -airSample.offsetY) : 4 * u * (1 - u) * launch.peakHeightPx;
      rig.setAirborneLiftPx(liftPx);
      const landed = airSample ? airSample.phase === 'landed' : u >= 1;
      if (!landed) {
        if (airSample) {
          if (airSample.phase === 'ascent') {
            rig.setLegOverride({ phase: 'toe_off', phaseProgress: Math.min(1, u / 0.35) });
          } else if (airSample.phase === 'apex') {
            rig.setLegOverride({ phase: 'air_tuck', phaseProgress: Math.min(1, Math.max(0, (u - 0.2) / 0.5)) });
          } else {
            rig.setLegOverride({ phase: 'landing_reach', phaseProgress: Math.min(1, Math.max(0, (u - 0.65) / 0.35)) });
          }
        } else if (u < 0.18) {
          rig.setLegOverride({ phase: 'toe_off', phaseProgress: u / 0.18 });
        } else if (u < 0.72) {
          rig.setLegOverride({ phase: 'air_tuck', phaseProgress: (u - 0.18) / 0.54 });
        } else {
          rig.setLegOverride({ phase: 'landing_reach', phaseProgress: (u - 0.72) / 0.28 });
        }
        return;
      }
      rig.setAirborneLiftPx(0);
      const feedback = computeLandingFeedback(launch.landingEk);
      if (ctx.onAnvilDust) ctx.onAnvilDust(homeX, launch.landingEk);
      else ctx.onGroundDust(homeX, Math.max(8, snapPx(8 + feedback.dustIntensity * 6)), '#c6d4e1');
      ctx.onCameraShake(Math.max(2, feedback.cameraThudPx), 100);
      if (launch.lethal) {
        launch.active = false;
        rig.setLegOverride(null);
        ctx.onStartCollapse(true);
        return;
      }
      launch.phase = 'landing_compress';
      launch.elapsedMs = 0;
      launch.postReturnWaitMs = 0;
      rig.setLegOverride({ phase: 'landing_compress', phaseProgress: 0, landingEk: launch.landingEk });
      return;
    }
    if (launch.phase === 'landing_compress') {
      const cu = Math.min(1, launch.elapsedMs / LAUNCH_LANDING_COMPRESS_MS);
      rig.setLegOverride({ phase: 'landing_compress', phaseProgress: cu, landingEk: launch.landingEk });
      if (cu >= 1) {
        launch.phase = 'floor_down';
        launch.elapsedMs = 0;
        rig.setLegOverride(null);
        rig.setCollapseProgress(arch === 'ColossalPinnacle' ? 0.18 : 0.62);
        rig.setCustomPose(evaluateDefenderReactionPose(arch, 'floor_down', idleIdx), 50);
      }
      return;
    }
    if (launch.phase === 'floor_down') {
      if (ctx.heroReturnedHome) {
        launch.postReturnWaitMs += simDt;
        if (launch.postReturnWaitMs >= POST_RETURN_STANDUP_DELAY_MS) {
          launch.phase = 'stand_up';
          launch.elapsedMs = 0;
          rig.setCustomPose(evaluateDefenderReactionPose(arch, 'stand_up', idleIdx), 75);
        }
      }
      return;
    }
    const standU = Math.min(1, launch.elapsedMs / launch.standUpDurationMs);
    const startCollapse = arch === 'ColossalPinnacle' ? 0.18 : 0.62;
    rig.setCollapseProgress(startCollapse * (1 - standU));
    if (standU >= 1) {
      launch.active = false;
      rig.setCollapseProgress(0);
      rig.setLegOverride(null);
      if (weaponId && isMeleeWeaponId(weaponId)) rig.setCustomPose(evaluateMeleeStancePose(arch, weaponId, idleIdx), 70);
      else rig.setPose('idle', { blendMs: 70 });
    }
    return;
  }

  if (collapse.active) {
    rig.setLegOverride(null);
    stepTragicCollapse(collapse, rig, homeX, idleIdx, simDt, ctx.onGroundDust, ctx.onCameraShake);
    return;
  }

  if (flinch.remainingMs > 0) {
    flinch.elapsedMs += simDt;
    flinch.remainingMs = Math.max(0, flinch.durationMs - flinch.elapsedMs);
    const arch = rig.getArchetypeId();
    const facing = rig.getFacing();
    const spec = ARCHETYPE_SPECS[arch];
    const sample = sampleFlinchFootwork(
      arch,
      flinch.hitWeight,
      flinch.elapsedMs,
      flinch.durationMs,
      flinch.knockbackDir,
      flinch.totalMassKg,
      flinch.sampleScratch,
    );

    if (flinch.basePose) {
      const localSlideX = (sample.grounded ? sample.rootSlideX : sample.aerialRecoilX) * facing;
      rig.setCustomPose(
        {
          ...flinch.basePose,
          rootOffsetX: localSlideX,
          pelvisDropPx: spec.isFloating ? 0 : flinch.basePose.pelvisDropPx + sample.pelvisDipPx,
          hoverOffsetPx: spec.isFloating ? flinch.basePose.hoverOffsetPx - sample.pelvisDipPx : 0,
        },
        0,
      );
    }

    if (sample.grounded) {
      rig.setLegOverride({
        rearBootLiftPx: sample.rearBootLiftPx,
        rearBootOffsetDeltaX: sample.rearBootOffsetX * facing,
        frontBootOffsetDeltaX: sample.frontBootOffsetX * facing,
      });
    } else {
      rig.setLegOverride(null);
    }

    if (sample.soleFrictionDust && !flinch.soleDustFired) {
      flinch.soleDustFired = true;
      ctx.onGroundDust(homeX + sample.rearBootOffsetX, 4, '#9b93a8');
    }
    if (sample.heelStompDust && !flinch.heelDustFired) {
      flinch.heelDustFired = true;
      ctx.onGroundDust(homeX + sample.rearBootOffsetX, 6, '#c6d4e1');
    }

    if (flinch.remainingMs <= 0) {
      flinch.tier = 0;
      flinch.basePose = null;
      rig.setLegOverride(null);
      if (weaponId && isMeleeWeaponId(weaponId)) rig.setCustomPose(evaluateMeleeStancePose(arch, weaponId, idleIdx), 75);
      else rig.setPose('idle', { blendMs: 75 });
    }
  }
}

export function applyAttackerPose(
  rig: SkeletonRig,
  weaponId: MeleeWeaponId,
  phase: MeleePosePhase,
  isCrit: boolean,
  hitIndex: number,
  idleIdx: number,
  aimElevationRad: number,
  blendMs: number,
  isBacklash = false,
): void {
  if (isBacklash) {
    const base = evaluateMeleeStancePose(rig.getArchetypeId(), weaponId, idleIdx);
    const raw = phase === 'backlash'
      ? { ...base, rootOffsetX: 0, pelvisDropPx: base.pelvisDropPx + 2.4, torsoLeanRad: -0.32, headNodRad: -0.26, frontShoulderRad: 0.28, frontElbowFlexRad: 1.64, backShoulderRad: 0.96, backElbowFlexRad: 1.48, clothSwayBias: 2.4 }
      : { ...base, rootOffsetX: 0 };
    rig.setCustomPose(raw, blendMs);
    return;
  }
  rig.setCustomPose(
    evaluateMeleeActionPose({
      archetypeId: rig.getArchetypeId(),
      weaponId,
      phase,
      idleFrameIndex: idleIdx,
      isCrit,
      hitIndex,
      aimElevationRad,
    }),
    blendMs,
  );
}
