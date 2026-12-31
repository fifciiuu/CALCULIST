# CALCULIST — Workflow, Security, Tooling & UI Craft Proposal

**Status:** Ready for Integration (Pre-Stage 3 & Ongoing Stage 2 Engineering)  
**Scope:** Anti-band-aid agent skills, Git-backed cross-session memory (`docs/DECISION_LOG.md`), supply-chain and repository security (`Betterleaks`, AST guardrails, VS Code/Antigravity extensions), the 20-point CALCULIST Threat Matrix (Solo / Pass 4A / Pass 4B), and the drop-in High-Craft UI Micro-Interactions Appendix for `/impeccable` (Passes 3A–4A).

---

## 1. Agent Skills Stack & Anti-Band-Aid Workflow

### 1.1 Active Skill Roster (Zero Overlapping Jobs)

Co-installed skills with overlapping descriptions create silent routing conflicts where an agent activates the wrong skill or overrides strict project invariants while reporting success. Keep every installed skill scoped to one distinct domain:

| Skill                                        | Location                     | Job in `calculist`                                          | Active Stage |
| :------------------------------------------- | :--------------------------- | :---------------------------------------------------------- | :----------- |
| **`calculist-craft`**                        | `.agent/skills/` (project)   | Core invariants, architecture, pixel craft, AST rules       | All passes   |
| **`pixelfx`**                                | `.agent/skills/` (project)   | Procedural pixel VFX presets & canvas particles             | Stage 2      |
| **`plinkfx`**                                | `.agent/skills/` (project)   | Procedural Web Audio SFX synthesis                          | Stage 2D     |
| **`systematic-debugging`** _(add)_           | `.agent/skills/` (project)   | 4-phase root-cause tracing before any edit                  | All passes   |
| **`verification-before-completion`** _(add)_ | `.agent/skills/` (project)   | Fresh command proof & Red-Green revert checks               | All passes   |
| **`receiving-code-review`** _(add)_          | `.agent/skills/` (project)   | Anti-sycophancy technical verification against live `src/`  | All passes   |
| **`requesting-code-review`** _(add)_         | `.agent/skills/` (project)   | Pre-commit self-audit (especially for autonomous refactors) | All passes   |
| **`/impeccable`**                            | Global + `.gemini/` hook     | 32-bit dark-fantasy UI architecture & visual elevation      | Passes 3A–4A |
| **`/no-ai-slop`**                            | Global (`~/.agents/skills/`) | Sharp Pursuer dialogue, barks, and Almanac prose            | Stage 3D     |
| **`/hallmark`**                              | Global (`~/.agents/skills/`) | Multi-width visual polish audit                             | Pass 4A      |
| **`/teamwork`**                              | Global                       | Read-only parallel Milestone Checkups (1, 2, 3)             | Milestones   |
| **`/grill-me`**                              | Global                       | Pre-build design interrogation                              | Design locks |

### 1.2 Why Cherry-Pick `obra/superpowers` (and Skip the Rest)

- **Install strictly the 4 engineering rigor skills** directly into `calculist/.agent/skills/`. They eliminate band-aid fixes, force backward call-stack tracing, and push Antigravity to push back with file evidence whenever an external planner's assumption doesn't match the live codebase.
- **Skip `using-superpowers`, `brainstorming`, `writing-plans`, `subagent-driven-development`, `using-git-worktrees`, and `test-driven-development`:** The full plugin acts as an opinionated OS that hijacks locked `CALCULIST_SPEC.md` pass prompts, spawns unnecessary Git worktrees on Windows, duplicates `/teamwork` and `/grill-me`, and clashes with visual `#devlab` iteration and opportunistic refactors.
- **Skip `andrej-karpathy-skills`:** Its strict ban on unrequested refactors actively suppresses helpful autonomous catches (such as the Pass 1E-2 `problemHistory` resume self-collision and `fullShieldAbsorb` vs `silverBlock` fixes). Keep relying on your mandatory **Unrequested / Autonomous Additions & Changes** handoff section instead.
- **Skip Grafana Loki, Semgrep MCP, and Snyk MCP:** CALCULIST is an offline-first client-side SPA with zero backend log servers or cloud APIs. Local deterministic scripts (`npm.cmd run check`, `npm.cmd run qa:visual`, `Betterleaks`) cost zero idle tokens and carry zero MCP prompt-injection surface.

### 1.3 Install & Supply-Chain Hygiene Commands (Windows CMD)

Run inside `calculist` (choose **Antigravity** and **Project** when prompted):

```cmd
npx.cmd skills add obra/superpowers --skill systematic-debugging
npx.cmd skills add obra/superpowers --skill verification-before-completion
npx.cmd skills add obra/superpowers --skill receiving-code-review
npx.cmd skills add obra/superpowers --skill requesting-code-review
```

Verify landed files, prune unused risky global skills (`find-skills`), and read each `SKILL.md` before committing:

```cmd
npx.cmd skills remove find-skills
dir /b .agent\skills
git status --short
```

**Supply-Chain Rule Going Forward:** Never install a skill blindly from directory leaderboards (`skills.sh` "Safe" badges have been bypassed by real-world infostealer campaigns like LeaderboardCoup). Always open the upstream GitHub repo, inspect `SKILL.md` and any bundled scripts first, and commit project skills inside `.agent/skills/` so `git diff` catches any mutation.

### 1.4 Eliminating Blind-Planner Distrust (Two-Stage Planning Loop)

External planners cannot inspect live line counts, transitive imports, or exact symbol signatures. Split planning into two clean roles for complex fixes or architectural passes:

1. **Repo-Grounded Diagnosis (Inside Antigravity — Read-Only First):** Ask Antigravity to inspect the live files, trace the root cause, present 2–3 architectural options explicitly labeling which ones are band-aids vs. structural fixes, list exact files and line-count headroom impacts, and **stop without editing**.
2. **Adversarial Design Check (In the Notebook):** Bring Antigravity's read-only options to the notebook to sanity-check against `CALCULIST_SPEC.md` and your bibles before authorizing edits.
3. **Promote Every Caught Band-Aid Into Code:** Any time an agent slips a shortcut (raw timer, `Math.round()` in presentation, unregistered `.act` ID, leaked secret pattern), convert the fix into a permanent rule inside `scripts/guardrail_rules.mjs` or a Vitest regression test.

---

## 2. Cross-Session Memory (`docs/DECISION_LOG.md`)

Because `calculist` uses one fresh Antigravity chat per pass, new sessions start blind to traps solved three passes ago. Instead of running an external Postgres transcript server, commit a lean, `grep`-searchable **`docs/DECISION_LOG.md`** in Git (zero idle tokens, versioned alongside code).

### 2.1 Starter Template (`docs/DECISION_LOG.md`)

```markdown
# CALCULIST — Architectural Decision & Trap Log

Search this file before refactoring tightly coupled modules (`combat_engine.ts`, `choreographer.ts`, `save_schema.ts`, `compositor.ts`). Keep entries terse (5–8 lines per pass).

---

## Pass 1E-2 — Lossless Save Resume & Stage 2 Seams

- **Files:** `combat_engine.ts`, `hit_gates.ts`, `save_schema.ts`, `save_serializer.ts`, `statuses.ts`, `dot_tick.ts`
- **Decisions Locked:** Deferred `problemHistory` dedup appends until commit/reroll/Halting Seal so `lockedProblemSeed` reload reproduces problems bit-for-bit; separated `fullShieldAbsorb` (Lantern 3pc cleanse) from `silverBlock = fullShieldAbsorb && !shieldBroken` (VFX); removed `dot_tick.ts` re-export from `statuses.ts` to break 4-way cycle.
- **Rejected:** Slicing `problemHistory.slice(0, -1)` on resume (corrupts saturated 24-entry ring buffer tie-breaks); gating Lantern cleanse on `silverBlock`.
- **Guardrail/Test:** `tests/save_resume.test.ts` + 0-cycle check.

## Pass 2B-0b — Full-Stage 16:9 Scaling, No Black-Screen Flash & 15-State FSM

- **Files:** `compositor.ts`, `camera.ts`, `fsm.ts`, `clip_registry.ts`, `choreographer.ts`
- **Decisions Locked:** Added `'fit-16x9'` presentation mode to fix laptop DPI postage-stamp quantization; removed abrupt 2-frame full-backdrop black/crimson impact flash; promoted `VICTORY_FLOURISH` into canonical 15-state FSM (enemy defeat only); extracted `WeaponClipRegistry` so weapon passes drop isolated files without editing `choreographer.ts`.
- **Rejected:** Integer-only scaling at `< 540px` CSS height; keeping full-screen contrast strobe on Crits/Lethals.
- **Guardrail/Test:** `docs/battle_fsm.mmd` export check + Playwright `1280x520` viewport verification.
```

### 2.2 Drop-In Addition for `.agent/skills/calculist-craft/SKILL.md`

Add these two bullets under **Architecture, Determinism & Anti-Slop Guardrails**:

```markdown
- **Cross-Session Decision Log (`docs/DECISION_LOG.md`):** Before modifying core combat, save serialization, compositor, or choreography architecture, search `docs/DECISION_LOG.md` for prior rejected alternatives so solved traps are never reintroduced.
- **Pass-End Log Append:** At the end of every non-trivial pass, append one concise entry (5–8 lines: Pass ID, touched files, locked decisions, rejected alternatives, and guardrail/test added) to `docs/DECISION_LOG.md`.
```

---

## 3. Security Hardening, Secret Scanning & Editor Extensions

### 3.1 Secret Scanning Stack (Zero SaaS Cost, Zero LLM Tokens)

1. **GitHub Push Protection:** In `github.com/fifciiuu/calculist` -> **Settings** -> **Code security** -> enable **Secret scanning** and **Push protection**. Blocks accidental pushes containing known token formats before they enter remote Git history.
2. **`.gitignore` Hardening:** Confirm these entries are present in `calculist/.gitignore`:
   ```gitignore
   .env
   .env.*
   *.pem
   *.key
   *.p12
   *.pfx
   *.keystore
   *.jks
   .impeccable/config.local.json
   .qa-tmp/
   ```
3. **Local Pre-Commit Scanner with `Betterleaks`:** `Betterleaks` is the MIT-licensed open-source successor to Gitleaks with substantially higher secret recall.
   - **Install on Windows (via `winget`, `scoop`, or Go/release binary from GitHub `betterleaks/betterleaks`):**
     Verify installation in CMD:
     ```cmd
     betterleaks --version
     ```
   - **Scan existing repo history once:**
     ```cmd
     betterleaks git -v
     ```
   - **Wire `.git/hooks/pre-commit`** (create `.git/hooks/pre-commit` with LF line endings so Git for Windows executes it cleanly on every commit):
     ```sh
     #!/bin/sh
     if command -v betterleaks >/dev/null 2>&1; then
       betterleaks git --staged --no-banner --redact
       status=$?
       if [ $status -ne 0 ]; then
         echo "[pre-commit] Blocked: Betterleaks detected a potential secret in staged changes."
         exit 1
       fi
     fi
     ```

### 3.2 Deterministic Security Additions for `scripts/guardrail_rules.mjs`

Add these 4 static AST/pattern rules to `scripts/guardrail_rules.mjs` so every `npm.cmd run check` enforces them deterministically:

1. **Dynamic Code Execution Ban (`src/**`):** Reject `eval(`, `new Function(`, `document.write(`, and string-literal `javascript:`URLs (alongside the existing`innerHTML`/`outerHTML`/`insertAdjacentHTML` AST ban).
2. **Hardcoded Secret Prefix Tripwire (`src/**`, `scripts/**`, `public/**`):** Fail if any string literal matches common high-confidence credential prefixes (`sk-`, `sk-live-`, `ghp*`, `github_pat*`, `AIza`, `AKIA`, `-----BEGIN .\* PRIVATE KEY-----`).
3. **Production `#devlab` Tree-Shake Guard (`src/main.ts` / router entry):** Verify `#devlab` (`src/dev/**`) is never statically imported outside `if (import.meta.env.DEV)` so Vite strips dev tooling completely from release builds.
4. **Prototype-Pollution Key Check (`src/storage/save_schema.ts` & `save_serializer.ts`):** Reject `"__proto__"`, `"constructor"`, and `"prototype"` keys when validating/hydrating `Record<string, number>` maps (`ownedSigils`, `activeRun`, and future Pass 4B network payloads), backed by a unit test in `tests/save.test.ts`.

### 3.3 Lean VS Code / Antigravity Extensions (High Signal, Low RAM)

Skip bloated security IDE plugins and redundant linters. Keep your editor fast with just these targeted extensions:

| Extension                            | Extension ID               | Why It Earns Its Slot                                                                                                          | When to Install    |
| :----------------------------------- | :------------------------- | :----------------------------------------------------------------------------------------------------------------------------- | :----------------- |
| **Error Lens**                       | `usernamehw.errorlens`     | Displays strict TS (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) errors inline on the exact line without hovering | **Now**            |
| **Vitest**                           | `vitest.explorer`          | Run/debug single `fast-check` or combat tests straight from the editor gutter instead of waiting for the full 15s suite        | **Now**            |
| **Markdown Preview Mermaid Support** | `bierner.markdown-mermaid` | Renders `docs/battle_fsm.mmd` (15-state Battle FSM) directly inside VS Code/Antigravity preview                                | **Now**            |
| **Git Graph**                        | `mhutchie.git-graph`       | Lightweight visual pass-per-commit history & diff inspection (far lighter than full GitLens)                                   | **Now (Optional)** |
| **Even Better TOML**                 | `tamasfe.even-better-toml` | Syntax & validation for `src-tauri/Cargo.toml` and Tauri config files                                                          | **Pass 4A**        |
| **rust-analyzer**                    | `rust-lang.rust-analyzer`  | Rust language server for Tauri v2 desktop wrapper (leave uninstalled until Pass 4A to avoid idle RAM overhead)                 | **Pass 4A**        |

---

## 4. 20-Point Threat Matrix for CALCULIST

Combines the 14 standard web-app attacks with the 6 game, Tauri v2, and LAN WebSocket threat surfaces that SaaS checklists miss.

### 4.1 Active Now (Solo Offline — Stages 1–3)

| #     | Threat Vector                               | CALCULIST Surface                                                                 | Deterministic Control                                                                                                              |
| :---- | :------------------------------------------ | :-------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------- |
| **1** | **Unprotected `/admin` route**              | `#devlab` (`?lab=1`) physics bench & spawners                                     | Dynamically import `src/dev/**` strictly inside `if (import.meta.env.DEV)` so production builds tree-shake it to 0 bytes.          |
| **2** | **Negative / `NaN` / `Infinity` inputs**    | Shop gold math, HP/Shield mutations, math answers, corrupted saves                | Keep `Number.isFinite` and `>= 0` bounds in `sanitizer.ts`, `economy.ts`, `save_schema.ts`, and `fast-check` tests.                |
| **3** | **Double-spend / Replay clicks**            | Rapid double-clicks on `PURCHASE`, `CLAIM`, `ESCAPE`                              | Enforce `uiActionLock`, monotonic `navToken`, and idempotent ownership/phase guards inside `economy.ts` & `combat_engine.ts`.      |
| **4** | **Stored XSS via Username**                 | **Heretic Dossier** username (`1–16` chars), later rendered to LAN Duel opponents | Keep AST `innerHTML` ban, render exclusively via `textContent`, and enforce strict character allowlisting in `save_schema.ts`.     |
| **5** | **`.env` & Secrets in Git**                 | Local `.env*`, skill keys (`Together AI`), future signing keystores               | `.gitignore` rules + GitHub Push Protection + local `Betterleaks` pre-commit hook + `guardrail_rules.mjs` prefix tripwires.        |
| **6** | **AI Tool Supply-Chain / Prompt Injection** | Third-party skills & MCP servers running locally                                  | Inspect `SKILL.md` + scripts on GitHub before install; prefer local CLI scripts over third-party MCPs; prune unused global skills. |
| **7** | **Prototype Pollution in Hydration**        | `ownedSigils: Record<string, number>` & JSON hydration in `SaveService`           | Explicitly reject `__proto__`, `constructor`, and `prototype` keys in `save_schema.ts` and `save_serializer.ts`.                   |

### 4.2 Pass 4A (Tauri v2 Desktop & Capacitor Android Packaging)

| #      | Threat Vector                                            | CALCULIST Surface                                                 | Deterministic Control                                                                                                                                                                                                                 |
| :----- | :------------------------------------------------------- | :---------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **8**  | **Tauri v2 CSP Off-by-Default & `data:`/`blob:` Bypass** | `src-tauri/tauri.conf.json` (CVE-2026-95626 class)                | Explicitly enable strict CSP: `default-src 'self'`; `script-src 'self'` (zero `'unsafe-inline'`, zero `data:`, zero `blob:`); `font-src 'self'`; `connect-src 'self' ipc: http://ipc.localhost` (+ local `ws:` only when Duel ships). |
| **9**  | **Over-Privileged Tauri Capabilities**                   | `src-tauri/capabilities/*.json`                                   | Explicitly list allowed capability files in `tauri.conf.json`; grant zero unused plugins (`fs`, `shell`, `http`); enable `build.removeUnusedCommands` in release builds.                                                              |
| **10** | **Leaked Signing Keys & Vulnerable Deps**                | Tauri code-signing cert, Android `.keystore`, `package-lock.json` | Store release keystores outside the repo / in CI Secrets; keep `package-lock.json` committed; run `npm.cmd audit --audit-level=high` before milestone releases.                                                                       |

### 4.3 Pass 4B (LAN Duel WebSockets & Cloud `SyncAdapter`)

| #      | Threat Vector                                  | CALCULIST Surface                             | Deterministic Control                                                                                                                                                                                                                        |
| :----- | :--------------------------------------------- | :-------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **11** | **IDOR (URL ID Swap)**                         | Cloud profile fetch/save endpoints            | Never trust client-supplied `userId` in URLs/bodies; derive user identity strictly from verified server auth tokens.                                                                                                                         |
| **12** | **API Keys in Client Bundle**                  | `VITE_*` env vars during `SyncAdapter` wiring | Never place private service keys in `VITE_*` variables (compiled into public JS); proxy privileged calls through a backend edge function.                                                                                                    |
| **13** | **Client-Side Price / Stat Tampering**         | Shop unlocks & LAN Duel loadouts              | Compute prices strictly from canonical `src/data/classes.ts` in `economy.ts` (never DOM attributes). In LAN Duel, validate `classId` and re-hydrate canonical stats on the host—never trust client-sent HP/ATK/SPD blobs or IndexedDB saves. |
| **14** | **Mass Assignment at Signup / Sync**           | `SyncAdapter` profile upsert payloads         | Allowlist mutable fields explicitly server-side (`username`, `portraitId`, `settings`); reject injected `role` or unverified `Mastery Seals`.                                                                                                |
| **15** | **Brute-Forced Room / Slot Codes**             | LAN Duel join screen & auth login codes       | Use high-entropy room/slot tokens and rate-limit / lock out peers after repeated failed join attempts.                                                                                                                                       |
| **16** | **Forged `elapsedMs` & Out-of-Turn Cheating**  | LAN Duel `SUBMIT_SOLVE` packets               | Host stamps `turnStartMs` on problem broadcast and calculates `elapsedMs` solely on the host clock; drop out-of-turn commands and attach monotonic turn sequence nonces to block replays.                                                    |
| **17** | **WebSocket Hijacking (CSWSH) & Frame Floods** | Local LAN Duel WebSocket host                 | Validate `Origin` header on WebSocket upgrade; cap max payload at `4 KB`; reject unexpected binary frames; disable `permessage-deflate` compression bombs; enforce per-socket message rate limits.                                           |
| **18** | **SQL Injection**                              | Future SQL-backed `SyncAdapter` (N/A offline) | Use strictly parameterized queries / prepared statements for every DB operation.                                                                                                                                                             |

### 4.4 Out of Scope for CALCULIST (Applicable to Backend Apps Like `kinship-scrapbook`)

| #      | Threat Vector                                 | Why N/A in CALCULIST                                                                                                        |
| :----- | :-------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------- |
| **19** | **Fake Payment Receipts**                     | Zero paid IAPs. If paid DLC/Weapon Skins ever ship, verify Google Play / Stripe receipts strictly server-side via webhooks. |
| **20** | **Malicious File Uploads (`selfie.jpg.php`)** | Zero user file uploads (all portraits are procedural pixel renders).                                                        |

---

## 5. High-Craft UI Micro-Interactions Appendix (Drop-In Section 9 for UI Proposal)

Paste this section into `CALCULIST — Full UI, HUD & UX Design Proposal` under **Flexible Visual Proposals** so `/impeccable` applies consistent physical medieval motion across Passes 3A, 3B, 3C, and 4A without adding a conflicting transitions skill.

### 5.1 Non-Negotiable Motion & Performance Guardrails

- **Compositor-Only Properties:** Animate exclusively `transform` and `opacity` (never `width`, `height`, `top`, or `left`), avoiding layout thrashing and leaving `will-change` unset on idle elements.
- **Weighted Medieval Curve:** Standard easing is `cubic-bezier(0.22, 1, 0.36, 1)` (`150–180ms`) with zero rubbery spring bounce and crisp `0px` chamfered borders.
- **Zero `PLAYER_TURN` Distraction:** The Solve Timer Bar keeps `transition: none` on width and zone color so `30%`, `60%`, and `80%` cutoffs snap frame-exact.
- **Reduced-Motion Safe:** Wrap directional slides, origin scales, and velocity tilts inside `@media (prefers-reduced-motion: no-preference)`. Under `prefers-reduced-motion: reduce`, degrade gracefully to clean `100ms` opacity/border transitions while keeping functional progress indicators (like Hold-to-Confirm fill) intact.

### 5.2 Five Adapted Micro-Interactions (Reskinned for 32-Bit Iron & Parchment)

1. **Sliding Iron Deadbolt Toggle (Settings 4 Switches & Formula Grimoire Bit-Switches):**
   - _Recipe:_ Square iron latch (`0px` chamfer) slides across its slot over `140ms` with a subtle `2–3px` horizontal stretch along travel (`scaleX(1.14) -> 1.0`), snapping cleanly into the burnished antique-gold `ON` or weathered-iron `OFF` notch.
2. **Crimson Blood-Fill Hold-to-Confirm (`RESET PROFILE` Confirm & Optional `SURRENDER` Confirm):**
   - _Recipe:_ Holding pointer/Space/Enter sweeps a sharp crimson fill (`#991b1b`) left-to-right across the button over `800ms` (`transform: scaleX(0 -> 1)`, `transform-origin: left`). Releasing early immediately drains the fill back (`180ms` ease-out) and cancels without firing. Leave `QUIT` instant since progress saves cleanly.
3. **Leading-Edge Tab Bar Glide (Briefing Steppers/Filters, Pause 4 Tabs, Shop Tabs, Codex 5 Tabs + `[COMBAT]/[ALMANAC]`, Trial Ledger Pills):**
   - _Recipe:_ A razor-sharp `2px` antique-gold indicator bar (or chamfered iron active frame) tracks the active tab using leading-edge velocity—the leading edge stretches toward the target tab first (`scaleX` expansion), then the trailing edge snaps cleanly into alignment (`170ms`, `cubic-bezier(0.22, 1, 0.36, 1)`).
4. **Origin-Aware Modal & Popover Bloom (`?` Info Popovers, Heretic Dossier, Portrait Picker, Pause Modal, Trial Ledger Drawer):**
   - _Recipe:_ Measure the clicked trigger's `getBoundingClientRect()` center relative to the modal/popover box and set `transform-origin` dynamically before transitioning `opacity: 0 -> 1` and `scale(0.94) -> 1` over `160ms`. Every popover grows directly out of the button that summoned it.
5. **Tactile Micro-Accents (Quill Unroll, Optional Hanging `%` Tilt, Stepped Fluid HP Settle):**
   - _Quill Unroll (Heretic Dossier Name Edit):_ Clicking the `16x16` Quill Icon slides the Quill smoothly to the right as an engraved antique-gold underline unrolls (`scaleX(0 -> 1)`, `160ms`) into the inline `1–16` char input.
   - _Hanging Brass Velocity Tilt (Settings Audio Sliders — Optional):_ Small iron-framed `%` tag above the slider thumb swings slightly ($\pm 8^\circ$ max, heavily damped back to $0^\circ$) based on drag velocity—zero release test blips.
   - _Stepped Pixel Fluid Settle (Battle HUD HP / Shield Edge):_ On lifesteal or damage chunks, apply a crisp `1–2px` stepped horizontal edge settle along the active bar cap while preserving exact instant chunking + `150ms` hold / `300ms` pale-ivory Ghost Bar drain underneath.

_(Explicitly Cut/Parked from Video: **Magnetic Button** cut as SaaS clutter that fights custom Dagger/Gauntlet cursors and stone-slab presses; **Skeleton Handoff** cut because CALCULIST is 100% offline with zero API latency; **Button-to-Progress** parked strictly for Pass 4B async `SyncAdapter` Cloud Sync and LAN Duel handshakes.)_

### 5.3 Five Original CALCULIST Craft Transitions

1. **Wax-Seal Stamp & Card Recoil (Briefing Step 3 Edicts, Debrief Multipliers, Pursuer `VANQUISHED`, Mastery Seals):**
   - Toggling an Edict ON or awarding a seal drops the crest along Z (`scale(1.35) -> 0.96 -> 1.0` over `160ms`), nudges the parent card `translateY(1px)` on impact, and spawns 2–3 pixel crimson flecks. Toggling an Edict OFF cracks the seal cleanly with a `110ms` fade.
2. **Directional Stepper Glide (Briefing Steps `1 <-> 2 <-> 3` & Codex `[COMBAT] <-> [ALMANAC]`):**
   - Compare `nextIndex > prevIndex` so incoming step/drawer content glides `14px` in the exact travel direction (`translateX(14px -> 0)` forward, `-14px -> 0` backward, `160ms`) synced with the Leading-Edge Tab Bar Glide.
3. **Resonant Fusion Tether (Codex `AFFLICTIONS` Base DoTs -> 6 Fusion Cards):**
   - Hovering or clicking any of the 4 Base DoT cards (`BLAZE`, `BLEED`, `POISON`, `BLIGHT`) dims the 3 unrelated Fusion cards below to `opacity: 0.32`, lifts the 3 matching Fusion recipes `translateY(-1px)`, brightens their corner rivets in the element tint, and runs one clean diagonal sheen sweep across their `[Base A] + [Base B]` badge.
4. **Two-Step Draft Focus Lock (Sigil Draft `1 / 2 / 3` Selection):**
   - First keypress/tap highlights the chosen Sigil card (`translateY(-4px)` + antique-gold border sheen), dims the other two sibling cards to `opacity: 0.45`, and pulses the `CLAIM` prompt gently so the two-step confirm state is unmistakable.
5. **Mechanical Odometer Tick (Runic Gold Pill & Debrief Total):**
   - When Runic Gold climbs during `VICTORY_FLOURISH` coin-magnet collection, drains on a Shop unlock, or tallies during Debrief's accelerating wax-seal ceremony, clip-roll only the changing `tabular-nums` digits vertically (`90ms` ease-out) with a 2-frame antique-gold pill rim glint. Never apply to live combat solve timers.

---

## 6. Laptop Execution Checklist (15-Minute Setup)

1. **Install the 4 `superpowers` skills** into `calculist/.agent/skills/` and remove global `find-skills`; inspect all 4 `SKILL.md` files.
2. **Create `docs/DECISION_LOG.md`** using Section 2.1 and append the 2-line Decision Log rule to `.agent/skills/calculist-craft/SKILL.md`.
3. **Turn on GitHub Push Protection** in repo settings, tighten `.gitignore`, install `Betterleaks`, and add `.git/hooks/pre-commit`.
4. **Install lean editor extensions** (`Error Lens`, `Vitest`, `Markdown Preview Mermaid Support`; save `rust-analyzer` and `Even Better TOML` for Pass 4A).
5. **Append Section 5** as **Section 9: High-Craft Micro-Interactions Appendix** inside your UI Proposal Bible (and re-upload to the notebook before Pass 3A).
6. **Add the 4 security checks** from Section 3.2 into `scripts/guardrail_rules.mjs` during your next quick hygiene/plumbing pass, then verify `npm.cmd run check` stays 100% green.
