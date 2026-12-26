# CALCULIST — Master Technical & Design Specification (v2.6 — FROZEN)

**Commercial & Codebase Title:** **CALCULIST** *(Studio: **Mathinik** | Reverse-DNS: `com.mathinik.calculist` | IndexedDB: `calculist_db` | Domain Nouns: **Hero** vs. **Pursuer**)*  
**Current Repo Checkpoint:** `wip(pass-2bm1)` *(Milestone 1 Core Sealed + Pass 2A/2B-0/2B-0b Complete; pre-`0-RENAME`)*  
**Execution Protocol:** Execute strictly **ONE Pass (or Sub-Pass) per fresh chat**. Read `[ALL PASSES]`, `FEATURE_MAP.json`, `docs/DECISION_LOG.md` (when touching core, save, compositor, or choreography), and ONLY the active pass section plus its referenced Bible(s) in `docs/`. Never advance until every verification gate and required artifact for the current pass is 100% green. Never weaken a test or guardrail to pass CI.

---

## 1. Non-Negotiable Architecture & Security Invariants `[ALL PASSES]`

### 1.1 Tech Stack & Strict TypeScript
- **Stack:** Vite + Vanilla TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true`), Vitest + `fast-check`, Playwright Chromium, `pixelfx`, `plinkfx`, Tauri v2 (Desktop), Capacitor (Android). Zero frontend UI frameworks.
- **File & Comment Budgets:** Executable, script, and test files strictly `<= 650` lines (target `<= 450–600`). Pure static content catalogs (`src/data/enemies/*.ts`, `src/data/heroes.ts`, `src/data/sigils.ts`) may run up to `1,500` lines split cleanly by realm/stage. `0` circular imports. Strict **99% comment ban** (`<= 1%` comment density; zero "what" comments, changelogs, or `TODO`/`FIXME`/`HACK` excuses).
- **Presentation Firewall:** `src/core/**` and `src/data/**` are 100% pure deterministic TypeScript — zero DOM, Canvas, Audio, `window`, `performance.now()`, or `Math.random()`. All randomness flows strictly through `SeededRng` (Mulberry32) in `src/core/rng.ts`. Presentation randomness uses a separate turn-seeded PRNG `(turnSeed, hitIndex)` for LAN PvP replay parity.

### 1.2 AST-Enforced API Confinement & Security Guardrails (`scripts/check-guardrails.mjs` & `guardrail_rules.mjs`)
Every `npm.cmd run check` runs `tsc --noEmit` + AST guardrails + FSM Mermaid parity (`node scripts/export-fsm-chart.mjs --check`) + Vitest:
1. **DOM XSS Ban (`src/**`):** Ban `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `eval(`, `new Function(`, `document.write(`, and `javascript:` string literals. Render exclusively via `document.createElement` + `textContent`.
2. **Storage & Hydration Safety (`src/**`):** Ban `localStorage` / `sessionStorage`. Route all persistence through `SaveService` (`calculist_db` IndexedDB with in-memory fallback). Reject `__proto__`, `constructor`, and `prototype` keys during `Record<string, number>` / JSON hydration in `save_schema.ts` and `save_serializer.ts`.
3. **Timing & Pixel Determinism (`src/**`):** Ban raw `setTimeout` / `setInterval` in product code. Drive ALL timing via pure tick-driven `MasterClock` (`dt <= 50ms`) fed by one `requestAnimationFrame` `clock_driver.ts` (native 30/60/90/120/144+ Hz parity, including SceneRouter's 2.5s watchdog). Ban `Math.round(` in `src/presentation/**` — use `snapPx()`.
4. **Audio Confinement (`src/**`):** Ban raw `AudioContext`, `createOscillator`, `createBuffer` outside `AudioDirector` / `plinkfx`. Never call `createBuffer()` inside `play*()`.
5. **Hardcoded Secret Prefix Tripwire (`src/**`, `scripts/**`, `public/**`):** Fail CI on high-confidence credential prefixes (`sk-`, `sk-live-`, `ghp_`, `github_pat_`, `AIza`, `AKIA`, `-----BEGIN .* PRIVATE KEY-----`). Pair locally with GitHub Push Protection + Betterleaks `.git/hooks/pre-commit`.
6. **Production `#devlab` Tree-Shake Guard (`src/main.ts`):** Verify `src/dev/**` is dynamically imported strictly inside `if (import.meta.env.DEV)` so release builds strip `#devlab` to `0` bytes.
7. **Zero Unsolicited Markdown:** Never create `.md` files outside `docs/` and never mutate `.agent/skills/*` unless explicitly instructed.

### 1.3 Cross-Bible Sync Addendum — Authoritative v2.6 Overrides `[ALL PASSES]`
These 10 global locks supersede any earlier conflicting text in pre-v2.6 Bibles:
1. **Full `CALCULIST` + `Hero` + `axe` Rebrand (`Pass 0-RENAME`):** `mathinikV2 -> calculist`, `Class / ClassId / classes.ts -> Hero / HeroId / heroes.ts`, and `axe_2h -> axe` executed in one pure mechanical commit before Stage 2 resumes.
2. **Official Brand Emblem:** *"The Shattered $\neq$ Astrolabe"* — antique-gold & dark-iron astrolabe ring split diagonally by an `OBSIDIAN_CRIMSON` slash across two horizontal iron bars. Zero text inside the mark; focal silhouette inside `~70%` crop-safe zone; dual `64×64` pixel master + `1024×1024` storefront export.
3. **3-State Battle Wear Upward Hysteresis (+3% Buffer):** Downward transitions stay `<= 65%` (`disheveled`) and `<= 30%` (`tattered`). Upward healing requires `>= 33%` (`tattered -> disheveled`, 160ms upward stitch shimmer) and `>= 68%` (`disheveled -> complete`). State lives strictly in-memory inside `src/presentation/` (zero `SaveService` bloat; fresh battle/resume initializes from raw `hp / maxHp`). Milestone Bosses healing past `33%` visually repair to `disheveled` while mechanical `desperationTriggered === true` stays permanently latched.
4. **Home Rail & Zero-Overlap Navigation:**
   - **Home Left Command Rail:** Full-width `CONTINUE` (52px, always visible, dimmed if no `activeRun`) + `START` (48px) -> `2×3` utility grid (`HEROES | SHOP`, `CODEX | ACHIEVEMENTS`, `SETTINGS | DUEL [SOON]`) -> full-width crimson `EXIT` (40px) bottom.
   - **`HEROES`:** 15 Heroes + live pedestal + `[COMBAT]` / `[ALMANAC]` / `[SKINS]` wardrobe + `"SHOP"` jump on locked Hybrids (zero `[SKINS]` pill on Briefing Step 1).
   - **`SHOP`:** Buy-only (`HEROES` / `SKINS`) + instant post-purchase `EQUIP` / `CLAIM` right in Shop.
   - **`CODEX` (5 Tabs):** `PURSUERS` · `RELIQUARY` · `AFFLICTIONS` · `FORMULA GRIMOIRE` · `CONTROLS` (zero Heroes tab, zero forced first-run onboarding popups).
5. **Modular Base vs. Ascended Skin Sets & Hidden Hero True Names:** `SkinSetDefinition`, `CharacterSkinDef`, and `WeaponSkinDef` (distinct Set / Character / Weapon names; `setId` omitted on standalones). Independent `equippedCharacterSkinId` + `equippedWeaponSkinIds` (Slot A/B). Ascended skins scale VFX brighter/bigger with longer lingering trails. R30 clear unlocks that Hero's Ascended Set (modal before R30 Pinnacle Relic modal on `KEEP RUNNING`, or Debrief card on `CONCLUDE ESCAPE`). Hidden Hero True Names (15 unique names, including `Ignis`, `Deus`, `Blanche`, `Null-Zero`) unlock strictly as engraved subheaders beneath the Hero Name on preview pedestals & Debrief upon earning that Hero's Gold Ascendant seal.
6. **56 Tiered Achievements (`Bronze / Silver / Gold`) & Dossier 3-Checkbox Picker:** Dedicated `ACHIEVEMENTS` page (`src/core/seals.ts`) with category pills, icon-only tier toggles, distinct icon silhouettes per category, sort order (`Gold -> Silver -> Bronze -> Acquisition Date -> Locked at bottom`), spoiler-free unmet boss descriptions, Heretic Dossier 3-checkbox Crest Picker, and **Medium+ (`>= 1.00×`)** gate for all 12 Milestone Boss Portraits.
7. **Briefing Step 2 Nightmare Gate & `?` Tooltip:** Crisp `16×16` circular `?` hover/tap badge on the `NIGHTMARE` card (*"Nigh impossible. Attempt at your own risk."*). Unseals on clearing Hard R30 (any realm); Nightmare Runic Gold multiplier synced to **`2.00×`** *(syncing `docs/CATALOG_NUMBERS.md` from `1.60×` -> `2.00×`)*.
8. **Universal Under-Foot Micro-HP Bars (`FLOOR_Y + 5px`):** All fighters (Hero + all 60 Pursuers) render live `32×4px` micro-HP + cyan Shield beneath boots (superseding overhead placement).
9. **75 Unique Personal Names & Seamless *PvZ* Almanac Closing Beat:** All 15 Hero True Names + 48 Regulars + 12 Bosses are 100% unique. Almanac closing narrator beats flow naturally as final sentence(s) with zero `"Bottom Kicker"` label.
10. **VFX-First / Zero Orphan SFX Law + Creative Proposal Framing:** Never synthesize/trigger SFX without live visible VFX/choreography already implemented. All creative blueprints in the Bibles are modifiable starting targets for `pixelfx`, `plinkfx`, `/no-ai-slop`, and `/impeccable` — Hard Functional Contracts remain non-negotiable.

### 1.4 Authoritative Design Bible Index (`docs/`)
Agents read ONLY the Bible(s) tagged for their active pass:
- `docs/CATALOG_NUMBERS.md` — Numeric stats, math bounds, 15 Heroes, 25 Statuses, 12 Covenants, 42 `[LONE]` Sigils, 15 Edicts, 6 Relics, scaling curves.
- `docs/PROPOSAL_PHYSICS_ENGINE.md` — Tier 1–3 Parametric Physics & Anatomy Engine (`Q1–Q100`), 5 modules in `src/presentation/physics/`.
- `docs/WEAPON_CHOREOGRAPHY_BIBLE.md` (v2.0) — Contracts A–D, 10 Weapons, `OBSIDIAN_CRIMSON` Heresies, 5 Hybrid Heresies, 10 Intro Breaches, 10 Surrender Tableaus.
- `docs/DAMAGE_AND_DEATH_BIBLE.md` — 3-State Wear (with v2.6 +3% upward hysteresis), 10 Weapon-Keyed Hero Defeats, Tiered Collapses, ~5.2s Pinnacle Shutdowns.
- `docs/ENEMY_COMBAT_BIBLE.md` — 12 `move_primitives.ts`, symmetrical `heroDefenderCues`, 12 Milestone Boss kits & Ultimates, permanent Desperation, 4-tier Endless visuals.
- `docs/WORLD_AND_BIOMES_BIBLE.md` (v2.0) — 8 Chapters, 4-Tier Landmark Bays, Stairs, R1/R30 Cinematics, Shuffled Campfire Home, 15-State Quit/Crash/Surrender Matrix.
- `docs/HERO_ROSTER_AND_POSES_BIBLE.md` — 15 Heroes, diversity & 4 fantasy races, Base vs. Ascended Skin Sets, Campfire/Reveal/Poke poses, 6-angle 64×64 portraits, Almanac seeds.
- `docs/PURSUER_ROSTER_AND_LORE_SEEDS.md` — 48 Regular Pursuers (3-Axis Differentiation Rule) + 12 Boss lore proposals.
- `docs/PROPOSAL_UI_AND_HUD.md` — Two-layer Hard Contracts vs. `/impeccable` Visual Proposals (incorporating the 5 CALCULIST Craft Micro-Interactions & `v2.6` Home/Heroes/Shop/Codex overrides).
- `docs/AUDIO_SEALS_AND_CONTROLS_BIBLE.md` — `plinkfx` & `medieval_bgm.ts` motifs, 56 Achievements, 5-Tab Codex `CONTROLS`, Master Input Priority Table, v2.6 Sync Addendum.
- `docs/DECISION_LOG.md` — Cross-session architectural trap & rejected-alternatives log.

---

## 2. Master Bite-Sized Execution Roadmap `[ALL PASSES]`

### Phase 0 — Spec Freeze, Security Guardrails & Pure Rename
| Pass ID | Exact Scope (1 Pass = 1 Fresh Chat) | Primary Skills & Gate |
| :--- | :--- | :--- |
| **`0-SPEC`** | Commit `CALCULIST_SPEC.md` v2.6, `.agent/skills/calculist-craft/SKILL.md`, `docs/DECISION_LOG.md`, Nightmare `2.00×` note in `docs/CATALOG_NUMBERS.md`, and the 4 static security checks in `scripts/guardrail_rules.mjs`. | `calculist-craft` · `npm.cmd run check` |
| **`0-RENAME`** | Pure mechanical zero-logic rename: `mathinikV2 -> calculist` (`package.json`, `index.html`, `calculist_db`, `CALCULIST_SPEC.md`, `calculist-craft`, `com.mathinik.calculist`), `Class -> Hero` (`HeroId`, `HeroDefinition`, `src/data/heroes.ts`, `recentHeroIds`, `selectedHeroId`), and `axe_2h -> axe` across code, tests, `FEATURE_MAP.json`, `DESIGN.md`, `.impeccable/design.json`. | `calculist-craft` · `npm.cmd run check` |

### Phase 1F — Core Kernel & SaveService v2.6 Delta *(Re-Freeze `src/core/`)*
| Pass ID | Exact Scope | Primary Skills & Gate |
| :--- | :--- | :--- |
| **`1F-1`** | **Core Math & Combat v2.6 Delta:** Nightmare `2.00×` RG multiplier (keeping Overworld strictly compact-digit 3–4 term chains — zero tedious 3-digit slogs), Heresy Crit `undodgeable` flag, permanent Boss `desperationTriggered` latch (`<= 30%` HP), Titan Guard `3/4/4` assertion, `SURRENDERED` canonical outcome, Endless R31+ owned-Relic `+100 RG` auto-skip, and idempotent `lastPaidRound` wave gold banking. | `calculist-craft`, `verification-before-completion` · `check` + `sim:balance` |
| **`1F-2`** | **SaveService v2.6 & 56 Achievements (`src/core/seals.ts`):** All 56 Bronze/Silver/Gold Achievements (counters, spoiler-free unmet boss descriptions, Medium+ `>= 1.00×` boss portrait gate, 15 Hero True Name reveal checks, Hard R30 any-realm Nightmare unseal), 6 canonical Resume Anchors (`R1_INTRO`, `POST_DRAFT_CORRIDOR`, `TURN_BOUNDARY`, `WAVE_CLEARED_DRAFT`, `PENDING_STAIRS`, `R30_OUTRO_PENDING`), `recentHeroIds`, `equippedCharacterSkinId` / `equippedWeaponSkinIds`, `pinnedAchievementIds` (max 3), `ambientPhysics` boolean, and prototype-pollution hydration rejection + tests. | `calculist-craft`, `verification-before-completion` · `check` |
| **`CHECKUP-1C`** | **Cumulative Milestone Checkup 1C (Strictly Read-Only):** 4-track audit of all Phase 0 + Phase 1 (`1A..1F-2`) cross-module wiring, invariants, balance, security, and production-grade upgrades before Stage 2 resumes. *(Follow with tiny `1C-FIX` only if P0/P1s or approved upgrades surface.)* | `/teamwork` (Carbon) |

### Phase 2B — Parametric Physics, 10 Weapons, Surrenders & 10 Base Heresies
*Run one quick read-only Antigravity headroom/import check against `PROPOSAL_PHYSICS_ENGINE.md` right before `2B-PHYS-1`.*

| Pass ID | Exact Scope | Primary Skills & Gate |
| :--- | :--- | :--- |
| **`2B-PHYS-1`** | `src/presentation/physics/physics_types.ts` + `kinematics_solver.ts`: Mass/Surface tables, Asymmetric Launch vs. Honest-Weight Fall, Coulomb Skids, Runway Clamp, Landing $E_k$, and `tests/physics.test.ts` (30/60/90/120 Hz parity, `< 1.0 ms/frame`). | `calculist-craft` · `check` |
| **`2B-PHYS-2`** | 5-Skeleton `AnatomyProfile` joint caps, Tiered Wrist-Lock (`0.22 / 0.42 / 0.65 rad`), Whip-Lag/Overshoot, Two-Tier Glow-Swap Catch Dip + `#devlab [Y]` physics telemetry & red joint-cap violation flashes. | `calculist-craft` · Playwright `#devlab` |
| **`2B-PHYS-3`** | Dynamic Flinch/Dodge Footwork (Micro-Brace Slide, Catch-Step, 4-Stage Athletic Dodge), Phase-Driven 2-Bone Leg IK & Altitude/Velocity Contact Shadow Solver. | `calculist-craft` · Playwright `#devlab` |
| **`2B-M1b`** | **Sword (2H Longsword):** Universal Melee Laws 1–3, `perspective_slash.ts`, `flourish_fx.ts`, Contracts A–D (`ActionScriptId`, `WeaponCue`, `AnchorTrack`, `defenderCues` scaffolds), `HERO_OVERDRIVE` Crit, ColossalPinnacle Graze fix, `1.75s` flourish (reserves `'heresy_crit'` / `'surrender'` / `'intro_breach'` slots). | `pixelfx` · Playwright 5-sheet check |
| **`2B-PHYS-4`** | `contact_solver.ts` Part 1: **Unified symmetric `defenderCues` + `heroDefenderCues` 8-cue reaction engine** (with 5-skeleton fallbacks), Floor-Burial Penetration/Pry-Out (`>= 500ms`), Damped Shaft Twang & Melee Parry Bounce-Back. | `calculist-craft` · `check` + `#devlab` |
| **`2B-M2`** | **Axe:** 3-Hit Kneeling `x_guard_clash` Crush Crit, chest-cradle clips, `1.75s` flourish. | `pixelfx` · Playwright `#devlab` |
| **`2B-M3`** | **Greatsword:** Rear-drag counterweight, Floor-Slam Pancake, `1.85s` vigil/hand-dust flourish. | `pixelfx` · Playwright `#devlab` |
| **`2B-M4`** | **Spear:** Single-axis thrust integrity, `failed_sidestep` Crit, `1.85s` iron butt-plant flourish. | `pixelfx` · Playwright `#devlab` |
| **`2B-M5`** | **Gauntlets:** Guard-split flurry, asymmetric vertical Hit-4 Uppercut, `1.85s` chest knuckle-slam flourish. | `pixelfx` · Playwright `#devlab` |
| **`2B-PHYS-5`** | `contact_solver.ts` Part 2: Coupled Bowstring Flex, Ballistic Projectile Tangents/Spin, Dome-Normal Block Ricochets, Cast Recoil & `comRatio` Dropped Prop Clatter. | `calculist-craft` · `check` |
| **`2B-R1..R5`** | **5 Ranged Weapons (1 weapon/pass — `2B-R1` Wand, `2B-R2` Tome, `2B-R3` Bow, `2B-R4` Throwing Daggers, `2B-R5` Astral Orb):** Upward boss aim, `2px` dark-red outlines on Crit arrows/daggers, `isContinuousRanged` parity, `>= 1.8s` flourishes. | `pixelfx` · Playwright `#devlab` |
| **`2B-PHYS-6`** | `secondary_motion.ts`: Pre-allocated `Float32Array` pool (`<= 16` nodes/fighter) — 12 FPS Verlet Cloth (`FLOOR_Y` draping + tattered strips), Rigid Pendulums, Micro-Ribbons, Hover/Orbit Springs, FloatingCaster Re-Ignition & Velocity-Gated Stepped Pixel Motion Blur. | `pixelfx` · Playwright `#devlab` |
| **`2B-SURR-1`** | **5 Melee Surrender Tableaus** (`~1.85–2.0s` composed yields: Sword, Axe, Greatsword, Spear, Gauntlets) + choreographer `pendingSurrender` (~80ms blend, zero snapping) hook. | `pixelfx` · Playwright `#devlab` |
| **`2B-SURR-2`** | **5 Ranged Surrender Tableaus** (`~1.85–2.0s` composed yields: Wand, Tome, Bow, Throwing Daggers, Astral Orb). | `pixelfx` · Playwright `#devlab` |
| **`2B-VFX`** | Global `OBSIDIAN_CRIMSON` renderer (`colorBuf` void core over stepped crimson back-glow + `lightBuf` outer rim bloom), `heresy_arc_crackle`, `eclipse_warp_strips`, `#devlab [H]` Heresy toggle, and shared impact/clash VFX polish. | `pixelfx` · Playwright `#devlab` |
| **`2B-H1..H5`** | **5 Melee Heresy Crits (1 weapon/pass):** `2B-H1` Sword, `2B-H2` Axe (Yank-Crush), `2B-H3` Greatsword, `2B-H4` Spear (Javelin Pin & Gravity Plop), `2B-H5` Gauntlets. | `pixelfx` · Playwright `#devlab` |
| **`2B-H6..H10`** | **5 Ranged Heresy Crits (1 weapon/pass):** `2B-H6` Wand (Overcharge Recoil Rail), `2B-H7` Tome, `2B-H8` Bow (Tempest Sky-Fall), `2B-H9` Throwing Daggers, `2B-H10` Astral Orb (`envLightSnuff`). | `pixelfx` · Playwright `#devlab` |

### Phase 2C — Signature Combat VFX, Wear/Portraits & Full Combat SFX *(VFX-First Law)*
| Pass ID | Exact Scope | Primary Skills & Gate |
| :--- | :--- | :--- |
| **`2C-1`** | **Signature Combat VFX:** Silver Block vs. Shield Break, Golden Ward, seamless mid-flurry `Last Rites` IK blend, 6 DoT Fusions (`FusionCollisionVfx`), Buff Ascension, Guard Break shatter, Ultimate Charge Vacuum, 10-Hit Singularity, `Oracle's Halting Seal` rewind VFX, and diegetic rig DoT tells. | `pixelfx` · Playwright `#devlab` |
| **`2C-2`** | **Wear Hysteresis, Portrait Cache & Under-Foot Micro-HUD:** In-memory **+3% Battle Wear Hysteresis** resolver, `portrait_cache.ts` `(unitId, wearState, angle, expression)` cache, universal `FLOOR_Y + 5px` `32×4px` micro-HP + cyan Shield bars, `lethalEndPose` grounded finality hook, and 2-color Woodcut Milestone Kill Freeze (gated by Impact Flash setting). | `pixelfx` · `check` + `#devlab` |
| **`2C-SFX`** | **Combat `AudioDirector` & `plinkfx` Foley (Zero Orphan SFX):** Master compressor, `-4 dB` ducking, Pause `450 Hz` muffle, `PhysicsAudioEvent` coalescer/panning bridge (`[-0.45, +0.45]`), Freeze-Snap/Release-Bloom, 80–100% spark crackle only, and all 10 weapon + Heresy + defense + Fusion + `Last Rites` + `Halting Seal` SFX wired 1:1 to live VFX. | `plinkfx` · `check` |

### Phase 2D — 8 Biomes, Physics Tier 3, Real-Room Intro Breaches & BGM
| Pass ID | Exact Scope | Primary Skills & Gate |
| :--- | :--- | :--- |
| **`2D-1`** | **World & Physics Tier 3 Core:** `src/presentation/physics/env_field.ts` (8-biome `BiomeSurfaceProfile`, walking/sparse-stair dust, 6-slot `envImpulseSlots`, 96-slot `debrisPool <= 700ms`, torch blowback & `envLightSnuff`, 1D rim shift, `Ambient Physics` boolean) + `biome_renderer.ts` seamless `[-96..576]` tiling, `<= 28%` L backdrop contrast cap, 3-step depth haze, and 54px floor cutaway. | `pixelfx` · `check` |
| **`2D-2`** | **4 Overworld Biomes:** Prison, Ironkeep, Sanctum, Silverpine Wilds + 4-Tier Landmark Bays (`worldX = 240`) + `12×6` UP-Stairs + R1 Prison Cell room + R30 Aurelius Gates Outro (w/ dimensional weapon glow-dismissal). | `pixelfx` · Playwright `#devlab` |
| **`2D-3`** | **4 Nethercore Biomes & World QA Rail:** Astral Highspire, Crimson Vaults, Chasm of Unknowing, Ashen Caldera + 4-Tier Landmark Bays + DOWN-Stairs + R1 4-Tether Chamber + R30 Vaelor Doors Outro + Runic Gold coin-drop bursts + `#devlab` World/Cutscene QA Rail. | `pixelfx` · Playwright `#devlab` |
| **`2D-INTRO-1`** | **5 Melee R1 Intro Breaches** animated against the real Prison Cell Gate & 4-Tether Rune Chamber (Sword, Axe, Greatsword, Spear, Gauntlets). | `pixelfx` · Playwright `#devlab` |
| **`2D-INTRO-2`** | **5 Ranged R1 Intro Breaches** animated against the real Prison Cell Gate & 4-Tether Rune Chamber (Wand, Tome, Bow, Throwing Daggers, Astral Orb). | `pixelfx` · Playwright `#devlab` |
| **`2D-4`** | **Procedural BGM & Biome Acoustics:** `medieval_bgm.ts` (8 chapter themes, boss motifs, x5 combo layering, `<= 30%` Desperation Bell Toll, anti-fatigue looping) + 8 `windField`-coupled whisper-quiet biome acoustic beds + chapter/outro swells. | `plinkfx` · `check` |

### Phase 2E — 15 Heroes, Skin Sets, Hero Defeats & 5 Hybrid Quick-Swap Heresies
| Pass ID | Exact Scope | Primary Skills & Gate |
| :--- | :--- | :--- |
| **`2E-0`** | **Shared Hero/Skin Registry Plumbing:** `SkinSetDefinition`, `CharacterSkinDef`, `WeaponSkinDef` (optional `setId`), Ascended VFX/trail scaling hooks, `HeroVfxProfile` per-hero hue/`trailFlavor` separation, Floating-Melee glide-lunge helper, and shared Campfire/Reveal/Poke harness in `#devlab`. | `pixelfx` · `check` |
| **`2E-1`** | **5 Base Melee Heroes** *(Vagrant Bladesman, Flagellant Reaver, Bastion Warden, Aether Lancer, Runefist Ascetic)*: Silhouettes, diverse skin tones, Base + Ascended Skin Sets, 3-state wear masks, 6-angle 3-expression `64×64` portraits, and Campfire / `CONTINUE` Reveal / 150ms Poke poses. | `pixelfx` · Playwright `#devlab` |
| **`2E-2`** | **5 Base Ranged Heroes** *(Cinder Apostate, Sanguine Scribe, Gallows Marksman, Nightblade Calculist, Blight Astrologer)*: Complete Hero package + FloatingCaster hover/melee glide-lunge parity. | `pixelfx` · Playwright `#devlab` |
| **`2E-3`** | **5 Shop Hybrid Heroes** *(Spellblade Heretic [Dark Elf], Gilded Cutthroat [Vampire], Bloodforged Ravager, Vengeful Justiciar, Void Architect)*: Complete Hero package + subdued `0.68×` `back_holster` w/ strap sway + alternating A/B pokes + ~750ms Shop Unlock Flourishes. | `pixelfx` · Playwright `#devlab` |
| **`2E-D1`** | **5 Melee Weapon-Keyed Hero Defeats** on real Tattered rigs (Sword, Axe, Greatsword, Spear, Gauntlets). | `pixelfx` · Playwright `#devlab` |
| **`2E-D2`** | **5 Ranged Weapon-Keyed Hero Defeats** on real Tattered rigs (Wand, Tome, Bow, Throwing Daggers, Astral Orb). | `pixelfx` · Playwright `#devlab` |
| **`2E-H1..H5`** | **5 Hybrid Quick-Swap Heresy Crits (1 Hybrid/pass, `~75–95ms` `heresy_quick` Glow-Swaps via Contracts A–D):** `2E-H1` Spellblade Heretic (*Verdict Cross-Cut*), `2E-H2` Gilded Cutthroat (*Gilded Crossfire*), `2E-H3` Bloodforged Ravager (*Anvil & Cleaver*), `2E-H4` Vengeful Justiciar (*Penitent Execution*), `2E-H5` Void Architect. | `pixelfx` · Playwright `#devlab` |
| **`CHECKUP-2`** | **Cumulative Milestone Checkup 2 (Strictly Read-Only):** 4-track audit of all **Phase 2 + Phase 1** cross-phase wiring (every Core event/status/save hook verified live in Presentation), 120 Hz `< 1.0 ms/frame` physics budget, VFX/SFX parity, and production-grade upgrades before Stage 3 UI. *(Follow with `2-FIX` if needed.)* | `/teamwork` (Carbon) |

### Phase 3A–3C — Modular Dark-Fantasy UI, Cockpit HUD & Hubs *(With `/impeccable`)*
| Pass ID | Exact Scope | Primary Skills & Gate |
| :--- | :--- | :--- |
| **`3A-1`** | **UI Foundation, Brand & Shared Modals:** `src/config/brand.ts`, *"The Shattered $\neq$ Astrolabe"* `64×64` emblem, modular CSS (`tokens/layout/components/menus` + the 5 CALCULIST Craft Micro-Interactions & `prefers-reduced-motion` guardrails), offline `.woff2` fonts, 3 pixel cursors, `pixel_icons.ts`, `SceneRouter`, Settings Modal (`?` popovers, `Ambient Physics` boolean, `SyncAdapter` seam), and Heretic Dossier Modal (2-modal Portrait Picker + 3-checkbox Achievement Crest Picker + Quill rename). | `/impeccable` · Playwright multi-viewport |
| **`3A-2`** | **Home Screen & 3-Step Briefing:** Shuffled Campfire Roulette Home (`recentHeroIds`, shared wear camouflage, silent `CONTINUE` reveal, `2 + 2×3 + EXIT` rail, bespoke **CALCULIST** engraved crest) + 3-Step Briefing (filterable Hero roster + locked Hybrid `SHOP` jump, hover-only 120-frame seamless Realm cards, Hard R30 Nightmare seal + `?` tooltip, Step 3 Edicts w/ wax-seal recoil & vertically stacked double arrowheads, centered `ESCAPE` ribbon). | `/impeccable` · Playwright multi-viewport |
| **`3B-1`** | **Battle Arena HUD & Input Cockpit:** Desktop 16:9-safe mirrored plates, Portrait `390×844` & Landscape `844×390` adaptive numpads, 240ms LASS FLIP Timeline, zero-delay frame-synced Solve Timer, Runic Gold coin-magnet pill + odometer tick, mirrored 5-slot Guard/Agility pips, and Master Input/Focus Priority controller. | `/impeccable` · Playwright multi-viewport |
| **`3B-2`** | **In-Run Modals, Surrender, Debrief & Vertical-Slice Smoke Gate:** Pause Modal (`BATTLE/CHRONICLE/BUILD/SETTINGS` + 2-step Quit & 15-state `SURRENDERED` wiring), Sigil Draft (two-step `1/2/3` focus lock + `[R]` + `CLAIM`), Relic Modal (Endless auto-skip), R30 Ascended Set Unlock modal + Escape Complete, Debrief (accelerating wax-seal stamps + Trial Ledger + True Name reveal), **PLUS automated Playwright Vertical-Slice Smoke Test** (Home -> Briefing -> R1–R10 -> Save & Quit -> Resume -> Surrender -> Debrief). | `/impeccable` · Playwright E2E slice |
| **`3C-1`** | **`HEROES` Hub & Buy-Only `SHOP`:** `HEROES` (`[COMBAT]`, `[ALMANAC]` w/ `/no-ai-slop` 3-paragraph Hero bios + hidden True Name subheader, `[SKINS]` independent Character + Weapon A/B wardrobe, `"SHOP"` jump on locked Hybrids) + Buy-Only `SHOP` (`HEROES` / `SKINS`, crimson-gold insufficient-gold flow, 2-step confirm, ~1.1s chain-shatter celebration, instant post-buy `EQUIP` / `CLAIM`). | `/impeccable`, `/no-ai-slop` · Playwright |
| **`3C-2`** | **5-Tab `CODEX` & `ACHIEVEMENTS` Page:** 5-Tab Lazy `CODEX` (`PURSUERS`, `RELIQUARY`, `AFFLICTIONS` w/ Resonant Fusion Tether, `FORMULA GRIMOIRE` w/ live 8/12-bit converter, `CONTROLS` Field Manual) + dedicated `ACHIEVEMENTS` page (56 tiered seals, category pills, icon-only tier toggles, rarity/date/locked sort, spoiler-free unmet boss descriptions). | `/impeccable`, `/no-ai-slop` · Playwright |

### Phase 3D — 60 Pursuers (Split Plumbing + 24 Content Micro-Passes)
| Pass ID | Exact Scope | Primary Skills & Gate |
| :--- | :--- | :--- |
| **`3D-0a`** | **Regular Pursuer Shared Plumbing:** 12 `move_primitives.ts` visual attack runners, enemy 5% Backlash misfires, pre-cull 2-frame corridor-scroll twitch, and scrollable `#devlab` Regular Pursuer Bench. | `pixelfx`, `calculist-craft` · `check` + `#devlab` |
| **`3D-R1..R12`** | **48 Regular Pursuers (4 Regulars/pass):** `3D-R1..R6` Overworld (`overworld_s1..s3.ts`), `3D-R7..R12` Nethercore (`nethercore_s1..s3.ts`). Enforces 3-Axis Differentiation Rule, wear masks, seamless *PvZ*-rhythm Almanacs + unique voice lines (`tests/catalog.test.ts`). | `pixelfx`, `/no-ai-slop` · `check` |
| **`3D-0b`** | **Milestone Boss Shared Plumbing:** Shared 5-beat Milestone Tattered Collapse, 1.0s Boss Desperation Shockwave Surge, non-blocking 3.6s Boss Intro fade, 4-Tier Endless Visuals (`Orig/II/III/IV+`), and scrollable `#devlab` Boss Inspector (with selectable Hit 1/5/9/10 Mid-Flurry `Last Rites` test). | `pixelfx`, `calculist-craft` · `check` + `#devlab` |
| **`3D-B1..B12`** | **12 Milestone Bosses (1 Boss/pass):** `3D-B1..B6` Overworld (Malakor, Vane, Seraphine, Aldric, Morvath, **Aurelius** w/ ~5.2s 3-prong halberd flickering power-down), `3D-B7..B12` Nethercore (Vesper, Voltaris, Carmilla, Malphas w/ crashing gauntlets, Noctis, **Vaelor** w/ ~5.2s 3-moon flickering power-down). Full bespoke movesets, `heroDefenderCues`, Ultimates, Almanacs & `#devlab` sheets. | `pixelfx`, `/no-ai-slop` · `#devlab` sheets |
| **`CHECKUP-3`** | **Cumulative Milestone Checkup 3 (Strictly Read-Only):** 4-track audit of **Phase 3 + Phase 2 + Phase 1** full wiring, save/resume across all 15 FSM states, 75-character Almanac/name uniqueness, `/impeccable critique`, and production-grade upgrades before Ship. *(Follow with `3-FIX` if needed.)* | `/teamwork` + `/impeccable` |

### Phase 4A & 4B — Polish, Packaging & Parked LAN PvP
| Pass ID | Exact Scope | Primary Skills & Gate |
| :--- | :--- | :--- |
| **`4A-1`** | **Polish & Chaos QA:** `/impeccable polish` + `/hallmark` multi-width sweep (`1920×1080`, `1280×800`, `390×844`, `844×390`), 60-action Playwright UI chaos QA, gzip bundle budget verification, and 0 console errors. | `/impeccable`, `/hallmark` · Playwright |
| **`4A-2`** | **Desktop & Mobile Packaging:** Tauri v2 strict CSP (`default-src 'self'; script-src 'self'`, zero `'unsafe-inline'`/`data:`/`blob:`) + minimal capabilities (`build.removeUnusedCommands`), Capacitor Android config, *"The Shattered $\neq$ Astrolabe"* dual `64×64` + `1024×1024` icon exports, and `npm.cmd audit --audit-level=high`. | `calculist-craft` · build + audit |
| **`CHECKUP-4`** | **Final Release Sign-Off (Strictly Read-Only):** Full end-to-end production release verification across all 4 phases + Threat Matrix #1–10 sign-off. | `/teamwork` (Carbon) |
| **`4B`** *(Parked)* | **Transport-Agnostic WebSocket LAN Duel & `SyncAdapter`:** Hardened against Threat Matrix #11–18 (host-clock `elapsedMs`, canonical server/host stat re-hydration, origin validation, 4 KB payload cap, rate limits, turn nonces). | `calculist-craft` |

---

## 3. Cumulative Milestone Checkup Protocol (`CHECKUP-1C / 2 / 3 / 4`) `[ALL PASSES]`

Every Milestone Checkup runs **strictly read-only** (zero files created, edited, or deleted) across 4 mandatory tracks:
1. **Cross-Phase Wiring Matrix:** Verify every upstream core/presentation contract is genuinely consumed downstream (no dead fields, orphaned events, or stubbed hooks).
2. **Hard Invariants & Performance:** `npm.cmd run check`, `npm.cmd run sim:balance`, `npm.cmd run build`, `0` circular imports, `<= 650` line caps, `<= 1%` comments, security rules, `< 1.0 ms/frame` physics at 120 Hz, and `0` Playwright errors.
3. **Bug & Edge-Case Hunt:** Findings ordered strictly `P0` (must fix) -> `P1` (recommended fix) -> `P2` (hygiene), backed by exact file paths, symbols, and command outputs.
4. **Production-Grade Upgrade Radar:** Concrete structural upgrades worth executing *now* before the next phase multiplies on top of current seams.

---

## 4. Core Kernel & Presentation Locked Summaries *(Quick Reference)*

- **Battle FSM (15 Canonical States):** `INTRO -> CORRIDOR -> NAMEPLATE -> ENEMY_INTRO -> TURN_STEP -> DOT_TICK -> WEAPON_SWAP -> PLAYER_TURN -> VERDICT_HOLD -> ACTION_CINEMATIC -> DEATH_COLLAPSE -> VICTORY_FLOURISH -> REWARD_MODAL -> STAIRS -> OUTRO`. Enemy defeat routes `DEATH_COLLAPSE -> VICTORY_FLOURISH -> REWARD_MODAL/OUTRO`; Hero defeat bypasses `VICTORY_FLOURISH` straight to `OUTRO`.
- **Combat Math Invariants:** Atomic `< 1ms` median `TurnResolution` pre-computation; zero `t = 0` HP mutations (commit at `hit.t` Impact Gates); Overworld compact-digit chains (zero negative operands/intermediates/answers); Nethercore strictly unsigned `4-BIT`/`8-BIT`; separate `solveMult` vs. `heresyMult`; flat-then-percent DEF/RES clamped `>= 0` before PEN; hyperbolic mitigation skipped on `TRUE`; Shield cap `2.0 * maxHp`; `DOT_TICK` 6-fusion priority (`Hellfire [50% Shield shred] -> Plagueburst -> Cauterize -> Brimstone -> Gangrene -> Venomblood`); Hybrid AABB max-2-in-a-row `WEAPON_SWAP`; Guard stacks `3/4/4` Titans, `6/8` Champions, `10` Pinnacles (`0` Regulars); permanent `<= 30%` Boss Desperation latch; flat `5%` non-Ultimate enemy Backlash; Heresy Crits undodgeable.
- **Visual & Rendering Invariants:** `480×270` internal dual-buffer compositor (`colorBuf` + additive `lightBuf`) with `'fit-16x9'` desktop scaling, `320×210` Portrait crop, `snapPx()` integer draw, `FLOOR_Y = 216`, 14-layer Z-order, zero abrupt full-backdrop black/crimson impact strobes, `<= 28%` lightness backdrop contrast law, Universal Melee Laws 1–3, Contracts A–D, and `OBSIDIAN_CRIMSON` painted void-over-crimson inside `colorBuf` with `lightBuf` strictly on outer rims.
- **Mandatory Pass Handoff Report:** Every implementation pass ends with: (1) full `npm.cmd run check` (+ `sim:balance` / `build` when applicable) output, (2) Playwright contact-sheet / screenshot verification notes (`0` errors, temp capture scripts deleted, `.qa-tmp/` gitignored), (3) exact line counts & comment counts for all new/edited files + `git status --short`, (4) **Walls Hit & Rejected Alternatives**, (5) **Unrequested / Autonomous Additions & Changes**, and (6) a 5–8 line entry appended to `docs/DECISION_LOG.md`.