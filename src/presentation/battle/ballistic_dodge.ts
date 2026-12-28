import { LOGICAL_ARENA_WIDTH } from '../../data/biomes.ts';
import type { BallisticProjectileParams, BallisticProjectileSample } from '../physics/ranged_contact_solver.ts';
import type { FacingDirection } from '../render/skeleton_types.ts';

export const DODGED_BALLISTIC_OFFSCREEN_MARGIN_PX = 24;

export interface UnalteredDodgedBallisticResult {
  readonly hitFloor: boolean;
  readonly offScreen: boolean;
  readonly floorX: number;
  readonly floorY: number;
  readonly floorEntryAngleRad: number;
}

// Continues a dodged projectile along its exact original ballistic parabola without bending vx, vy, or gravity
export function stepUnalteredDodgedBallistic(
  params: BallisticProjectileParams,
  elapsedMs: number,
  facing: FacingDirection,
  out: BallisticProjectileSample,
): UnalteredDodgedBallisticResult {
  const safeMs = Number.isFinite(elapsedMs) && elapsedMs > 0 ? elapsedMs : 0;
  const tSec = safeMs * 0.001;
  const g = params.gravityPxS2;
  const rawX = params.startX + params.vx * tSec;
  const rawY = params.startY + params.vy0 * tSec + 0.5 * g * tSec * tSec;
  const rawVy = params.vy0 + g * tSec;

  if (safeMs > params.flightMs && rawY >= params.floorY) {
    let tFloorSec = tSec;
    if (g > 1e-6) {
      const disc = params.vy0 * params.vy0 + 2 * g * (params.floorY - params.startY);
      tFloorSec = (-params.vy0 + Math.sqrt(Math.max(0, disc))) / g;
    } else if (params.vy0 > 1e-6) {
      tFloorSec = (params.floorY - params.startY) / params.vy0;
    }
    if (tFloorSec < params.flightSec) tFloorSec = params.flightSec;
    if (tFloorSec > tSec) tFloorSec = tSec;

    const floorX = params.startX + params.vx * tFloorSec;
    const floorVy = params.vy0 + g * tFloorSec;
    const speedPxS = Math.hypot(params.vx, floorVy);
    const floorEntryAngleRad =
      params.mode === 'spin'
        ? params.initialAngleRad + params.spinOmegaRadS * tFloorSec
        : speedPxS > 1e-6
          ? Math.atan2(floorVy, params.vx)
          : params.initialAngleRad;

    out.x = floorX;
    out.y = params.floorY;
    out.vx = params.vx;
    out.vy = floorVy;
    out.speedPxS = speedPxS;
    out.angleRad = floorEntryAngleRad;
    out.progress = 1;
    out.arrived = false;
    out.motionBlurStreakPx = Math.max(0, Math.min(14, (speedPxS - 180) / 85));

    const offScreenAtFloor =
      facing === 1
        ? floorX > LOGICAL_ARENA_WIDTH + DODGED_BALLISTIC_OFFSCREEN_MARGIN_PX
        : floorX < -DODGED_BALLISTIC_OFFSCREEN_MARGIN_PX;
    return {
      hitFloor: !offScreenAtFloor,
      offScreen: offScreenAtFloor,
      floorX,
      floorY: params.floorY,
      floorEntryAngleRad,
    };
  }

  const speedPxS = Math.hypot(params.vx, rawVy);
  const angleRad =
    params.mode === 'spin'
      ? params.initialAngleRad + params.spinOmegaRadS * tSec
      : speedPxS > 1e-6
        ? Math.atan2(rawVy, params.vx)
        : params.initialAngleRad;

  out.x = rawX;
  out.y = rawY;
  out.vx = params.vx;
  out.vy = rawVy;
  out.speedPxS = speedPxS;
  out.angleRad = angleRad;
  out.progress = Math.max(0, Math.min(1, safeMs / Math.max(1, params.flightMs)));
  out.arrived = false;
  out.motionBlurStreakPx = Math.max(0, Math.min(14, (speedPxS - 180) / 85));

  const pastEdge =
    facing === 1
      ? rawX > LOGICAL_ARENA_WIDTH + DODGED_BALLISTIC_OFFSCREEN_MARGIN_PX
      : rawX < -DODGED_BALLISTIC_OFFSCREEN_MARGIN_PX;
  const timedOut = safeMs >= params.flightMs + 1600;
  return {
    hitFloor: false,
    offScreen: pastEdge || timedOut,
    floorX: rawX,
    floorY: rawY,
    floorEntryAngleRad: angleRad,
  };
}
