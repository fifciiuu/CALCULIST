# CALCULIST — Complete 150-Question Decision Log & Master Overview

**Status:** Pre-Spec Ground Truth (Do **not** generate `CALCULIST_SPEC.md` until the Antigravity v1 Delta Audit Report is fused in).
**Repository:** `https://github.com/fifciiuu/mathinikV2.git` (`main` branch, Vite 8.4 + Vanilla TypeScript + Vitest + `pixelfx` + `plinkfx` + Playwright Chromium + local `.agent/skills/`).
**Purpose:** Zero-amnesia permanent reference locking every v1 bug discovered, every accepted/rejected design choice from Grill Rounds 1–5, Parts 2A–2C, all **150 deep-dive Q&A locks (Q1–Q150)**, the LASS Studio Over-Under FLIP Swap adaptation, and the complete final system overview.

## PART I: PRE-GRILL LOCKED FOUNDATIONS (v1 AUDIT + PARTS 2A–2C)

### 1. Confirmed v1 Defects to Eliminate & Cover via Vitest (26+ Core Bugs)

- **Math Engine (`math_engine.js`, `curriculum_engine.js` — `curriculum_engine.js` & `equation_generator.js` CUT):**

1. `HARD_CHAIN_ADD` / `HARD_CHAIN_SUB` negative-integer leak ($a + b - c < 0$, e.g., $10 + 5 - 20 = -5$) and duplicate topic implementation.

2. Nethercore `TWOS_COMP` negative decimal operands (cut in CALCULIST; strictly unsigned).

3. `floating_point` marking exact terminating answers wrong ($5 \div 4 = 1.25$ rounded to `1.3`; $|1.25 - 1.3| = 0.05 \not< 0.05$), accepting off-by-$0.049$ wrong guesses, double-adding $+10\text{s}$ (`math_engine` + `combat_engine`), hijacking Nightmare/Spike complexity, and skipping Nethercore.

4. `chainedTerms` and `maskedOperatorChance` passed by `combat_engine.js` but never read by `math_engine.js`.

5. `CurriculumEngine.evaluate()` checking `sub.isCorrect` instead of `correct` (always returning `false`).

6. Nethercore parser rejecting stripped leading zeros on `DEC2BIN_8` (`64–127`) while accepting decimal inputs on binary logic ops; `HEX2DEC_2` capped at `0x10–0xAF` (missing `0xB0–0xFF`).

7. Normal-zone linear multiplier hardcoding `/ 0.6` instead of normalizing against active `(effectiveFastThreshold - 0.10)`.

8. Hardcoded trivial Spike fallbacks (`17 × 4` and `37 % 7`) even on Nightmare Super Spikes.

- **Combat Engine & Catalogs (`combat_engine.js`, `perks/relics/mutators/majors/enemies_catalog.js`):** 9. **`player.atk` completely unused in main attacks** (`const baseDamage = 34` hardcoded). 10. Dead statuses & buffs: `HASTE`, `EMPOWER`, `HEMOTOXIN` (`-15%` SPD drag), `GANGRENE` (`-10` DEF/RES + Guard-recovery freeze), and Kinetic Momentum SPD. 11. `BUFF_DEF` (Einstein/Turing) falling through into the `ATTACK` damage branch and ignoring Turing's `advanceVal: 20`. 12. `CATATONIA` failing to skip enemy turn (`executeEnemyTurn` only checked `SLEEP`/`STAGGER`/`STUN`). 13. Enemy `WEAK` applied to player never read in `handleCorrectAnswer()`; status stack values (`WEAK`, `VULNERABLE`, `SLOW`, `DISGRACED`) ignored; `ARMOR_BREAK` additive stack never decremented on decay. 14. DoTs ignoring `st.value` on enemy-applied DoTs (dealing 2 HP instead of 18) and bypassing Shields/DEF/RES. 15. `SIPHON_HP` bypassing Dodge and `GRIEVOUS_WOUNDS` inversion. 16. `isMiniBoss` hardcoded `false`; zero Boss Ultimates having `chargeTurns: 2`; `getAvTimelineData()` ignoring active speed modifiers. 17. Agility cap mismatch (`3` in `getMaxAgi()` vs. `10` in formula/mutators); multi-hit enemy dodge burning multiple pips and skipping on-dodge perks. 18. Stagger Break double-decrementing `staggerTurns` on the same turn; eager `t = 0` Relic/Set/Fusion proc damage firing before weapon animations; forced Boss Ultimate Spikes missing `+5s` timer buffer. 19. Per-battle reset leaks (`activeVerbs` never refilling / `ARCHIVIST_SYNERGY` stacking infinitely, `eulerUsed` never resetting, `mandatory_attendance` applying once in constructor and skipping `-35%` shield cut). 20. Endless Mode Round 31 HP cliff (`125 HP` after a `2,600 HP` R30 Pinnacle); R6 weaker than R4; R1–19 regulars having `0 DEF/RES` and mostly `PHYSICAL` damage; R21–29 copy-pasted 2-move `[ATTACK, SHIELD]` loops. 21. \~75% of 90 Major-specific perks + all 7 non-Thesis Legendaries + 5 of 10 Boss Relics (`babbage`, `gauss`, `lovelace`, `einstein`, `neumann`) dead or partially broken; duplicate `starterAffliction` keys overwriting each other in `BIOCHEM`/`ROBOTICS`/`FORENSICS`; `all_nighter` double-dipping `+50%` ATK + `+50%` DMG; `strict_proctor` pushing Crit window to `0.75s`; `null_pointer` enemy pen math broken.

- **Audio (`audio_director.js`, `sfx_synth.js`):** 22. No `DynamicsCompressorNode` (clipping); dead 12-voice limiter & `uiGain`; master gain boot desync (`0.7` vs `0.501`); BGM catch-up wall-of-notes on tab lag; Pause vs. Critical-HP lowpass filter collision; `{ once: true }` mobile unlock race; per-hit noise `AudioBuffer` allocations & missing `onended` disconnects.

### 2. Core Worldbuilding, Realms & Narrative Locks

- **Premise ("Math as Blasphemy"):** Player is an accused heretic hunted because mathematics is forbidden magic. Defeated pursuers are **incapacitated**, never killed—explaining why all 30 return in Endless Chase.

- **Dialogue Rules (60 Fully Original Pursuers — Zero Historical Figures):**

- Each unique pursuer has **3 unique Intros**, **3 unique Win/Lose lines**, and **move-specific Attack lines** (zero "getting hit" lines, zero shared pools).

- **Voice Nuance:** Spellcasters/chanters speak **English** on non-attacking lines (intros, win/lose) and chant **real spell-matched Latin** on spell attacks. Non-chanting melee fighters _and_ martial ranged pursuers (archers, knife-throwers) speak **pure English** throughout.

- **Hero Speech:** Strictly clinical math equation bubble on attack turns (`Waiting: "12 + 6 = ?"` → `Wrong: "12 + 6 = 10?!"` Orange Whiff / Crimson Backlash → `Correct: "12 + 6 = 18!"` Gold Crit / Dark Green Normal / Navy Graze).

- **Overworld (Arithmetic — Melee-Leaning + Martial Archers/Throwers):**

- _Intro:_ Hero chained in prison cell → breaks chains (`pixelfx` burst + flash) → exits cell.

- _30-Round Ascent:_ R1–10 **Dungeon Prison Cells** → \[L-to-R **Ascending Stairs**\] → R11–20 **Castle Keep** → \[L-to-R **Ascending Stairs**\] → R21–30 **Grand Inquisition Sanctum**.

- _Outro & Endless:_ Escapes Citadel Gates off-screen right under black bars → Escape Complete modal fades over open gates → **ONLY on Keep Running** fades to black → _"THE HUNT CONTINUES"_ (no Cycle II subtitle) → flat **Lush Dark-Green Spruce Forest** (swaying pines, mist, no stairs).

- **Nethercore (Bitwise / Binary / Hex — Ranged-Leaning Arcane Cultists & Constructs):**

- _Intro:_ Hero suspended mid-air, limbs stretched in 4 diagonal directions by glowing rune binding tethers → shatters binding spell → drops down.

- _30-Round Descent:_ R1–10 **High Spire** (_Dark Blue_) → \[L-to-R **Descending Stairs**\] → R11–20 **Mid Tower** (_Dark Red_) → \[L-to-R **Descending Stairs**\] → R21–30 **Tower Base** (_Dark Purple_).

- _Outro & Endless:_ Escapes Tower Doors → **ONLY on Keep Running** fades to black → _"THE HUNT CONTINUES"_ → flat **Grayish Volcanic Mountains** (magma veins, rising embers, no stairs).

### 3. The 15-Class Roster & 5v5 Weapon Matrix (Parts 2A & 2C)

- **Damage-Type Cardinality:** Weapons are **100% cosmetic**. 10 Base Classes = strictly **1 Damage Type** (`5 PHYSICAL`, `5 MAGIC`, higher `PEN`, zero pure `TRUE`, zero hidden starter perks). 5 Shop Hybrids = strictly **2 Damage Types** (strictly 1 type per attack; `TRUE` triggers fire regardless of active weapon). **Champions & Pinnacles only** may wield all 3 damage types.

- **Hybrid Stance Cadence:** Hardcoded starting **Weapon A** (Slot 1), off-weapon on `back_holster`, varietal `AABB` cadence (50/50 roll with strict **max 2 consecutive turns** on the same weapon: `AABB`, `BBAA`, `BBAB`, `ABABB` valid; `AAA`/`BBB` forced switch).

- **10 Free Base Classes:**

1. **Vagrant Bladesman** (_Sword_ / `PHYS`, 105/22/108, 10/8/12) — _Momentum Edge_ (`+2 ATK`, `+3 SPD` max 5; Crit `+15` Tempo delay). Tattered dark-slate cloak, rusted iron left pauldron; silver slash arcs + wind-ribbons.

2. **Flagellant Reaver** (_2H Axe_ / `PHYS`, 112/24/96, 10/6/12) — _Bloodied Ferocity_ (`+30%` DMG `<= 35% HP`; Crit shreds `10` Shield). Bare chained arms, iron collar, spiked mask; crimson-iron cleave + blood embers `<= 35%`.

3. **Bastion Warden** (_Greatsword_ / `PHYS`, 126/20/90, 16/10/10) — _Iron Bulwark_ (`+5` Shield/solve; Crit primes `50%` next incoming hit-to-Shield). Fluted charcoal sallet helm, square pauldrons; smoky-iron crescent + forge sparks.

4. **Aether Lancer** (_Spear_ / `MAG`, 104/22/106, 8/12/12) — _Runic Intercept_ (`+25%` DMG vs attacking foes; Crit inflicts `Weak`). Inquisitor-defector cowl, trailing spear ribbon; pale-cobalt thrust streaks + star-motifs.

5. **Runefist Ascetic** (_Barefists_ / `MAG`, 110/21/110, 12/12/10) — _Pressure Points_ (solves inflict `Vulnerable`; `-5` flat dmg taken while Shielded). Bandaged rune-etched forearms, blindfold, prayer beads; gold-ivory pressure rings.

6. **Cinder Apostate** (_Wand_ / `MAG`, 94/25/108, 6/14/12) — _Kindled Formula_ (solves apply `Blaze`; Crit `+25%` DMG vs burning). Charred ash robe, brass hip censer, ember-tip wand; crackling ember bolts + soot tails.

7. **Sanguine Scribe** (_Tome_ / `MAG`, 106/19/102, 8/14/10) — _Vitality Ledger_ (`+6 HP`/solve; Crit `+12 HP` + cleanse 1 debuff). Burgundy scholar mantle, ink-vial belt, floating chained crimson grimoire; crimson-gold ink runes.

8. **Gallows Marksman** (_Bow_ / `PHYS`, 96/24/106, 8/8/14) — _Siege Volley_ (`+25%` DMG vs milestones or Shielded; strips `8` Shield). Wide-brimmed hunter hat, olive half-cape, yew longbow; ivory-silver arrow streaks.

9. **Nightblade Calculist** (_Throwing Daggers_ / `PHYS`, 90/23/116, 6/8/12) — _Split-Second Tempo_ (`+3%` wider Crit window; `+15%` extra Tempo advance on Crit). Midnight leather, knife bandolier, face scarf; icy-silver flicker trails.

10. **Blight Astrologer** (_Astral Orb_ / `MAG`, 98/23/104, 6/14/12) — _Septic Alignment_ (solves apply `Blight`; Crit detonates `50%` remaining Blight + refreshes). Moss-black hood, brass astrolabe halo, verdigris glass orb; chartreuse-jade wisps.

- **5 Shop Hybrid Classes (Stepped Runic Gold + Escalating Visual Aura):** 11. **Spellblade Heretic** (_350 RG_ — Sword + Tome / `PHYS` + `MAG`, 108/22/105, 10/10/6) — _Stance Synthesis_ (Sword `+10` Shield; Tome `+15%` DMG & Crit `Weak`). 12. **Gilded Cutthroat** (_600 RG_ — Throwing Daggers + Wand / `PHYS` + `MAG`, 94/24/114, 7/10/6) — _Equilibrium Flow_ (Crit steals `10` Tempo; active Shield compounds `+10%`/turn). 13. **Bloodforged Ravager** (_900 RG_ — 2H Axe + Barefists / `PHYS` + `TRUE` on Crit, 118/21/98, 14/10/0) — _Tempered Marrow_ (`+2 DEF/RES` per solve, cap `+24`; Crits `TRUE` + `Slow`). 14. **Vengeful Justiciar** (_1,200 RG_ — Greatsword + Bow / `PHYS` + `TRUE` on Reflect & Crit, 116/21/100, 12/10/0) — _Blood Retribution_ (`30%` incoming damage reflected as `TRUE`; Crits `TRUE` + `+12` Shield). 15. **Void Architect** (_1,500 RG_ — Spear + Astral Orb / `MAG` + `TRUE` on 3rd Solve, 106/22/106, 9/12/0) — _Axiom Collapse_ (3rd clean solve converts to `TRUE` + `Sunder`; Crits `+15%` Tempo; capstone aura with 3 orbiting brass triangles snapping into monochrome starlight/abyssal violet).

- **5v5 Weapon Normal vs. Crit Animations:**

- _Sword:_ 1 horizontal side swing / 3-hit side chain (2 quick + longer windup heavy wide horizontal finisher, zero vertical).

- _2H Axe:_ 1 weighty diagonal chop / 2-hit low upward rip + lunging shoulder-spin cleave.

- _Greatsword:_ 1 broad side sweep / 1 colossal vertical overhead cleave with long windup + ground-crack dust.

- _Spear:_ 1 long-reach horizontal lunge / 3-hit rapid triple-pierce (`jab → jab → impaling lunge`).

- _Barefists:_ 1 straight punch / 4-hit flurry (`left jab → right cross → rising uppercut on Hit 3 → heavy palm finisher`).

- _Wand:_ 1 quick bolt / tip-charge spiral + piercing beam-bolt.

- _Tome:_ Open-page single rune seal / levitating 3-sigil converging volley.

- _Bow:_ Single arrow / **1.2× larger heavy high-arc arrow** with `2px` black-reddish outline.

- _Throwing Daggers:_ Single spinning knife / 3-knife fan ending in **deep full-shoulder commitment windup** throwing a bigger, faster blade with `2px` black-reddish outline.

- _Astral Orb:_ Drifting pulsing energy sphere / overhead split + collapsing star-burst.

### 4. Statuses, Covenants, Edicts, Relics & 12 Milestone Archetypes (Part 2B)

- **25 Statuses:**

- _4 Base DoTs:_ `Blaze` (shield-melting fire), `Bleed` (physical), `Poison` (magic), `Blight` (True necrotic).

- _6 DoT Fusions:_ `Cauterize` (`Blaze+Bleed`), `Brimstone` (`Blaze+Poison`), `Hellfire` (`Blaze+Blight`), `Venomblood` (`Bleed+Poison`), `Gangrene` (`Bleed+Blight`), `Plagueburst` (`Poison+Blight`).

- _Hard CC + Fusion:_ `Stun`, `Slumber`, `Torpor` (`Stun+Slumber`).

- _6 Debuffs:_ `Branded`, `Slow`, `Weak`, `Sunder`, `Vulnerable`, `Grievous`.

- _6 Crit-Triggered Buffs (`50% - 5% × (owned - 1)` all-or-nothing Crit roll, zero hidden cooldown):_ `Aegis`, `Haste`, `Empower`, `Fortify`, `Ward`, `Pierce`.

- **12 Universal 3-Piece Covenants (`[COVENANT]`) + \~40 `[LONE]` Sigils:** _Lantern_, _Quicksilver_, _Leech_, _Axiom_, _Crucible_, _Eclipse_, _Grimoire_, _Inferno_ (`Blaze`), _Flayer_ (`Bleed`), _Apothecary_ (`Poison`), _Plaguebearer_ (`Blight`), _Hourglass_ (`Slow`/`Stun`) + \~40 universal `[LONE]` Sigils (including 11 wired Legendaries: `Axiom Sight`, `Crimson Rupture`, `Chain Shatter`, `Forbidden Proof`, `Iron Scrutiny`, `Asymptote`, `Omni-Grimoire`, `Cataclysmic Seal`, `Aegis of the Martyr`, `Ascendant Heresy`, `Master's Cadence` + `Sanctum of Gold`).

- **15 Edicts (`5 General / 5 Overworld / 5 Nethercore`):**

- _General:_ `Vigil of the Sleepless`, `Trial of Chains`, `Heretic's Brand`, `Edict of Titans`, `Blood Tithe` _(replaces cut Blind Grading)_.

- _Overworld:_ `Fractured Scales` _(decimals)_, `Iron Inquisitor`, `Measured Tempo`, `Ciphered Ledger` _(missing-number algebra)_, `Fleet Footwork`.

- _Nethercore:_ `Runic Veil`, `Soul Bleed`, `Deep Congruence`, `Fading Ink`, `Sundered Ward`.

- **6 Major Relics (Champions R10/20 + Pinnacles R30 at Endless Start Only):**

- _Overworld:_ `Iron Pendulum` (R10), `Quicksilver Spur` (R20), `Crown of Stolen Hours` (R30 Endless entry).

- _Nethercore:_ `Voltaic Censer` (R10), `Automaton's Heart` (R20), `Oracle's Halting Seal` (R30 Endless entry).

- **12 Milestone Archetypes (`Titan` R5/15/25 → `Champion` R10/20 → `Pinnacle` R30):**

- _Overworld:_ **Warden Malakor** (R5 Titan), **Executioner Vane** (R10 Champion — _The Silent Guillotine_), **Captain Seraphine** (R15 Titan), **Lord Commander Aldric** (R20 Champion — _Judgment of the Spire_), **Confessor Morvath** (R25 Titan), **Grand Inquisitor Aurelius** (R30 Pinnacle — 10-hit _Edict of Erasure_).

- _Nethercore:_ **Archivist Vesper** (R5 Titan), **Magister Voltaris** (R10 Champion — _Aetheric Fulmination_), **Mistress Carmilla** (R15 Titan), **Arch-Construct Malphas** (R20 Champion — _Zero-Sum Collapse_), **Censor Noctis** (R25 Titan), **High Thaumaturge Vaelor** (R30 Pinnacle — 10-hit _Rite of Unmaking_).

## PART II: COMPLETE 150-QUESTION DECISION LEDGER (Q1–Q150)

### Section 1: Medieval Combat Dictionary (Q1–Q6)

- **Q1 — Replacement for "Dud" (90–100% elapsed, correct weak hit):** **A — `Graze`** (clean across both steel and spells).

- **Q2 — Replacement for "Fizzle" (wrong in 0–89%, safe miss):** **B — `Whiff`**.

- **Q3 — Replacement for "Backfire" (wrong in 90–100% or timeout, self-damage):** **B — `Backlash`**.

- **Q4 — Replacement for "Spike / Super Spike" (bonus high-tier equation):** **C — `Heresy` / `Arch-Heresy`** (directly anchored to "Math as Blasphemy").

- **Q5 — Replacement for "Composure / Stagger" (milestone guard stacks):** **C — `Guard` / `Staggered`**.

- **Q6 — HUD Labels for "AV" and "Combo":** **A — `Combo` (`x5`) + `Tempo`**.

### Section 2: Hit Weight, Hitstop, Camera & Impact Juice (Q7–Q14)

- **Q7 — Hitstop (Freeze-Frame) Durations:** **A** — Graze `0ms`, Normal `45ms`, Crit `90ms`, Lethal / Guard Break `130ms`.

- **Q8 — Camera Shake Profile (Integer-Snapped Pixels Only):** **A** — Graze `0px`, Normal `2px` horizontal kick, Crit `4–5px` heavy punch, Champion/Pinnacle Ultimate `6–7px` rumble.

- **Q9 — Target Silhouette Hit-Flash (`80ms`):** **A + User Override** — `PHYSICAL` = stark white (`#f8fafc`), `MAGIC` = **solid cyan**, `TRUE` = blinding white-crimson.

- **Q10 — Black-Bar Impact Flash (Screen-Wide High-Contrast Frame):** **A** — Strict prestige: 1–2 frames max ONLY on Crits, Ranged Detonations, Guard Breaks, Pinnacle Ultimates, and Lethal Finishers (never strobes on multi-hit ticks).

- **Q11 — Target Knockback Slide on Hit:** **A** — Light flinch (Graze) `2px` twitch, Normal flinch `6px` slide + spring return, Heavy flinch (Crit) `12px` stagger slide with heel-dust puffs.

- **Q12 — Multi-Hit Crit Overkill Feel (When Hit 1 Drops Enemy to `0 HP`):** **B** — HP clamps at `0` (never negative), remaining overkill hits receive **full hitstop** so lethal multi-hit combos drag out dramatically before collapse (exact ms locked in Q33).

- **Q13 — Floating Damage Numbers:** **A + User Override** — Pop & gravity arc with tight **`±5px`** horizontal spread (not `±10px`), scaled by tier (`Graze` small muted, `Normal` crisp medium, `Crit` 1.35× gold with thick dark outline + bounce), color-coded by `PHYSICAL` (ivory-steel), `MAGIC` (amethyst-cyan), `TRUE` (crimson-white), `HEAL` (emerald).

- **Q14 — Self-Backlash Visual Weight:** **A** — Weapon/muzzle detonates in dark crimson smoke + sparks on the hero, Heavy Flinch backward with `65ms` hitstop + `3px` shake, committing HP/Shield loss on the burst frame (Bow/Daggers failure nuances locked in Q31).

### Section 3: Rig Motion, Idle Loops & Action Choreography (Q15–Q21)

- **Q15 — Character Animation FPS vs. VFX FPS:** **A** — Character skeletons pose-step at crisp **12 FPS** (8-frame seamless idle loop where last frame bridges cleanly into Frame 1), while camera, projectiles, and `pixelfx` particles run at native display FPS (`60/120 Hz`). _(Cloth also locked to 12 FPS in Q138.)_

- **Q16 — Idle-to-Action Pose Blending:** **A** — Smooth `60–80ms` eased joint interpolation out of live idle into Windup Frame 1 and back from Recovery into Idle Frame 1 (zero snapping/teleporting).

- **Q17 — Melee Dash-In, Swing Budget & Return-Hop:** **A + User Override** — Grounded dash-in (`~260ms`) → **unhurried weapon swing choreography with NO artificial `2.0s` time budget** (let every weapon breathe naturally) → back-hop (`~280ms`).

- **Q18 — Ranged Projectile Flight Speeds:** **A** — Archetype-paced: Daggers/Arrows `~220ms` (Bow high arc), Wand/Tome `~300ms`, Astral Orb `~420ms` normal / overhead collapse on Crit.

- **Q19 — Hybrid Weapon-Swap Choreography & Gate:** **A + User Nuance** — Turn-start holster draw + 1-frame metallic/arcane glint (`~200ms`) occurs **only on turns when the `AABB` cadence actually switches weapons**. Hard invariant: if the player solves before the draw completes, the **weapon swap MUST finish first** before black bars close, HUD fades to `0`, and the attack animation commits.

- **Q20 — Ghost-Silhouette Dodge Visuals:** **A + User Nuance** — Hero phases backward with **cool-silver** translucent afterimages through the entire single or multi-hit sequence, capped/decayed cleanly for multi-hit readability (locked in Q32).

- **Q21 — Physical Death Collapse & Defeat Line Order:** **A + User Override** — Black bars retract → enemy/hero speaks their Defeat line **simultaneously** while knees buckle and weapon drops/clatters onto stone (`~700ms`) → dialogue completes and **fades out completely before** Sigil Draft or Defeat modal appears (lore-consistent: incapacitated, not dead).

### Section 4: Dialogue, Cutscenes, Corridors & Camera Pacing (Q22–Q30)

- **Q22 — Typewriter Speed & Audio Cadence:** **A** — `32 chars/sec`, pitch-varied blip every 2–3 chars, instant-complete on Space/Enter/Tap.

- **Q23 — Equation Bubble Verdict Hold Beat:** **A + User Override** — Answer locks with colored medieval border (`Gold / Green / Navy / Orange / Crimson`) → holds **`250ms`** (overriding `350ms`) → fades out over `200ms` → black bars close + attack fires immediately.

- **Q24 — Cinematic Black Bars Size & Curve:** **A** — `11%` top + `11%` bottom sliding over `320ms` (`cubic-bezier(0.22, 1, 0.36, 1)`), synced 1:1 with HUD opacity `1 -> 0`.

- **Q25 — Enemy Speaking "Spotlight" Camera Rule:** **A** — Zero-mixel-safe integer horizontal pan (`+12px` toward speaker) + soft edge vignette (zero fractional zoom blur).

- **Q26 — Between-Wave Corridor Walk Duration & Skip Gate:** **B + User Override** — **`2.5s`** steady cinematic walk; skip unlocks **strictly after next-wave preload finishes** so skipping trims only pure cinematic walking (exact UX in Q34).

- **Q27 — Stage-End Stairs Transition (After R10 & R20 Champions):** **A** — `~2.2s` L-to-R Ascending (Overworld) or Descending (Nethercore) Stairs → `400ms` black curtain fade → new biome with atmospheric stage title fading over walk.

- **Q28 — Round 1 Intro Cutscene Skip Rule:** **A + B Combined** — **Unskippable the first time** per realm (locked in Q35), then shows skip shortcut after `0.5s` on all repeat runs.

- **Q29 — Milestone Entrance Nameplate Slam:** **A** — **Titans (R5/15/25)**, **Champions (R10/20)**, and **Pinnacles (R30)** all trigger a `1.2s` dark-gothic nameplate slam + low horn/organ stinger over black bars before their Intro line.

- **Q30 — HUD Bar Catch-Up Drain:** **A (Pale-Ivory)** — Lost HP/Shield/Guard chunk holds as a crisp **pale-ivory** trailing ghost bar for `150ms` after HUD returns, then drains smoothly over `300ms`.

### Section 5: Batch 1 Follow-Ups (Q31–Q35)

- **Q31 — Bow & Throwing Daggers Grounded Failure Animations:** **A** — _Bow:_ Whiff = weak twang, arrow drops into stone halfway; Graze = arrow clips boot/dust; Backlash = bowstring snaps back into shoulder/face + spark + Heavy Flinch. _Throwing Daggers:_ Whiff = knife slips wide into stone short of target; Graze = shallow nick off armor; Backlash = unstable dagger jolts throwing hand + crimson spark + Heavy Flinch.

- **Q32 — Silver Ghost-Dodge Multi-Hit Readability Cap:** **A** — Hard cap of **3 live silver afterimages** on screen simultaneously, each decaying cleanly over `220ms` (`opacity 0.55 -> 0`) so multi-hit flurries never stack into mud.

- **Q33 — Full-Hitstop Overkill Cadence:** **A** — Once Hit 1 clamps HP at `0`, remaining sub-hits take full `90ms` Crit (`45ms` Normal) hitstop, and the **final hit** takes full `130ms` lethal hitstop + crimson finisher sparks before bars retract.

- **Q34 — Load-Gated Corridor Skip UX & Copy Hygiene:** **A + User Override** — Once preload completes, show crisp **`SPACE TO SKIP`** prompt (soft UI copy guideline: avoid parentheses `()`, slashes `/`, and ampersands `&` wherever clean wording exists—without quota-wasting automated regex tests). Skipping smoothly fast-forwards hero + camera at `3.5×` (`~250ms`) straight onto the enemy's arrival mark.

- **Q35 — First-Time Intro Cutscene Persistence:** **A** — Separate IndexedDB flags `seenIntroOverworld` and `seenIntroNethercore`.

### Section 6: Combat Math, Statuses & Edge Cases (Q36–Q45)

- **Q36 — `Graze` Effect on Combo Streak:** **A** — Preserves Combo steady (neither increments nor resets), while deducting `-1` Agility pip.

- **Q37 — Crit-Triggered Buff Timing (`50% - 5% × (owned - 1)`):** **A** — Applies **before** the current hit lands (`Empower` and `Pierce` immediately boost that Crit hit; `Haste`, `Aegis`, `Fortify`, `Ward` pulse immediately).

- **Q38 — Multi-Hit Weapon Normalization:** **A** — Total damage splits cleanly across visual hits; DoT/Debuff proc rolls, Guard damage, and Lifesteal calculate **once per attack**.

- **Q39 — Base DoT Damage Formulas (`Blaze`, `Bleed`, `Poison`, `Blight`):** **A** — _Player → Enemy:_ `2%` enemy max HP/stack (`3.5%` w/ 3-piece Covenant, capped at `3.0×` player ATK), respecting each DoT's damage type (`Blaze` melts Shield + Magic, `Bleed` Physical, `Poison` Magic, `Blight` True). _Enemy → Player:_ Flat intent `value` respecting Shield/DEF/RES/True.

- **Q40 — Lethal Turn-Start DoT Resolution:** **A + Zero Dead-Air Guard** — `220ms` staggered ticks; the instant a DoT hits `0 HP`, abort remaining checks/ticks immediately with **zero dead air** and trigger physical collapse + Defeat/Victory cleanly.

- **Q41 — Guard Break (`Staggered`) Duration & Exclusivity:** **A + User Override** — **Guard bars are EXCLUSIVE to Titans (R5/15/25), Champions (R10/20), and Pinnacles (R30)** (Regulars have no Guard bar). Breaking all Guard stacks cancels pending Ultimates, pushes `+1` full turn Tempo, drops `DEF`/`RES` to `0`, enters a dedicated **Staggered pose**, genuinely skips their next turn, and visually refills Guard over `1.2s`.

- **Q42 — Enemy Move Selection & Ultimate Cadence:** **A** — 3–4 move randomized anti-repeat pool (never same move twice in a row); Champions & Pinnacles guarantee entering their 1-turn Ultimate Charge stance every **4th enemy turn** (resetting counter if Guard-Broken).

- **Q43 — Endless Chase (Round 31+) Sawtooth Scaling:** **A** — Round 31 starts at `~70%` of Round 30's non-Pinnacle baseline and climbs steadily to a tougher Cycle 2 Pinnacle at R60 (`+35%` HP / `+22%` ATK / `+8%` SPD per full 30-round loop).

- **Q44 — `Ciphered Ledger` (Missing-Number Algebra) Rules:** **A** — Generates `a + ? = c`, `a - ? = c`, `a × ? = c`, and `? ÷ b = c` (strictly positive integer operands & positive integer `?` answers; zero ambiguous cases).

- **Q45 — Heresy Chance Under Boss Ultimates:** **A + User Override** — **75% Heresy chance** (not 100% guarantee) during a Champion/Pinnacle's 1-turn Ultimate Charge stance, always granting the full `+5s` Heresy timer buffer.

### Section 7: Economy, Sigil Draft & Save Persistence (Q46–Q51)

- **Q46 — Runic Gold Payout Curve:** **A** — Wave clear `+8` (R1–10) / `+12` (R11–20) / `+16` (R21–30) + milestone bonuses (`+40` Titan, `+80` Champion, `+150` Pinnacle = `~750 RG` clean Medium clear), scaled by Difficulty (`Easy 0.75×`, `Medium 1.0×`, `Hard 1.3×`, `Nightmare 1.6×`) + `+10%`/Edict + `+30%` _Blood Tithe_.

- **Q47 — Active Covenant Cap:** **Superseded & Finalized in Q66** — Standard cap **4 Covenants**, expanding to **6** in Endless with exact open-slot filtering and empty-pool checker.

- **Q48 — Draft Shuffle Charges & Naming:** **A + Rename** — v1 cadence: **2 Redraws** per draft (upgradable to 3 via `[LONE]` Sigil), preserving rarity tiers; renamed to **`Redraw`** (Q67).

- **Q49 — Run-Clear & Defeat Debrief (`Trial Ledger`):** **A** — Clean collapsible **Trial Ledger** drawer showing every Whiff, Backlash, and Graze (`Prompt`, `Your Answer`, `True Answer`, `Solve Time`) + median solve time per operation.

- **Q50 — Active Verbs (`Reroll` / `Skip`) Charge Reset:** **A + User Override** — Refill cleanly **every 3 battles** (not every battle); empty-input timeout auto-Skip preserved as clutch Graze save.

- **Q51 — IndexedDB Autosave & Resume:** **A (Expanded by Q125 & Q127)** — Dual-checkpoint wave autosave + Turn-Boundary Save & Quit for 20–50 turn boss marathons; wiped immediately on Defeat (career Runic Gold, unlocks, intros, and settings preserved).

### Section 8: 32-Bit Medieval Audio & Feedback Feel (Q52–Q57)

- **Q52 — Transient BGM Ducking on Heavy Impacts:** **A** — `-4 dB` BGM duck for `180ms`, smooth `250ms` recovery on Crits, Guard Breaks, Backlash, and Ultimate impacts.

- **Q53 — Danger Zone (`80–100%` Elapsed) Audio Cue:** **Custom User Override** — **Spark/flame crackle SFX ONLY** (ZERO ticking clock sounds, preventing panic/mental block).

- **Q54 — BGM Track Transition Cadence:** **A** — Persistent Campfire Lute/Harp across menus; Realm Battle Motifs (Overworld Lute/Brass vs. Nethercore Dark Organ/Bells); Titans add percussion + heavier bass; Champions & Pinnacles get dedicated Boss Choir/Organ/Brass shifting `+20%` tempo cleanly on bar boundaries during Desperation (`<= 30% HP`) or Critical Player HP (`<= 25% HP`).

- **Q55 — Pause Muffle vs. Critical-HP Muffle:** **A** — Pause applies `450 Hz` lowpass + `-3 dB` duck (pausing heartbeat); Critical HP keeps BGM bright + subtle low heartbeat pulse + bar-boundary tempo lift (zero filter collision).

- **Q56 — Typewriter Voice Pitch Archetypes:** **A** — 3 procedural timbres (Heavy/Armored, Arcane/Chanter, Agile/Skirmisher) with `±6%` pitch jitter.

- **Q57 — Volume Mixer Channels:** **A + Copy Override** — 3 sliders + mute toggles strictly labeled **`Master`**, **`Music`**, **`SFX`** (no `&`), with test blip on SFX release.

### Section 9: Input Ergonomics, Mobile & UX Polish (Q58–Q65)

- **Q58 — Desktop Answer Input Ergonomics:** **A + User Overrides** — Auto-focuses when equation appears; empty `Enter` does a **minimal** shake so typing resumes almost immediately; **forgiving panic-mash sanitizer** extracts valid digits/hex from mixed junk (`2/9` → `29`, `29/` → `29`) and rejects only when zero valid digits exist (e.g., `/`).

- **Q59 — Realm-Adaptive Mobile Numpad (Touch Only):** **A** — Overworld `3×4` (+ dynamic `.` only under _Fractured Scales_); Nethercore Binary giant `0/1` pads; Nethercore Hex/Dec auto-switches to problem `inputType`.

- **Q60 — `Fading Ink` Idle-Clear Indicator:** **A** — Thin ember-violet `4.0s` fuse bar directly under input text, dissolving in ash particles at `0s`.

- **Q61 — Logical Pixel Canvas Resolution:** **A** — **`480 × 270`** 16:9 canvas integer-scaled crisp (`image-rendering: pixelated`, `imageSmoothingEnabled = false`).

- **Q62 — Phone Orientation Support:** **A** — Native Landscape AND Portrait (zero rotation lockouts).

- **Q63 — Non-Typing Keyboard Shortcuts:** **A** — `1/2/3` pick Sigil cards, `R` triggers Redraw, `Esc` Pause/close modal, `Space/Enter` typewriter complete & post-load skip (disabled while math input focused except `Enter` & `Esc`).

- **Q64 — Lazy Codex Scope:** **A + Rename** — 5 lazy-rendered tabs: `Classes`, **`Pursuers`** (Q68), `Sigils & Relics` _(use clean label without `&`, e.g., `Sigils` + `Relics` sub-toggle or `Reliquary`)_, `Afflictions`, and `Formula Grimoire`.

- **Q65 — Custom Desktop Pixel Cursor Set:** **A + User Override** — Desktop-only (`hover: hover` + `pointer: fine`) 3-cursor pixel SVG set: **feather quill** on default, gilded pointing gauntlet on clickable controls, medieval nib I-beam on inputs.

### Section 10: Batch 2 Follow-Ups (Q66–Q71)

- **Q66 — Exact Covenant Cap & Empty-Pool Checker:** **A + User Clarification** — Standard cap **4 Covenants**, Endless cap **6 Covenants**. If you finish Standard with 4 completed Covenants and 0 started, Endless keeps the **full** Covenant pool open for your 5th and 6th picks; ONLY once you hold 6 total slots (`completed + started === 6`, e.g., 4 complete + 2 incomplete) does the pool restrict to pieces of those 2 incomplete Covenants + `[LONE]` Sigils. **Exhausted-Pool Checker:** Once every Sigil is owned in deep Endless, defeating an enemy skips the Draft modal completely and enters the corridor walk immediately with zero awkward pause.

- **Q67 — Rename for "Draft Shuffle":** **A — `Redraw`**.

- **Q68 — Rename for "Bestiary" Tab:** **A — `Pursuers`**.

- **Q69 — Context-Aware Panic-Mash Sanitizer:** **A** — Overworld Integer keeps `0–9`; Overworld Decimal keeps `0–9` + strictly first `.`; Binary strips optional `0b` and keeps `0–1`; Hex strips optional `0x` and keeps `0–9` + `A–F`.

- **Q70 — Guard Sigils on Regular Waves:** **A** — Dual utility: Guard-focused Sigils include a clean secondary hook against Guard-less Regulars (e.g., `+15%` Crit damage or bonus `Sunder`) so they are never dead cards.

- **Q71 — Installed Skills & Package Stack:** **B** — Full dream stack: `pixelfx`, `plinkfx`, `impeccable` (+ project design hook), `no-ai-slop`, **`hallmark`**, and custom `.agent/skills/calculist-craft/SKILL.md`.

### Section 11: Core Engine, State Machine & Code Architecture (Q72–Q80)

- **Q72 — Layer Isolation:** **A** — `src/core/` is 100% pure TypeScript with zero DOM, Canvas, Audio, `window`, or `setTimeout` imports; commands return `{ nextState, events: CombatEvent[] }`.

- **Q73 — Internal Deterministic PRNG:** **A** — Internal `Mulberry32` (`SeededRng`) initialized on every run (deterministic Vitest replays + Stage 4 PvP sync).

- **Q74 — Single `MasterClock`:** **A** — One `requestAnimationFrame` delta-time clock (`dt <= 50ms`) with `AbortController`/`motionToken` owns ALL timing (requires extreme coordination, zero `setTimeout` drift).

- **Q75 — Explicit Battle FSM:** **A** — Strictly typed FSM (`INTRO -> CORRIDOR -> NAMEPLATE -> ENEMY_INTRO -> TURN_STEP -> DOT_TICK -> WEAPON_SWAP -> PLAYER_TURN -> VERDICT_HOLD -> ACTION_CINEMATIC -> DEATH_COLLAPSE -> REWARD_MODAL -> STAIRS -> OUTRO`).

- **Q76 — Atomic Impact Gate Resolution:** **A** — Pre-compute deterministic `TurnResolution` in `< 0.1ms` on submit (zero dead air); commit visible HP, Shield, Guard, floaters, Relic/Covenant procs, hitstop, and SFX strictly at each `hit.t` Impact Gate.

- **Q77 — TypeScript Strictness & File-Size Discipline:** **A** — `strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true`; logic/render modules `<= 450–650` lines; pure content catalogs `1,000–1,500` lines split cleanly by realm stage.

- **Q78 — IndexedDB Persistence Schema:** **A** — Single versioned `SaveService` (`calculist_db`, `schemaVersion: 1`) with `profile` and `activeRun` stores + clean corruption fallback.

- **Q79 — SPA `SceneRouter` & Curtain Watchdog:** **A** — Single persistent `#scene-curtain`, monotonic `navToken`, `try/catch/finally` mount guard, `2.5s` safety watchdog recovering to Home.

- **Q80 — CSS Architecture:** **A (Locked for Quality)** — Zero-framework Modular Token CSS (`tokens.css`, `layout.css`, `components.css`, `battle_hud.css`, `menus.css`), stepped 32-bit pixel bevels, validated by `impeccable`.

### Section 12: 32-Bit `pixelfx` Rigging, VFX & Dev Lab Pipeline (Q81–Q88)

- **Q81 — `pixelfx` Integration:** **A** — Direct import into `src/presentation/vfx/` + `.agent/skills/pixelfx/SKILL.md`.

- **Q82 — Dual-Buffer Compositor:** **A** — `480 × 270` `colorBuf` + additive `lightBuf` integer-scaled (`imageSmoothingEnabled = false`).

- **Q83 — 5 Base Articulated Skeletons & Size-Aware Targeting:** **A + User Mandate** — `Humanoid`, `HeavyBrute`, `FloatingCaster`, `ClockworkConstruct`, `ColossalPinnacle` with live sockets (`head`, `torso`, `shoulder_l/r`, `hand_main/off`, `muzzle`, `back_holster`, `hurtbox`, `feet`) + height/reach-aware alignment so towering bosses and small heroes connect accurately both ways (locked in Q134).

- **Q84 — `.act` Choreography Single Source of Truth:** **A** — One typed `ActionScript` per move owning windup, dash, active frames, recovery, hitstop, shake, VFX, and SFX.

- **Q85 — Pixel Art Font Pair:** **A** — Locally bundled medieval gothic serif pixel display font + razor-sharp pixel-inspired monospace (slashed `0`) strictly for equations, timers, and input (100% offline-safe).

- **Q86 — Object Pools & 120 FPS / 60 FPS Native Support:** **A + 120 Hz Mandate** — Fixed pools (`256` particles, `24` floaters, `3` silver ghosts), cached offscreen biome layers, pure elapsed `dt` so **120 Hz phones run natively at 120 FPS** and **60 Hz laptops run at 60 FPS** identically (never hardcode `16.67ms`).

- **Q87 — Stage 2 Dev Lab (`#devlab`, `?lab=1`):** **A + 1:1 Parity Mandate** — Full interactive bench importing the **exact same live** `BattleRenderer`, `ActionChoreographer`, `ActionScript` registry, and `MasterClock` as real combat (zero fake lab animations), plus `0.25×` slow-motion and socket gizmos.

- **Q88 — Automated Verification Without Flaky MCPs:** **A + Local Playwright Pivot** — `tsc --noEmit` + `vitest run` + `impeccable detect` + local Playwright script (`npm run qa:visual` using installed Chromium, skipping flaky Antigravity MCP JSON setup).

### Section 13: Audio Engine, Content Quality & PvP Seams (Q89–Q92)

- **Q89 — Procedural Audio Engine:** **A** — `plinkfx` (CC0 LUFS-normalized SFX + ambient loops + local `SKILL.md`) + custom Medieval Web Audio BGM Sequencer routed through one shared `DynamicsCompressorNode`.

- **Q90 — 60-Enemy Authoring & `no-ai-slop` Gate:** **A** — Split into 6 stage files (`overworld_s1..3.ts`, `nethercore_s1..3.ts`), authored with `no-ai-slop` + Vitest structural check confirming 3 unique Intros, 3 unique Win/Lose lines, and move-specific lines per pursuer.

- **Q91 — Stage 4 LAN PvP Architectural Seam:** **A** — Symmetric `Combatant` interface + serializable `CombatCommand` payloads so Stage 4 swaps local AI for WebSocket peer adapter with zero combat-core refactor.

- **Q92 — Project-Local `.agent/skills/` Pack:** **A** — All skills installed (`impeccable`, `no-ai-slop`, `hallmark`, `pixelfx`, `plinkfx`, `calculist-craft`) and committed to `main`.

### Section 14: Math Parser, Timer & Equation One-Liners (Q93–Q100)

- **Q93 — Zero-Second Timer Grace:** **A** — `+100ms` human grace (`elapsed <= timeLimit + 0.10` accepted as `Graze` at `0.10×` floor).

- **Q94 — Numeric Normalization Edge Cases:** **A** — Strip leading zeros (`007` → `7`, `00` → `0`); accept `.5` === `0.5` and `1.50` === `1.5` via `Math.abs(parsed - exact) < 1e-9` (rejecting `NaN`/`Infinity`).

- **Q95 — Heresy Anti-Trivial Generator Guard:** **A** — Reject `0`, `1`, multiples of `10`, repdigits `11/22/33`, `a ÷ a`, `a - a`, `x % y === 0`, and binary `0`/`1`/`0000`.

- **Q96 — Deduplication Buffer & Commutative Keys:** **A** — 40-entry run-wide rolling `historyBuffer` with sorted commutative keys (`ADD`, `MUL`, `AND`, `OR`, `XOR`).

- **Q97 — Multiple Math Edicts Stacking:** **A** — Mutually exclusive twist roll per equation (`20%` _Ciphered Ledger_, `40%` _Fractured Scales_, else standard +1 chained term from _Trial of Chains_).

- **Q98 — `Fading Ink` Edit & Pause Contract:** **A** — Any valid character edit or `Backspace` resets the `4.0s` fuse; fuse stays hidden when input is empty.

- **Q99 — Nethercore Badges & `Runic Veil` Upgrade:** **A + User Override** — Show crisp `4-BIT`/`8-BIT`/`HEX`/`DEC` badge + nibble spacing by default; **`Runic Veil` hides BOTH nibble spacing AND the bit-width/base badge**.

- **Q100 — `Skip` & `Reroll` Button Payouts & Ergonomics:** **A** — Manual `Skip` = Normal solve (`1.0×`, `+1` Combo, `0` Crit, `0` Agi); Timeout empty auto-`Skip` = Graze (`0.15×`, preserves Combo, `-1` Agi); click/tap-only (no typing hotkeys).

### Section 15: Combat Math One-Liners & Order of Operations (Q101–Q109)

- **Q101 — Integer Remainder Splitting on Multi-Hit Weapons:** **A** — Sub-hits get `Math.max(1, Math.floor(totalDamage * weight))`, final finisher gets `totalDamage - sum(earlierHits)` so `sum(hits) === totalDamage` strictly.

- **Q102 — Exact Damage Formula Stack Order:** **A** — `preMit = Math.round(atk * solveMult * heresyMult * comboMult * (1 + additiveBonusSum) * weakMult * vulnMult)` → hyperbolic mitigation last (`min 1 dmg`).

- **Q103 — Deterministic DoT Fusion Priority & Chaining:** **A** — Fixed priority order (`Hellfire → Plagueburst → Cauterize → Brimstone → Gangrene → Venomblood`), looping all valid pairs so sequential ticks/flinches chain cleanly.

- **Q104 — `Grievous` Healing Reduction Asymmetry:** **A** — `100%` heal/siphon block + siphon-to-DoT inversion on Enemies; `50%` heal reduction on Player.

- **Q105 — Mutual-Kill Tie-Breaker (`Vengeful Justiciar` Reflect):** **A** — Survive-to-reflect, resolved atomically inside pre-computed `TurnResolution` before animations start (if enemy strike is fatal with no revive, reflect event is never queued—zero race condition).

- **Q106 — Per-Battle Shield Cap:** **A + User Override** — Soft cap at **`2.0× Max HP`** (full second health bar feel); resets to `0` between waves before battle-start Sigils.

- **Q107 — Tempo Bounds & Ties:** **A** — `effectiveSpd` clamped `[30, 300]`, `currentTempo` clamped `>= 0`, exact ties strictly favor Player.

- **Q108 — Enemy Flat `5%` Backlash Formula:** **A** — `Math.max(5, Math.round(enemy.atk * 0.5))` `TRUE` self-damage, cancels attached buff/debuff/shield, pushes enemy `+25%` of one base turn Tempo delay.

- **Q109 — `Last Rites` Inside Multi-Hit Enemy Flurries:** **A** — Sequence i-frames protect hero through remaining sub-hits of that exact attack sequence with animated golden Invulnerability aura + bell-chime SFX + gold VFX (exact choreography in Q128–Q130).

### Section 16: Canvas, Pixel Geometry & Live Pause Nitpicks (Q110–Q117)

- **Q110 — Non-16:9 Desktop Viewport Scaling:** **A** — Integer-scaled dynamic cover-fill extending corridor tiles cleanly with zero black sidebars while keeping combat lane centered and integer-crisp.

- **Q111 — Portrait Phone Framing (`390 × 844`):** **A** — Tight `320 × 210` logical crop centered on both fighters in upper \~42% viewport (reach safeguard in Q133).

- **Q112 — Sub-Pixel Prevention Rule:** **A** — `Math.round()` on every sprite, socket, scroll, shake, and floater inside the logical buffer; zero fractional CSS `scale(...)` on `<canvas>`.

- **Q113 — What Freezes vs. Moves During Hitstop:** **A** — Freeze rig pose timers, projectile travel, and corridor scroll; keep camera shake and contact sparks vibrating at native `60/120 Hz`.

- **Q114 — Particle Lifecycle Across Turns vs. Scenes:** **A** — Particles finish natural decay across turns; fixed pools clear strictly behind opaque scene curtain on full scene swaps.

- **Q115 — Rig Handedness & Mirroring:** **A** — Author all 5 skeletons & 10 weapons facing Right (`+X`); mirror enemies via `scaleX = -1`; render damage numbers, badges, and speech bubbles unflipped.

- **Q116 — Floor Grounding Invariant:** **A** — Constant `FLOOR_Y` across all 8 biomes + width-scaled dark-pixel contact shadow (including directly beneath hovering `FloatingCaster` rigs).

- **Q117 — Pause Trigger Behavior Across FSM States:** **A + User Override** — Pressing `Esc` or Pause during `PLAYER_TURN` **opens the Pause modal immediately while the equation timer continues running live** (allows mid-turn settings fixes with zero pause-cheating). Pause in all other states (`ENEMY_TURN`, `CORRIDOR`, `NAMEPLATE`, `STAIRS`, `INTRO`, `REWARD_MODAL`) freezes `MasterClock` instantly.

### Section 17: UI, Recovery, Shop/Codex & Settings Micro-Details (Q118–Q125)

- **Q118 — Alt-Tab / Phone Lock During `PLAYER_TURN`:** **A2 + User Auto-Pause Handoff** — Keeps `PLAYER_TURN` equation timer honest via wall-clock delta while hidden; the moment `PLAYER_TURN` ends/times out and enters any other state, **auto-pauses cleanly**.

- **Q119 — Single-Flight Double-Click Protection:** **A** — Strict `uiActionLock` on all state-mutating controls cleared only when FSM reaches next stable state.

- **Q120 — Live Shop Preview & Interactive Character Pokes:** **A Design + User Override** — Live `480 × 270` torchlit pedestal with **NO attack test buttons** (full combat moves stay a surprise until unlocked). Clicking/tapping any unlocked character in **Shop** or **Codex** triggers a **spammable signature interactive poke animation** on a **`150ms` cooldown**.

- **Q121 — Briefing 3-Step Wizard Memory:** **A** — Persist `lastLoadout` (`classId`, `realm`, `difficulty`, `activeEdicts[]`) in IndexedDB `profile`.

- **Q122 — Codex `Pursuers` Unlock Rule:** **A + User Override** — Unmet pursuers render as **pure black silhouettes** (no `"???"` overlay) with their **living idle animation running** and click-poke disabled; encountering unlocks portrait/title/lore; defeating adds crimson wax **`VANQUISHED`** stamp + full move list.

- **Q123 — Chronicle Combat Log Inside Pause:** **A** — 150-entry color-coded ring buffer of current battle, auto-scrolled to latest on open, cleared between waves.

- **Q124 — Settings Scope:** **A + User Overrides** — Audio (`Master`, `Music`, `SFX` sliders + mutes); **strict `ON` / `OFF` toggles ONLY** (ZERO `Reduced` options) for `Screen Shake`, `Impact Flash`, `Particles`, etc.; two-step `Reset Profile`; **ZERO JSON save Export/Import anywhere in the game**.

- **Q125 — Crash / Refresh Recovery & Boss Checkpoints:** **A + Turn-Boundary Save & Quit** — Dual-checkpoint wave autosave (locking exact 3 rolled Sigils + Redraws + Champion Relic upon defeat, plus post-Draft corridor entry) AND **Turn-Boundary Save & Quit** during 20–50 turn milestone fights.

### Section 18: Tempo Pacing, Endurance Fights, Invulnerability & Timeline (Q126–Q132)

- **Q126 — Fixing v1's Sequential Tempo Feel:** **A + User Balance Rule** — Raise **Crit Tempo Advance** to **`+30%`**; widen enemy SPD archetypes (`72–88` slow hulks vs. `112–132` skirmishers) with slow enemies explicitly compensated via higher HP, thicker `DEF`/`RES`, and heavier per-hit damage.

- **Q127 — Consecutive-Turn Cap & Endurance Fight Pacing:** **A + User Stat-Curve Mandate** — Soft cap of **2 consecutive turns** from raw speed/advance (explicit bonus-turn revives still work). Scale HP/mitigation so **Regular waves last `>= 5` turns minimum** and **Titan / Champion / Pinnacle duels take `20–50` turns**, supported by Turn-Boundary Save & Quit.

- **Q128 — Silver Shield Block vs. Golden Invulnerability:** **A** — _Shield Block:_ silver rim ripple + metallic clang + silver sparks. _Invulnerability:_ continuous **animated golden silhouette outline** + golden shimmer motes + deep golden bell-chime block SFX + expanding golden hex ring + micro `IMMUNE` tag.

- **Q129 — Mid-Flurry `Last Rites` Revive Continuity:** **A** — Unbroken barrage: on lethal sub-hit, `150ms` golden bell-chime freeze pulses an expanding golden dome as the animated golden outline ignites + HP/40 Shield snaps in, and **remaining enemy swings or black-hole ticks continue uninterrupted**, pinging off the golden shell with gold sparks until the sequence finishes cleanly.

- **Q130 — Repeatable Invulnerability Slot:** **A** — Rare high-prestige slot strictly on 2 Legendary `[LONE]` Sigils (_Sanctum of Gold_ 1-hit Golden Ward every 5th clean solve; _Aegis of the Martyr_ battle start & every 5 turns).

- **Q131 — Enemy Shield Absorb vs. Shield Break Visual:** **A** — 100% Shield absorb shows silver outer ripple only (no bare-HP flash); dropping Shield `> 0 -> 0` triggers glass-iron shatter + `80ms` crunch hitstop + FM metallic shatter SFX before overflow flashes damage-type color (`white` / `cyan` / `white-crimson`).

- **Q132 — Turn Timeline Reorder Animation:** **A + LASS Studio Over-Under FLIP Swap** — Horizontal single-axis **Over-Under Index Card FLIP Swap** adapted from LASS Studio (`front` track lifting `scale: 1.025` at `z: 4/5` over `back` track tucking `scale: 0.975` at `z: 2/3`, untouched chips dimming to `0.28`, zero-snap DOM commit + resting halo fade, explicit `grid-column` placement, monotonic `motionToken` abort safety, `prefers-reduced-motion` bypass, **zero arrows**, re-skinned to CALCULIST's 32-bit dark-gothic pixel-bevel tokens).

### Section 19: Portrait Reach Math, `Z-Order`, Hybrids & Cloth (Q133–Q138)

- **Q133 — Fixing Portrait Mobile Melee Overshoot:** **A** — Parametric hurtbox standoff (`dashX = clamp(targetHurtboxX - attacker.weaponReachPx - target.bodyHalfW, attackerHomeX + 12, targetFootX - 18)`), gracefully scaling wide dashes into tight forward lunges on `320 × 210` Portrait crops.

- **Q134 — Giant Boss ↔ Small Hero Connection (Bidirectional):** **A + User Bidirectional Rule** — Tall Champions/Pinnacles aim beams, black holes, and downward sweeps directly at `hero.hurtboxCenter`; small Hero aims ranged projectiles diagonally up to `boss.hurtboxCenter`, angles long melee (`Greatsword`/`2H Axe`/`Spear`) upward (with `-14px` vertical leap on Greatsword overhead Crit), and adds snappy parabolic hops (`-10px` to `-14px`) on `Sword`/`Barefists` heavy finishers & Hit 3 uppercut to strike boss chest/jaw.

- **Q135 — Pixel Draw Order (`Z-Order`) During Clashes:** **A** — Active attacker renders cleanly on top of defender (`biomeBG -> contactShadows -> fallenBodies -> backHolster -> backCape -> defenderBody -> groundDust -> attackerBody -> mainWeapon -> slashArcs/Projectiles -> impacts/auras -> additiveLightBuf -> foregroundMotes -> floatingNumbers`).

- **Q136 — Holstered Off-Weapon Readability (Hybrids):** **A** — Inactive weapon on `back_holster` renders at `75–80%` brightness with muted rim light and zero idle particles.

- **Q137 — `Void Architect` 3-Triangle Counter on Whiff:** **A** — Orbiting brass triangles persist through safe Whiffs until 3rd clean solve triggers `Axiom Collapse (TRUE)`.

- **Q138 — Cloth Trails Framerate (Capes, Scarves, Ribbons):** **B (User Explicit Override)** — **12 FPS cloth** stepped directly on the 12 FPS character loop for unified retro rhythm and lighter CPU load.

### Section 20: Fusions, Ultimates, Guard Break & Status Micro-Details (Q139–Q145)

- **Q139 — DoT Fusion Burst Choreography:** **A** — `220ms` dual-color spiraling collision burst at `target.hurtbox` + `60ms` hitstop + single-word fusion callout (`HELLFIRE`, `CAUTERIZE`, `BRIMSTONE`, `VENOMBLOOD`, `GANGRENE`, `PLAGUEBURST`).

- **Q140 — Ultimate Charge Stance Live During Solving:** **A** — Full diegetic escalation: cracked floor runes, inward-sucking motes, pulsing crimson-violet Guard pips, quiet low drone intensifying subtly at `80–100%` elapsed (zero warning banner).

- **Q141 — Pinnacle 10-Hit Ultimate Rhythm (`9 × 5%` + `1 × 55%`):** **A** — Accelerating crescendo (`190ms -> 160ms -> 130ms -> 100ms` ticks 1–9 w/ `15ms` micro-hitstop + `2px` tremble) → `280ms` near-silent inhale freeze → Hit 10 (`55%`) explosion (`150ms` hitstop, `7px` integer shake, white-crimson flash frame, shockwave debris).

- **Q142 — Guard Break Shatter & Kneeling Staggered Pose:** **A** — Radial iron/glass shards + `130ms` hitstop + `5px` shake + FM shatter → dedicated kneeling/slouched Staggered pose (weapon tip dragged on `FLOOR_Y`, heavy slow breathing, pale iron broken-seal halo) → `1.2s` upward gold/iron Guard refill.

- **Q143 — CC Visual Overrides Across All 5 Skeletons:** **A** — `Stun`: slumped tilt + irregular twitch + orbiting gold sparks; `Slumber`: drooped head/shoulders + gentle bob + rising pale-violet runes; `Torpor`: complete breath-freeze mid-pose + desaturated pale-lavender rim + rotating frost-violet shards.

- **Q144 — Lingering Floor Decals:** **B** — **No persistent floor decals**—pure transient sparks/dust only so stone floors stay crisp and clean across 20–50 turn boss duels.

- **Q145 — Multi-Hit Crit Cadence (`tap-tap-WHAM!`):** **A** — Hold final hit's windup `140–220ms` longer with a bright glint flash on the weapon tip/throwing shoulder.

### Section 21: Interactive Pokes, Multi-Buff Auras & Lighting Limits (Q146–Q150)

- **Q146 — `150ms` Spammable Interactive Poke Interruption:** **A** — `35ms` snap-cancel joint blend from current pose straight into Poke Windup Frame 1 with particle/dust carryover.

- **Q147 — Shared 10-Weapon Poke Loops (Shop & Codex):** **B** — 10 signature weapon-driven poke loops; **Shop Hybrids alternate poking between Weapon A and Weapon B on each tap**.

- **Q148 — All-6-Buffs Crit Proc Aura Layering:** **A** — Unified dual-ring ascension: 1 golden-white vertical light pillar + color-coded orbiting pixel shard ring (silver-blue defensive / gold-crimson offensive) + HUD icons updating cleanly.

- **Q149 — Pixel Outline & Back-Rim Separation:** **A** — `1px` dark-ink outer contour (`#08070d`) + subtle `1px` biome rim light on characters; **`2px` thick black-reddish outline** reserved strictly for Crit Bow arrow, Crit Throwing Dagger finisher, and Champion/Pinnacle Ultimate projectiles.

- **Q150 — Additive `lightBuf` Glow Clamp:** **A** — Soft clamp (`globalAlpha <= 0.72`) + stepped 2–3 band quantized pixel glow rings preventing neon white-out.

## PART III: COMPLETE FINAL OVERVIEW (ZERO DETAILS LEFT BEHIND)

### 1. Product Identity & Architectural Pillars

CALCULIST is a ground-up **TypeScript + Vite SPA** (Tauri v2 Desktop + Capacitor Mobile, IndexedDB persistence) rebuilding v1 into a **32-bit dark-fantasy medieval pixel RPG** (_Dead Cells_ / _Blasphemous_ contrast) where **solving math IS forbidden blasphemy**.

- **Strict Layer Separation:** `src/core/` is 100% pure TypeScript (`Mulberry32` `SeededRng`, explicit Battle FSM, atomic `TurnResolution`, symmetric `Combatant`/`CombatCommand` seam ready for Stage 4 WebSocket LAN PvP). `src/presentation/` owns `MasterClock` (single `requestAnimationFrame` delta-time clock supporting native 60 Hz & 120 Hz), `BattleRenderer`, `ActionChoreographer`, `AudioDirector`, `SceneRouter` (with `2.5s` black-curtain watchdog), and zero-framework Modular Token CSS.

- **Tooling & Skills Locked in `calculist` (`main`):** `pixelfx` (dual-buffer renderer + 3D-to-pixel skeleton + `.act` timings + local `SKILL.md`), `plinkfx` (303 CC0 LUFS-normalized Web Audio SFX + ambient loops + local `SKILL.md`), `impeccable` (+ project design hook), `no-ai-slop` (60-enemy writing gate), `hallmark`, custom `.agent/skills/calculist-craft/SKILL.md`, Vitest, and local Playwright Chromium (`npm run qa:visual`, bypassing flaky MCP configs).

### 2. Core Math & Combat Loop Summary

- **Math Engine:** Overworld (`15s` base / `20s` Heresy; strictly positive operands and `>= 0` intermediates/answers; exact terminating decimals under _Fractured Scales_; missing-number algebra under _Ciphered Ledger_) and Nethercore (`25s` / `30s`; strictly unsigned 4-BIT / 8-BIT with `BIT_NOT` masking, full `0x10–0xFF` hex, leading-zero & `0x`/`0b` normalization, `Runic Veil` hiding both nibble spacing and bit-width/base badges). Includes `+100ms` zero-second grace, 40-entry commutative deduplication, strict Heresy anti-trivial guard, and forgiving panic-mash digit extraction (`2/9` → `29`).

- **Solve Outcomes & Windows:** **Crit** (`0–30%` elapsed, `1.5×`, `+30%` Tempo advance, rolls Crit Buffs pre-hit at `50% - 5% × (owned - 1)`), **Normal** (`30–90%`, linear `1.0–1.25×`), **Sparks Warning** (`80–89%` visual sparks + crackle SFX only, zero clock ticks), **Danger Zone** (`90–100%`: **Graze** if right preserving Combo & `-1` Agi; **Backlash** self-damage if wrong/timeout). Safe **Whiff** in `0–89%` halves Combo & Agility.

- **Endurance RPG Combat:**

- Regular waves tuned for **`>= 5` turns**; **Titan (R5/15/25)**, **Champion (R10/20)**, and **Pinnacle (R30)** duels tuned for **`20–50` turn** marathons with Turn-Boundary Save & Quit.

- **Guard / Staggered** bars exclusive to Titans, Champions, and Pinnacles (3–10 stacks, kneeling Staggered pose, cancels charged Ultimates, drops `DEF`/`RES` to `0`, skips next turn, `1.2s` visual refill).

- Wide enemy SPD archetypes (`72–88` slow compensated tanks/heavy hitters vs. `112–132` skirmishers), 2-consecutive-turn soft cap, 3–4 move anti-repeat pools, flat `5%` enemy Backlash (Ultimates immune), and deterministic 1-turn diegetic Ultimate Charge stances every 4th enemy turn (**75% Heresy chance** w/ `+5s` buffer).

- 10-pip Agility rendered as 5 overlapping slots (`55%` cap / `65%` w/ _Quicksilver Spur_; dodges whole multi-hit sequences with 3-ghost silver cap; `TRUE` dodgeable; Ultimates undodgeable). Shield capped at `2.0× Max HP` (silver block ripple vs. unmistakable animated golden Invulnerability outline on `Last Rites` seamless mid-flurry i-frames & 2 rare Legendary Sigils).

- Universal Sigil pool (`12 Covenants` + `~40 [LONE]` Sigils; 3 cards pick 1; 2 `Redraws`; R5/15/25 = 3 Epics; R10/20/30 = 3 Legendaries; 4-Covenant Standard / 6-Covenant Endless slot-filtering + empty-pool instant corridor skip); `Reroll`/`Skip` verbs refilling every 3 battles; 15 Edicts; 6 Major Relics (R30 drops at Endless start only); \~`750 RG` clean Medium clear; Endless R31 sawtooth starting at \~`70%` of R30 non-Pinnacle baseline.

### 3. Visual, Animation, Audio & UX Summary

- **32-Bit Pixel Pipeline:** `480 × 270` dual buffer (`colorBuf` + clamped `<= 0.72` quantized `lightBuf`), integer-scaled dynamic cover-fill on non-16:9 desktops and tight `320 × 210` Portrait mobile crop. 5 base skeletons + 12 FPS living 8-frame idle loops + 12 FPS cloth + `60–80ms` pose blends + bidirectional giant-boss/small-hero hurtbox targeting + parametric mobile standoff + `.act` single-source-of-truth scripts + 1:1 `#devlab` parity.

- **Pacing & Polish:** `250ms` verdict hold → `200ms` fade → `320ms` synchronized `11%` black bars & HUD opacity fade (`1 -> 0`) → pale-ivory catch-up HP drain on return; LASS Studio **Over-Under Index Card FLIP Swap** (zero arrows, 32-bit dark-gothic tokens) on Top-Center Horizontal Turn Timeline; `2.5s` corridor walk with load-gated **`SPACE TO SKIP`** (`3.5×` fast-forward); simultaneous Defeat line + physical collapse; unskippable first-time per-realm intros; pure black living-idle silhouettes in Codex `Pursuers`; live Shop pedestal with zero test buttons + `150ms` spammable interactive character pokes (Hybrids alternating A/B); live-timer Pause modal during `PLAYER_TURN` + auto-pause after turn ends if backgrounded; strict `ON`/`OFF` Settings toggles (no `Reduced` modes, zero JSON export/import); `Master`/`Music`/`SFX` mixer with `-4 dB` impact ducking; feather-quill desktop pixel cursor; soft UI copy hygiene avoiding `()`, `/`, and `&`.

### 4. Immediate Next Execution Sequence (Once Antigravity Quota Resets)

1. Run the **Non-Redundant v1 Delta Audit Prompt** in old `mathinik` v1 to verify no hidden gameplay logic or LAN PvP contracts were missed in unbundled files (`app.py`, `combat_ui_bridge.js`, `pages/`, `pvp/`, `settings_manager.js`, etc.).

2. Fuse any newly surfaced v1 findings into our frozen **`CALCULIST_SPEC.md`**.

3. Run `/impeccable init` in `calculist` to lock `PRODUCT.md` and `DESIGN.md`.

4. Build strictly inside-out across 4 verified stages:

- **Stage 1:** Pure TypeScript Math & Combat Kernel + Vitest fuzz/invariant suite.

- **Stage 2:** Full-screen 32-bit `pixelfx` Dev Lab (`#devlab` using 100% live combat render/choreography modules).

- **Stage 3:** 4-Screen SPA, Shop, Lazy Codex, 60 Unique Pursuers (6 stage files w/ `no-ai-slop`), `plinkfx` + Medieval BGM Audio, and Endless Chase.

- **Stage 4:** Transport-agnostic WebSocket LAN PvP.
