import {
  type DualBufferCompositor,
  INK_CONTOUR_HEX,
  RENDER_SCALE,
  hexToAbgr,
  mixAbgr,
  packAbgr,
  snapPx,
} from './compositor.ts';
import { HERESY_STEEL_INFUSION, HERESY_STEEL_INFUSION_ABGR } from './heresy_vfx.ts';
import type { MeleeWeaponId } from './melee_poses.ts';
import type { FacingDirection, SocketPoint } from './skeleton_types.ts';

export const BACK_HOLSTER_BRIGHTNESS = 0.78;
export const BACK_HOLSTER_SCALE = 0.68;

export const WEAPON_PERSPECTIVE_STATES = [
  'profile',
  'horizontal_forehand',
  'horizontal_backhand',
  'diagonal_forehand',
  'diagonal_backhand',
  'overhead_hoist',
  'thrust_lunge',
  'fitted_gauntlet',
  'holstered',
] as const;

export type WeaponPerspectiveState = (typeof WEAPON_PERSPECTIVE_STATES)[number];

export interface TwoHandGripAxis {
  readonly originX: number;
  readonly originY: number;
  readonly angleRad: number;
  readonly gripLenPx: number;
  readonly pommelX: number;
  readonly pommelY: number;
}

const WBUF_W = 196;
const WBUF_H = 196;
const WBUF_OX = 98;
const WBUF_OY = 98;
const WBUF_SIZE = WBUF_W * WBUF_H;

const wbufColor = new Uint32Array(WBUF_SIZE);
const wbufMask = new Uint8Array(WBUF_SIZE);
const wbufRimEligible = new Uint8Array(WBUF_SIZE);
const wbufSteelMask = new Uint8Array(WBUF_SIZE);
const wbufTouched = new Int32Array(WBUF_SIZE);
let wbufTouchedCount = 0;

const STEEL_LIT = hexToAbgr('#e6edf7');
const STEEL_MID = hexToAbgr('#9aa5ba');
const STEEL_DARK = hexToAbgr('#586278');
const STEEL_DEEP = hexToAbgr('#2e3342');
const REAR_STEEL_LIT = hexToAbgr('#6f7a91');
const REAR_STEEL_MID = hexToAbgr('#464f63');
const REAR_STEEL_DARK = hexToAbgr('#282e3d');
const IRON_GUARD = hexToAbgr('#3b4152');
const IRON_DARK = hexToAbgr('#222633');
const BOLSTER_DARK = hexToAbgr('#2b2638');
const BOLSTER_LIT = hexToAbgr('#3f3a4f');
const BRONZE_RIVET = hexToAbgr('#b8894c');
export const HAFT_DARK_HEX = '#3d2f26';
export const HAFT_LIT_HEX = '#6e5847';
export const AXE_STEM_DARK_HEX = '#594233';
export const AXE_STEM_LIT_HEX = '#92745c';
const HAFT_LIT = hexToAbgr(HAFT_LIT_HEX);
const HAFT_DARK = hexToAbgr(HAFT_DARK_HEX);
const AXE_STEM_DARK = hexToAbgr(AXE_STEM_DARK_HEX);
const AXE_STEM_LIT = hexToAbgr(AXE_STEM_LIT_HEX);

export interface WeaponGripRailBounds {
  readonly gripMinX: number;
  readonly gripMaxX: number;
  readonly guardMinX: number;
  readonly bladeMinX: number;
}

export const SWORD_GRIP_RAIL_BOUNDS: WeaponGripRailBounds = {
  gripMinX: -8.6,
  gripMaxX: 0,
  guardMinX: 2.0,
  bladeMinX: 4.4,
};

export const AXE_GRIP_RAIL_BOUNDS: WeaponGripRailBounds = {
  gripMinX: -7.5,
  gripMaxX: 0,
  guardMinX: 1.0,
  bladeMinX: 10.6,
};

export const GREATSWORD_GRIP_RAIL_BOUNDS: WeaponGripRailBounds = {
  gripMinX: -13.5,
  gripMaxX: 0,
  guardMinX: 0.4,
  bladeMinX: 3.0,
};

export interface PolearmGripRailBounds {
  readonly buttMinX: number;
  readonly buttMaxX: number;
  readonly mainGripX: number;
  readonly offGuideMinX: number;
  readonly offGuideMaxX: number;
  readonly crossLugMinX: number;
  readonly bladeMinX: number;
  readonly tipMaxX: number;
}

export const SPEAR_GRIP_RAIL_BOUNDS: PolearmGripRailBounds = {
  buttMinX: -25.0,
  buttMaxX: -22.0,
  mainGripX: 0,
  offGuideMinX: 6.0,
  offGuideMaxX: 20.0,
  crossLugMinX: 27.0,
  bladeMinX: 30.0,
  tipMaxX: 45.5,
};

function scaleAbgrBrightness(abgr: number, factor: number): number {
  const r = Math.min(255, snapPx((abgr & 255) * factor));
  const g = Math.min(255, snapPx(((abgr >>> 8) & 255) * factor));
  const b = Math.min(255, snapPx(((abgr >>> 16) & 255) * factor));
  return packAbgr(r, g, b, 255);
}

export function resetWeaponBuffer(): void {
  for (let i = 0; i < wbufTouchedCount; i += 1) {
    const idx = wbufTouched[i] ?? 0;
    wbufMask[idx] = 0;
    wbufColor[idx] = 0;
    wbufRimEligible[idx] = 0;
    wbufSteelMask[idx] = 0;
  }
  wbufTouchedCount = 0;
}

function plotLocal(lx: number, ly: number, abgr: number, rimEligible = true, steelTier = 0): void {
  const gx = WBUF_OX + snapPx(lx);
  const gy = WBUF_OY + snapPx(ly);
  if (gx < 1 || gx >= WBUF_W - 1 || gy < 1 || gy >= WBUF_H - 1) return;
  const idx = gy * WBUF_W + gx;
  if ((wbufMask[idx] ?? 0) === 0) {
    wbufTouched[wbufTouchedCount] = idx;
    wbufTouchedCount += 1;
  }
  wbufMask[idx] = 1;
  wbufColor[idx] = abgr;
  wbufRimEligible[idx] = rimEligible ? 1 : 0;
  wbufSteelMask[idx] = steelTier;
}

export function plotWeaponRotRect(
  cosA: number,
  sinA: number,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  abgr: number,
  scale = 1,
  rimEligible = true,
  steelTier = 0,
): void {
  const effScale = scale * RENDER_SCALE;
  const minX = Math.min(x0, x1) * effScale;
  const maxX = Math.max(x0, x1) * effScale;
  const minY = Math.min(y0, y1) * effScale;
  const maxY = Math.max(y0, y1) * effScale;
  for (let ux = minX; ux <= maxX; ux += 0.5) {
    for (let uy = minY; uy <= maxY; uy += 0.5) {
      plotLocal(ux * cosA - uy * sinA, ux * sinA + uy * cosA, abgr, rimEligible, steelTier);
    }
  }
}

const plotRotRect = plotWeaponRotRect;

export function flushWeaponBuffer(
  compositor: DualBufferCompositor,
  originPxX: number,
  originPxY: number,
  facing: FacingDirection,
  biomeRimHex: string,
  brightness: number,
  hitFlashHex: string | null,
  ghostTintHex: string | null,
  ghostAlpha: number,
  clipFloorPxY: number | null = null,
  opacity = 1,
  glowMixHex: string | null = null,
  glowMixAmount = 0,
  heresySteelAlpha = 0,
): void {
  if (wbufTouchedCount === 0 || opacity <= 0.02) {
    resetWeaponBuffer();
    return;
  }
  const inkAbgr = hexToAbgr(INK_CONTOUR_HEX);
  const rimAbgr = hexToAbgr(biomeRimHex);
  const flashAbgr = hitFlashHex ? hexToAbgr(hitFlashHex) : 0;
  const ghostAbgr = ghostTintHex ? hexToAbgr(ghostTintHex) : 0;
  const glowAbgr = glowMixHex && glowMixAmount > 0.01 ? hexToAbgr(glowMixHex) : 0;
  const steelInfA = heresySteelAlpha > 0.01 && flashAbgr === 0 && ghostAbgr === 0 && brightness >= 0.95 ? Math.min(1, heresySteelAlpha) : 0;
  const isDissolving = opacity < 0.99;

  const oxPx = snapPx(originPxX);
  const oyPx = snapPx(originPxY);
  const clipMaxY = clipFloorPxY !== null ? snapPx(clipFloorPxY) : null;

  for (let i = 0; i < wbufTouchedCount; i += 1) {
    const idx = wbufTouched[i] ?? 0;
    const lx = (idx % WBUF_W) - WBUF_OX;
    const ly = Math.floor(idx / WBUF_W) - WBUF_OY;
    const wx = oxPx + lx * facing;
    const wy = oyPx + ly;
    if (clipMaxY !== null && wy > clipMaxY) continue;

    if (ghostAbgr !== 0) {
      compositor.ditherPixel(wx, wy, ghostAbgr, ghostAlpha);
      continue;
    }

    let col = wbufColor[idx] ?? STEEL_MID;
    if (brightness < 0.99) col = scaleAbgrBrightness(col, brightness);

    const steelTier = wbufSteelMask[idx] ?? 0;
    const upEmpty = (wbufMask[idx - WBUF_W] ?? 0) === 0;
    if (flashAbgr === 0 && upEmpty && (wbufRimEligible[idx] ?? 0) === 1 && brightness >= 0.95 && steelInfA === 0) {
      col = mixAbgr(col, rimAbgr, 0.42);
    }
    if (steelInfA > 0 && steelTier > 0) {
      const targetAbgr = steelTier === 3 ? HERESY_STEEL_INFUSION_ABGR.edge : steelTier === 2 ? HERESY_STEEL_INFUSION_ABGR.mid : HERESY_STEEL_INFUSION_ABGR.shadow;
      col = mixAbgr(col, targetAbgr, steelInfA);
    }
    if (glowAbgr !== 0) {
      col = mixAbgr(col, glowAbgr, Math.min(1, glowMixAmount));
    }

    const finalCol = flashAbgr !== 0 ? flashAbgr : col;
    if (isDissolving) {
      compositor.ditherPixel(wx, wy, finalCol, opacity);
      continue;
    }
    compositor.putPixel(wx, wy, finalCol);

    const nbs: readonly (readonly [number, number, number])[] = [
      [idx - 1, lx - 1, ly],
      [idx + 1, lx + 1, ly],
      [idx - WBUF_W, lx, ly - 1],
      [idx + WBUF_W, lx, ly + 1],
    ];
    for (let k = 0; k < 4; k += 1) {
      const nb = nbs[k];
      if (!nb) continue;
      const [nIdx, nlx, nly] = nb;
      const nwy = oyPx + nly;
      if ((wbufMask[nIdx] ?? 0) === 0 && (clipMaxY === null || nwy <= clipMaxY)) {
        const nwx = oxPx + nlx * facing;
        compositor.putPixel(nwx, nwy, inkAbgr);
        if (steelInfA > 0 && steelTier > 0) {
          const lr = steelTier === 3 ? 251 : 239;
          const lg = steelTier === 3 ? 113 : 68;
          const lb = steelTier === 3 ? 133 : 68;
          compositor.addLightPixel(nwx, nwy, lr, lg, lb, HERESY_STEEL_INFUSION.lightGleamAlpha * steelInfA);
        }
      }
    }
  }
  resetWeaponBuffer();
}

// Strict two-handed pommel-lock deriving weapon axis directly from hand_off (pommel) -> hand_main (crossguard)
export function computeTwoHandPommelAxis(
  handMain: SocketPoint,
  handOff: SocketPoint,
  facing: FacingDirection,
): TwoHandGripAxis {
  const dx = (handMain.x - handOff.x) * facing;
  const dy = handMain.y - handOff.y;
  const dist = Math.hypot(dx, dy);
  const angleRad = dist > 1.5 ? Math.atan2(dy, dx) : 0;
  const gripLenPx = Math.max(6, Math.min(14, dist));
  return {
    originX: handMain.x,
    originY: handMain.y,
    angleRad,
    gripLenPx,
    pommelX: handOff.x,
    pommelY: handOff.y,
  };
}

export interface SpearHorizontalSweepAxis {
  readonly originX: number; readonly originY: number; readonly vx: number; readonly vy: number; readonly angleRad: number;
}

export function computeSpearHorizontalSweepAxis(handMain: SocketPoint, handOff: SocketPoint, facing: FacingDirection): SpearHorizontalSweepAxis {
  const dx = (handOff.x - handMain.x) * facing;
  const dy = handOff.y - handMain.y;
  const vx = dx < -9 ? -1 : dx > 9 ? 1 : dx / 9;
  const vy = dy < -2.34 ? -0.26 : dy > 2.34 ? 0.26 : dy / 9;
  return { originX: handMain.x, originY: handMain.y, vx, vy, angleRad: Math.atan2(vy, Math.abs(vx) < 0.08 ? (vx < 0 ? -0.08 : 0.08) : vx) };
}

// Strict polearm grip rail deriving shaft axis from hand_main (rear piston) -> hand_off (lead guide)
export function computePolearmShaftAxis(
  handMain: SocketPoint,
  handOff: SocketPoint,
  facing: FacingDirection,
): TwoHandGripAxis {
  const dx = (handOff.x - handMain.x) * facing;
  const dy = handOff.y - handMain.y;
  const dist = Math.hypot(dx, dy);
  const angleRad = dist > 1.5 ? Math.atan2(dy, dx) : -0.04;
  const gripLenPx = Math.max(6, Math.min(20, dist));
  return {
    originX: handMain.x,
    originY: handMain.y,
    angleRad,
    gripLenPx,
    pommelX: handOff.x,
    pommelY: handOff.y,
  };
}

// Sleek dual-quillon crossguard relying on flushWeaponBuffer's native 1px #08070d contour (zero double-thick black slab)
function plotSwordDualQuillonGuard(
  c: number,
  s: number,
  scale: number,
  halfSpan: number,
  rake: number,
  isBackBias: boolean | null,
): void {
  for (let v = -halfSpan; v <= halfSpan; v += 0.35) {
    const absV = Math.abs(v);
    const shift = Math.max(0, absV - 1.3) * rake;
    const halfThick = absV > halfSpan - 0.9 ? 0.55 : 0.72;
    const baseCol = absV < 1.3 ? BOLSTER_LIT : IRON_GUARD;
    plotRotRect(c, s, 2.85 - halfThick + shift, 2.85 + halfThick + shift, v - 0.3, v + 0.3, baseCol, scale);
    if (absV >= 1.3 && absV <= halfSpan - 0.25) {
      const litSide = isBackBias === null || (isBackBias ? v > 0 : v < 0);
      plotRotRect(c, s, 2.4 + shift, 3.3 + shift, v - 0.22, v + 0.22, STEEL_MID, scale);
      if (litSide && absV >= 1.8 && absV <= halfSpan - 0.35) {
        plotRotRect(c, s, 2.5 + shift, 3.25 + shift, v - 0.18, v + 0.18, STEEL_LIT, scale);
      }
    }
  }
  plotRotRect(c, s, 2.15, 3.55, -1.0, 1.0, BOLSTER_LIT, scale);
  plotRotRect(c, s, 2.45, 3.3, -0.75, 0.75, STEEL_MID, scale);
}

export function rasterizeSwordState(
  angleRad: number,
  state: WeaponPerspectiveState,
  scale = 1,
): void {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);

  if (
    state === 'horizontal_forehand' ||
    state === 'horizontal_backhand' ||
    state === 'diagonal_forehand' ||
    state === 'diagonal_backhand'
  ) {
    const isBack = state === 'horizontal_backhand' || state === 'diagonal_backhand';
    const isDiag = state === 'diagonal_forehand' || state === 'diagonal_backhand';
    const bladeEnd = isDiag ? 22.0 : 21.5;
    const tipEnd = bladeEnd + 3.5;

    plotRotRect(c, s, -10.4, -8.5, -1.45, 1.45, IRON_GUARD, scale);
    plotRotRect(c, s, -9.9, -8.8, -0.9, 0.9, STEEL_MID, scale);
    plotRotRect(c, s, -8.6, 0.0, -0.85, 0.85, HAFT_DARK, scale, false);
    plotRotRect(c, s, -8.2, -0.3, -0.85, -0.15, HAFT_LIT, scale, false);
    plotRotRect(c, s, -4.5, -3.9, -0.95, 0.95, IRON_GUARD, scale, false);
    plotRotRect(c, s, 0.65, 2.1, -0.95, 0.95, BOLSTER_DARK, scale, false);
    plotRotRect(c, s, 0.85, 1.95, -0.85, -0.1, BOLSTER_LIT, scale, false);
    plotSwordDualQuillonGuard(c, s, scale, 4.8, 0.14, isBack);

    plotRotRect(c, s, 3.55, bladeEnd, -1.35, 1.35, STEEL_DARK, scale, true, 1);
    plotRotRect(c, s, 3.55, bladeEnd + 0.4, isBack ? -1.35 : -0.1, isBack ? 0.1 : 1.35, STEEL_MID, scale, true, 2);
    plotRotRect(c, s, 4.4, bladeEnd + 0.8, isBack ? -0.7 : 0.4, isBack ? -0.4 : 0.7, STEEL_LIT, scale, true, 2);
    plotRotRect(c, s, 4.4, bladeEnd + 0.8, isBack ? -1.35 : 0.7, isBack ? -0.7 : 1.35, STEEL_LIT, scale, true, 3);
    plotRotRect(c, s, bladeEnd, tipEnd - 1.3, -0.85, 0.85, STEEL_LIT, scale, true, 2);
    plotRotRect(c, s, bladeEnd, tipEnd - 1.3, isBack ? -0.85 : 0.35, isBack ? -0.35 : 0.85, STEEL_LIT, scale, true, 3);
    plotRotRect(c, s, tipEnd - 1.3, tipEnd, -0.4, 0.4, STEEL_LIT, scale, true, 3);
    return;
  }

  plotRotRect(c, s, -10.4, -8.5, -1.55, 1.55, IRON_GUARD, scale);
  plotRotRect(c, s, -9.9, -8.8, -0.95, 0.95, STEEL_MID, scale);
  plotRotRect(c, s, -9.6, -9.0, -0.55, 0.15, STEEL_LIT, scale);
  plotRotRect(c, s, -8.6, 0.0, -0.9, 0.9, HAFT_DARK, scale, false);
  plotRotRect(c, s, -8.2, -0.3, -0.9, -0.18, HAFT_LIT, scale, false);
  plotRotRect(c, s, -4.5, -3.9, -1.0, 1.0, IRON_GUARD, scale, false);
  plotRotRect(c, s, 0.65, 2.1, -1.05, 1.05, BOLSTER_DARK, scale, false);
  plotRotRect(c, s, 0.85, 1.95, -0.9, -0.1, BOLSTER_LIT, scale, false);
  plotSwordDualQuillonGuard(c, s, scale, 5.6, 0.14, null);
  plotRotRect(c, s, 3.55, 21.5, -1.55, 1.55, STEEL_DARK, scale, true, 1);
  plotRotRect(c, s, 3.55, 21.5, -1.55, 0.05, STEEL_MID, scale, true, 2);
  plotRotRect(c, s, 4.4, 21.0, -1.05, -0.7, STEEL_LIT, scale, true, 2);
  plotRotRect(c, s, 4.4, 21.0, -1.55, -1.05, STEEL_LIT, scale, true, 3);
  plotRotRect(c, s, 5.6, 17.0, -0.25, 0.35, STEEL_DEEP, scale, false, 1);
  plotRotRect(c, s, 21.5, 24.0, -0.95, 0.95, STEEL_LIT, scale, true, 2);
  plotRotRect(c, s, 21.5, 24.0, -0.95, -0.35, STEEL_LIT, scale, true, 3);
  plotRotRect(c, s, 24.0, 25.5, -0.4, 0.4, STEEL_LIT, scale, true, 3);
}

export function rasterizeAxeState(
  angleRad: number,
  state: WeaponPerspectiveState,
  _gripLenPx = 8,
  scale = 1,
  flipEdge = false,
): void {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const isDiag = state === 'diagonal_forehand' || state === 'diagonal_backhand';
  const sy = isDiag ? 0.92 : 1.0;
  const edgeSign = flipEdge ? -1 : 1;

  plotRotRect(c, s, -8.2, -6.4, -1.3, 1.3, IRON_GUARD, scale);
  plotRotRect(c, s, -7.7, -6.7, -0.8, 0.8, STEEL_MID, scale);
  plotRotRect(c, s, -6.6, 0.0, -0.82, 0.82, HAFT_DARK, scale, false);
  plotRotRect(c, s, -6.3, -0.2, -0.82, -0.14, HAFT_LIT, scale, false);
  plotRotRect(c, s, -3.5, -2.9, -0.92, 0.92, IRON_GUARD, scale, false);

  plotRotRect(c, s, 0.9, 2.2, -1.12, 1.12, IRON_GUARD, scale);
  plotRotRect(c, s, 1.2, 1.9, -0.75, 0.15, STEEL_MID, scale);
  plotRotRect(c, s, 2.2, 13.8, -0.82, 0.82, IRON_DARK, scale, false);
  plotRotRect(c, s, 2.2, 13.8, -0.82, -0.15, IRON_GUARD, scale, false);
  plotRotRect(c, s, 7.2, 8.2, -1.0, 1.0, BRONZE_RIVET, scale);

  plotRotRect(c, s, 13.0, 18.5, -1.35, 1.35, IRON_DARK, scale);
  plotRotRect(c, s, 13.5, 18.3, -1.15, 0.25, IRON_GUARD, scale);
  plotRotRect(c, s, 18.0, 18.6, -1.05, 1.05, STEEL_MID, scale);
  plotRotRect(c, s, 18.6, 21.2, -0.88, 0.88, AXE_STEM_DARK, scale, false);
  plotRotRect(c, s, 18.7, 21.1, -0.88, -0.1, AXE_STEM_LIT, scale, false);

  for (let v = 1.2; v <= 5.4; v += 0.45) {
    const t = (v - 1.2) / 4.2;
    const x0 = 14.4 + t * 1.1;
    const x1 = 17.2 - t * 1.2;
    const col = t > 0.62 ? STEEL_LIT : t > 0.28 ? STEEL_MID : IRON_GUARD;
    const stTier = t > 0.78 ? 3 : t > 0.28 ? 2 : 1;
    plotRotRect(c, s, x0, Math.max(x0 + 0.4, x1), -edgeSign * (v + 0.25) * sy, -edgeSign * (v - 0.25) * sy, col, scale, true, stTier);
  }

  for (let u = 10.4; u <= 19.6; u += 0.45) {
    const uNorm = (u - 10.4) / 9.2;
    const outerY = (4.8 + Math.sin(uNorm * Math.PI) * 2.0 + uNorm * 0.9) * sy;
    const innerY = u < 13.6 ? (1.2 + (13.6 - u) * 0.92) * sy : 1.15 * sy;
    if (outerY <= innerY + 0.35) continue;
    const midY = innerY + (outerY - innerY) * 0.52;
    const bevelY = Math.max(midY, outerY - 1.25 * sy);
    const razorY = Math.max(bevelY, outerY - 0.75 * sy);
    plotRotRect(c, s, u - 0.25, u + 0.25, edgeSign * innerY, edgeSign * midY, STEEL_DARK, scale, true, 1);
    plotRotRect(c, s, u - 0.25, u + 0.25, edgeSign * midY, edgeSign * bevelY, STEEL_MID, scale, true, 2);
    plotRotRect(c, s, u - 0.25, u + 0.25, edgeSign * bevelY, edgeSign * razorY, STEEL_LIT, scale, true, 2);
    plotRotRect(c, s, u - 0.25, u + 0.25, edgeSign * razorY, edgeSign * outerY, STEEL_LIT, scale, true, 3);
  }
}

export function getAxeBladeEdgeWorld(
  originX: number,
  originY: number,
  angleRad: number,
  facing: FacingDirection,
  state: WeaponPerspectiveState = 'profile',
  flipEdge = false,
): { readonly edgeX: number; readonly edgeY: number; readonly tipX: number; readonly tipY: number } {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const sy = state === 'diagonal_forehand' || state === 'diagonal_backhand' ? 0.92 : 1.0;
  const edgeSign = flipEdge ? -1 : 1;
  const edgeU = 15.6;
  const edgeV = 6.4 * sy * edgeSign;
  const tipU = 19.6;
  const tipV = 5.6 * sy * edgeSign;
  return {
    edgeX: originX + (edgeU * c - edgeV * s) * facing,
    edgeY: originY + edgeU * s + edgeV * c,
    tipX: originX + (tipU * c - tipV * s) * facing,
    tipY: originY + tipU * s + tipV * c,
  };
}

export function rasterizeGreatswordState(
  angleRad: number,
  state: WeaponPerspectiveState,
  gripLenPx = 11,
  scale = 1,
): void {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const pommelStart = -Math.max(7.5, Math.min(13.5, gripLenPx));

  plotRotRect(c, s, pommelStart - 2.4, pommelStart, -1.9, 1.9, IRON_GUARD, scale);
  plotRotRect(c, s, pommelStart - 1.8, pommelStart - 0.5, -1.25, 1.25, STEEL_MID, scale);
  plotRotRect(c, s, pommelStart, 0.0, -1.05, 1.05, HAFT_DARK, scale, false);
  plotRotRect(c, s, pommelStart + 0.8, -0.2, -1.05, -0.2, HAFT_LIT, scale, false);
  plotRotRect(c, s, 0.4, 3.0, -5.8, 5.8, IRON_GUARD, scale);
  plotRotRect(c, s, 0.9, 2.4, -5.0, 5.0, STEEL_MID, scale);
  plotRotRect(c, s, 1.0, 2.2, -5.2, -3.4, STEEL_LIT, scale);
  plotRotRect(c, s, 1.0, 2.2, 3.4, 5.2, STEEL_LIT, scale);

  if (state === 'horizontal_forehand' || state === 'horizontal_backhand') {
    const isBack = state === 'horizontal_backhand';
    plotRotRect(c, s, 3.0, 30.5, -1.85, 1.85, STEEL_DARK, scale, true, 1);
    plotRotRect(c, s, 3.0, 31.2, isBack ? -1.7 : -0.25, isBack ? 0.25 : 1.7, STEEL_MID, scale, true, 2);
    plotRotRect(c, s, 3.6, 32.5, isBack ? -1.0 : 0.45, isBack ? -0.45 : 1.0, STEEL_LIT, scale, true, 2);
    plotRotRect(c, s, 3.6, 32.5, isBack ? -1.7 : 1.0, isBack ? -1.0 : 1.7, STEEL_LIT, scale, true, 3);
    plotRotRect(c, s, 31.0, 34.0, -0.8, 0.8, STEEL_LIT, scale, true, 2);
    plotRotRect(c, s, 34.0, 36.0, -0.65, 0.65, STEEL_LIT, scale, true, 3);
    return;
  }

  const bladeLen = state === 'overhead_hoist' ? 31.5 : 32.5;
  plotRotRect(c, s, 3.0, bladeLen, -3.0, 3.0, STEEL_DARK, scale, true, 1);
  plotRotRect(c, s, 3.0, bladeLen, -3.0, 0.25, STEEL_MID, scale, true, 2);
  plotRotRect(c, s, 3.6, bladeLen - 0.4, -2.15, -1.45, STEEL_LIT, scale, true, 2);
  plotRotRect(c, s, 3.6, bladeLen - 0.4, -3.0, -2.15, STEEL_LIT, scale, true, 3);
  plotRotRect(c, s, 5.4, bladeLen - 6.0, -0.55, 0.55, STEEL_DEEP, scale, false, 1);
  plotRotRect(c, s, 9.2, 11.0, -3.7, 3.7, STEEL_MID, scale, true, 2);
  plotRotRect(c, s, bladeLen, bladeLen + 3.8, -1.8, 1.8, STEEL_LIT, scale, true, 2);
  plotRotRect(c, s, bladeLen, bladeLen + 3.8, -1.8, -0.95, STEEL_LIT, scale, true, 3);
  plotRotRect(c, s, bladeLen + 3.8, bladeLen + 5.5, -0.7, 0.7, STEEL_LIT, scale, true, 3);
}

export function rasterizeSpearState(angleRad: number, state: WeaponPerspectiveState, scale = 1, gripShiftPx = 0, horizVx?: number): void {
  const isHoriz = state === 'horizontal_forehand' && horizVx !== undefined;
  const c = isHoriz ? (horizVx < -1 ? -1 : horizVx > 1 ? 1 : horizVx) : Math.cos(angleRad);
  const s = isHoriz ? (angleRad < -0.28 ? -0.28 : angleRad > 0.28 ? 0.28 : angleRad) : Math.sin(angleRad);
  const wScale = isHoriz ? 1 + 0.3 * (1 - Math.abs(c)) : 1;
  const es = scale * RENDER_SCALE;
  const plot = (x0: number, x1: number, y0: number, y1: number, abgr: number, rim = true, st = 0): void => {
    if (!isHoriz) { plotRotRect(c, s, x0, x1, y0, y1, abgr, scale, rim, st); return; }
    for (let ux = x0 * es; ux <= x1 * es; ux += 0.5) {
      for (let uy = y0 * es; uy <= y1 * es; uy += 0.5) plotLocal(ux * c, ux * s + uy * wScale, abgr, rim, st);
    }
  };
  const lungeExt = state === 'thrust_lunge' ? 4.5 : 0;
  const sh = Number.isFinite(gripShiftPx) ? gripShiftPx : 0;
  const buttStart = -25.0 - sh + lungeExt * 0.25;
  const buttEnd = -22.0 - sh + lungeExt * 0.25;

  plot(buttStart, buttEnd, -1.25, 1.25, IRON_GUARD);
  plot(buttStart + 0.5, buttEnd - 0.6, -0.75, 0.75, STEEL_MID);
  plot(buttEnd, 27.0 - sh + lungeExt, -0.88, 0.88, HAFT_DARK, false);
  plot(buttEnd, 27.0 - sh + lungeExt, -0.88, -0.1, HAFT_LIT, false);
  plot(0.8 - sh, 2.1 - sh, -1.15, 1.15, IRON_GUARD);
  plot(25.0 - sh + lungeExt, 27.0 - sh + lungeExt, -1.2, 1.2, IRON_DARK);
  plot(27.0 - sh + lungeExt, 30.0 - sh + lungeExt, -3.2, 3.2, IRON_GUARD);
  plot(27.5 - sh + lungeExt, 29.4 - sh + lungeExt, -2.6, 2.6, STEEL_MID);
  plot(30.0 - sh + lungeExt, 38.8 - sh + lungeExt, -2.1, 2.1, STEEL_DARK, true, 1);
  plot(30.0 - sh + lungeExt, 38.8 - sh + lungeExt, -2.1, 0.1, STEEL_MID, true, 2);
  plot(30.8 - sh + lungeExt, 40.6 - sh + lungeExt, -1.5, -0.35, STEEL_LIT, true, 3);
  plot(38.8 - sh + lungeExt, 42.6 - sh + lungeExt, -1.2, 1.2, STEEL_MID, true, 2);
  plot(41.2 - sh + lungeExt, 45.5 - sh + lungeExt, -0.65, 0.65, STEEL_LIT, true, 3);
}

export function getSpearButtWorld(
  originX: number,
  originY: number,
  angleRad: number,
  facing: FacingDirection,
  state: WeaponPerspectiveState,
  gripShiftPx = 0,
): { readonly x: number; readonly y: number } {
  const sh = Number.isFinite(gripShiftPx) ? gripShiftPx : 0;
  const buttDist = (state === 'thrust_lunge' ? -23.875 : -25.0) - sh;
  return {
    x: originX + Math.cos(angleRad) * buttDist * facing,
    y: originY + Math.sin(angleRad) * buttDist,
  };
}

// Slim articulated forearm bracer + plated knuckle guard hugging the elbow -> hand bone axis
export function rasterizeFittedGauntlet(
  foreArmAngleRad: number,
  isLeadFist: boolean,
  scale = 1,
): void {
  const c = Math.cos(foreArmAngleRad);
  const s = Math.sin(foreArmAngleRad);
  const lit = isLeadFist ? STEEL_LIT : REAR_STEEL_LIT;
  const mid = isLeadFist ? STEEL_MID : REAR_STEEL_MID;
  const dark = isLeadFist ? STEEL_DARK : REAR_STEEL_DARK;

  plotRotRect(c, s, -7.4, -1.0, -1.9, 1.9, dark, scale);
  plotRotRect(c, s, -7.0, -1.4, -1.9, -0.15, mid, scale);
  plotRotRect(c, s, -6.6, -1.8, -1.9, -1.05, lit, scale);
  plotRotRect(c, s, -5.0, -4.3, -2.0, 2.0, IRON_DARK, scale, false);
  plotRotRect(c, s, -2.2, -1.5, -2.0, 2.0, IRON_DARK, scale, false);
  plotRotRect(c, s, -1.2, 2.2, -2.05, 2.05, dark, scale, true, 1);
  plotRotRect(c, s, -0.8, 2.4, -1.95, -0.1, mid, scale, true, 2);
  plotRotRect(c, s, 1.7, 3.6, -2.15, 2.15, lit, scale, true, 3);
  plotRotRect(c, s, 2.7, 4.3, -1.95, -0.95, lit, scale, true, 3);
  plotRotRect(c, s, 2.9, 4.6, -0.45, 0.45, lit, scale, true, 3);
  plotRotRect(c, s, 2.7, 4.3, 0.95, 1.95, lit, scale, true, 3);
  if (isLeadFist) {
    plotRotRect(c, s, -3.6, -2.8, -0.45, 0.45, BRONZE_RIVET, scale);
    plotRotRect(c, s, 0.6, 1.6, -1.85, -1.0, STEEL_LIT, scale, true, 3);
  }
}

export function getWeaponTipWorld(
  weaponId: MeleeWeaponId,
  originX: number,
  originY: number,
  angleRad: number,
  facing: FacingDirection,
  state: WeaponPerspectiveState,
  gripShiftPx = 0,
): { readonly x: number; readonly y: number } {
  const sh = weaponId === 'spear' && Number.isFinite(gripShiftPx) ? gripShiftPx : 0;
  const reach =
    weaponId === 'spear'
      ? (state === 'thrust_lunge' ? 50 : 45) - sh
      : weaponId === 'greatsword'
        ? state === 'horizontal_forehand' || state === 'horizontal_backhand'
          ? 36
          : state === 'overhead_hoist'
            ? 37
            : 38
        : weaponId === 'axe'
          ? 21.5
          : weaponId === 'sword'
            ? state === 'horizontal_forehand' || state === 'horizontal_backhand'
              ? 25.0
              : 25.5
            : 5;
  return {
    x: originX + Math.cos(angleRad) * reach * facing,
    y: originY + Math.sin(angleRad) * reach,
  };
}
