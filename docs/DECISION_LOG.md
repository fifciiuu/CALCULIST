# CALCULIST — Architectural Decision & Trap Log

Search this file before refactoring tightly coupled modules (`combat_engine.ts`, `choreographer.ts`, `save_schema.ts`, `compositor.ts`, `ik_solver.ts`, `env_field.ts`). Keep every entry terse (5–8 lines per pass).

## Pass 1E-2 — Lossless Save Resume & Stage 2 Seams

- **Files:** `combat_engine.ts`, `hit_gates.ts`, `save_schema.ts`, `save_serializer.ts`, `statuses.ts`, `dot_tick.ts`

- **Decisions Locked:** Deferred `problemHistory` dedup appends until commit/reroll/Halting Seal so `lockedProblemSeed` reload reproduces equations bit-for-bit; separated `fullShieldAbsorb` (Lantern 3pc cleanse) from `silverBlock = fullShieldAbsorb && !shieldBroken` (VFX); removed `dot_tick.ts` re-export from `statuses.ts` to break a 4-way circular import.

- **Rejected:** Slicing `problemHistory.slice(0, -1)` on resume (corrupts saturated 24-entry ring buffer tie-breaks); gating Lantern cleanse on `silverBlock`.

- **Guardrail/Test:** `tests/save_resume.test.ts` + AST 0-cycle check.

## Pass 2B-0b — Full-Stage 16:9 Scaling, No Black-Screen Flash & 15-State FSM

- **Files:** `compositor.ts`, `camera.ts`, `fsm.ts`, `clip_registry.ts`, `choreographer.ts`, `docs/battle_fsm.mmd`

- **Decisions Locked:** Added `'fit-16x9'` presentation mode to fix laptop DPI postage-stamp quantization below `540px` CSS height; removed abrupt 2-frame full-backdrop black/crimson impact strobe; promoted `VICTORY_FLOURISH` into canonical 15-state FSM (strictly on enemy defeat; Hero defeat bypasses); extracted `WeaponClipRegistry` so weapon passes drop isolated files without editing `choreographer.ts`.

- **Rejected:** Integer-only scaling at `< 540px` CSS height; keeping full-screen contrast strobe on Crits/Lethals.

- **Guardrail/Test:** `scripts/export-fsm-chart.mjs --check` + Playwright `1280×520` viewport verification.

## Pass 2B-M1 (WIP Checkpoint) -> v2.6 Consolidation & Roadmap Lock

- **Files:** `CALCULIST_SPEC.md`, `.agent/skills/calculist-craft/SKILL.md`, `docs/DECISION_LOG.md`

- **Decisions Locked:** Consolidated all 10 design Bibles into v2.6 before Stage 2 resumes: folded `axe_2h -> axe` into single mechanical `Pass 0-RENAME` (`calculist` + `Hero`); separated Surrender Tableaus (`2B-SURR-1..2`), real-room R1 Intro Breaches (`2D-INTRO-1..2`), Hero Defeats (`2E-D1..D2`), and 1-weapon-per-pass Heresies (`2B-H1..H10`, `2E-H1..H5`); moved Combat SFX to `2C-SFX` (enforcing VFX-First / Zero Orphan SFX Law); locked +3% upward Battle Wear Hysteresis strictly in-memory in `src/presentation/`; enforced cumulative read-only Milestone Checkups (`CHECKUP-1C / 2 / 3 / 4`).

- **Rejected:** Animating 5-beat Milestone/Pinnacle shutdowns or Hero Defeats on temporary placeholder dummies (double-work before Tattered rigs exist); bundling 5 Heresies or 20 Intro/Surrender clips into single bloated commits; adding tedious 3-digit arithmetic to Overworld Nightmare.

- **Guardrail/Test:** `0-SPEC` static security checks in `scripts/guardrail_rules.mjs` + `CHECKUP-1C` pre-Stage-2 wiring audit.

## Pass 0-SPEC — Spec Freeze, Security Guardrails & Catalog v2.6 Sync

- **Files:** `FEATURE_MAP.json`, `scripts/check-guardrails.mjs`, `scripts/guardrail_rules.mjs`, `src/main.ts`, `src/storage/save_schema.ts`, `src/storage/save_serializer.ts`, `tests/save.test.ts`, `docs/CATALOG_NUMBERS.md`

- **Decisions Locked:** Retired legacy `MATHINIK_V2_SPEC.md` in favor of frozen `CALCULIST_SPEC.md` (v2.6), registered `docs/DECISION_LOG.md` in `FEATURE_MAP.json`, and synced Nightmare Runic Gold (`1.60× -> 2.00×`, Hard R30 unseal, code wiring deferred to `Pass 1F-1`); enforced 4 deterministic security guardrails (AST dynamic code execution & `javascript:` URL ban, split-pattern secret prefix tripwire across `src/`/`scripts/`/`public/`, AST `#devlab` DEV-only dynamic-import tree-shake guard, and `__proto__`/`constructor`/`prototype` key rejection in save schema/serializer); converted `src/main.ts` to `if (import.meta.env.DEV)` dynamic `import('./dev/dev_lab.ts')`.

- **Rejected:** Retaining static `mountDevLab` import in `src/main.ts` (leaks `#devlab` into production `dist/`); writing raw secret prefix literals inside `guardrail_rules.mjs` (self-triggers `scripts/**` scan); mixing `0-RENAME` symbol renames into `0-SPEC`.

- **Guardrail/Test:** `npm.cmd run check` (4 security rules + `tests/save.test.ts` prototype-pollution tests), `npm.cmd run sim:balance`, and `npm.cmd run build` (`0` `#devlab` symbols in `dist/`).

## Pass 0-RENAME — Mechanical Rebrand (`calculist`, `Hero`, `axe`) & `.agents/skills/` Consolidation

- **Files:** `.agents/skills/{calculist-craft,pixelfx,plinkfx}/`, `src/config/brand.ts`, `src/data/heroes.ts`, `src/data/weapons.ts`, `src/core/**`, `src/storage/**`, `src/presentation/**`, `src/dev/**`, `scripts/sim-balance.mjs`, `tests/**`, `package.json`, `index.html`, `FEATURE_MAP.json`, `CALCULIST_SPEC.md`, `PRODUCT.md`, `DESIGN.md`, `.impeccable/design.json`, `docs/CATALOG_NUMBERS.md`

- **Decisions Locked:** Consolidated all 7 project skills under `.agents/skills/` and removed legacy `.agent/`; centralized pure brand/storage constants (`BRAND_TITLE`, `STUDIO_NAME`, `DB_NAME`, `APP_ID`) in `src/config/brand.ts` wired into `SaveService` and `src/main.ts`; mechanically renamed `src/data/classes.ts -> src/data/heroes.ts`, `Class*`/`classId`/`unlockedClassIds` -> `Hero*`/`heroId`/`unlockedHeroIds`, and `axe_2h` -> `axe` (`2H Axe` -> `Axe`, `rasterizeAxe2HState` -> `rasterizeAxeState`) with zero logic, balance, or choreography drift.

- **Rejected:** Blind global regex replace on `class` (would corrupt TypeScript `class` declarations, `className`, and `gridClass`); adding new save-schema migration fields or v2.6 gameplay changes inside `Pass 0-RENAME` (deferred to `Pass 1F-1`/`1F-2`).

- **Guardrail/Test:** Repo-wide grep confirming `0` legacy identifiers (`mathinik_v2`, `axe_2h`, `ClassId`, `classes.ts`, `.agent/skills`), `npm.cmd run check`, bit-identical `npm.cmd run sim:balance` numbers, and `npm.cmd run build` (`0` `#devlab` symbols in `dist/`).

## Pass 1F-1 — Core Math, Combat & Economy v2.6 Delta

- **Files:** `src/core/progression/economy.ts`, `src/core/progression/analytics.ts`, `src/core/combat/{combat_types,hit_gates,damage,statuses,combat_reactions,turn_resolver,enemy_resolver,dot_tick,combat_factory,combat_engine}.ts`, `src/data/enemies/scaling_curves.ts`, `src/storage/{save_schema,save_serializer}.ts`, `tests/progression.test.ts`, `tests/pass1f1_core_delta.test.ts`, `FEATURE_MAP.json`

- **Decisions Locked:** Raised Nightmare Runic Gold multiplier to `2.00×` and exported per-realm `isNightmareUnlocked`; made Player Heresy Crits (`isHeresy && verdict === 'CRIT'`) undodgeable via `TurnResolution.undodgeable`; added permanent Champion/Pinnacle `desperationTriggered` latch + one-shot `desperationSurgePending` (`BOSS_DESPERATION_SURGE` event + `TurnResolution.desperationSurgeTriggered`) with backward-compatible optional save round-tripping; locked Titan Guard `3/4/4` per stage slot; exported canonical `RunOutcome`, idempotent `computeWaveBaseGoldPayout`, `computeDebriefPayoutBreakdown`, and `TrialLedgerStatus` (`NO_EQUATIONS_RECORDED` vs `FLAWLESS_LEDGER`); extracted `rollTurnProblem`/`applyNextWaveTransition` into `combat_factory.ts` to keep `combat_engine.ts` well below the `650`-line cap.

- **Rejected:** Leaving `isInDesperation` active on Regular/Titan ranks or re-evaluating purely from live `hp / maxHp <= 0.30` (breaks permanent latch after `SIPHON_HP` healing); making `desperationTriggered` required on legacy `SerializedCombatantSnapshot` fixtures (would bloat `tests/save.test.ts` near 650 lines).

- **Guardrail/Test:** `tests/pass1f1_core_delta.test.ts` + `npm.cmd run check`, `npm.cmd run sim:balance`, and `npm.cmd run build`.

## Pass 1F-2 — 56 Tiered Achievements, 15 Hero True Names & SaveService v2.6 6-Anchor Persistence

- **Files:** `src/data/seals_catalog.ts`, `src/core/seals.ts`, `src/storage/{save_anchors,save_schema,save_serializer,save_service}.ts`, `tests/pass1f2_seals_and_saves.test.ts`, `FEATURE_MAP.json`

- **Decisions Locked:** Split the static 56-seal catalog (`16` Bronze, `17` Silver, `23` Gold, spoiler-free Boss descriptions, 15 unique `HERO_TRUE_NAMES`) into `src/data/seals_catalog.ts` with pure evaluators/sorting/3-slot picker in `src/core/seals.ts`; extracted 6 canonical `RESUME_ANCHORS`, 15-state quit/surrender matrices, and v2.6 milestone/skin/prototype-pollution validators into `src/storage/save_anchors.ts` so `save_schema.ts` stays comfortably below `650` lines and `tests/save.test.ts` remains untouched; added atomic `commitWaveClearAnchor` (single multi-store IDB transaction + idempotent `lastPaidRound` base gold banking) and `commitRunTermination` on `SaveService` with zero `wearState` serialization.

- **Rejected:** Mutating `loadActiveRun()` to inject v2.6 keys onto legacy `ActiveRunRecord` fixtures (would break strict deep-equality assertions in untouched `tests/save.test.ts`); inlining the 56-seal catalog or v2.6 validators directly into `save_schema.ts` (would breach the `650`-line cap).

- **Guardrail/Test:** `tests/pass1f2_seals_and_saves.test.ts` + `npm.cmd run check`, `npm.cmd run sim:balance`, and `npm.cmd run build`.

## Pass 1C-FIX-A — Milestone Checkup 1C Hardening, Security Closure & Stage 2 Provenance

- **Files:** `src/storage/{save_anchors,save_schema,save_serializer,save_service}.ts`, `src/core/combat/{combat_types,combat_reactions,combat_factory,combat_engine,turn_resolver,enemy_resolver,hit_gates}.ts`, `src/core/{rng,seals}.ts`, `src/core/progression/economy.ts`, `src/data/enemies/scaling_curves.ts`, `scripts/{guardrail_ast_helpers,guardrail_rules,check-guardrails}.mjs`, `tests/{pass1c_fix_a,pass1f2_seals_and_saves}.test.ts`, `CALCULIST_SPEC.md`, `.agents/skills/calculist-craft/SKILL.md`, `FEATURE_MAP.json`, `PRODUCT.md`, `DESIGN.md`, `.impeccable/design.json`, `docs/DECISION_LOG.md`, `package-lock.json`

- **Decisions Locked:** Added `canonicalizeBattleStateForBoundarySave` driven strictly through `dispatch` inside `serializeBattleStateToActiveRun` for `TURN_BOUNDARY` saves; capped pre-banked wave gold at `Math.floor(rawBase * Math.min(1.0, diffMult)) + bonusRelicRg` with `preBankedGold`/`debriefDeltaRg` and monotonic `lastPaidRound`; exported 1-based infinite `getDisplayEndlessCycle` and bound `the_hunt_continues` to `clearedRound60`; made `COMPLETE_STAIRS` sole owner of staircase wave advances and `applyEnemyWaveStartHooks` idempotent on corridor resumes; hardened `hydrateProfileRecord`, `isPlainObject`, and AST guardrails (destructuring, aliased `Function`/`document.write`, computed members, C0/concat `javascript:`, non-literal `import()`, `import.meta.glob`, `sk_live_`/`sk_test_` across `tests/`/`index.html`/`vite.config.ts`); added `TurnResolution` provenance (`heresyTier`, `weaponId`, `switchedWeaponThisTurn`, `titansBurstDamage`) and fixed `Torpor`+`Heresy` undodgeable, `COMMIT_HIT_GATE` ordering, partial-ward `Bulwark`, and `desperationSurgePending` clearing.

- **Rejected:** Manually patching mid-turn HP/tempo/statuses inside the save serializer (creates shadow combat logic and divergence); caller-side validation reliance for `hydrateProfileRecord`; keeping `guardrail_rules.mjs` above 650 lines (extracted `guardrail_ast_helpers.mjs`).

- **Guardrail/Test:** `tests/pass1c_fix_a.test.ts` + `npm.cmd run check`, `npm.cmd run sim:balance`, `npm.cmd run build`, and `node scripts/export-fsm-chart.mjs --check`.

## Pass 1C-FIX-B — `math_engine.ts` Split, Raised Overworld Ladder & 16-State Symmetric Battle FSM

- **Files:** `src/core/math/{math_shared,overworld_math,nethercore_math,math_engine}.ts`, `src/core/combat/{combat_types,fsm,combat_factory,combat_engine}.ts`, `src/core/timing/clock_types.ts`, `src/storage/{save_anchors,save_serializer}.ts`, `scripts/sim-balance.mjs`, `docs/{battle_fsm.mmd,CATALOG_NUMBERS.md,DECISION_LOG.md}`, `CALCULIST_SPEC.md`, `FEATURE_MAP.json`, `tests/{math,math_overworld,combat,pass1f1_core_delta,pass1f2_seals_and_saves,pass1c_fix_b}.test.ts`

- **Decisions Locked:** Split `math_engine.ts` into `math_shared.ts`, `overworld_math.ts`, and `nethercore_math.ts` (`0` cycles, backward-compatible dispatcher) and implemented the raised `15s`/`20s` Overworld ladder (Easy `>= 3` floor, Medium 2-digit ops + chains, Hard zero pure 3-term `+`/`-`, Nightmare ~65% 3-digit `×`/`÷` chains with ~28% sparse 2× 3-digit rolls + ~35% Hard+ mix, standard `×`/`÷`/`%` precedence); upgraded Battle FSM to 16 canonical symmetric states (`SURRENDER` + two-sided `VICTORY_FLOURISH` with `pendingSurrender` and `victoryFlourishVictor`), moved `resolveSurrenderPolicy` and pure endgame FSM transition helpers into `fsm.ts` as single owning abstraction (moving `REWARD_MODAL` and `SURRENDER` to `DISABLED`), routed Hero Defeat and Surrender linearly through `VICTORY_FLOURISH [enemy] -> OUTRO`, and locked Enemy Victory Flourishes (6 regular role templates + 12 bespoke Boss flourishes) in `CALCULIST_SPEC.md`.

- **Rejected:** Duplicating 16-state Surrender gating between `combat_engine.ts` and `save_anchors.ts`; keeping a single linear Hamiltonian spine check in `verifyFsmIntegrity()` (impossible once both `DEATH_COLLAPSE` and `SURRENDER` converge exclusively into `VICTORY_FLOURISH`); letting `combat_engine.ts` exceed 650 lines or touching `save_schema.ts`/`pass1c_fix_a.test.ts`/`src/presentation/**`.

- **Guardrail/Test:** Precedence-aware Overworld oracle in `tests/math.test.ts` (`60,000+` `fast-check` runs) + `tests/math_overworld.test.ts` + `tests/pass1c_fix_b.test.ts` + `npm.cmd run check`, `npm.cmd run sim:balance`, `npm.cmd run build`, and `node scripts/export-fsm-chart.mjs --check`.

## Pass 2B-PHYS-1 — Parametric Physics Foundation (`physics_types.ts`, `kinematics_solver.ts`)

- **Files:** `src/presentation/physics/physics_types.ts`, `src/presentation/physics/kinematics_solver.ts`, `tests/physics.test.ts`, `CALCULIST_SPEC.md`, `FEATURE_MAP.json`, `docs/DECISION_LOG.md`

- **Decisions Locked:** Implemented pure closed-form functions of `elapsedMs` with optional `out` sample reuse for asymmetric airborne arcs (`g0 = 680`, `|vy| < 35 -> 0.55*g0` or `[0.05..0.08]*g0` clip hover envelope, `g_fall = 1.35*680*(m/75)^0.22`), runway-clamped two-stage Coulomb skids (`0..75%` duration at `mu_k*g0`, `75..100%` Boot Dig-In at `1.6*mu_k*g0` with exact analytical `mu_eff = (529/505)*mu_k` so `D = vx0^2/(2*mu_eff*g0) <= D_max` across `480x270` and `320x210` in both `+X`/`-X`), Heresy skip-bounce (`Humanoid`/`FloatingCaster` `3..6px`, `e = 0.28`) vs. trench-plow (`e = 0`), and `45..60ms` static-friction pull breakaway tremor; locked Hero Victory Dialogues (Option A, 675 lines) in `CALCULIST_SPEC.md` under `2E-1..3` / `3D-B1..B12`.

- **Rejected:** Stateful per-tick Euler integration (drifts across `30/60/90/120/144 Hz` and breaks scrubbing); splitting Boot Dig-In at 75% of distance rather than 75% of skid duration (triggers dig-in at ~52.7% of elapsed skid time); wiring `#devlab`, `ik_solver.ts`, or `choreographer.ts` hooks early (reserved for `2B-PHYS-2/3`).

- **Guardrail/Test:** `tests/physics.test.ts` (table coverage, 30/60/90/120/144 Hz invariance, `fast-check` runway clamp fuzzing, skip-bounce vs. trench-plow, pull breakaway, and `< 1.0 ms` 1,000-eval benchmark) + `npm.cmd run check`, `npm.cmd run sim:balance`, and `npm.cmd run build`.

## Pass 2B-PHYS-2 — 5-Skeleton `AnatomyProfile` Caps, Tiered Wrist-Lock, Whip-Lag/Overshoot, Glow-Swap & `#devlab [Y]` Telemetry

- **Files:** `src/presentation/physics/anatomy_constraints.ts`, `src/presentation/render/{ik_solver,skeleton_types,skeleton_poses,weapon_states,weapon_renderer,slash_fx}.ts`, `src/presentation/render/clips/clip_registry.ts`, `src/presentation/battle/{battle_types,choreographer_fx,equip_and_arcs,choreographer,battle_renderer}.ts`, `src/dev/{dev_lab_physics,dev_lab_ui,dev_lab}.ts`, `src/style.css`, `tests/{physics_anatomy,melee_choreography}.test.ts`, `FEATURE_MAP.json`, `docs/DECISION_LOG.md`

- **Decisions Locked:** Consumed `SKELETON_ANATOMY_PROFILES` & `WEAPON_PHYSICS_PROFILES` as single source of truth in `anatomy_constraints.ts` (`clampAnatomyPose` with `-ikShoulderRad` sign mapping, `0.05 rad` Humanoid Gauntlets elbow unlock, tiered `0.22–0.65 rad` wrist-lock, scrub-safe `0–35ms` whip-lag, critically-damped follow-through overshoot with `0` effect at `postPeakMs <= 0` preserving `hit.t`, `0–2px` idle carry sag, `<= 2px` holster strap sway, and `BACK_HOLSTER_SCALE = 0.68`); replaced behind-the-back swap lerp in `equip_and_arcs.ts` with pure closed-form Two-Tier Glow-Materialize Swap (`200ms` standard / `85ms` `heresy_quick` crimson lightning + mass-scaled `1–6px` Catch-Impulse Dip, `0.55×` compressed on heresy); wired zero-allocation `PhysicsTelemetryFrame` gated strictly on `#devlab [Y]` (`0` prod overhead) plus ephemeral global sliders and pulsing `#ff2a3c` violation markers in `dev_lab_physics.ts`.

- **Rejected:** Forcing wrist-lock angle rewrites onto pre-`2B-M1b` Sword clips inside `applySampledClipToRig` (would break `SWORD_VICTORY_FLOURISH_CLIP`'s 360° flourish spin in untouched `tests/sword_clips.test.ts`); rendering per-joint inline text labels directly over 41px pixel rigs (overlapped; replaced with pulsing `#ff2a3c` joint rings + single overhead `CAP Xn` badge + HUD/drawer degree log); inlining telemetry fill or `#devlab [Y]` code into `choreographer.ts`/`dev_lab.ts` (would exceed 650-line cap).

- **Guardrail/Test:** `tests/physics_anatomy.test.ts` (5-skeleton bounds, 10-weapon wrist-lock, `ik_solver` `handSlide` grip-reach clamp, whip-lag/overshoot/sag/sway, two-tier glow-swap, `0` violations across all 6 Sword clips) + Playwright `#devlab [Y]`/`[X]` verification (`0` console errors) + `npm.cmd run check`, `npm.cmd run sim:balance`, and `npm.cmd run build` (`0` `#devlab` hits in `dist/`).

## Pass 2B-PHYS-3 — Dynamic Footwork, Phase-Driven 2-Bone Leg IK, Contact Shadow Solver, 600ms Glow-Swap & Tail Fadeouts

- **Files:** `src/presentation/physics/{footwork_solver,anatomy_constraints}.ts`, `src/presentation/battle/{combat_fx_emitters,battle_types,dodge_death,choreographer_fx,equip_and_arcs,choreographer,battle_renderer}.ts`, `src/presentation/render/{compositor,pools,skeleton_types,skeleton_poses,skeleton_painter,skeletons}.ts`, `tests/{physics_footwork,physics_anatomy,melee_choreography}.test.ts`, `FEATURE_MAP.json`, `docs/DECISION_LOG.md`

- **Decisions Locked:** Added pure `footwork_solver.ts` driving Micro-Brace Slide (`1–3px`, `0` lift, sole dust) vs. True Catch-Step (`5–10px`, `2–3px` boot lift, heel dust) across all 5 `footworkMode` archetypes, 4-stage runway-clamped Athletic Dodge (`6/12/18/+5px` tucked hop weave, in-place `DodgeGhostState.ageMs` updates), analytical forward-pole 2-bone Leg IK (`solveTwoBoneLegIk` + 5-phase `solvePhaseLegTargets` w/ `landingEk` compression, `acrobaticOverride`, and `FloatingCaster` bypass), and `FLOOR_Y`-pinned altitude+velocity `solveContactShadow`; extracted `combat_fx_emitters.ts` to keep `choreographer.ts`/`choreographer_fx.ts`/`equip_and_arcs.ts` well below `650` lines; lengthened standard Glow-Swap `200ms -> 600ms` (`heresy_quick` locked at `85ms`); added `0–70%/70–100%` floater (zero-alloc scratch alpha compositing) and `0–80%/80–100%` particle tail fadeouts.

- **Rejected:** Mutating defender `rootX` on flinch slides (breaks `tests/melee_choreography.test.ts` Gauntlets vertical-launch anchor invariant — applied via local `rootOffsetX` + `SkeletonLegOverride` instead); alpha-blending text outline and foreground directly onto `colorPixels` in two passes (causes double-blended dark halos — used pre-allocated scratch buffer for uniform single-pass fade); allocating new `{ ...g, ageMs }` ghost objects each tick.

- **Guardrail/Test:** `tests/physics_footwork.test.ts` (`fast-check` Desktop/Portrait `+X`/`-X` dodge runway fuzzing, 5-archetype footwork, 2-bone Leg IK zero-inversion/NaN, contact shadow, 600ms vs 85ms swap, floater/particle tail fade curves) + Playwright `#devlab` verification (`0` console errors) + `npm.cmd run check`, `npm.cmd run sim:balance`, and `npm.cmd run build` (`0` `#devlab` hits in `dist/`).

## Pass 2B-PHYS-4 — Pure Contact Solver Part 1 (`contact_solver.ts`, 10-Cue Clash Engine, Floor-Burial, Twang & Melee Parry Rebound)

- **Files:** `src/presentation/physics/{physics_types,contact_solver}.ts`, `tests/{physics,physics_contact}.test.ts`, `FEATURE_MAP.json`, `docs/DECISION_LOG.md`

- **Decisions Locked:** Upgraded `physics_types.ts` with canonical 10-cue `DefenderCue` contract (`8` shared + `2` Hero-only cues, `HeroGuardCategory` + `resolveHeroGuardCategory`) and `BiomeSurfaceProfile.hardness`; implemented pure closed-form `contact_solver.ts` (importing `ARENA_FLOOR_Y` from `src/data/biomes.ts` — zero DOM/Canvas/Audio imports) with Deliberateness & Visual Separation (`emitsSilverDome: false` & `emitsSilverGhosts: false` literal types), 5-skeleton fallbacks (`FloatingCaster` ward pane + hover dip, `ClockworkConstruct` `0.55×` knee sink, `ColossalPinnacle` `<= 3px` cap), hardness-scaled `[3, 14]px` floor burial (`dwellMs >= 500ms`, `~90ms` pry tremor), closed-form damped harmonic shaft twang & analytically peak-normalized `[10°, 18°]` melee parry rebound, and tangent-velocity `e = 0.35` single-bounce spark arcs.

- **Rejected:** Importing `FLOOR_Y` from `compositor.ts` inside `contact_solver.ts` (pulls Canvas-coupled module into headless physics layer — used pure `ARENA_FLOOR_Y` from `src/data/biomes.ts`); wiring `choreographer.ts` / clips or ranged contact physics early (reserved for `2B-M1b..M5` and `2B-PHYS-5`).

- **Guardrail/Test:** `tests/physics_contact.test.ts` (10 cues × 5 archetypes × 3 Hero categories, 24–30 Hz X-guard tremor, `fast-check` burial & spark bounce fuzzing, 30–144 Hz `< 1e-9` harmonic invariance, `[10°, 18°]` melee parry bounds, `< 1.0 ms` 1,000-eval bench) + `npm.cmd run check`, `npm.cmd run sim:balance`, and `npm.cmd run build` (`0` `#devlab` hits in `dist/`).

## Pass 2B-PHYS-5 — Pure Ranged Contact Solver Part 2 (`ranged_contact_solver.ts`, Bow Flex, Ballistics, Dome Ricochet, Cast Recoil & `comRatio` Prop Clatter)

- **Files:** `src/presentation/physics/ranged_contact_solver.ts`, `tests/physics_ranged_contact.test.ts`, `FEATURE_MAP.json`, `docs/DECISION_LOG.md`

- **Decisions Locked:** Placed all Part 2 ranged contact solvers in sibling `ranged_contact_solver.ts` (`0` edits to 542-line `contact_solver.ts`, `src/core/**`, or `src/storage/**`; imports `ARENA_FLOOR_Y`/`LOGICAL_ARENA_WIDTH` strictly from `src/data/biomes.ts`, reuses `sampleDampedHarmonicRad` from `contact_solver.ts` and `solveCoulombSkidParams`/`sampleCoulombSkid` from `kinematics_solver.ts`); implemented exact `d^2` bow limb flex + standing-wave/snapped-curl release, exact-arrival tangent/spin ballistics, `e = 0.45` curved-dome reflection with frame-rate-invariant `[35°, 65°]/60Hz` tumble spin + 1 floor bounce + `220ms` post-bounce fade + 3–4 arcane shatter shards, runway-clamped cast recoil delegating to `solveCoulombSkidParams` as `tier: 'normal'` with pre-scaled `FORCE_TIER_BETA` impulse (suppressing getting-hit Heresy airborne skip-bounce while hitting `-8..-12px` on Wand Heresy Rail and `1–4px` on light casts), and `comRatio`-biased 1–3 bounce dropped prop clatter + Astral Orb glass shards + zero-pop Tome flutter pages.

- **Rejected:** Appending Part 2 solvers into `contact_solver.ts` (would exceed the `650`-line cap); passing `tier: 'heresy'` directly into `solveCoulombSkidParams` for cast recoil (would trigger getting-hit airborne skip-bounce on a firing caster); wiring `choreographer.ts`, `battle_renderer.ts`, or `dev_lab.ts` before `2B-R1..R5`.

- **Guardrail/Test:** `tests/physics_ranged_contact.test.ts` (quadratic `d^2` flex, exact arrival/tangent/spin ballistics, `e = 0.45` dome reflection + `220ms` fade + 3–4 shards, `fast-check` Desktop/Portrait runway clamp fuzzing, `comRatio` pitch & monotonic bounce energy decay, 30–144 Hz `< 1e-9` parity, `< 1.0 ms` 1,000-eval bench) + `npm.cmd run check`, `npm.cmd run sim:balance`, and `npm.cmd run build` (`0` `#devlab` hits in `dist/`).

## Pass 2B-PHYS-6a — Headless Secondary Motion Kernel (`secondary_motion.ts`, `secondary_springs.ts`)

- **Files:** `src/presentation/physics/{secondary_motion,secondary_springs}.ts`, `tests/physics_secondary.test.ts`, `FEATURE_MAP.json`, `docs/DECISION_LOG.md`

- **Decisions Locked:** Split the headless secondary-motion kernel cleanly into `secondary_springs.ts` (closed-form `1/120s` critically-damped 2D prop springs, `FloatingCasterHoverState` `[8, 12]px` cruise with `±3px` ground wake / `emitsBootDust: false` / `~240ms` Arcane Re-Ignition Lift with frame-0 palm-pulse & trailing robe-hem lift, and velocity-gated stepped integer pixel motion blur) and `secondary_motion.ts` (pre-allocated `Float32Array`/`Uint8Array` pool capped at `2 × 16 = 32` nodes, exact `10`-microstep-per-tick `12 FPS` Verlet cloth with `ARENA_FLOOR_Y` draping & `'tattered'` split-hem flutter, `1–3` link damped angular pendulums, `2–3` node micro-ribbons, `0.08×` hitstop creep, radial shockwave staging, `ambientPhysics: false` clean bypass, and `reset()` `#devlab` scrub parity); imports `ARENA_FLOOR_Y` strictly from `src/data/biomes.ts` (`0` DOM/Canvas/Audio imports, `0` edits to `src/core/**`, `src/storage/**`, or renderer/choreographer modules).

- **Rejected:** Packing pool, cloth, pendulums, springs, hover, and motion blur into a single file near the `650`-line cap; driving `12 FPS` cloth from a separate floating-point accumulator (can drift out of phase with `120 Hz` micro-steps across `30/60/90/120/144 Hz` — locked strictly to every 10th `1/120s` micro-step); interpolating step-response targets across variable frame `dt` (breaks `30..144 Hz` refresh-rate parity); wiring renderer/`#devlab` hooks or `env_field.ts` early (deferred to `2B-PHYS-6b` / `2D-1`).

- **Guardrail/Test:** `tests/physics_secondary.test.ts` (pool cap & `fast-check` overflow fuzzing, `30/60/90/120/144 Hz` parity + `reset()` replay, `ARENA_FLOOR_Y` cloth/ribbon/pendulum draping, tattered split-hem flutter, radial shockwaves, `0.08×` hitstop creep, `ambientPhysics: false` bypass, zero-overshoot prop springs, FloatingCaster hover/drop/`240ms` re-ignition, `fast-check` stepped motion blur, `< 1.0 ms/frame` 1,000-frame 2-fighter bench) + `npm.cmd run check`, `npm.cmd run sim:balance`, and `npm.cmd run build` (`0` `#devlab` hits in `dist/`).

## Pass 2D-PHYS-7a — Headless Environment Field, 96-Slot `DebrisPool`, `envLightSnuff`, 1D Rim Shift & `PhysicsAudioCoalescer`

- **Files:** `src/presentation/physics/{env_field,env_debris_audio}.ts`, `tests/physics_env.test.ts`, `FEATURE_MAP.json`, `docs/DECISION_LOG.md`
- **Decisions Locked:** Split Tier 3 headless environment physics cleanly into one-way `env_field.ts -> env_debris_audio.ts` (`0` cycles, `0` edits to `src/core/**`, `src/storage/**`, `physics_types.ts`, or renderer/choreographer/audio modules); implemented Mulberry32 `(turnSeed, hitIndex)` PRNG with Murmur3 fmix32 avalanche (`0` `Math.random()`), 8-biome `windField` + 6-slot Gaussian `envImpulseSlots` on a `1/120s` accumulator (`0.08×` hitstop creep, `ambientPhysics: false` decorative bypass, `reset()` scrub parity), `envLightSnuff` (`0 -> explosive flare > 1 -> 1`), torch blowback, `< 0.002 ms` 1D nearest-light rim shift, `<= 8px` walking dust / sparse 2–3-step stair grit / `60–110ms` ceiling falls, 96-slot flat-typed `DebrisPool` (`<= 700ms` lifetime, `y <= ARENA_FLOOR_Y`, single-bounce restitution, strict `'color'` vs `'light'` cold/hot buffer enforcement inside `spawn()`, volcanic thermal updraft), and `PhysicsAudioCoalescer` (`[-0.45, +0.45]` pan, `25–45ms` energy-priority cooldowns, `-10%..-18%` heavy pitch drop, hitstop hold for `'skid'`/`'bounce'`, and SFX wind bed params).
- **Rejected:** Mutating legacy `PhysicsAudioEvent` in `physics_types.ts` (would break Pass 2B-PHYS-1 `tests/physics.test.ts` contract — exported the Pass 2D-PHYS-7a coalescer `PhysicsAudioEvent` cleanly from `env_debris_audio.ts` / `env_field.ts` instead); cramming wind, impulses, snuff, rim shift, debris pool, and audio coalescer into a single `> 650`-line `env_field.ts`; allowing callers to pick `'color'` vs `'light'` manually per debris spawn (structural `resolveDebrisBuffer(kind)` inside `DebrisPool.spawn()` makes cold/hot leakage impossible); skipping `envLightSnuff` stepping when `ambientPhysics: false` (would strand torches at dead-black `0` if toggled mid-Heresy).
- **Guardrail/Test:** `tests/physics_env.test.ts` (deterministic PRNG & `30/60/90/120/144 Hz` parity + `reset()`, 8-biome wind & 6-slot Gaussian formula, `envLightSnuff` curve, `0.08×` hitstop, `ambientPhysics: false` bypass, 1D rim shift `fast-check` + `< 0.002 ms` micro-bench, `<= 8px` walking dust & non-consecutive stair grit `fast-check`, `60–110ms` ceiling fall, 96-slot `DebrisPool` cap / `<= 700ms` zero-decal fade / `forest_loam` zero-spark split / volcanic buoyancy, `PhysicsAudioCoalescer` pan/pitch/cooldown/hitstop hold, and `< 1.0 ms/frame` 1,000-frame full env bench) + `npm.cmd run check`, `npm.cmd run sim:balance`, and `npm.cmd run build` (`0` `#devlab` hits in `dist/`).

## Pass 2B-M1b — Sword 2H Longsword Overhaul, Universal Melee Laws 1–3 & Contracts A–D

- **Files:** `src/presentation/render/clips/{clip_contracts,clip_registry,sword_clips}.ts`, `src/presentation/render/{anim_clip,ik_solver,weapon_states,weapon_renderer,skeleton_types,skeleton_painter,skeletons,perspective_slash,flourish_fx}.ts`, `src/presentation/battle/{battle_types,choreographer_fx,defender_cue_runner,snapshot_builder,equip_and_arcs,choreographer,battle_renderer}.ts`, `tests/{sword_clips,pass2b_m1b_sword}.test.ts`, `FEATURE_MAP.json`, `docs/DECISION_LOG.md`
- **Decisions Locked:** Enforced Universal Melee Law 1 canonical grip rail (`0` handle pixels in front of `hand_main`), strict local draw order (`backArm -> torso -> head -> weapon -> frontArm -> 3-layer knuckle-wrap`) without altering `BATTLE_DRAW_ORDER`/`SKELETON_DRAW_ORDER` test invariants, and `enforceWristLock: true` (`<= 0.42 rad` for Sword) with post-lock `clampWeaponAboveFloor`; extracted pure `clip_contracts.ts` (Contracts A–D + `HeroVfxProfile` / `HERO_OVERDRIVE`, zero cycle with `anim_clip.ts`), `perspective_slash.ts` (tilted foreshortened 2.5D Z-plane ellipses), `flourish_fx.ts` (blood-flick sparks, controlled finisher glint, FloatingCaster cracking ward-pane replacing legacy `glintProgress * 0.72 * 1650`), `snapshot_builder.ts`, and `defender_cue_runner.ts` (live `sampleDefenderCue` + `+18–24px` Coulomb skid via `kinematics_solver.ts`) so `choreographer.ts` and `compositor.ts` stay strictly `<= 650` lines; overhauled all 7 Sword 2H Longsword clips (`1750ms` blood-flick flourish, `0` X-drift Backlash, `ColossalPinnacle` body-clearance Graze fix) with `0` AnatomyProfile violations.
- **Rejected:** Adding `clip_contracts.ts -> anim_clip.ts` import (creates circular import once `anim_clip.ts` references contract types); baking `rootOffsetX != 0` into `SWORD_BACKLASH_CLIP` (violates `combat_plumbing.test.ts` 0-X-drift backlash lock); putting new slash/flourish/cue logic inside `choreographer.ts` (breaches `650`-line cap); keeping the pre-Law-1 360° wrist-spin flourish.
- **Guardrail/Test:** `tests/pass2b_m1b_sword.test.ts` + updated `tests/sword_clips.test.ts` + Playwright 5-sheet visual audit (`0` console errors) + `npm.cmd run check`, `npm.cmd run sim:balance`, and `npm.cmd run build` (`0` `#devlab` hits in `dist/`).

## Pass 2B-M2 — Bearded Executioner's Axe, Chest-Cradle `handSlide`, 3-Hit Kneeling `x_guard_clash` Crush Crit & 2.0s Shoulder-Rest Flourish

- **Files:** `src/data/weapons.ts`, `src/presentation/render/{weapon_states,weapon_renderer,slash_fx,perspective_slash,flourish_fx}.ts`, `src/presentation/render/clips/{axe_clips,clip_registry}.ts`, `src/presentation/battle/{combat_fx_emitters,defender_cue_runner,equip_and_arcs,choreographer,battle_renderer}.ts`, `tests/pass2b_m2_axe.test.ts`, `FEATURE_MAP.json`, `docs/DECISION_LOG.md`

- **Decisions Locked:** Upgraded `axe_normal` (`1.65s`) and `axe_crit` (`3` hits `0.22/0.23/0.55`, `3.3s` real with `220ms` finisher freeze) and authored isolated `axe_clips.ts` (`7` clips, `2000ms` Grit-Flick & Shoulder-Rest Heft flourish, `0` `AnatomyProfile` violations under strict `<= 0.22 rad` wrist lock) using an exact forward-kinematics keyframe builder (`axeKf`) and forward-arc hoist avoiding the `backArm` shoulder singularity; added `legPelvisSagY` tracking in `clip_registry.ts` so weapons follow `crouch_load`/`landing_compress` pelvis drop instead of floating above crouching shoulders; added `AXE_GRIP_RAIL_BOUNDS` (`0` haft pixels forward of `hand_main`) with `chokeShift` head response to `handSlide`, `computeTwoHandPommelAxis` knuckle-wrap alignment in `battle_renderer.ts`, floor-clipped `axe_diag_down`/`axe_diag_up`/`axe_cleave` 2.5D perspective slashes, kneeling `x_guard_clash` (overhead guard + continuous grinding dust/sparks + overhead cracking ward-pane, `0` silver dome), and `BriefFloorCrushTracker` (`grounded_brief` recovery) routed via `triggerDefenderFinisherPostEffect` in `defender_cue_runner.ts` (keeping `choreographer.ts` at `640/650` lines).

- **Rejected:** Adding new state fields or crush loops directly inside `choreographer.ts` (would exceed `650`-line cap); mutating `isPerspectiveSlashStyle('axe_chop')` to `true` (would break untouched `tests/pass2b_m1b_sword.test.ts` — added dedicated `axe_diag_down`/`axe_diag_up` styles alongside `axe_cleave` instead); hoisting `hand_off` vertically through `backShoulder` (causes a 180° `minReach` singularity snap and shoulder-cap violation).

- **Guardrail/Test:** `tests/pass2b_m2_axe.test.ts` + Playwright 5-sheet visual audit (`0` console errors, port `4179` verified free) + `npm.cmd run check`, `npm.cmd run sim:balance`, and `npm.cmd run build` (`0` `#devlab` hits in `dist/`).

## Pass 2B-M3 — Greatsword Heavy Broadblade, `allowFloorBurial` Scissor Clip, Floor-Slam Pancake & Deep-Plant Hand-Dust Flourish

- **Files:** `src/data/weapons.ts`, `src/presentation/render/{anim_clip,ik_solver,weapon_states,weapon_renderer,slash_fx,perspective_slash,flourish_fx}.ts`, `src/presentation/render/clips/{clip_contracts,clip_registry,greatsword_clips}.ts`, `src/presentation/battle/{battle_types,combat_fx_emitters,choreographer_fx,defender_knockdown,floor_burial_runtime,defender_cue_runner,equip_and_arcs,snapshot_builder,choreographer,battle_renderer}.ts`, `tests/{melee_choreography,pass2b_m3_greatsword}.test.ts`, `FEATURE_MAP.json`, `docs/DECISION_LOG.md`

- **Decisions Locked:** Upgraded `greatsword_normal` (`2.0s` real) and `greatsword_crit` (`2` hits `0.30/0.70`, `3.6s` real with `500ms` Guillotine Hoist + `160ms` `desperate_guard_break` + `220ms` slam freeze) and authored isolated `greatsword_clips.ts` (`7` clips, `2300ms` Deep Plant & Double Hand-Dust Clap flourish, `0` `AnatomyProfile` violations under strict `<= 0.22 rad` wrist lock) with `GREATSWORD_GRIP_RAIL_BOUNDS` (`0` handle forward of `hand_main`); honored `anatomyProfile.shoulderRangeRad` in `ik_solver.ts` on combat overhead reach; tightened `flushWeaponBuffer` `snapPx` floor scissor (`y <= ARENA_FLOOR_Y`) + `renderPinnedWorldWeapon` + temporary `renderFloorBurialEntrySlit` driven by `solveFloorBurialParams`/`sampleFloorBurial` in new `floor_burial_runtime.ts` (with `burialCompletedInWindow` latch preventing double-burial re-trigger and dynamic `entryX` tracking so entry slits lock pixel-exact to buried steel); extracted `defender_knockdown.ts` (Axe brief crush + archetype-scaled Floor-Slam Pancake for `Humanoid`/`FloatingCaster`/`ClockworkConstruct`/`HeavyBrute`/`ColossalPinnacle` with Lethal & Dodge guards, keeping `choreographer.ts` at `635/650`); routed `greatsword_sweep`/`greatsword_rising` through `perspective_slash.ts` and floor-clipped `greatsword_overhead` in `slash_fx.ts` (preserving `isPerspectiveSlashStyle('greatsword_overhead') === false` in untouched `tests/pass2b_m1b_sword.test.ts`); clipped knocked-down defender held weapons (`collapseProgress >= 0.45`) at `FLOOR_Y` so prone blades never poke underground.

- **Rejected:** Adding pancake/burial trackers directly into `choreographer.ts` or `equip_and_arcs.ts` (would breach the `650`-line cap — extracted `defender_knockdown.ts` and `floor_burial_runtime.ts`); setting `isPerspectiveSlashStyle('greatsword_overhead') = true` (breaks untouched `tests/pass2b_m1b_sword.test.ts`); using a static `entryX` captured during diagonal descent for upright Victory Flourish plants (misaligns the dark entry slit ~35px right of the vertical blade); setting `wristOffsetRad != 0` on `followThrough` keyframes (stacks with `9.5°` overshoot to exceed the `0.22 rad` wrist cap).

- **Guardrail/Test:** `tests/pass2b_m3_greatsword.test.ts` + Playwright 5-sheet visual audit (`0` console errors, port `4179` verified free) + `npm.cmd run check`, `npm.cmd run sim:balance`, and `npm.cmd run build` (`0` `#devlab` hits in `dist/`).
