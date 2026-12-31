import type { WeaponId } from '../core/combat/combat_types.ts';
import type { MasterClock } from '../core/timing/master_clock.ts';
import type { BattleChoreographer } from '../presentation/battle/choreographer.ts';
import type { MeleeVerdict } from '../presentation/battle/battle_types.ts';

export const DEV_LAB_FRAME_STEP_MS = 1000 / 60;

export const DEV_LAB_HOTKEY_BINDINGS = [
  ['Digit1', 'weapon:sword'],
  ['Digit2', 'weapon:axe'],
  ['Digit3', 'weapon:greatsword'],
  ['Digit4', 'weapon:spear'],
  ['Digit5', 'weapon:gauntlets'],
  ['Digit6', 'weapon:wand'],
  ['Digit7', 'weapon:tome'],
  ['Digit8', 'weapon:bow'],
  ['Digit9', 'weapon:throwing_daggers'],
  ['Digit0', 'weapon:astral_orb'],
  ['KeyQ', 'verdict:Normal'],
  ['KeyW', 'verdict:Crit'],
  ['KeyE', 'verdict:Graze'],
  ['KeyR', 'verdict:Whiff'],
  ['KeyT', 'verdict:Backlash'],
  ['KeyD', 'toggle:dodge'],
  ['KeyL', 'toggle:lethal'],
  ['KeyH', 'cycle:heresy'],
  ['KeyV', 'play:warp'],
  ['KeyC', 'play:victory'],
  ['KeyS', 'request:surrender'],
  ['KeyX', 'play:swap'],
  ['KeyB', 'toggle:holster'],
  ['Space', 'toggle:pause'],
  ['KeyZ', 'toggle:slowmo'],
  ['ArrowLeft', 'step:backward_1f'],
  ['ArrowRight', 'step:forward_1f'],
  ['KeyP', 'toggle:portrait'],
  ['KeyY', 'toggle:phys_hud'],
  ['KeyA', 'toggle:ambient_phys'],
  ['KeyF', 'toggle:rail'],
] as const;

export interface DevLabHotkeyActions {
  readonly onSelectWeapon: (weaponId: WeaponId) => void;
  readonly onSelectVerdict: (verdict: MeleeVerdict) => void;
  readonly onToggleDodge: () => void;
  readonly onToggleLethal: () => void;
  readonly onCycleHeresy: () => void;
  readonly onPlayWarp: () => void;
  readonly onPlayVictory: () => void;
  readonly onRequestSurrender: () => void;
  readonly onSwapEquip: () => void;
  readonly onToggleHolster: () => void;
  readonly onTogglePause: () => void;
  readonly onToggleSlowMo: () => void;
  readonly onStepBackFrame: () => void;
  readonly onStepForwardFrame: () => void;
  readonly onTogglePortrait: () => void;
  readonly onTogglePhysicsHud: () => void;
  readonly onToggleAmbientPhysics: () => void;
  readonly onToggleRail: () => void;
}

export function computeBackwardFrameTargetMs(
  currentElapsedMs: number,
  stepMs: number = DEV_LAB_FRAME_STEP_MS,
): number {
  const safeCur = Number.isFinite(currentElapsedMs) ? currentElapsedMs : 0;
  const safeStep = Number.isFinite(stepMs) && stepMs > 0 ? stepMs : DEV_LAB_FRAME_STEP_MS;
  return Math.max(0, safeCur - safeStep);
}

export function resolveDevLabPairedWeapon(active: WeaponId): WeaponId {
  if (active === 'axe') return 'gauntlets';
  if (active === 'gauntlets') return 'axe';
  if (active === 'sword') return 'greatsword';
  return 'sword';
}

export function resolveDevLabHolsterWeapon(active: WeaponId, showHolster: boolean): WeaponId | null {
  if (!showHolster) return null;
  const paired = resolveDevLabPairedWeapon(active);
  return paired === 'gauntlets' ? null : paired;
}

export function advanceDevLabScrubClock(
  clock: MasterClock,
  choreographer: BattleChoreographer,
  clampedTargetMs: number,
  manualNowMs: number,
): number {
  let now = manualNowMs;
  const prevScale = clock.getTimeScale();
  clock.setPaused(false);
  clock.setTimeScale(1);
  now += 16;
  clock.step(now);

  let simAccum = 0;
  let safetySteps = 0;
  while (clampedTargetMs - simAccum > 1e-4 && safetySteps < 2400) {
    safetySteps += 1;
    const stepChunk = clock.isHitstopActive()
      ? 10
      : Math.min(10, clampedTargetMs - simAccum);
    now += stepChunk;
    const tick = clock.step(now);
    choreographer.step(tick);
    simAccum += tick.simDtMs;
  }

  clock.setTimeScale(prevScale);
  clock.setPaused(true);
  return now;
}

export function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  if (typeof HTMLInputElement !== 'undefined' && target instanceof HTMLInputElement) return true;
  if (typeof HTMLTextAreaElement !== 'undefined' && target instanceof HTMLTextAreaElement) return true;
  if (typeof HTMLSelectElement !== 'undefined' && target instanceof HTMLSelectElement) return true;
  const tag = (target as { readonly tagName?: unknown }).tagName;
  if (typeof tag === 'string') {
    const upper = tag.toUpperCase();
    if (upper === 'INPUT' || upper === 'TEXTAREA' || upper === 'SELECT') return true;
  }
  return false;
}

export function dispatchDevLabKeyDown(
  e: Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'target' | 'preventDefault'>,
  actions: DevLabHotkeyActions,
): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey || isEditableEventTarget(e.target)) return false;
  const code = e.code;
  if (code === 'Digit1') { actions.onSelectWeapon('sword'); return true; }
  if (code === 'Digit2') { actions.onSelectWeapon('axe'); return true; }
  if (code === 'Digit3') { actions.onSelectWeapon('greatsword'); return true; }
  if (code === 'Digit4') { actions.onSelectWeapon('spear'); return true; }
  if (code === 'Digit5') { actions.onSelectWeapon('gauntlets'); return true; }
  if (code === 'Digit6') { actions.onSelectWeapon('wand'); return true; }
  if (code === 'Digit7') { actions.onSelectWeapon('tome'); return true; }
  if (code === 'Digit8') { actions.onSelectWeapon('bow'); return true; }
  if (code === 'Digit9') { actions.onSelectWeapon('throwing_daggers'); return true; }
  if (code === 'Digit0') { actions.onSelectWeapon('astral_orb'); return true; }
  if (code === 'KeyQ') { actions.onSelectVerdict('Normal'); return true; }
  if (code === 'KeyW') { actions.onSelectVerdict('Crit'); return true; }
  if (code === 'KeyE') { actions.onSelectVerdict('Graze'); return true; }
  if (code === 'KeyR') { actions.onSelectVerdict('Whiff'); return true; }
  if (code === 'KeyT') { actions.onSelectVerdict('Backlash'); return true; }
  if (code === 'KeyD') { actions.onToggleDodge(); return true; }
  if (code === 'KeyL') { actions.onToggleLethal(); return true; }
  if (code === 'KeyH') { actions.onCycleHeresy(); return true; }
  if (code === 'KeyV') { actions.onPlayWarp(); return true; }
  if (code === 'KeyC') { actions.onPlayVictory(); return true; }
  if (code === 'KeyS') { actions.onRequestSurrender(); return true; }
  if (code === 'KeyX') { actions.onSwapEquip(); return true; }
  if (code === 'KeyB') { actions.onToggleHolster(); return true; }
  if (code === 'Space') { e.preventDefault(); actions.onTogglePause(); return true; }
  if (code === 'KeyZ') { actions.onToggleSlowMo(); return true; }
  if (code === 'ArrowLeft') { e.preventDefault(); actions.onStepBackFrame(); return true; }
  if (code === 'ArrowRight') { e.preventDefault(); actions.onStepForwardFrame(); return true; }
  if (code === 'KeyP') { actions.onTogglePortrait(); return true; }
  if (code === 'KeyY') { actions.onTogglePhysicsHud(); return true; }
  if (code === 'KeyA') { actions.onToggleAmbientPhysics(); return true; }
  if (code === 'KeyF') { actions.onToggleRail(); return true; }
  return false;
}
