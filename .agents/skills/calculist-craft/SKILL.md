---
name: calculist-craft
description: Authoritative engineering, pixel-craft, security, and verification invariants for CALCULIST (Studio: Mathinik). Active across every pass from Pass 0-SPEC through Pass 4B.
---

# CALCULIST Craft & Engineering Invariants (v2.6)

Always consult `FEATURE_MAP.json` before searching the repository, check `docs/CATALOG_NUMBERS.md` for all numeric stats/sigils/edicts/relics (zero invented numbers), and read ONLY `[ALL PASSES]` plus the active pass section in `CALCULIST_SPEC.md` and its referenced Bible(s) in `docs/`.

## 1. Architecture, Determinism & Security Guardrails

- **Codebase as a Garden (Zero Bad Precedent):** Never copy an existing shortcut or banned pattern. Fix root causes structurally instead of stacking band-aids.
- **Cumulative Cross-Phase & Zero-Band-Aid Checkup Rule:** Every Milestone Checkup (`CHECKUP-2`: Phase `0+1+2`, `CHECKUP-3`: Phase `0+1+2+3`, `CHECKUP-4`: All Phases) MUST verify end-to-end interconnected wiring across all prior phases (zero dead hooks or loose ends) AND run a dedicated **Band-Aid & Shortcut Hunt** that identifies any band-aids, temporary shims, caller-side workarounds, or duplicated state so they are ripped out and replaced with production-grade structural solutions at the single owning abstraction.
- **Strict Pure Core Firewall:** `src/core/**` and `src/data/**` MUST remain 100% pure deterministic TypeScript — zero DOM, Canvas, Audio, `window`, `performance.now()`, or `Math.random()`. Use `SeededRng` (Mulberry32) in `src/core/rng.ts`. Presentation randomness uses a turn-seeded `(turnSeed, hitIndex)` PRNG.
- **AST-Enforced API Confinement (`scripts/check-guardrails.mjs`):**
  - Ban `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `eval(`, `new Function(`, `document.write(`, and `javascript:` literals in `src/**` (use `document.createElement` + `textContent`).
  - Ban `localStorage` / `sessionStorage` in `src/**` (use `SaveService` targeting `calculist_db` with in-memory fallback and strict rejection of `__proto__`, `constructor`, `prototype` keys during hydration).
  - Ban raw `setTimeout` / `setInterval` in `src/**` (use tick-driven `MasterClock` `dt <= 50ms` + single `requestAnimationFrame` `clock_driver.ts` + `ActionScript`).
  - Ban raw `AudioContext`, `createOscillator`, `createBuffer` outside `AudioDirector` / `plinkfx` (never call `createBuffer()` inside `play*()`).
  - Ban hardcoded secret prefixes (`sk-`, `sk-live-`, `ghp_`, `github_pat_`, `AIza`, `AKIA`, private key headers) across `src/**`, `scripts/**`, `public/**`.
  - Dynamically import `#devlab` (`src/dev/**`) strictly inside `if (import.meta.env.DEV)` so production builds tree-shake it to `0` bytes.
- **Strict TypeScript & Module Caps:** `strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true`. Executable, script, and test files MUST stay `<= 650` lines (target `<= 450–600`); pure content catalogs may run `<= 1,500` lines split cleanly by realm/stage. Zero circular imports.
- **99% Comment Ban & Zero Unsolicited Markdown:** Never create unsolicited `.md` files outside `docs/` and never edit `.agents/skills/*` unless explicitly asked. Never write "what" comments, changelogs, or excuse comments (`TODO`, `FIXME`, `HACK`, `workaround`). Keep `<= 1%` surgical notes strictly for non-obvious math or snap invariants.
- **Cross-Session Decision Log (`docs/DECISION_LOG.md`):** Before modifying core combat, save serialization, compositor, physics, or choreography architecture, search `docs/DECISION_LOG.md` for prior rejected alternatives so solved traps are never reintroduced.
- **Pass-End Log Append:** At the end of every non-trivial pass, append one concise entry (5–8 lines: Pass ID, touched files, locked decisions, rejected alternatives, and guardrail/test added) to `docs/DECISION_LOG.md`.
- **Coordinated Skill Roster:** Pair cleanly with project skills (`pixelfx`, `plinkfx`, `systematic-debugging`, `verification-before-completion`, `receiving-code-review`, `requesting-code-review`) and global skills (`/impeccable`, `/no-ai-slop`, `/hallmark`, `/teamwork`). On Windows PowerShell hosts, always invoke `npm.cmd` / `npx.cmd`.

## 2. Core Math, Combat & Persistence Locks

- **15-State Battle FSM (`docs/battle_fsm.mmd`):** Keep `fsm.ts` and `docs/battle_fsm.mmd` 100% synced (`node scripts/export-fsm-chart.mjs --check`). `DEATH_COLLAPSE -> VICTORY_FLOURISH` runs strictly on enemy defeat (Hero defeat bypasses `VICTORY_FLOURISH`).
- **Atomic TurnResolution & Impact Gates:** Pre-compute full deterministic `TurnResolution` in `< 1ms` median; commit visible HP, Shield, Guard, floaters, procs, hitstop, and SFX strictly at each `hit.t` Impact Gate (zero `t = 0` HP mutations).
- **Math Engine Locks:** Overworld scales via **longer compact-digit chains** (strictly positive operands/intermediates/answers — never tedious 3-digit mental slogs); Nethercore is strictly unsigned `4-BIT`/`8-BIT` with `>= 12`-char dynamic input ceiling. Keep `solveMult` and `heresyMult` separate (`Measured Tempo` flattens only `solveMult -> 1.0×`). Strip leading zeros while preserving `"0"`. Guard `0 / N = 0%` with `Number.isFinite`. Clamp `effectiveStat >= 0` after flat-then-percent reductions before hyperbolic mitigation.
- **Status, Guard, Desperation & Surrender Locks:** All base DoTs and all 6 DoT Fusions execute strictly at `DOT_TICK` in priority (`Hellfire [50% Shield shred] -> Plagueburst -> Cauterize -> Brimstone -> Gangrene -> Venomblood`). Hybrids start on Weapon A and obey AABB max-2-in-a-row `WEAPON_SWAP`. Reroll/Skip start at 1 charge each and never auto-refill without Sigils. Guard stacks: `3/4/4` Titans, `6/8` Champions, `10` Pinnacles (`0` Regulars). Boss Desperation (`<= 30%` HP) latches permanently (`desperationTriggered = true`). Heresy Crits are undodgeable. Pause concedes record canonical `SURRENDERED` with atomic `lastPaidRound` Runic Gold safety and 6 canonical `SaveService` Resume Anchors.

## 3. 32-Bit Pixel Craft, Physics & Audio Locks

- **480×270 Dual-Buffer Compositor:** `imageSmoothingEnabled = false`, `image-rendering: pixelated`, `'fit-16x9'` desktop scaling + `320×210` Portrait crop, `snapPx()` everywhere (`Math.round(` banned in `src/presentation/**`). Zero abrupt full-screen black/crimson backdrop strobes.
- **Physics & Anatomy (`src/presentation/physics/`):** Zero-allocation typed pools, `< 1.0 ms/frame` at 120 Hz, native 30/60/90/120/144+ Hz parity, pure boolean `Ambient Physics: ON / OFF` toggle. Enforce **Universal Melee Laws 1–3** (`crossguard -> hand_main -> grip -> hand_off` + tiered wrist-lock caps; seamless 65–100% dash-to-windup + tucked back-hop + subdued `0.68×` holster; 2.5D tilted perspective slash ellipses) and Contracts A–D (`ActionScriptId`, `WeaponCue`, `AnchorTrack`, symmetric `defenderCues` / `heroDefenderCues`).
- **Color, Wear & Readability Locks:** Paint `OBSIDIAN_CRIMSON` void cores over stepped crimson back-glow inside `colorBuf` and reserve `lightBuf` strictly for outer electric-crimson rims and hot tips. Cap biome backdrop walls at `<= 28%` lightness. Track **+3% upward Battle Wear Hysteresis** (`tattered -> disheveled` at `>= 33%`, `disheveled -> complete` at `>= 68%`) strictly in-memory in `src/presentation/`. Render universal `32×4px` micro-HP + cyan Shield bars at `FLOOR_Y + 5px`.
- **VFX-First / Zero Orphan SFX Law:** Never add or trigger SFX for combat or UI actions whose visual feedback does not yet exist.
- **UI & Micro-Interaction Guardrails:** Modular token CSS (`src/styles/`), local `.woff2` fonts with `tabular-nums` slashed-zero monospace, compositor-only `transform`/`opacity` transitions (`cubic-bezier(0.22, 1, 0.36, 1)` 150–180ms, `prefers-reduced-motion` safe, `transition: none` on the live Solve Timer bar), and integer pixel grids (`16×16`, `24×24`, `32×32`, `64×64`).

## 4. Mandatory Pass Verification & Handoff

Never close a pass on diffs alone. Every handoff MUST include:

1. Full `npm.cmd run check` (plus `npm.cmd run sim:balance` and `npm.cmd run build` when applicable) outputs.
2. Playwright visual/contact-sheet inspection notes (`0` console errors; save temporary captures strictly in gitignored `.qa-tmp/` and delete temporary capture scripts before finishing).
3. Exact line counts & comment counts for all new/edited files + `git status --short`.
4. **Walls Hit & Rejected Alternatives** + **Unrequested / Autonomous Additions & Changes**.
5. Updated `FEATURE_MAP.json` and a concise entry appended to `docs/DECISION_LOG.md`.
