# CALCULIST — Audio, Achievements, Controls & v2.6 Sync Addendum Bible

> **Player-Facing & Codebase Title:** **`CALCULIST`** _(Studio: **Mathinik** | Canonical Domain Noun: **`Hero`** vs. **`Pursuer`**)_
>
> **Status:** Production-Locked Final Bible (Batches 1-3 + Lock-In Follow-Ups Complete — Ready for Notebook Source Lock & Planner `CALCULIST_SPEC.md` v2.6 Consolidation)
>
> **How Antigravity, `plinkfx`, `pixelfx`, `no-ai-slop` & `/impeccable` Must Read This Document:**
>
> - **Hard Functional Contracts:** The VFX-First / Zero Orphan SFX Law, Master Input & Focus Priority Table, 56-Achievement data/tier/sort rules, Medium+ Boss Portrait gate, Home Screen `2 + 2x3 + EXIT` rail, 5-Tab Codex structure, and the `v2.6` Cross-Bible Sync Addendum are non-negotiable.
> - **Modifiable Creative Proposals:** All `plinkfx` weapon/UI foley recipes and `medieval_bgm.ts` motif notes below are creative starting targets — never handcuffing `plinkfx`'s synthesis capabilities during Passes `2B-SFX` and `2D`.

---

## 1. Procedural Audio (`plinkfx`) & Medieval BGM (`medieval_bgm.ts`) Proposals

### A. Hard Law — VFX-First / Zero Orphan SFX

- **Visual Beat Before Audio Cue:** Every SFX trigger MUST bind to a visible VFX burst, animation contact frame, or HUD motion event. Always author and verify the visual beat _first_ before wiring its audio cue — a visual flourish without sound remains readable, whereas a disembodied sound playing over a static frame creates instant uncanny-valley dissonance.
- **Master Bus & Ducking Contract:** All voices route through one shared `DynamicsCompressorNode` (zero clipping). Heavy impacts/Ultimates duck BGM cleanly by `-4 dB`; Pause applies a `450 Hz` low-pass muffle; `80-100%` solve-timer urgency uses **spark/flame crackle SFX ONLY (zero ticking clocks)**.

### B. 8-Chapter & Boss BGM Motif Proposal (Modifiable for `medieval_bgm.ts`)

- **Anti-Fatigue Phrase Architecture (32-64 Bars):** Every battle motif structures into **Section A** (main ostinato), **Section B** (counter-melody / harmonic climb), and **Section C** (sparse 4-8 bar tension bridge dropping drums/lead back to bass + chime before slamming back into A) so 30-50 turn Milestone fights never cause ear-worm burnout. Bar-boundary `+20%` tempo lift triggers on Boss Desperation or Critical Player HP.
- **4 Core Realm Themes With Chapter-Adaptive Layers:**
  - **Home Campfire (`78 BPM`, D Dorian):** Warm plucked lute/harp arpeggio + gentle ember crackle bed.
  - **Overworld Battle (`108 -> 116 BPM`, D Dorian / A Minor):** _Prison (S1)_ = dry lute + hollow frame drum -> _Ironkeep (S2)_ adds low brass horns + marching snare -> _Sanctum (S3)_ adds gothic cathedral bells + organ pad -> _Silverpine Endless (S4)_ shifts to silver-night harp + alpine wind-horn.
  - **Nethercore Battle (`104 -> 114 BPM`, E Phrygian / Harmonic Minor):** _Highspire (S1)_ = crystalline FM chimes + pulsing bass organ -> _Crimson Vaults (S2)_ adds bowed cello-synth ostinato -> _Chasm (S3)_ adds detuned void-choir drone -> _Ashen Caldera Endless (S4)_ adds rumbling timpani + blazing brass swells.
  - **Milestone Boss Suite (`120 -> 144 BPM` on Desperation):** _Titans_ ride the active Chapter theme + heavy war-drum percussion & octave sub-bass; _Champions_ shift to dedicated **Inquisition Brass & Organ** (OW) / **Forbidden Choir & Bells** (NC); _Pinnacles (Aurelius & Vaelor)_ unleash the full 5-voice cathedral/void climax with a dark organ intro cadence.

### C. Master `plinkfx` Foley & Ceremony Proposals

- **10-Weapon Material Foley + Heresy Overlay:**
  - _Blades (`Sword`, `Greatsword`, `Axe`):_ Filtered steel-whoosh + pitch-scaled metallic ring (crisp ring for Sword, low anvil-thud + stone crack for Greatsword/Axe, sustained **steel-on-steel grind** on `x_guard_clash`).
  - _Piercers & Brawlers (`Spear`, `Bow`, `Throwing Daggers`, `Gauntlets`):_ Spear air-snap + wood-shaft twang, taut bowstring _thrum_ + feathered zip, rapid knife-flick _shing_, heavy leather/iron knuckle thud + harmonic pressure-ring chime on Gauntlets.
  - _Arcane (`Wand`, `Tome`, `Astral Orb`):_ Crackling cinder zap (Wand), heavy parchment snap + resonant bell-seal (Tome), hollow low-pass cosmic hum + crystalline glass-shatter overtones (Astral Orb).
  - _Heresy Overlay (`OBSIDIAN_CRIMSON`):_ Layers a sub-octave bass drop + crackling red-lightning FM static over base weapon impacts.
  - _Ascended Skin Audio Polish:_ Identical peak LUFS volume (zero volume creep), adding a subtle crystalline/anvil harmonic overtone tail (`+1` partial) on Crits, Heresies, and Pedestal Pokes.
- **Typing, Verdicts & Prestige UI Foley:**
  - _Input:_ Ultra-quiet dry mechanical/quill tap (`-18 dB`, `+-4%` pitch jitter) on keystroke/numpad; soft dull wood knock on empty-Enter.
  - _Verdicts (`VERDICT_HOLD`):_ **Crit** = rising Just-Intonation harmonic chime scaling up the Dorian/pentatonic ladder with Combo (`playStreakHarmonic`); **Normal** = crisp confirm; **Graze** = flat wooden tap; **Whiff** = hollow air whoosh; **Backlash** = crackling overload pop; **Heresy Solve** = deep cathedral brass chord.
  - _UI & Economy:_ Quiet stone-slate hover tick, iron latch confirm, leather thud cancel; velocity-decaying metallic Runic Gold coin clinks + ascending magnetic chime arpeggio; Shop `~750ms` rusted chain-snap + padlock shatter + 2-note brass sting; Debrief sequential heavy **wax-seal thuds**; Sigil Draft parchment card-flip rustle.
- **Boss Ultimate, Pinnacle Power-Down & `Last Rites` Stingers:**
  - _Ultimate Charge (`0 -> 1`):_ Rising sub-drone + tightening wind/static hiss cleanly beneath BGM.
  - _Pinnacle `10-Hit` Singularity (`280ms` Dead-Air Inhale):_ Momentary `-16 dB` BGM/ambient cutout paired with reverse-swell vacuum suck -> full-spectrum Hit 10 detonation.
  - _Pinnacle `~5.2s` Power-Down:_ Erratic electrical/organ sputter synced 1:1 to Aurelius's visor flicker and Vaelor's moon-crash, winding down into hollow stone silence.
  - _`Last Rites` / `Golden Ward` / `Halting Seal`:_ Deep resonant cathedral bell-chime on `Last Rites` and `Golden Ward` ricochets; reverse-harp / clock-rewind arcane chime on `Oracle's Halting Seal`.
- **`#devlab` Scrollable Audio Soundboard:** Dedicated audio panel inside `#devlab` to audition all BGM tracks (with live Normal / Desperation `+20%` / Pause `450 Hz` Muffle / Critical-HP toggles), biome ambient beds, and one-click SFX triggers to verify zero compressor clipping.

---

## 2. Official `CALCULIST` Brand Emblem (Game Icon & Storefront Mark)

- **Concept — "The Shattered `!=` Astrolabe":** A jagged antique-gold & dark-iron cathedral astrolabe ring split cleanly on a diagonal by an **`OBSIDIAN_CRIMSON` blade slash** (`#08070d` void core + `#ff172b` crimson blaze) cutting across two horizontal iron bars — reading simultaneously as a dark-fantasy knight's crest, a broken prison lock, and the mathematical **`!=` (Not Equal / Heresy)** symbol.
- **Framing & Crop-Safety:** **Zero text inside the mark.** Focal silhouette centered strictly inside the **~70% safe zone** so it survives circular (TikTok/Discord), squircle (iOS/Android), and square (Steam/Tauri) crops cleanly.
- **Dual Export Pipeline (`Pass 4A`):**
  1. **Native `64x64` Pixel-Craft Master:** Integer-scaled (`imageSmoothingEnabled = false`) for browser favicons, in-game seals, and Tauri taskbar icons (`16x16` to `256x256`).
  2. **Matching `1024x1024` High-Res Dark-Fantasy Render:** Exact same silhouette and `#08070d` / `#ff172b` / antique-gold palette for Steam Capsules, Google Play, App Store, and social profiles.

---

## 3. Tiered Achievements (`56` Launch Seals), Hero True Names & Profile Showcase

### A. Visual Hierarchy & Distinct Category Icon Silhouettes

- **Unified 3-Tier Color Hierarchy:**
  - **Bronze:** Weathered Iron-Bronze rim & dull copper-wax fill.
  - **Silver:** Burnished Steel-Silver rim & cool slate-wax fill.
  - **Gold:** Sanctified Antique-Gold rim & deep crimson-gold wax fill.
- **Distinct Icon Geometry Per Category (`32x32` Native -> `@2x` `64x64` / `@4x` `128x128`):** Every category uses a distinct forged icon shape while sharing the Bronze/Silver/Gold color hierarchy so pinning 3 achievements on a profile looks unmistakably varied and prestigious:
  - **`GENERAL`:** Engraved **Cathedral Wax Seals & Octagonal Runes** (swords, hourglasses, alchemical flasks, chains).
  - **`BOSSES`:** **Horned Skull / Shattered Crown Crests** (cracked shields for Guard-Break seals; severed crowns/halos for Vanquish seals).
  - **`HEROES` (`Ascendant`):** **Ascended Winged Class Emblems** (forged weapon-and-halo sigils unique to Hero mastery).

### B. 15 Hidden Hero True Names (Unlocked Strictly via Ascendant Achievement)

- **Zero Almanac Text Clutter:** True Names are NOT buried in Almanac paragraphs. Earning a Hero's **Gold `Ascendant` Achievement** (by clearing R30 on any difficulty with that Hero) permanently unlocks their True Name as an engraved **subheader directly beneath their Hero Title** across **`HEROES`**, **`BRIEFING` Step 1**, **`SHOP` (owned preview)**, and the **`DEBRIEF` Victory Header** (omitted on tight in-battle HUD plates).
- **Zero-Duplicate 75-Name Guarantee:** All 15 Hero True Names + 48 Regulars + 12 Bosses are 100% unique:

| Hero Title            | Unlocked True Name | Hero Title               | Unlocked True Name |
| :-------------------- | :----------------- | :----------------------- | :----------------- |
| **Vagrant Bladesman** | **Alden**          | **Nightblade Calculist** | **Sera**           |
| **Flagellant Reaver** | **Kaelen**         | **Blight Astrologer**    | **Sylva**          |
| **Bastion Warden**    | **Garrick**        | **Spellblade Heretic**   | **Veyra**          |
| **Aether Lancer**     | **Lyra**           | **Gilded Cutthroat**     | **Deus**           |
| **Runefist Ascetic**  | **Nadia**          | **Bloodforged Ravager**  | **Darius**         |
| **Cinder Apostate**   | **Ignis**          | **Vengeful Justiciar**   | **Marcus**         |
| **Sanguine Scribe**   | **Helena**         | **Void Architect**       | **Null-Zero**      |
| **Gallows Marksman**  | **Blanche**        |                          |                    |

### C. Launch 56-Achievement Catalog (`Bronze: 16` · `Silver: 17` · `Gold: 23`)

- **Spoiler-Free Description Law:** Achievement titles always render visibly (never `"???"` masking). Descriptions for unmet Milestone Bosses stay spoiler-free (e.g., _"Defeat the final boss of the Overworld"_ / _"Shatter the Guard of the Chapter II Champion in Nethercore"_) rather than leaking late-game boss names before encounter.
- **Tier Breakdown:**
  - **Bronze (`16`):** `6` Titan First-Kills (`Malakor`, `Seraphine`, `Morvath`, `Vesper`, `Carmilla`, `Noctis`) · `6` Titan Guard-Breaks · _Three-Fold Covenant_ (complete a 3-Piece Covenant) · _Alchemical Heretic_ (trigger all 6 DoT Fusions across career) · _Shattered Dogma_ (Guard-Break a Champion or Pinnacle during Ultimate Charge) · _Split-Second Mind_ (10 consecutive Crits in one battle).
  - **Silver (`17`):** `4` Champion First-Kills (`Vane`, `Aldric`, `Voltaris`, `Malphas`) · `4` Champion Guard-Breaks · `2` Pinnacle Guard-Breaks (`Aurelius`, `Vaelor`) · _Ever-Expanding Roster_ (purchase 5 Heroes from the Shop — scalable across future Base or Hybrid additions) · _Heresy Incarnate_ (5 Heresy/Arch-Heresy solves in one run with zero Backlash) · _Last Breath Defiant_ (defeat a Champion or Pinnacle after triggering `Last Rites` in that same battle) · _The Complete Ledger_ (encounter all 60 Pursuers) · _The Hunt Continues_ (clear Endless Cycle II — R60) · _Flawless Ledger_ (escape R30 with 0 wrong answers) · _Untouched Champion_ (defeat a Champion without losing HP — Shield/Dodge allowed).
  - **Gold (`23`):** `2` Pinnacle First-Kills (`Aurelius`, `Vaelor`) · **`15` Per-Hero `Ascendant` Seals** (_Ascendant Alden_ .. _Ascendant Null-Zero_, unlocked on any R30 clear with that Hero) · _Nightmare Unsealed_ (clear Hard R30 in any realm) · _Full-Oath Heretic_ (escape R30 with `>= 5` active Edicts) · _Blood Moon Witness_ (reach Endless Cycle III `R61+` in Overworld) · _Ashen Eclipse Witness_ (reach Endless Cycle III `R61+` in Nethercore) · _Untouched Pinnacle_ (defeat an R30 Pinnacle without losing HP) · _Sovereign of Nightmares_ (clear Nightmare R30).
- **Unlock Toast & `SaveService` Telemetry (`src/core/seals.ts`):**
  - Never interrupts active typing (`PLAYER_TURN`) or black-bar Hitstop — queues cleanly and slides a slim non-blocking **top-center gothic micro-toast (`~2.8s`)** at the next safe beat, AND stamps all newly earned achievements sequentially during Debrief.
  - Persisted via a compact flat `careerMilestones` object inside `profile` (`triggeredFusions`, `maxConsecutiveCrits`, `vanquishedBossIds`, `vanquishedBossMediumPlusIds`, `guardBrokenBossIds`, `unlockedSealIds`, `featuredSealIds` [max 3], `sealUnlockedAt: Record<SealId, number>`, `purchasedHeroCount`, `bestCycleOW`, `bestCycleNC`, `maxEdictEscape`) — ready for a 1-line Steamworks sync hook in Pass `4A`.

### D. Dedicated `ACHIEVEMENTS` Page, Heretic Dossier 3-Checkbox Picker & Boss Portraits

- **Dedicated Full-Screen `ACHIEVEMENTS` Page (Opened From Home):**
  - _Category Filter Pills (Left):_ **`ALL`** · **`GENERAL`** · **`BOSSES`** · **`HEROES`**.
  - _Icon-Only Tier Filters (Right — Zero `B/S/G` Text, Zero `UNLOCKED/LOCKED` Toggle):_ Three clickable `24x24` forged pixel-SVG wax-seal toggles (**Bronze**, **Silver**, **Gold**) paired with compact `earned / total` counts.
  - _Automatic Default Sort:_ **`Gold -> Silver -> Bronze`** -> **`Acquisition Date` (newest first)** -> **all Locked achievements cleanly sunk to the bottom**.
- **Heretic Dossier Modal — Fast 3-Checkbox Crest Showcase:**
  - Displays your **Career Ledger** + **3 Featured Achievement Crests** (also shown on future LAN `DUEL` banners).
  - Clicking the showcase opens a single **Checkbox Multi-Select Picker** (sorted `Gold -> Silver -> Bronze -> Acquisition Date`, locked sunk to bottom) where checking/unchecking up to **3** unlocked achievements immediately updates and reorders your 3 displayed slots without tedious per-slot `+` button tapping.
- **Milestone Boss Portrait Unlocks (Medium+ Gate):** All **12 Milestone Boss Portraits** (`64x64` native `@2x`/`@4x`) unlock in the Dossier's 2nd Portrait Picker Modal strictly upon defeating each boss on **Medium (`1.00x`) difficulty or above** (Easy `0.75x` excluded).

---

## 4. Home Screen 2-Column Layout, 5-Tab Codex `CONTROLS` & Master Input Contract

### A. Updated Home Screen Left Command Rail (`2 Full-Width + 2x3 Grid + Full-Width Red EXIT`)

Replaces the 6-row single column from `PROPOSAL_UI_AND_HUD.md` §2 to house `HEROES` and `ACHIEVEMENTS` cleanly with zero vertical scroll on `1280x800` and `390x844`:

1. **Top Full-Width Primary Stack:** **`CONTINUE`** (`52px`, always visible, dimmed if no `activeRun`) -> **`START`** (`48px`).
2. **Middle `2x3` Utility Grid (`42px` rows, `16x16` pixel icon on every button):**

- **`HEROES`** | **`SHOP`**
- **`CODEX`** | **`ACHIEVEMENTS`**
- **`SETTINGS`** | **`DUEL`** _(locked / `SOON`)_

3. **Bottom Full-Width Danger Action:** Full-width crimson **`EXIT`** button (`40px` Danger tier, spanning both columns cleanly at the bottom of the rail; triggers clean app exit in Tauri Desktop / Capacitor).

### B. 5-Tab Codex (`PURSUERS · RELIQUARY · AFFLICTIONS · FORMULA GRIMOIRE · CONTROLS`)

Replaces forced first-run onboarding popups completely. Tab 5 (**`CONTROLS`**) provides a crisp, scannable dark-parchment **Controls & Field Manual** covering:

1. Desktop Keyboard & Mouse bindings + Mobile Touch Numpad behavior.
2. Solve-Window Timing Bands (`0-30%` Crit · `30-60%` Normal · `60-99%` Graze · `80-100%` spark-crackle urgency · Backlash vs. Whiff).
3. Guard-Break / Stagger rules (`3/4/4` Titans · `6/8` Champions · `10` Pinnacles), Hybrid `AABB` Glow-Swap cadence, and click/tap-only `REROLL` / `SKIP` rules.

### C. Master Keyboard, Mouse & Touch Input Priority Table (Zero Collisions)

| Input                   | Context                     | Hard Functional Behavior                                                                                                                                                                     |
| :---------------------- | :-------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`Esc`**               | Any Open Dismissible Modal  | **LIFO Stack:** Closes strictly the top-most dismissible modal (`Portrait Picker -> Dossier`; `Quit/Surrender Confirm -> Pause`; `Purchase Confirm -> Shop`; `Settings`).                    |
| **`Esc`**               | Mandatory Choice Modal      | **Blocked** on `Sigil Draft`, `Relic Claim`, `Ascended Unlock`, and `Escape Complete` (prevents lost rewards/softlocks).                                                                     |
| **`Esc`**               | Live Battle (No Modal)      | Toggles **Pause Modal** cleanly.                                                                                                                                                             |
| **`Enter`**             | `PLAYER_TURN`               | Submits equation. Empty input triggers `120ms` horizontal shake + dull wood knock (zero penalty).                                                                                            |
| **`Enter`**             | Modals / Briefing           | Confirms highlighted `1/2/3` card in `Sigil Draft`; claims single-CTA modals (`Relic`, `Ascended Unlock`); advances/launches in `Briefing`.                                                  |
| **`Space`**             | Focused Text / Answer Input | **Strictly Ignored** inside focused inputs (zero accidental skips while typing).                                                                                                             |
| **`Space`**             | Outside Inputs              | Completes/skips active dialogue typewriter (1st press snaps 100%, 2nd fades); triggers `3.5x` Corridor/Chapter/Intro skip after `0.5s` (once seen); skips Debrief wax-stamp tally instantly. |
| **`1 / 2 / 3` & `[R]`** | `Sigil Draft` Only          | `1/2/3` highlights card with `CLAIM` badge (2nd press or `Enter` claims); `[R]` triggers Redraw. Bound strictly inside `Sigil Draft`.                                                        |
| **Click / Tap Only**    | `REROLL` & `SKIP`           | Strictly click/tap-only (`>= 48x48px`) in Battle — zero keyboard hotkeys so typing can never misfire a charge.                                                                               |
| **Touch / Mobile**      | Battle Answer Input         | Suppresses native OS keyboard (`inputmode="none"` / `readonly`); Realm-Adaptive Touch Numpad owns 100% of input.                                                                             |

---

## 5. Cross-Bible Sync Ledger (`v2.6` Addendum — Master Handoff for Planner Chat)

> **Instructions for Planner Consolidation (`CALCULIST_SPEC.md` v2.6 & `.agent/skills/calculist-craft/SKILL.md`):** Apply these **10 authoritative overrides** on top of `ENEMY_COMBAT_BIBLE.md` Section 6 so every spec, test, and pass prompt stays 100% unified before `Pass 0-RENAME`:

1. **Full Commercial & Codebase Rename (`Pass 0-RENAME`):** Execute one clean, zero-logic-change mechanical pass before `Pass 2B-PHYS-1` renaming `mathinikV2` -> **`calculist`** (`CALCULIST`, Studio: **Mathinik**, `calculist_db`, `CALCULIST_SPEC.md`, `.agent/skills/calculist-craft`, `com.mathinik.calculist`) and `Class` / `ClassId` / `classes.ts` -> **`Hero`** / **`HeroId`** / **`heroes.ts`**, verified by `npm run check` green.
2. **Official Brand Emblem:** **"The Shattered `!=` Astrolabe"** (`64x64` pixel master + `1024x1024` storefront render, zero text, 70% crop-safe zone).
3. **3-State Battle Wear Upward Hysteresis (Supersedes `DAMAGE_AND_DEATH_BIBLE.md` §1A zero-buffer rule):**

- **Downward thresholds (unchanged):** `disheveled` at `<= 65%` HP, `tattered` at `<= 30%` HP (stays 1:1 with Boss Desperation).
- **Upward healing thresholds (`+3%` buffer):** `tattered -> disheveled` requires `>= 33%` HP; `disheveled -> complete` requires `>= 68%` HP. Prevents Retro-Snap armor/portrait flickering when DoTs and Lifesteal/Regen trade single-digit ticks across a boundary.
- **Zero `SaveService` bloat:** Hysteresis state lives strictly in-memory inside `src/presentation/` (never serialized to IndexedDB). Fresh battle start or Save & Quit resume initializes `wearState` cleanly from raw `hp / maxHp`. Milestone Bosses who heal past `33%` visually repair back to `disheveled` while mechanical `desperationTriggered === true` stays permanently latched.

4. **Home Rail & Zero-Overlap Navigation (Supersedes `PROPOSAL_UI_AND_HUD.md` §2 & §6):**

- **Home Rail:** `CONTINUE` / `START` full-width top -> `2x3` grid (`HEROES` | `SHOP`, `CODEX` | `ACHIEVEMENTS`, `SETTINGS` | `DUEL`) -> full-width red **`EXIT`** bottom.
- **`HEROES`:** 15 Heroes + `[COMBAT]` / `[ALMANAC]` / `[SKINS]` wardrobe + `"SHOP"` jump on locked Hybrids (zero `[SKINS]` pill on Briefing).
- **`SHOP`:** Buy-Only (`HEROES` / `SKINS`) + instant post-purchase **`EQUIP`** / **`CLAIM`** right in Shop.
- **`CODEX` (5 Tabs):** **`PURSUERS`** · **`RELIQUARY`** · **`AFFLICTIONS`** · **`FORMULA GRIMOIRE`** · **`CONTROLS`** (zero Heroes tab, zero forced first-run onboarding popups).

5. **Modular Base vs. Ascended Skin Sets & Hidden Hero True Names:** Independent `equippedCharacterSkinId` + `equippedWeaponSkinIds` (Slot A/B), distinct Set / Character / Weapon names (+ optional standalone skins without set names), Ascended VFX & lingering trail scaling, R30 Ascended Unlock modal before Pinnacle Relic modal (or on Debrief), and hidden Hero True Names unlocking strictly as engraved subheaders beneath the Hero Title on preview pedestals & Debrief upon earning each Hero's Gold `Ascendant` seal.
6. **56 Tiered Achievements (`Bronze / Silver / Gold`) & Dossier 3-Checkbox Picker:** Dedicated `ACHIEVEMENTS` page (Category pills + icon-only tier toggles, sorted `Gold -> Silver -> Bronze -> Acquisition Date -> Locked at bottom`, distinct icon silhouettes per category, spoiler-free unmet boss descriptions) + Heretic Dossier 3-checkbox Crest Picker + Medium+ (`>= 1.00x`) gate for all 12 Milestone Boss Portraits.
7. **Briefing Step 2 `?` Nightmare Tooltip:** Crisp `16x16` circular `?` hover/tap badge on the **NIGHTMARE** Difficulty card (_"Nigh impossible. Attempt at your own risk."_); `Nightmare Unsealed` unlocks on clearing Hard R30 (any realm).
8. **Universal Under-Foot Micro-HP Bars (`FLOOR_Y + 5px`):** All fighters (Hero + all 60 Pursuers) render live `32x4px` micro-HP + cyan Shield beneath boots.
9. **75 Unique Personal Names & Seamless _PvZ_ Almanac Closing Beat:** All 15 Hero True Names (`Alden..Null-Zero`) + 48 named Regulars + 12 named Bosses are 100% unique; Almanac closing narrator beats flow naturally as the final sentence(s) with zero `"Bottom Kicker"` label.
10. **VFX-First / Zero Orphan SFX Law + Creative Proposal Freedom:** Author visual beats before SFX; `plinkfx`, `pixelfx`, `no-ai-slop`, and `/impeccable` treat aesthetic, lore, and audio specs as modifiable creative baselines while obeying all Hard Functional Contracts.
