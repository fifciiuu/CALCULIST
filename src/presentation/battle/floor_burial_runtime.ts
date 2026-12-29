import type { WeaponId } from '../../core/combat/combat_types.ts';
import type { SeededRng } from '../../core/rng.ts';
import {
  type FloorBurialParams,
  type FloorBurialSample,
  sampleFloorBurial,
  solveFloorBurialParams,
} from '../physics/contact_solver.ts';
import type { SurfaceMaterialId } from '../physics/physics_types.ts';
import type { WeaponAnimClip } from '../render/anim_clip.ts';
import { resolveWeaponPresentation } from '../render/clips/clip_contracts.ts';
import { FLOOR_Y } from '../render/compositor.ts';
import { type MeleeWeaponId, isMeleeWeaponId } from '../render/melee_poses.ts';
import type { RenderPools } from '../render/pools.ts';
import type { SkeletonRig } from '../render/skeletons.ts';
import {
  computeTwoHandPommelAxis,
  getWeaponTipWorld,
} from '../render/weapon_renderer.ts';
import type {
  FloorBurialVisualState,
  PinnedWorldWeaponState,
} from './battle_types.ts';
import { spawnFloorBurialTwinVDebris } from './combat_fx_emitters.ts';

export interface FloorBurialRuntimeTracker {
  active: boolean;
  elapsedMs: number;
  entryX: number;
  floorY: number;
  surfaceId: SurfaceMaterialId;
  params: FloorBurialParams | null;
  pryDebrisFired: boolean;
  burialCompletedInWindow: boolean;
  visual: FloorBurialVisualState | null;
  pinnedWeapon: PinnedWorldWeaponState | null;
  hideHeldWeapon: boolean;
  readonly sampleScratch: FloorBurialSample;
}

export function createFloorBurialRuntime(): FloorBurialRuntimeTracker {
  return {
    active: false,
    elapsedMs: 0,
    entryX: 0,
    floorY: FLOOR_Y,
    surfaceId: 'ashlar_stone',
    params: null,
    pryDebrisFired: false,
    burialCompletedInWindow: false,
    visual: null,
    pinnedWeapon: null,
    hideHeldWeapon: false,
    sampleScratch: {
      phase: 'inactive',
      buriedDepthPx: 0,
      pryTremorPx: 0,
      twinVDebrisTrigger: false,
      emitsSparks: false,
      emitsClods: false,
      freed: false,
    },
  };
}

export function clearFloorBurialRuntime(tracker: FloorBurialRuntimeTracker): void {
  tracker.active = false;
  tracker.elapsedMs = 0;
  tracker.params = null;
  tracker.pryDebrisFired = false;
  tracker.burialCompletedInWindow = false;
  tracker.visual = null;
  tracker.pinnedWeapon = null;
  tracker.hideHeldWeapon = false;
}

export function beginFloorBurialRuntime(
  tracker: FloorBurialRuntimeTracker,
  weaponId: MeleeWeaponId,
  entryX: number,
  floorY: number,
  requestedDwellMs: number,
  pools: RenderPools,
  rng: SeededRng,
  surfaceId: SurfaceMaterialId = 'ashlar_stone',
  impactEnergyJ = 320,
  pryDurationMs = 90,
): void {
  const params = solveFloorBurialParams({
    weaponId,
    surfaceId,
    impactEnergyJ,
    allowFloorBurial: true,
    requestedDwellMs,
    pryDurationMs,
  });
  tracker.active = params.allowed;
  tracker.elapsedMs = 0;
  tracker.entryX = entryX;
  tracker.floorY = floorY;
  tracker.surfaceId = surfaceId;
  tracker.params = params;
  tracker.pryDebrisFired = false;
  tracker.burialCompletedInWindow = false;
  if (params.allowed) {
    spawnFloorBurialTwinVDebris(pools, rng, entryX, floorY, surfaceId, false);
    tracker.visual = {
      active: true,
      allowFloorBurial: true,
      entryX,
      floorY,
      buriedDepthPx: params.penetrationPx,
      pryTremorPx: 0,
      slitHalfWidthPx: weaponId === 'greatsword' ? 5 : 4,
    };
  }
}

function computeHeldWeaponBurialEntryX(rig: SkeletonRig, weaponId: MeleeWeaponId): number {
  const sockets = rig.getSockets();
  const facing = rig.getFacing();
  const axis =
    weaponId === 'greatsword' || weaponId === 'axe'
      ? computeTwoHandPommelAxis(sockets.hand_main, sockets.hand_off, facing)
      : null;
  const ang = axis ? axis.angleRad : sockets.hand_main.angleRad;
  const sinA = Math.sin(ang);
  if (sinA > 0.25) {
    const dy = rig.getFloorY() - sockets.hand_main.y;
    const distToFloor = Math.max(4, Math.min(38, dy / sinA));
    return sockets.hand_main.x + Math.cos(ang) * distToFloor * facing;
  }
  return getWeaponTipWorld(weaponId, sockets.hand_main.x, sockets.hand_main.y, ang, facing, 'profile').x;
}

export function stepFloorBurialAndPinned(
  tracker: FloorBurialRuntimeTracker,
  clip: WeaponAnimClip | null,
  elapsedMs: number,
  allowSampleBurial: boolean,
  attackerRig: SkeletonRig,
  attackerHomeX: number,
  weaponId: WeaponId,
  simDtMs: number,
  pools: RenderPools,
  rng: SeededRng,
): void {
  if (!isMeleeWeaponId(weaponId)) {
    tracker.hideHeldWeapon = false;
    tracker.pinnedWeapon = null;
    if (!tracker.active) tracker.visual = null;
    return;
  }
  const floorY = attackerRig.getFloorY();
  const facing = attackerRig.getFacing();

  if (!allowSampleBurial) {
    tracker.burialCompletedInWindow = false;
  }

  if (allowSampleBurial && !tracker.active && !tracker.burialCompletedInWindow) {
    const isFlourish = clip?.verdictKey === 'victory_flourish';
    const pinCue = isFlourish ? clip?.weaponCues?.find((c) => c.pinnedWorldWeapon != null) : undefined;
    const releaseCue = pinCue
      ? clip?.weaponCues?.find((c) => c.tMs > pinCue.tMs && c.pinnedWorldWeapon === null)
      : undefined;
    const p = pinCue?.pinnedWorldWeapon;
    const entryX =
      p && Math.abs(Math.cos(p.angleRad)) < 0.25
        ? p.isActorRelative
          ? attackerHomeX + p.worldX * facing
          : p.worldX
        : computeHeldWeaponBurialEntryX(attackerRig, weaponId);
    const dwell = isFlourish
      ? releaseCue
        ? Math.max(500, releaseCue.tMs - elapsedMs)
        : 1100
      : 560;
    const pryMs = isFlourish ? 120 : 90;
    beginFloorBurialRuntime(tracker, weaponId, entryX, floorY, dwell, pools, rng, 'ashlar_stone', 320, pryMs);
  }

  if (tracker.active && tracker.params) {
    tracker.elapsedMs += simDtMs;
    if (allowSampleBurial && !tracker.hideHeldWeapon && tracker.elapsedMs < 80) {
      tracker.entryX = computeHeldWeaponBurialEntryX(attackerRig, weaponId);
    }
    const sample = sampleFloorBurial(tracker.params, tracker.elapsedMs, tracker.sampleScratch);
    if (sample.phase === 'pry_tremor' && sample.twinVDebrisTrigger && !tracker.pryDebrisFired) {
      tracker.pryDebrisFired = true;
      spawnFloorBurialTwinVDebris(pools, rng, tracker.entryX, tracker.floorY, tracker.surfaceId, true);
    }
    if (sample.freed || (!allowSampleBurial && tracker.elapsedMs >= tracker.params.totalDurationMs)) {
      tracker.active = false;
      tracker.params = null;
      tracker.visual = null;
      if (allowSampleBurial) tracker.burialCompletedInWindow = true;
    } else {
      tracker.visual = {
        active: true,
        allowFloorBurial: true,
        entryX: tracker.entryX,
        floorY: tracker.floorY,
        buriedDepthPx: sample.buriedDepthPx,
        pryTremorPx: sample.pryTremorPx,
        slitHalfWidthPx: weaponId === 'greatsword' ? 5 : 4,
      };
    }
  } else if (!allowSampleBurial) {
    tracker.visual = null;
  }

  if (clip?.weaponCues) {
    const pres = resolveWeaponPresentation(clip.weaponCues, elapsedMs, weaponId, null);
    const p = pres.pinnedWorldWeapon;
    if (p && isMeleeWeaponId(p.weaponId)) {
      const worldX = p.isActorRelative ? attackerHomeX + p.worldX * facing : p.worldX;
      const worldY = p.isActorRelative ? floorY + p.worldY : p.worldY;
      const pinnedEntryX =
        Math.abs(Math.cos(p.angleRad)) < 0.25
          ? worldX
          : worldX + Math.cos(p.angleRad) * Math.max(4, floorY - worldY) * facing;
      tracker.entryX = pinnedEntryX;
      const depth = tracker.visual ? tracker.visual.buriedDepthPx : (p.buriedDepthPx ?? 11.5);
      const tremor = tracker.visual ? tracker.visual.pryTremorPx : 0;
      tracker.hideHeldWeapon = pres.mainSlot === null;
      tracker.pinnedWeapon = {
        weaponId: p.weaponId,
        worldX,
        worldY,
        angleRad: p.angleRad,
        facing,
        allowFloorBurial: true,
        buriedDepthPx: depth,
        pryTremorPx: tremor,
        floorY,
        gripShiftPx: p.gripShiftPx,
      };
      if (tracker.visual) {
        tracker.visual = { ...tracker.visual, entryX: pinnedEntryX };
      } else if (depth > 0.2) {
        tracker.visual = {
          active: true,
          allowFloorBurial: true,
          entryX: pinnedEntryX,
          floorY,
          buriedDepthPx: depth,
          pryTremorPx: tremor,
          slitHalfWidthPx: p.weaponId === 'greatsword' ? 5 : 4,
        };
      }
      return;
    }
  }

  tracker.hideHeldWeapon = false;
  tracker.pinnedWeapon = null;
}
