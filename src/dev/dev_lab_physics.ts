import type { BattleSceneSnapshot } from '../presentation/battle/battle_types.ts';
import {
  CAMERA_PARALLAX_WORLD,
  getCameraLayerOffsetPxX,
  getCameraLayerOffsetPxY,
} from '../presentation/battle/camera.ts';
import {
  type AnatomyViolation,
  type AnatomyViolationJoint,
  DEFAULT_PHYSICS_TUNING_SCALES,
  type PhysicsTelemetryFrame,
  type PhysicsTuningScales,
} from '../presentation/physics/anatomy_constraints.ts';
import {
  type DualBufferCompositor,
  INK_CONTOUR_HEX,
  INTERNAL_FLOOR_Y,
  RENDER_SCALE,
  hexToAbgr,
  snapPx,
  toPx,
  toSize,
} from '../presentation/render/compositor.ts';

export const VIOLATION_FLASH_HEX = '#ff2a3c';
const RAD_TO_DEG = 180 / Math.PI;

export interface DevLabPhysicsDrawerCallbacks {
  readonly onChangeScales: (patch: Partial<PhysicsTuningScales>) => void;
  readonly onResetScales: () => void;
  readonly onToggleViolationTest: () => void;
}

export interface DevLabPhysicsDrawerRefs {
  readonly root: HTMLElement;
  readonly violationLog: HTMLElement;
  readonly btnTestViolation: HTMLButtonElement;
  sync(enabled: boolean, scales: PhysicsTuningScales, telemetry: Readonly<PhysicsTelemetryFrame>, testActive: boolean): void;
}

function makeEl<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

interface SliderControl {
  readonly key: keyof PhysicsTuningScales;
  readonly input: HTMLInputElement;
  readonly valueEl: HTMLElement;
}

function formatViolationLine(v: AnatomyViolation): string {
  const tag =
    v.joint === 'shoulder'
      ? 'SHLD'
      : v.joint === 'elbow'
        ? 'ELBW'
        : v.joint === 'torsoPitch'
          ? 'TRSO'
          : v.joint === 'wrist'
            ? 'WRST'
            : 'GRIP';
  if (v.joint === 'gripReach') {
    return `${tag} ${v.rawRad.toFixed(1)}/${v.clampedRad.toFixed(1)}PX`;
  }
  const rawDeg = snapPx(v.rawRad * RAD_TO_DEG);
  const clampedDeg = snapPx(v.clampedRad * RAD_TO_DEG);
  return `${tag} ${rawDeg}/${clampedDeg}D`;
}

export function buildDevLabPhysicsDrawer(cb: DevLabPhysicsDrawerCallbacks): DevLabPhysicsDrawerRefs {
  const root = makeEl('div', 'devlab-section devlab-phys-drawer');
  root.dataset.control = 'phys-drawer';
  root.append(makeEl('div', 'devlab-section-title', 'PHYSICS TUNING [Y] (EPHEMERAL)'));

  const specs: readonly (readonly [keyof PhysicsTuningScales, string, number, number])[] = [
    ['gravityScale', 'GRAVITY', 0.5, 1.5],
    ['frictionScale', 'FRICTION', 0.5, 1.5],
    ['whipLagScale', 'WHIP-LAG', 0, 1.5],
    ['overshootScale', 'OVERSHOOT', 0, 1.5],
  ];

  const sliders: SliderControl[] = [];
  for (const [key, label, min, max] of specs) {
    const row = makeEl('label', 'devlab-phys-row');
    const head = makeEl('div', 'devlab-phys-row-head');
    const nameEl = makeEl('span', 'devlab-phys-name', label);
    const valEl = makeEl('span', 'devlab-phys-val numeric', '1.00X');
    head.append(nameEl, valEl);

    const input = makeEl('input', 'devlab-scrubber');
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.step = '0.05';
    input.value = String(DEFAULT_PHYSICS_TUNING_SCALES[key]);
    input.dataset.physSlider = key;
    input.setAttribute('aria-label', `${label} ephemeral physics multiplier`);
    input.addEventListener('input', () => {
      const parsed = Number.parseFloat(input.value);
      if (Number.isFinite(parsed)) {
        cb.onChangeScales({ [key]: parsed });
      }
    });

    row.append(head, input);
    root.append(row);
    sliders.push({ key, input, valueEl: valEl });
  }

  const actions = makeEl('div', 'devlab-grid-2');
  const btnReset = makeEl('button', 'devlab-btn', 'RESET PHYS');
  btnReset.type = 'button';
  btnReset.dataset.control = 'phys-reset';
  btnReset.setAttribute('aria-label', 'Reset ephemeral physics sliders to 1.0x');
  btnReset.addEventListener('click', () => {
    btnReset.blur();
    cb.onResetScales();
  });

  const btnTestViolation = makeEl('button', 'devlab-btn', 'CAP TEST');
  btnTestViolation.type = 'button';
  btnTestViolation.dataset.control = 'phys-cap-test';
  btnTestViolation.setAttribute('aria-label', 'Toggle over-limit joint violation test pose');
  btnTestViolation.addEventListener('click', () => {
    btnTestViolation.blur();
    cb.onToggleViolationTest();
  });
  actions.append(btnReset, btnTestViolation);

  const violationLog = makeEl('div', 'devlab-phys-log numeric', 'CAPS OK (0 VIOL)');
  violationLog.dataset.control = 'phys-violation-log';

  root.append(actions, violationLog);

  return {
    root,
    violationLog,
    btnTestViolation,
    sync(enabled, scales, telemetry, testActive) {
      root.hidden = !enabled;
      for (const s of sliders) {
        const val = scales[s.key];
        s.input.value = val.toFixed(2);
        s.valueEl.textContent = `${val.toFixed(2)}X`;
      }
      btnTestViolation.classList.toggle('is-active', testActive);
      if (telemetry.violationCount === 0) {
        violationLog.textContent = 'CAPS OK (0 VIOL)';
        violationLog.classList.remove('is-alert');
      } else {
        const lines: string[] = [];
        const maxLines = Math.min(4, telemetry.violations.length);
        for (let i = 0; i < maxLines; i += 1) {
          const v = telemetry.violations[i];
          if (v) lines.push(formatViolationLine(v));
        }
        violationLog.textContent = `VIOL ${telemetry.violationCount}: ${lines.join(' | ')}`;
        violationLog.classList.add('is-alert');
      }
    },
  };
}

function drawVelocityArrow(
  compositor: DualBufferCompositor,
  oxPx: number,
  oyPx: number,
  vx: number,
  vy: number,
  colorHex: string,
): void {
  const speed = Math.hypot(vx, vy);
  const col = hexToAbgr(colorHex);
  const sx = snapPx(oxPx);
  const sy = snapPx(oyPx);
  if (speed < 3) {
    compositor.fillRect(sx - 1, sy - 1, 3, 3, col);
    return;
  }
  const len = Math.min(28, Math.max(6, speed * 0.08)) * RENDER_SCALE;
  const ux = vx / speed;
  const uy = vy / speed;
  const ex = snapPx(sx + ux * len);
  const ey = snapPx(sy + uy * len);
  compositor.drawLine(sx, sy, ex, ey, col);
  const px = -uy;
  const py = ux;
  compositor.drawLine(ex, ey, ex - ux * 5 + px * 4, ey - uy * 5 + py * 4, col);
  compositor.drawLine(ex, ey, ex - ux * 5 - px * 4, ey - uy * 5 - py * 4, col);
}

function drawMassBar(
  compositor: DualBufferCompositor,
  footPxX: number,
  floorPxY: number,
  massKg: number,
  accentHex: string,
): void {
  const barW = toSize(28);
  const barH = 5;
  const bx = snapPx(footPxX - barW * 0.5);
  const by = snapPx(floorPxY + 6);
  const fillW = Math.max(2, Math.min(barW - 2, snapPx(((massKg / 500) * (barW - 2)))));
  compositor.fillRect(bx, by, barW, barH, hexToAbgr('#0b0a10'));
  compositor.strokeRect(bx, by, barW, barH, hexToAbgr('#47405c'));
  compositor.fillRect(bx + 1, by + 1, fillW, barH - 2, hexToAbgr(accentHex));
  compositor.drawPixelText(`${snapPx(massKg)}KG`, footPxX, by + 7, accentHex, {
    align: 'center',
    outlineHex: INK_CONTOUR_HEX,
    variant: 'mini_3x5',
  });
}

function resolveViolationAnchor(
  snapshot: BattleSceneSnapshot,
  joint: AnatomyViolationJoint,
  worldPxX: number,
  worldPxY: number,
): { readonly x: number; readonly y: number } {
  const atk = snapshot.attacker;
  const sockets = atk.frame.sockets;
  if (joint === 'shoulder') {
    return { x: toPx(sockets.shoulder_r.x) + worldPxX, y: toPx(sockets.shoulder_r.y) + worldPxY };
  }
  if (joint === 'elbow') {
    const el = atk.frame.frontArmLocal;
    return {
      x: toPx(atk.frame.rootX + el.elbowX * atk.facing) + worldPxX,
      y: toPx(atk.frame.floorY + el.elbowY) + worldPxY,
    };
  }
  if (joint === 'torsoPitch') {
    return { x: toPx(sockets.torso.x) + worldPxX, y: toPx(sockets.torso.y) + worldPxY };
  }
  return { x: toPx(sockets.hand_main.x) + worldPxX, y: toPx(sockets.hand_main.y) + worldPxY };
}

function drawViolationRing(
  compositor: DualBufferCompositor,
  cx: number,
  cy: number,
  pulse: number,
): void {
  const sx = snapPx(cx);
  const sy = snapPx(cy);
  const r = 4 + snapPx(pulse * 3);
  const red = hexToAbgr(VIOLATION_FLASH_HEX);
  const white = hexToAbgr('#ffffff');
  const ink = hexToAbgr(INK_CONTOUR_HEX);
  compositor.strokeRect(sx - r - 1, sy - r - 1, (r + 1) * 2 + 1, (r + 1) * 2 + 1, ink);
  compositor.strokeRect(sx - r, sy - r, r * 2 + 1, r * 2 + 1, red);
  compositor.drawLine(sx - 3, sy, sx + 3, sy, red);
  compositor.drawLine(sx, sy - 3, sx, sy + 3, red);
  compositor.putPixel(sx, sy, white);
  compositor.drawQuantizedGlow(sx, sy, toSize(8 + pulse * 4), VIOLATION_FLASH_HEX, 0.72, 2);
}

export function renderDevLabPhysicsOverlay(
  compositor: DualBufferCompositor,
  snapshot: BattleSceneSnapshot,
  telemetry: Readonly<PhysicsTelemetryFrame>,
  simTimeMs: number,
): void {
  const originX = compositor.viewOriginOffsetX;
  const worldPxX = getCameraLayerOffsetPxX(snapshot.camera, CAMERA_PARALLAX_WORLD, originX);
  const worldPxY = getCameraLayerOffsetPxY(snapshot.camera);

  const hudX = compositor.bufferOriginX + 8;
  const hudY = compositor.bufferOriginY + 8;
  const hasViol = telemetry.violationCount > 0;
  const hudW = 192;
  const hudH = hasViol ? 58 : 48;
  compositor.fillRect(hudX, hudY, hudW, hudH, hexToAbgr('#0b0a10'));
  compositor.strokeRect(hudX, hudY, hudW, hudH, hexToAbgr(hasViol ? VIOLATION_FLASH_HEX : '#47405c'));

  const h = telemetry.hero;
  const t = telemetry.target;
  compositor.drawPixelText(
    `PHYS H ${h.totalMassKg.toFixed(1)}KG T ${t.totalMassKg.toFixed(1)}KG`,
    hudX + 5,
    hudY + 5,
    '#e2b144',
    { outlineHex: INK_CONTOUR_HEX, variant: 'mini_3x5' },
  );
  compositor.drawPixelText(
    `V ${snapPx(h.vx)}/${snapPx(h.vy)} T ${snapPx(t.vx)}/${snapPx(t.vy)}`,
    hudX + 5,
    hudY + 15,
    '#3fd2e8',
    { outlineHex: INK_CONTOUR_HEX, variant: 'mini_3x5' },
  );
  compositor.drawPixelText(
    `LAG ${snapPx(h.activeWhipLagMs)}MS DIP ${h.activeCatchDipPx.toFixed(1)}PX`,
    hudX + 5,
    hudY + 25,
    '#dce6f5',
    { outlineHex: INK_CONTOUR_HEX, variant: 'mini_3x5' },
  );
  compositor.drawPixelText(
    `VIOL ${telemetry.violationCount}  ${telemetry.physicsMs.toFixed(2)}MS/F`,
    hudX + 5,
    hudY + 35,
    hasViol ? VIOLATION_FLASH_HEX : '#5cd68d',
    { outlineHex: INK_CONTOUR_HEX, variant: 'mini_3x5' },
  );
  if (hasViol && telemetry.violations[0]) {
    compositor.drawPixelText(
      `CAP ${formatViolationLine(telemetry.violations[0])}`,
      hudX + 5,
      hudY + 45,
      VIOLATION_FLASH_HEX,
      { outlineHex: INK_CONTOUR_HEX, variant: 'mini_3x5' },
    );
  }

  const atkSockets = snapshot.attacker.frame.sockets;
  const defSockets = snapshot.defender.frame.sockets;
  drawVelocityArrow(compositor, toPx(atkSockets.torso.x) + worldPxX, toPx(atkSockets.torso.y) + worldPxY, h.vx, h.vy, '#3fd2e8');
  drawVelocityArrow(compositor, toPx(defSockets.torso.x) + worldPxX, toPx(defSockets.torso.y) + worldPxY, t.vx, t.vy, '#f2c14e');
  drawMassBar(compositor, toPx(atkSockets.feet.x) + worldPxX, INTERNAL_FLOOR_Y + worldPxY, h.totalMassKg, '#3fd2e8');
  drawMassBar(compositor, toPx(defSockets.feet.x) + worldPxX, INTERNAL_FLOOR_Y + worldPxY, t.totalMassKg, '#f2c14e');

  if (hasViol) {
    const pulse = 0.5 + 0.5 * Math.sin((simTimeMs / 1000) * Math.PI * 8);
    const drawn = new Set<AnatomyViolationJoint>();
    for (let i = 0; i < telemetry.violations.length; i += 1) {
      const v = telemetry.violations[i];
      if (!v || drawn.has(v.joint)) continue;
      drawn.add(v.joint);
      const pt = resolveViolationAnchor(snapshot, v.joint, worldPxX, worldPxY);
      drawViolationRing(compositor, pt.x, pt.y, pulse);
    }
    const head = atkSockets.head;
    compositor.drawPixelText(
      `CAP X${telemetry.violationCount}`,
      toPx(head.x) + worldPxX,
      toPx(head.y) + worldPxY - 16,
      VIOLATION_FLASH_HEX,
      { align: 'center', outlineHex: INK_CONTOUR_HEX, variant: 'mini_3x5' },
    );
  }
}
