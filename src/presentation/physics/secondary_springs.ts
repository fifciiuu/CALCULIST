import { ARENA_FLOOR_Y } from '../../data/biomes.ts';
import { HEROIC_GRAVITY_PX_S2 } from './physics_types.ts';

export const SECONDARY_MICRO_STEP_HZ = 120;
export const SECONDARY_MICRO_STEP_MS = 1000 / SECONDARY_MICRO_STEP_HZ;
export const SECONDARY_MICRO_STEP_SEC = 1 / SECONDARY_MICRO_STEP_HZ;
export const HITSTOP_CREEP_SCALE = 0.08;

export const FLOATING_CASTER_MIN_ALTITUDE_PX = 8;
export const FLOATING_CASTER_NOMINAL_ALTITUDE_PX = 10;
export const FLOATING_CASTER_MAX_ALTITUDE_PX = 12;
export const FLOATING_CASTER_REIGNITION_DURATION_MS = 240;
export const FLOATING_CASTER_GROUND_WAKE_MAX_PX = 3;

export const MOTION_BLUR_CATEGORIES = [
  'melee_dash_swing',
  'vibrating_shaft',
  'projectile',
  'acrobatic',
] as const;
export type MotionBlurCategory = (typeof MOTION_BLUR_CATEGORIES)[number];

export const MOTION_BLUR_SPEED_THRESHOLDS_PX_S: Readonly<Record<MotionBlurCategory, number>> = {
  melee_dash_swing: 260,
  vibrating_shaft: 140,
  projectile: 200,
  acrobatic: 180,
};

export const MOTION_BLUR_SECOND_ECHO_THRESHOLDS_PX_S: Readonly<Record<MotionBlurCategory, number>> = {
  melee_dash_swing: Number.POSITIVE_INFINITY,
  vibrating_shaft: 280,
  projectile: 360,
  acrobatic: 320,
};

export interface PropSpringConfig {
  readonly initialX?: number | undefined;
  readonly initialY?: number | undefined;
  readonly omegaRadS?: number | undefined;
  readonly maxJoltSpeedPxS?: number | undefined;
  readonly maxDisplacementPx?: number | undefined;
}

export interface PropSpringState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetX: number;
  targetY: number;
  omegaRadS: number;
  maxJoltSpeedPxS: number;
  maxDisplacementPx: number;
  accumulatorMs: number;
  stepCount: number;
}

export interface FloatingCasterHoverConfig {
  readonly floorY?: number | undefined;
  readonly nominalAltitudePx?: number | undefined;
  readonly reignitionDurationMs?: number | undefined;
  readonly initialPhaseRad?: number | undefined;
}

export interface FloatingCasterHoverState {
  altitudePx: number;
  vyPxS: number;
  worldY: number;
  floorY: number;
  nominalAltitudePx: number;
  suspensionDisabled: boolean;
  suspensionStrength: number;
  reignitionActive: boolean;
  reignitionElapsedMs: number;
  reignitionDurationMs: number;
  palmPulseTriggered: boolean;
  palmPulsePending: boolean;
  robeHemLiftProgress: number;
  groundWakeOffsetPx: number;
  groundWakeIntensity: number;
  readonly emitsBootDust: false;
  hoverPhaseRad: number;
  initialPhaseRad: number;
  accumulatorMs: number;
  stepCount: number;
}

export interface SteppedMotionBlurEcho {
  offsetX: number;
  offsetY: number;
  alpha: number;
  streakLengthPx: number;
  isDarkTrailingEdge: boolean;
}

export interface SteppedMotionBlurSample {
  echoCount: 0 | 1 | 2;
  speedPxS: number;
  readonly echoes: readonly [SteppedMotionBlurEcho, SteppedMotionBlurEcho];
}

const STEP_EPSILON_MS = 1e-6;
const MAX_DT_PER_CALL_MS = 1000;

const clamp = (v: number, min: number, max: number): number => (v < min ? min : v > max ? max : v);
const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);
const sanitizeFinite = (v: number, fallback: number): number => (Number.isFinite(v) ? v : fallback);
const sanitizePositive = (v: number, fallback: number): number => (Number.isFinite(v) && v > 0 ? v : fallback);
const snapInt = (v: number): number => Math.floor(v + 0.5);

export function createPropSpringState(config?: PropSpringConfig): PropSpringState {
  const x = sanitizeFinite(config?.initialX ?? 0, 0);
  const y = sanitizeFinite(config?.initialY ?? 0, 0);
  return {
    x,
    y,
    vx: 0,
    vy: 0,
    targetX: x,
    targetY: y,
    omegaRadS: clamp(sanitizePositive(config?.omegaRadS ?? 14, 14), 2, 48),
    maxJoltSpeedPxS: clamp(sanitizePositive(config?.maxJoltSpeedPxS ?? 240, 240), 10, 800),
    maxDisplacementPx: clamp(sanitizePositive(config?.maxDisplacementPx ?? 36, 36), 4, 160),
    accumulatorMs: 0,
    stepCount: 0,
  };
}

export function resetPropSpring(state: PropSpringState, x = state.targetX, y = state.targetY): void {
  const sx = sanitizeFinite(x, 0);
  const sy = sanitizeFinite(y, 0);
  state.x = sx;
  state.y = sy;
  state.vx = 0;
  state.vy = 0;
  state.targetX = sx;
  state.targetY = sy;
  state.accumulatorMs = 0;
  state.stepCount = 0;
}

export function applyPropHitJolt(state: PropSpringState, impulseX: number, impulseY: number): void {
  let ix = sanitizeFinite(impulseX, 0);
  let iy = sanitizeFinite(impulseY, 0);
  const mag = Math.hypot(ix, iy);
  if (mag > state.maxJoltSpeedPxS && mag > 1e-6) {
    const scale = state.maxJoltSpeedPxS / mag;
    ix *= scale;
    iy *= scale;
  }
  state.vx += ix;
  state.vy += iy;
  const speed = Math.hypot(state.vx, state.vy);
  const speedCap = state.maxJoltSpeedPxS * 1.35;
  if (speed > speedCap && speed > 1e-6) {
    const scale = speedCap / speed;
    state.vx *= scale;
    state.vy *= scale;
  }
}

export function stepPropSpring(
  state: PropSpringState,
  targetX: number,
  targetY: number,
  dtMs: number,
  inHitstop = false,
): PropSpringState {
  state.targetX = sanitizeFinite(targetX, state.targetX);
  state.targetY = sanitizeFinite(targetY, state.targetY);
  const rawDt = clamp(sanitizeFinite(dtMs, 0), 0, MAX_DT_PER_CALL_MS);
  if (rawDt <= 0) return state;

  const effDt = rawDt * (inHitstop ? HITSTOP_CREEP_SCALE : 1);
  state.accumulatorMs += effDt;

  const w = clamp(sanitizePositive(state.omegaRadS, 14), 2, 48);
  const h = SECONDARY_MICRO_STEP_SEC;
  // Exact closed-form critically-damped (zeta = 1) propagator over fixed h = 1/120s
  const expDecay = Math.exp(-w * h);
  const maxDisp = state.maxDisplacementPx;

  while (state.accumulatorMs + STEP_EPSILON_MS >= SECONDARY_MICRO_STEP_MS) {
    state.accumulatorMs -= SECONDARY_MICRO_STEP_MS;
    if (state.accumulatorMs < 0) state.accumulatorMs = 0;

    const dx = state.x - state.targetX;
    const dy = state.y - state.targetY;
    const c2x = state.vx + w * dx;
    const c2y = state.vy + w * dy;

    let nextDx = (dx + c2x * h) * expDecay;
    let nextDy = (dy + c2y * h) * expDecay;
    let nextVx = (state.vx - c2x * w * h) * expDecay;
    let nextVy = (state.vy - c2y * w * h) * expDecay;

    const disp = Math.hypot(nextDx, nextDy);
    if (disp > maxDisp && disp > 1e-6) {
      const s = maxDisp / disp;
      nextDx *= s;
      nextDy *= s;
      nextVx *= 0.5;
      nextVy *= 0.5;
    }

    state.x = state.targetX + nextDx;
    state.y = state.targetY + nextDy;
    state.vx = nextVx;
    state.vy = nextVy;
    state.stepCount += 1;
  }

  return state;
}

function updateFloatingCasterOutputs(state: FloatingCasterHoverState): void {
  state.worldY = state.floorY - state.altitudePx;
  if (state.suspensionDisabled && state.altitudePx <= 0.01) {
    state.groundWakeIntensity = 0;
    state.groundWakeOffsetPx = 0;
    return;
  }
  const altDelta = Math.abs(state.altitudePx - state.nominalAltitudePx);
  const prox = clamp01(1 - altDelta / 16);
  const pulseBoost = state.palmPulseTriggered ? 0.35 : 0;
  const baseIntensity = state.suspensionStrength * (0.35 + 0.65 * prox) + pulseBoost;
  state.groundWakeIntensity = clamp01(baseIntensity);
  state.groundWakeOffsetPx =
    Math.sin(state.hoverPhaseRad * 1.5) * FLOATING_CASTER_GROUND_WAKE_MAX_PX * state.groundWakeIntensity;
}

export function createFloatingCasterHoverState(config?: FloatingCasterHoverConfig): FloatingCasterHoverState {
  const floorY = sanitizeFinite(config?.floorY ?? ARENA_FLOOR_Y, ARENA_FLOOR_Y);
  const nominalAltitudePx = clamp(
    sanitizeFinite(config?.nominalAltitudePx ?? FLOATING_CASTER_NOMINAL_ALTITUDE_PX, FLOATING_CASTER_NOMINAL_ALTITUDE_PX),
    FLOATING_CASTER_MIN_ALTITUDE_PX,
    FLOATING_CASTER_MAX_ALTITUDE_PX,
  );
  const reignitionDurationMs = clamp(
    sanitizePositive(config?.reignitionDurationMs ?? FLOATING_CASTER_REIGNITION_DURATION_MS, FLOATING_CASTER_REIGNITION_DURATION_MS),
    120,
    480,
  );
  const initialPhaseRad = sanitizeFinite(config?.initialPhaseRad ?? 0, 0);
  const state: FloatingCasterHoverState = {
    altitudePx: nominalAltitudePx,
    vyPxS: 0,
    worldY: floorY - nominalAltitudePx,
    floorY,
    nominalAltitudePx,
    suspensionDisabled: false,
    suspensionStrength: 1,
    reignitionActive: false,
    reignitionElapsedMs: 0,
    reignitionDurationMs,
    palmPulseTriggered: false,
    palmPulsePending: false,
    robeHemLiftProgress: 1,
    groundWakeOffsetPx: 0,
    groundWakeIntensity: 1,
    emitsBootDust: false,
    hoverPhaseRad: initialPhaseRad,
    initialPhaseRad,
    accumulatorMs: 0,
    stepCount: 0,
  };
  updateFloatingCasterOutputs(state);
  return state;
}

export function resetFloatingCasterHover(state: FloatingCasterHoverState): void {
  state.altitudePx = state.nominalAltitudePx;
  state.vyPxS = 0;
  state.suspensionDisabled = false;
  state.suspensionStrength = 1;
  state.reignitionActive = false;
  state.reignitionElapsedMs = 0;
  state.palmPulseTriggered = false;
  state.palmPulsePending = false;
  state.robeHemLiftProgress = 1;
  state.hoverPhaseRad = state.initialPhaseRad;
  state.accumulatorMs = 0;
  state.stepCount = 0;
  updateFloatingCasterOutputs(state);
}

export function applyKnockbackDip(state: FloatingCasterHoverState, impulsePxS: number): void {
  const dip = clamp(Math.abs(sanitizeFinite(impulsePxS, 0)), 0, 320);
  state.vyPxS -= dip;
}

export function triggerArcaneReignition(state: FloatingCasterHoverState): void {
  state.suspensionDisabled = false;
  state.reignitionActive = true;
  state.reignitionElapsedMs = 0;
  state.suspensionStrength = 0;
  state.palmPulseTriggered = true;
  state.palmPulsePending = true;
  if (state.altitudePx < 0.05) {
    state.altitudePx = 0;
    state.vyPxS = 0;
    state.robeHemLiftProgress = 0;
  }
  updateFloatingCasterOutputs(state);
}

export function stepFloatingCasterHover(
  state: FloatingCasterHoverState,
  dtMs: number,
  inHitstop = false,
): FloatingCasterHoverState {
  if (state.palmPulsePending) {
    state.palmPulseTriggered = true;
    state.palmPulsePending = false;
  } else {
    state.palmPulseTriggered = false;
  }

  const rawDt = clamp(sanitizeFinite(dtMs, 0), 0, MAX_DT_PER_CALL_MS);
  if (rawDt <= 0) {
    updateFloatingCasterOutputs(state);
    return state;
  }

  const effDt = rawDt * (inHitstop ? HITSTOP_CREEP_SCALE : 1);
  state.accumulatorMs += effDt;
  const h = SECONDARY_MICRO_STEP_SEC;

  while (state.accumulatorMs + STEP_EPSILON_MS >= SECONDARY_MICRO_STEP_MS) {
    state.accumulatorMs -= SECONDARY_MICRO_STEP_MS;
    if (state.accumulatorMs < 0) state.accumulatorMs = 0;

    if (state.suspensionDisabled) {
      state.reignitionActive = false;
      state.suspensionStrength = 0;
      state.vyPxS -= HEROIC_GRAVITY_PX_S2 * h;
      state.altitudePx += state.vyPxS * h;
      if (state.altitudePx <= 0) {
        state.altitudePx = 0;
        state.vyPxS = 0;
      }
      state.robeHemLiftProgress = clamp01((state.altitudePx - 3.5) / 4.5);
    } else if (state.reignitionActive) {
      state.reignitionElapsedMs += SECONDARY_MICRO_STEP_MS;
      const durMs = Math.max(1, state.reignitionDurationMs);
      const u = clamp01(state.reignitionElapsedMs / durMs);
      const smooth = u * u * (3 - 2 * u);
      const dSmoothDt = (6 * u * (1 - u)) / (durMs * 0.001);
      state.suspensionStrength = smooth;

      const targetAlt = state.nominalAltitudePx * smooth;
      const targetVel = state.nominalAltitudePx * dSmoothDt;
      const w = 34;
      const acc = w * w * (targetAlt - state.altitudePx) + 2 * w * (targetVel - state.vyPxS);
      state.vyPxS += acc * h;
      state.altitudePx += state.vyPxS * h;
      if (state.altitudePx < 0) {
        state.altitudePx = 0;
        state.vyPxS = 0;
      }
      // Draped robe hem stays pinned on FLOOR_Y early, peeling off last
      state.robeHemLiftProgress = clamp01((u - 0.35) / 0.65);

      if (u >= 1) {
        state.reignitionActive = false;
        state.suspensionStrength = 1;
        state.robeHemLiftProgress = 1;
        state.hoverPhaseRad = state.initialPhaseRad;
      }
    } else {
      state.suspensionStrength = 1;
      state.hoverPhaseRad += 3.2 * h;
      const targetAlt = clamp(
        state.nominalAltitudePx + Math.sin(state.hoverPhaseRad) * 1.4,
        FLOATING_CASTER_MIN_ALTITUDE_PX,
        FLOATING_CASTER_MAX_ALTITUDE_PX,
      );
      const w = 11;
      const zeta = 0.82;
      const acc = w * w * (targetAlt - state.altitudePx) - 2 * zeta * w * state.vyPxS;
      state.vyPxS += acc * h;
      state.altitudePx += state.vyPxS * h;
      if (state.altitudePx < 0) {
        state.altitudePx = 0;
        if (state.vyPxS < 0) state.vyPxS = 0;
      } else if (state.altitudePx > state.nominalAltitudePx + 8) {
        state.altitudePx = state.nominalAltitudePx + 8;
        if (state.vyPxS > 0) state.vyPxS = 0;
      }
      state.robeHemLiftProgress = clamp01((state.altitudePx - 3.5) / 4.5);
    }

    state.stepCount += 1;
  }

  updateFloatingCasterOutputs(state);
  return state;
}

function clearEcho(echo: SteppedMotionBlurEcho): void {
  echo.offsetX = 0;
  echo.offsetY = 0;
  echo.alpha = 0;
  echo.streakLengthPx = 0;
  echo.isDarkTrailingEdge = false;
}

export function createSteppedMotionBlurSample(): SteppedMotionBlurSample {
  return {
    echoCount: 0,
    speedPxS: 0,
    echoes: [
      { offsetX: 0, offsetY: 0, alpha: 0, streakLengthPx: 0, isDarkTrailingEdge: false },
      { offsetX: 0, offsetY: 0, alpha: 0, streakLengthPx: 0, isDarkTrailingEdge: false },
    ],
  };
}

function assignSteppedOffset(echo: SteppedMotionBlurEcho, ux: number, uy: number, distPx: number): void {
  let ox = snapInt(ux * distPx);
  let oy = snapInt(uy * distPx);
  if (ox === 0 && oy === 0) {
    if (Math.abs(ux) >= Math.abs(uy)) {
      ox = ux >= 0 ? 1 : -1;
    } else {
      oy = uy >= 0 ? 1 : -1;
    }
  }
  echo.offsetX = ox;
  echo.offsetY = oy;
}

export function sampleSteppedMotionBlur(
  category: MotionBlurCategory,
  vxPxS: number,
  vyPxS: number,
  out?: SteppedMotionBlurSample,
): SteppedMotionBlurSample {
  const sample = out ?? createSteppedMotionBlurSample();
  const vx = sanitizeFinite(vxPxS, 0);
  const vy = sanitizeFinite(vyPxS, 0);
  const speed = Math.hypot(vx, vy);
  sample.speedPxS = speed;

  const t1 = MOTION_BLUR_SPEED_THRESHOLDS_PX_S[category];
  const e0 = sample.echoes[0];
  const e1 = sample.echoes[1];

  if (speed <= t1 || speed <= 1e-6) {
    sample.echoCount = 0;
    clearEcho(e0);
    clearEcho(e1);
    return sample;
  }

  const ux = -vx / speed;
  const uy = -vy / speed;

  if (category === 'melee_dash_swing') {
    const streakPx = clamp(snapInt(1 + (speed - t1) / 240), 1, 2);
    sample.echoCount = 1;
    assignSteppedOffset(e0, ux, uy, streakPx);
    e0.alpha = clamp(0.18 + ((speed - t1) / 360) * 0.16, 0.18, 0.34);
    e0.streakLengthPx = streakPx;
    e0.isDarkTrailingEdge = true;
    clearEcho(e1);
    return sample;
  }

  const t2 = MOTION_BLUR_SECOND_ECHO_THRESHOLDS_PX_S[category];
  const twoEchoes = speed > t2;
  const step1 = clamp(snapInt(1.5 + (speed - t1) / 220), 1, 3);
  sample.echoCount = twoEchoes ? 2 : 1;

  assignSteppedOffset(e0, ux, uy, step1);
  e0.alpha = clamp(0.32 + ((speed - t1) / 400) * 0.23, 0.32, 0.55);
  e0.streakLengthPx = twoEchoes ? 2 : 1;
  e0.isDarkTrailingEdge = false;

  if (twoEchoes) {
    const step2 = clamp(step1 * 2, 2, 6);
    assignSteppedOffset(e1, ux, uy, step2);
    e1.alpha = clamp(e0.alpha * 0.52, 0.14, 0.32);
    e1.streakLengthPx = 2;
    e1.isDarkTrailingEdge = false;
  } else {
    clearEcho(e1);
  }

  return sample;
}
