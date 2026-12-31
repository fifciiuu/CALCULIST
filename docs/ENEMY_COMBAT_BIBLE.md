# CALCULIST — Enemy Combat, 12 Milestone Bosses & Bidirectional Hero-Reaction Bible

> **Player-Facing Title:** **`CALCULIST`** _(Studio: **Mathinik** | Internal Codename: `calculist`)_
>
> **Status:** Production-Locked Reference (Q1-Q42 + `T1` Titan Guard Lock Complete — Synced 1:1 with `WEAPON_CHOREOGRAPHY_BIBLE.md` v2.0, `WORLD_AND_BIOMES_BIBLE.md` v2.0, `DAMAGE_AND_DEATH_BIBLE.md`, `PROPOSAL_PHYSICS_ENGINE.md`, and `PROPOSAL_UI_AND_HUD.md`)
>
> **Scope:** Authoritative choreography, symmetrical `heroDefenderCues`, 12-primitive regular enemy attack pool (`move_primitives.ts`), enemy `5%` Backlash, Milestone Guard Break & escalating `0 -> 1` Ultimate Charge, all **12 bespoke Milestone Boss kits & Ultimates**, non-blocking `3.6s` Boss Intros, smooth mid-flurry `Last Rites` continuity, permanent `<= 30%` Boss Desperation (`1.0s` shockwave), universal under-foot micro-HP bars, 4-tier Endless Cycle visual evolution, and scrollable `#devlab` Enemy QA Bench across Passes `2C`, `3B`, `3D-R1..R12`, and `3D-B1..B12`.

---

## 1. Symmetrical Hero Reactions (`heroDefenderCues`), Left-Runway Physics & Block Symmetry (Q1-Q10)

When pursuers strike back, **your Hero is never a stiff mannequin**. The exact same bidirectional clash engine (`contact_solver.ts`) and kinematics (`kinematics_solver.ts`) mirror onto the Hero:

### A. 10-Cue Hero Victim Grammar (8 Shared + 2 Enemy-Only Additions — Q1A)

Reuses all **8 shared cues** from `WEAPON_CHOREOGRAPHY_BIBLE.md` (`failed_sidestep`, `desperate_guard_break`, `x_guard_clash`, `resist_dig_in`, `shield_eyes_brace`, `scramble_rise`, `air_flail_catch`, `panic_backpedal`) under the exact same **Deliberateness & Visual Separation Law** (`100-150ms` readable telegraphs, `0` silver ghosts on failed dodges, `0` silver domes on failed blocks), plus **2 brutal Hero-victim additions**:

- **`ground_drag_yank`:** Hero gets snagged by a chain, flail, or tether -> `45-60ms` heel-digging `resist_dig_in` static-friction snag -> violently dragged `+X` forward across `FLOOR_Y` into point-blank boss range.
- **`grab_and_throw`:** Hero gets clamped/hoisted off `FLOOR_Y` (`air_flail_catch`) and hurled violently backward (`-X`) into a tumbling Coulomb friction skid along the stone.

### B. 3-Category Weapon-Aware Hero Failed Blocks (Q2A)

To keep all 10 equipped Hero weapons reading authentically during `desperate_guard_break` and `x_guard_clash` without authoring 10 separate block clips per boss, a 3-category procedural guard adapter maps the Hero's active weapon:

1. **Hilted / Hafted Melee (`Sword`, `Axe`, `Greatsword`, `Spear`):** Snaps the steel blade or haft diagonally across the chest throwing raw metallic sparks before getting battered wide open.
2. **Brawlers & Martial Ranged (`Gauntlets`, `Bow`, `Throwing Daggers`):** Snaps crossed plated forearms, wooden bow stave, or twin daggers up in a tight X-guard before snapping apart.
3. **Arcane Casters (`Wand`, `Tome`, `Astral Orb`):** Throws up a crackling, **visibly fracturing hero-palette ward-pane** (strictly distinct from real Silver Block's smooth silver dome) that shatters into shards on guard break.

### C. Left-Runway Knockback, Throws & Agile Return (Q3A)

- **Runway Clamp (`safeLeftX`):** Identical closed-form Coulomb friction math clamped strictly to `safeLeftX = visibleMinX + 18 + hero.bodyHalfW` (zero invisible wall rebounds on Desktop `$480 \times 270$` or Portrait `$320 \times 210$`).
- **Surface & Recovery:** Final `25%` of slide ramps friction to `$1.6\times$` Boot Dig-In (shedding biome-matched heel sparks or plowed soil/ash), with `1` low parabolic skip-bounce ($e = 0.28$) on heavy boss slams/Ultimates -> `~200ms` catch-footing -> brisk determined sprint back to `heroHomeX` (`FloatingCaster` heroes execute their `~240ms` palm-down **Arcane Re-Ignition Lift** whenever knocked flat).

### D. 4-Tier Interaction Density & Rival-Protagonist Boss Pacing (Q4A, Q6 Override)

- **Regulars (`48` foes — `~1.2-1.5s` snappy pace):** Rely primarily on Hero Dynamic Footwork (`Micro-Brace Slide` / lifted `Catch-Step`), introducing `desperate_guard_break` or `failed_sidestep` strictly on Stage 2-3 Heavy/Flurry moves.
- **Titans (`R5 / R15 / R25` — `~2.3-3.1s` Crit-weight moves):** `1` signature bidirectional Hero clash per Titan.
- **Champions (`R10 / R20` — `~2.6-3.3s` Crit-weight moves / `~4.4-4.6s` Heresy-weight Ultimates):** `1` heavy signature Hero clash move **plus** a full-arena Charged Ultimate driving dramatic Hero brace/throw/drag/skid physics.
- **Pinnacles (`R30` — `~2.8-3.4s` Crit-weight moves / `~5.2s` 10-Hit Phased Ultimates):** Multi-hit Hero clashes across standard flurries **plus** 10-hit reality-warping Ultimates tearing across the chamber.

### E. Hero Dodge, Silver Block & Golden Ward Symmetry (Q10A)

- **Hero Agility Dodge:** Executes full **4-Stage Athletic Dodge Footwork** (`slip-step -> split-stance duck -> deep counter-lunge sway -> tucked hop-back weave`, clamped to `safeLeftX`) with up to `3` cool-silver pixel ghosts — letting your Hero effortlessly weave multi-hit boss flurries (`-1` Agility pip total).
- **Hero Silver Block / Golden Ward:** Triggers true dome-normal ranged ricochets (bolts, bone-spindles, void ink) and `$10^\circ\text{-}18^\circ$` procedural melee blade bounce-back on enemy strikes, negating knockback skids.

---

## 2. Regular Pursuer Move Pool (`move_primitives.ts`), Enemy Backlash & Milestone Mechanics

### A. 12 Shared Regular Move Primitives (Powering All 48 Regulars — Q5A)

Every regular pursuer mixes 3-4 anti-repeat moves from `move_primitives.ts`, customized cleanly by their weapon prop, palette, and status payload:

| Category          | Primitive ID         | Motion & Visual Signature                                                                                             |
| :---------------- | :------------------- | :-------------------------------------------------------------------------------------------------------------------- |
| **Martial (`6`)** | `quick_slash`        | Crisp grounded lunge + 2.5D diagonal blade/club cut + back-hop.                                                       |
|                   | `heavy_cleave`       | Weighty overhead/diagonal brute chop forcing Hero Catch-Step or `desperate_guard_break` (Stage 2-3).                  |
|                   | `piercing_lunge`     | Single-axis spear/pike/rapier forward thrust + sonic shock-cone.                                                      |
|                   | `twin_flurry`        | Rapid 2-hit alternating slash/jab (`<= 3px` setup brace -> `-10px` finisher skid).                                    |
|                   | `shield_bash_ram`    | Heavy forward ram leading with iron shield/pauldron shoving Hero `-18px` (`WEAK` / `SUNDER`).                         |
|                   | `hook_or_flail_whip` | Mid-range curved hook or rigid-pendulum flail lash snagging Hero (`SLOW` / `BLEED`).                                  |
| **Arcane (`4`)**  | `bolt_shot`          | Cast stance -> crisp crossbow, sapphire script, or dark hex bolt (`~260ms` flight).                                   |
|                   | `twin_volley`        | Two staggered bolts/knives (`~160ms` apart) testing Hero dodge rhythm.                                                |
|                   | `ground_eruption`    | Telegraphed under-boot ember/blight/void pillar catching a deliberate Hero `failed_sidestep` (Stage 2-3).             |
|                   | `siphon_beam`        | Tethered drain beam visibly streaming glowing life motes back to the enemy (`Grievous` inverts to crimson self-hit!). |
| **Utility (`2`)** | `iron_ward_raise`    | Physical shield/stance lock pulsing steel-amber Shield or Fortify rings.                                              |
|                   | `dark_benediction`   | Staff/grimoire chant (verified spell-matched Latin on casters) radiating buff/debuff seal rings.                      |

### B. Mandatory 3-Axis Regular Differentiation Per Stage (Pass `3D-R1..R12` — Q40A)

Within every 8-regular stage (`R1-R4`, `R6-R9`), **no two regulars may share the same combination of**:

1. **Skeleton Archetype** (`Humanoid`, `HeavyBrute`, `FloatingCaster`, `ClockworkConstruct`).
2. **Headgear / Silhouette Prop** (iron cage-helm, sallet, peaked penitent hood, brass mask, horned visor, floating censer/tome/halberd).
3. **Primary Move Primitive + Status Signature**.

### C. Enemy Flat `5%` Backlash (Non-Ultimate Self-Misfire — Q7A)

When a non-Ultimate enemy move triggers flat `5%` Backlash (`TRUE` self-damage, cancels debuff/shield, `+25%` base Tempo delay, `~1.25s`):

- **Martial (`Humanoid` / `HeavyBrute`):** Over-torques/jams mid-windup in place (zero cross-lane dash) -> weapon snags armor throwing sharp sparks -> `-6px` recoil jolt, crimson self-hit flash, dry metallic _clunk_, and red `"BACKLASH!"` floater.
- **Arcane / Clockwork (`FloatingCaster` / `ClockworkConstruct`):** Spell or chest furnace overloads right in their palms/ribs -> black-crimson smoke blast throwing them `-8px` back (hover spring dipping violently) + `"BACKLASH!"` floater.

### D. Milestone Guard Break (`T1` Locked) & Escalating `0 -> 1` Ultimate Charge (Q8A, Q9A Upgrade)

- **Canonical Stagger Roster (`T1` Locked):** Guard bars are **exclusive to Milestones** (`0` on Regulars) and **ALL 12 Milestones are staggerable** — **Titans (`3 / 4 / 4` Guard)** teach Guard-Breaking safely starting at R5, **Champions (`6 / 8` Guard)**, and **Pinnacles (`10` Guard)** — keeping exact mirrored symmetry with the top-right 5-slot overlapping Guard pip gauge.
- **Guard Break -> Kneel -> `1.2s` Refill:** Breaking the last Guard pip fires a `140ms` hitstop + outward burst of shattering golden-iron shield plates + FM shatter chime -> cancels any charging Ultimate -> boss drops onto **one hunched knee** (or `6px` low drooping hover on `FloatingCaster`, venting steam on `ClockworkConstruct`, heavy one-knee drop on `ColossalPinnacle`) looping a heavy panting stagger with dedicated `staggered_flinch` until their skipped turn completes -> snaps upright slamming weapon/chest as golden-iron guard rings sweep upward over `1.2s` synced 1:1 with the 5-slot Guard pips refilling.
- **Continuous `0 -> 1` Ultimate Charge Escalation (Not a Static Loop — Q9A Upgrade):** On Champion/Pinnacle Ultimate Charge turns (every 4th enemy turn; every 3rd once Desperation latches), the boss does NOT loop a flat idle — they execute a continuous **0 -> 1 escalation ramp** synchronized across your entire solve turn (intensifying glow, tightening inward `vacuumActive` dust pull, rising posture tension, swelling low audio drone as your clock burns).
  - **Smooth Non-Breaking Interrupt Recovery:** If your Hero lands a solve (even a Heresy) while Guard pips still remain `> 0`, the boss takes a **braced flinch-absorb** and smoothly interpolates (`~120ms`) straight back into their escalated charge posture with zero pose snapping or visual reset.

---

## 3. All 6 Overworld Milestone Bosses (Passes `3D-B1` to `3D-B6` — Q11A-Q22A)

_(Overworld aesthetic: warm iron, torch amber, crimson & sanctified gold. Standard moves pace at `~2.3-3.4s` Crit-weight; Ultimates pace at `~4.4-5.2s` Heresy-weight.)_

### 1. R5 Titan — **Warden Malakor** (_The Iron Turnkey_)

- **Profile:** `HeavyBrute` | `3` Guard | Spiked **Chain-Flail** (rigid-pendulum physics) + rusted cage-helm & key-ring belt | Pure English | Bay: _Iron Portcullis Gatehouse_.
- **Moveset & Hero Clashes (`~2.5-3.0s`):**
  1. **`Shackle Yank` (`PHYSICAL` + `SLOW`):** Whips spiked chain-flail horizontally across lane -> **`ground_drag_yank`** (`50ms` heel-dig snag -> drags Hero violently `+X` point-blank) -> heavy steel key-belt knee/pommel bash shoving Hero `-18px` back.
  2. **`Turnkey's Sentence` (`PHYSICAL` Heavy):** Slow overhead pendulum windup building real chain momentum -> drops straight onto Hero's **`desperate_guard_break`** (battering weapon/arms wide open in amber sparks) -> `-28px` Coulomb skid.
  3. **`Iron Guard Shield` (Utility):** Wraps spiked chain tight around lead forearm and stomps iron boot (`FLOOR_Y` amber dust ring + rattling key-ring jangle + Shield). _Backlash:_ Spiked flail snags his own shoulder stock, clanking back into his cage-helm.

### 2. R10 Champion — **Executioner Vane** (_Headsman of Silence_)

- **Profile:** `HeavyBrute` | `6` Guard | Oversized flat-tipped **Headsman's Greatsword** + blood-red hood & iron stocks | Pure English | Drops _Iron Pendulum_ | Bay: _Subterranean Execution Gallery_.
- **Moveset & Hero Clashes (`~2.6-3.2s`):**
  1. **`Headsman's Toll` (`PHYSICAL` Heavy):** Rear-boot sword drag -> heavy horizontal cut rocking Hero -> drops vertically into a brutal **`x_guard_clash`** (`~340ms` tremor forcing Hero onto one knee throwing raw sparks off blade/ward) before smashing straight through into a `-24px` skid.
  2. **`Severing Wave` (`PHYSICAL` Ranged Shockwave):** Plants both boots and rips an upward-to-downward ground drag launching a razor-thin dark-crimson steel air-blade across `FLOOR_Y` catching a deliberate Hero **`failed_sidestep`** mid-lean.
  3. **`Oath of the Block` (Guard + Buff):** Jams flat-tipped blade vertically into stone (brief burial dust), dark executioner wind swirling his red hood as Shield & Fortify lock in.
- **Ultimate (`TRUE`, `~4.4s`) — _The Silent Guillotine_:**
  - _Charge (`0 -> 1`):_ Plants blade upright before chest; dark crimson wind spirals tighter upward from `FLOOR_Y`, lifting hood & pulling dungeon grit inward.
  - _Unleash:_ Rips blade free in blinding scarlet glint -> colossal screen-tall overhead hoist (Hero locks into **`shield_eyes_brace` + `desperate_guard_break`**) -> **`60ms` dead-silent drop** into a vertical scarlet guillotine flash cleaving straight through Hero into `FLOOR_Y` (`260ms` hitstop, vertical camera thud, two-layer stone plume, Hero skip-bouncing `-52px` to `safeLeftX`).

### 3. R15 Titan — **Captain Seraphine** (_Blade of the Red Ledger_)

- **Profile:** `Humanoid` | `4` Guard | **Rapier + Steel Buckler** + feathered morion helm & crimson cape | Pure English | Bay: _Crimson War-Room Arch_.
- **Moveset & Hero Clashes (`~2.3-2.8s`):**
  1. **`Red Ledger Flurry` (`PHYSICAL` 2-Hit/3-Beat):** Blinding fencing lunge tags Hero high-chest (`<= 3px` brace) -> Hero executes a deliberate **`failed_sidestep`** leaning back -> Seraphine snaps seamlessly into a deeper thrust catching them mid-lean with silver-crimson shoulder sparks (`-20px` skid).
  2. **`Ledger's Rebuke` (`PHYSICAL` + `WEAK`):** Charges leading with steel buckler, smashing straight into Hero's **`desperate_guard_break`** (loud steel _clang_ snapping arms wide) -> pinpoint wrist rapier cut applying `WEAK`.
  3. **`Buckler Ward` (Utility):** Sharp classical en-garde hilt salute to morion helm brow -> slams buckler forward into angled ward (whipping crimson cape + silver Shield chime). _Backlash:_ Overextended fencing heel catches stone, jarring wrist back.

### 4. R20 Champion — **Lord Commander Aldric** (_The Gilded Bulwark_)

- **Profile:** `HeavyBrute` | `8` Guard | Radiant **War-Lance** + gilded cathedral plate & tall plumed helm | English + brief Latin on Magic/Ultimate | Drops _Quicksilver Spur_ | Bay: _Grand Knight's Nave_.
- **Moveset & Hero Clashes (`~2.7-3.3s`):**
  1. **`Bulwark Charge` (`PHYSICAL` Heavy):** Lowers massive gilded war-lance and bull-rushes across the lane (trailing heavy plate boot-sparks) -> Hero snaps up **`desperate_guard_break`** -> lance tip slams dead-center into guard, **physically driving/shoving Hero `-36px` backward across `FLOOR_Y`** before flicking them off the point.
  2. **`Sanctified Decree` (`MAGIC` Light):** Brief Latin benediction aiming lance skyward -> twin golden cathedral light columns drop bracketing Hero, catching a **`failed_sidestep`** in blinding ivory-gold flash.
  3. **`Gilded Bastion` (Shield + Buff):** Plants war-lance butt-down, golden halo-plates locking around pauldrons as helm plume whips straight up.
- **Ultimate (`TRUE`, `~4.5s`) — _Judgment of the Spire_:**
  - _Charge (`0 -> 1`):_ Drops onto one heavy gilded knee behind upright radiant lance; golden threads pull progressively downward from ceiling vaults into lance tip.
  - _Unleash:_ Booming Latin verdict -> drives lance skyward firing flare beam through ceiling -> `~320ms` golden target ring locks around Hero's boots (**`panic_backpedal` -> `shield_eyes_brace`** looking straight up) -> **colossal sanctified golden spear-pillar crashes vertically down from off-screen top** (`260ms` hitstop, `biome.triggerImpulse` flashing Keep lightning/Sanctum glass, Hero tumbling `-54px` to `safeLeftX`).

### 5. R25 Titan — **Confessor Morvath** (_Keeper of the Pyre_)

- **Profile:** `Humanoid` | `4` Guard | **Blazing Iron Censer** (rigid-pendulum) + **Crooked Staff** + tall peaked black penitent hood | English idle, Latin spell chants | Bay: _The Pyre Alcove_.
- **Moveset & Hero Clashes (`~2.5-3.1s`):**
  1. **`Pyre Siphon` (`MAGIC` + `BLAZE` + Lifesteal):** Latin chant whipping blazing censer in wide searing arc -> roaring vertical ember-orange pillar erupts beneath Hero's boots (catching **`failed_sidestep`** / **`shield_eyes_brace`**) -> glowing crimson-orange life embers visibly **stream back across the lane** into Morvath's hollow censer.
  2. **`Condemnation Brand` (`MAGIC` + `SLOW`):** Slams crooked staff onto `FLOOR_Y` -> fiery iron penance chains erupt upward around Hero's ankles (**`resist_dig_in`** futile tug!) searing a cathedral brand beneath them.
  3. **`Sanctum Ward` (Utility):** Slow solemn overhead censer arc wreathing himself in amber-gold incense embers (every step & cast drips live cooling sparks onto `FLOOR_Y`).

### 6. R30 Pinnacle — **Grand Inquisitor Aurelius** (_The Voice of Dogma_)

- **Profile:** `ColossalPinnacle` | `10` Guard | Tri-pronged gilded **Scepter-Halberd** + floating iron halo spikes + bone-and-gold cathedral plate | English idle, booming Latin chants | Drops _Crown of Stolen Hours_ (Endless entry) | Bay: _The Grand Rose Throne Nave_.
- **Moveset & Hero Clashes (`~2.8-3.4s`):**
  1. **`Tri-Prong Dogma` (`PHYSICAL` 3-Hit `LIGHT -> LIGHT -> HEAVY`):** Heavy forward glide -> Hit 1 sweeping backhand halberd shaft strike -> Hit 2 stabbing 3-prong thrust shattering Hero's **`desperate_guard_break`** -> `~360ms` colossal overhead golden glint -> Hit 3 thunderous **3-prong downward slam** driving Hero `-42px` in a skip-bounce marble skid.
  2. **`Beam of Orthodoxy` (`MAGIC` Judgment Beam):** Levels all 3 gilded halberd prongs horizontally -> blinding white-gold cathedral beam lances straight across the nave (Hero braces in **`shield_eyes_brace`** + heel-sparking **`resist_dig_in`**).
  3. **`Inquisition Bastion` (`BUFF_DEF` + Ward + `SLOW`):** Floats slightly higher flaring iron halo spikes bright gold as a heavy golden-iron dogma seal slams down around Hero's boots (`SLOW`).
- **10-Hit Phased Ultimate (`TRUE`, `~5.2s`) — _Edict of Erasure_:**
  - _Charge (`0 -> 1`):_ Levitates off marble as **9 ornate golden-crimson verdict seals** ignite sequentially in a towering semicircle halo behind his crown, drawing golden dust & Rose Window light inward (`vacuumActive`).
  - _Unleash (`9 x 5% + 1 x 55%`):_
    1. **Hits 1-9 (`~1.9s` Rapid Barrage):** Booming Latin incantation -> 9 golden-crimson judgment lances fire sequentially from high angles; Hero weaves & braces (**`failed_sidestep` -> `desperate_guard_break` -> `shield_eyes_brace`**) dropping to a kneeling stagger while every `5%` lance visibly chunks their under-foot micro-HP bar.
    2. **Singularity Buildup (`~850ms` incl. `40ms` Dead-Air Inhale):** Aurelius raises 3-prong Scepter-Halberd straight skyward; all 9 shattered lances converge overhead into a blinding **Cathedral Halo Singularity** (`envLightSnuff` snuffing Sanctum braziers + `40ms` dead-air silence).
    3. **Hit 10 (`55%` — Cathedral Collapse):** Slams Scepter-Halberd down -> blinding gold-and-crimson cathedral detonation (`260ms` hitstop, `biome.triggerImpulse` blazing the giant Rose Window), blasting Hero `-58px` to `safeLeftX` in a massive skip-bounce skid.

---

## 4. All 6 Nethercore Milestone Bosses (Passes `3D-B7` to `3D-B12` — Q23A-Q34A)

_(Nethercore aesthetic: stage-matched Midnight Blue -> Blood Obsidian Red -> Abyssal Purple + crisp arcane glows. Same Crit-weight standard moves & Heresy-weight Ultimates.)_

### 7. R5 Titan — **Archivist Vesper** (_Scrivener of Brass_)

- **Profile:** `FloatingCaster` | `3` Guard | Blindfolded dark-blue scrivener + rotating **Brass-and-Sapphire Astrolabe Rings** | English idle, Latin chants | Bay: _The Astrolabe Alcove_.
- **Moveset & Hero Clashes (`~2.4-2.9s`):**
  1. **`Astral Transcription` (`MAGIC`):** Brass rings snap into concentric alignment -> fires 2 curved cyan-blue runic script arcs bracketing the lane (Hero executes a deliberate **`failed_sidestep`** slipping Arc 1 straight into converging Arc 2, `-20px` skid).
  2. **`Brass Stasis` (`MAGIC` + `SLOW`):** Latin chant -> spinning sapphire astrolabe ring projects around Hero's waist/ankles (`resist_dig_in` boot scrape!) clamping down with crisp brass gear-ticks (`SLOW`).
  3. **`Rune Ward` (Utility):** Calmly raises both sleeved arms expanding brass rings into a rotating geometric armillary shell wrapped in sapphire script. _Backlash:_ Rings violently jam out of sync sparking blue-crimson and dipping hover altitude.

### 8. R10 Champion — **Magister Voltaris** (_Lord of the Spire Conduit_)

- **Profile:** `Humanoid` | `6` Guard | Navy-and-copper lightning-rod pauldrons + crackling **Storm-Spire Staff** | English idle, Latin chants | Drops _Voltaic Censer_ | Bay: _The Lightning Spire Gallery_.
- **Moveset & Hero Clashes (`~2.6-3.2s`):**
  1. **`Arc Barrage` (`MAGIC` 2-Hit):** Copper pauldrons crackle -> blazing horizontal ice-blue lightning whip forces Hero into **`desperate_guard_break`** -> instant sky-forked bolt snaps down onto their guard blowing it wide open (`-24px` skid).
  2. **`Conduit Strike` (`PHYSICAL` / `MAGIC` Staff Slam):** Cracks storm-spire staff butt-first onto `FLOOR_Y` sending a jagged creeping ground-arc racing across stone catching a deliberate Hero **`failed_sidestep`** mid-lean.
  3. **`Spire Capacitor` (Shield + Buff):** Levitates `4px` off stone as live lightning forks bridge between his copper pauldrons and _The Lightning Spire Gallery_'s twin background pylons (`biome.triggerImpulse`).
- **Ultimate (`TRUE`, `~4.4s`) — _Aetheric Fulmination_:**
  - _Charge (`0 -> 1`):_ Levitates steadily higher off `FLOOR_Y` while jagged ice-blue forks bridge continuously from the open starry storm-arch ceiling straight down into his raised staff and pauldrons.
  - _Unleash:_ Booming Latin incantation -> 2 fast blinding warning arcs strike left and right forcing **`panic_backpedal` -> `shield_eyes_brace`** -> slams staff down -> **colossal jagged white-blue fulmination column splits sky-to-floor straight through Hero** (`260ms` hitstop, storm-arch sky flash, Hero skip-bouncing `-52px` to `safeLeftX`).

### 9. R15 Titan — **Mistress Carmilla** (_Weaver of Crimson Hexes_)

- **Profile:** `FloatingCaster` | `4` Guard | Scarlet-veiled occultist + hovering crimson **Bone-Spindles** | English idle, Latin chants | Bay: _The Loom Vault_.
- **Moveset & Hero Clashes (`~2.5-3.0s`):**
  1. **`Crimson Loom Snare` (`MAGIC` + `WEAK`):** Conducts floating bone-spindles like a puppeteer -> glowing scarlet blood-threads shoot across the lane tangling Hero's forearms (`resist_dig_in` strain!), briefly **hoisting/jerking them off-balance (`air_flail_catch`)** before snapping them sideways into a `-20px` stagger (`WEAK`).
  2. **`Venomous Spindle` (`MAGIC` + `POISON`):** Three hovering bone-spindles lock in tight formation and lance forward sequentially -> Hero slips Spindle 1 (**`failed_sidestep`**) and catches Spindles 2 & 3 across their guard in dark-crimson venom sparks.
  3. **`Blood Ward` (Utility):** Spindles orbit rapidly stitching a taut glowing crimson cat's-cradle web cocoon around her veil. _Backlash:_ Taut blood-thread snaps loudly across her own veil dropping hover height.

### 10. R20 Champion — **Arch-Construct Malphas** (_The Crimson Automaton_)

- **Profile:** `ClockworkConstruct` | `8` Guard | Floating obsidian-and-crimson golem + exposed glowing furnace core + **Detached Floating Gauntlets** | Deep distorted English + Latin runes | Drops _Automaton's Heart_ | Bay: _The Furnace Crucible_.
- **Moveset & Hero Clashes (`~2.8-3.3s`):**
  1. **`Automaton's Vice` (`PHYSICAL` Heavy — Signature `grab_and_throw`):** Right detached obsidian gauntlet rockets independently across the lane -> shatters Hero's **`desperate_guard_break`**, clamps cleanly onto them, lifts them off `FLOOR_Y` (`air_flail_catch`), and **hurls them violently `-46px` backward** (`grab_and_throw` skip-bounce skid) while the left gauntlet slams `FLOOR_Y` in foundry resonance.
  2. **`Furnace Cannon` (`MAGIC`):** Chest furnace grates ratchet open with a steam hiss -> fires a blazing white-crimson molten beam across the lane catching Hero braced in **`shield_eyes_brace`** + heel-plowing **`resist_dig_in`**.
  3. **`Crucible Reforge` (Self-Repair Shield + Buff):** Both detached gauntlets clamp tightly against rib-plates venting white-amber foundry steam as glowing rivets weld shut.
- **Ultimate (`TRUE`, `~4.6s`) — _Zero-Sum Collapse_:**
  - _Charge (`0 -> 1`):_ Heavy obsidian chest plates split wide exposing a roaring black-and-crimson furnace singularity; both detached gauntlets orbit slowly while foundry embers & floor grit stream inward (`vacuumActive`).
  - _Unleash:_ Deep distorted mechanical verdict -> chest singularity surges (**`envLightSnuff` snuffing foundry lights!**), triggering Hero's **`resist_dig_in` (`45-60ms` heel-plowing snag -> dragged `+18px` forward toward the furnace)** -> `~220ms` dead-air pinpoint compression as both gauntlets slam shut over his chest -> **colossal crimson-white gravity implosion detonates outward**, blasting Hero `-56px` to `safeLeftX` in a heavy skip-bounce trench skid.

### 11. R25 Titan — **Censor Noctis** (_The Whispering Veil_)

- **Profile:** `FloatingCaster` | `4` Guard | Faceless tattered plum-black shade + **Dripping Ink-Quill Halos** | English idle, Latin chants | Bay: _The Inkwell Arch_.
- **Moveset & Hero Clashes (`~2.5-3.1s`):**
  1. **`Censor's Redaction` (`MAGIC` Multi-Bolt):** Dripping ink-quill halo fans wide overhead -> fires 3 staggered needle-sharp violet ink lances sweeping across the lane; Hero slips Lance 1 (**`failed_sidestep`**) and gets battered open (**`desperate_guard_break`**) by the final heavy blotch-bolt (`-22px` skid).
  2. **`Umbral Binding` (`MAGIC` + `SLOW`):** Silent Latin whisper -> dark violet ink pools up straight beneath Hero's boots, snapping upward into jagged ink-calligraphy shackles (**`resist_dig_in`** futile tug!) locking them in `SLOW`.
  3. **`Shadow Ward` (Utility):** Pulls tattered cloak tighter while spinning quill halo draws a glossy dark-violet calligraphic ward ring around him. _Backlash:_ Quill halo splatters violently inward across his faceless hood in violet-crimson smoke.

### 12. R30 Pinnacle — **High Thaumaturge Vaelor** (_The Sovereign of Unknowing_)

- **Profile:** `FloatingCaster` | `10` Guard | Ancient levitating void-purple arch-heretic + **3 Orbiting Eclipsed Moons** + fractured void grimoire | English idle, ominous Latin chants | Drops _Oracle's Halting Seal_ (Endless entry) | Bay: _The Eclipse Dais_.
- **Moveset & Hero Clashes (`~2.8-3.4s`):**
  1. **`Void Rift Slice` (`PHYSICAL` — Spatial Tear):** Sweeps one gnarled palm horizontally (zero dash needed) -> **jagged obsidian-violet reality tear rips straight open in front of Hero**, catching a deliberate **`failed_sidestep`** and violently flinging them `-36px` backward in a skip-bounce skid.
  2. **`Unknowing Cascade` (`MAGIC` + `WEAK`):** Fractured void grimoire whips open as all 3 eclipsed moons flare violet-white -> cascading wave of fractured hex seals shatters Hero's **`desperate_guard_break`** (`WEAK`).
  3. **`Parity Ward` (`BUFF_DEF` + Self `+20 AV` Advance):** Snaps grimoire half-shut while 3 moons accelerate sharply in orbit, wrapping him in a violet-gold parity shield and visibly **lurching his Turn Timeline chip forward (`+20 AV`)**.
- **10-Hit Phased Ultimate (`TRUE`, `~5.2s`) — _Rite of Unmaking_:**
  - _Charge (`0 -> 1`):_ Rises slightly higher above _The Eclipse Dais_ as his **3 orbiting eclipsed moons steadily converge into a single vertical pitch-black eclipse ringed in violet-white corona**, drawing starlight & the giant chasm Eclipse Sigil inward (`vacuumActive`).
  - _Unleash (`9 x 5% + 1 x 55%`):_
    1. **Hits 1-9 (`~1.9s` Accelerating Crescendo — `190ms -> 100ms`):** Ominous Latin incantation -> 9 reality-tearing diagonal/horizontal void rifts slice sequentially across Hero from every angle; Hero weaves & braces (**`failed_sidestep` -> `desperate_guard_break` -> `shield_eyes_brace`**) dropping to one knee as every `5%` slash chunks their under-foot micro-HP bar live.
    2. **The `280ms` Dead-Air Eclipse Inhale (`envLightSnuff`):** All 3 moons fuse into one blinding pinpoint obsidian-violet corona -> **`envLightSnuff` snuffs every chamber light & dims the giant Eclipse Sigil dead-black** alongside a `280ms` vacuum audio drop while Hero locks into **`resist_dig_in`**.
    3. **Hit 10 (`55%` — Total White-Violet Collapse):** Vaelor throws both tattered sleeves wide -> reality shatters outward in a blinding white-violet-black detonation (`260ms` hitstop, `7px` shake, `biome.triggerImpulse` flaring chasm sigil), hurling Hero `-58px` to `safeLeftX` in a massive skip-bounce skid as all 3 moons smoothly re-separate into orbit.

---

## 5. Boss Intros, Mid-Flurry `Last Rites`, Permanent Desperation & Endless Evolution (Q35-Q41)

### A. Non-Blocking `3.6s` Milestone Boss Intros & Dual-Speed Dialogue Fade (Q35A Custom)

Every Titan, Champion, and Pinnacle uses a crisp **`1.0x` integer pan + dark vignette** (zero fractional zoom / mixels):

1. **`0.00-0.70s`:** Hero brakes on `heroHomeX`; `11%` black bars close while dark vignette tightens and camera executes a smooth integer `+12px` pan toward `enemyHomeX`.
2. **`0.70-1.90s` (`1.2s` Nameplate Slam):** Boss executes their signature 1-beat entrance gesture (Malakor flail rattle, Vane sword hoist, Aldric lance plant, Malphas detached gauntlets snapping online, Aurelius halo flare, Vaelor moons locking orbit) as their gothic Nameplate + Title stamps bottom-right.
3. **`1.90-2.50s`:** Nameplate fades cleanly; camera eases back to neutral `0px` as black bars lift.
4. **`2.50-3.60s+` (Optional Non-Blocking Read):** Boss's `ENEMY_INTRO` dialogue bubble types out cleanly (`32 chars/sec`) **while Turn 1's equation begins**, keeping it optionally readable with zero lockout. Once typing finishes, it holds briefly and executes a **slow passive fade-out (`~1.2s`)** — OR, if the player submits an attack early, transitions smoothly into a **crisp fast fade-out (`~160ms`)** into `VERDICT_HOLD` (**never snapping abruptly off-screen**).

### B. Mid-Flurry `Last Rites` Revive Continuity & Hit 9 / Hit 10 Edge Cases (Q36A Locked)

`Last Rites` (Epic `[LONE]`, once per run) revives the Hero at **`20% HP`** (`40% HP` at Stack 2) with **Golden Invulnerability strictly for the remainder of the triggering attack/turn** (never carrying into the _next_ enemy turn):

- **Continuous Barrages (Including Hit 9 & Hit 10 of 10-Hit Pinnacles):** Never freeze incoming sky-lances or teleport the eclipse! The lethal sub-hit pops a compact **`150ms` golden bell-chime hitstop** + instant expanding **Golden Ward dome** & animated golden silhouette outline right where the Hero stands/kneels.
  - _Hit 9 Safety:_ Because both Pinnacle Ultimates have a deliberate **`~850ms` buildup / `280ms` dead-air Singularity Inhale** between Hit 9 and Hit 10, a Hit 9 trigger finishes its `150ms` pop with `> 700ms` to spare — so Hit 10's detonation slams cleanly straight into the already-formed Golden Ward dome with golden sparks and `IMMUNE`.
  - _Hit 10 (or Single-Hit Slam) Safety:_ Revives Hero cleanly right on Hit 10 impact (`20%`/`40%` HP, consuming the once-per-run charge), preventing `DEATH_COLLAPSE`. Once the boss's turn ends and control returns to `TURN_STEP`, the temporary Golden Ward fades cleanly _(leaving `Crown of Stolen Hours` free to trigger its `<= 25% HP` bonus turn immediately if owned)_.
- **Discrete Melee Flurries (Zero Block-to-Kneel Snap):** On discrete melee combos (`Aurelius` 3-Hit Halberd, `Seraphine` Flurry, `Vane` X-Guard), `BattleChoreographer` drives a smooth **`~480ms` 3-beat IK interpolation**:
  1. `~110ms` eased slump-out from live guard/flinch joint angles down onto one knee (zero snap!).
  2. `~150ms` golden bell-chime hitstop + Golden Ward ignition at low knee.
  3. `~220ms` eased golden stand-up smoothly back into Guard-Ready posture while the boss blends (`~80ms`) into a brief braced pause before swinging remaining hits (which bounce `$10^\circ\text{-}18^\circ$` off the Golden Ward with golden sparks).

### C. Permanent Boss Desperation Latch (`<= 30% HP`) & Full `1.0s` Shockwave Escalation (Q37A Custom)

- **Permanent Latch (No Going Back):** The exact instant a Champion or Pinnacle drops to `<= 30% HP`, set **`desperationTriggered = true`** permanently for the rest of the battle — even if Lifesteal or `SIPHON_HP` heals them back above `30%`, they stay permanently `frenzied` on their **3-turn Ultimate cadence** with `+20% DMG`, `+15%` Lifesteal, and Hard CC conversion (`+20` Tempo delay + `20%` Shield shred).
- **Full `1.0s` Shockwave Escalation (First Turn After Latching):**
  1. `0.00-0.42s` — **Inward Windup Coil:** Boss hunches tight, battered armor cracks venting pressure sparks as surrounding dust pulls slightly inward.
  2. `0.42-0.75s` — **Massive Outward Radial Air-Burst:** Boss snaps wide open firing a heavy radial shockwave into `envImpulseSlots` — **violently whipping both fighters' capes/hair, blowing wall torches/banners/mist sideways**, firing `biome.triggerImpulse` + armor-crack sparks + booming war-horn/organ roar.
  3. `0.75-1.00s` — **Permanent `frenzied` Settle:** Smoothly locks into aggressive leaning `frenzied` idle and immediately executes their turn (zero text modal pause).

### D. Universal Under-Foot Real-Time Micro-HP Bar (All Fighters — Q38B Override)

Supersedes overhead micro-HP placement across all battles:

- **Placement:** Anchored strictly **beneath the boots (`FLOOR_Y + 5px`) for ALL fighters** (Hero, Regulars, Titans, Champions, Pinnacles), tracking `actorX` cleanly (staying pinned cleanly beneath the contact shadow during hovers, launches, or mid-air blinks). Keeps the entire upper canvas 100% open for halo spikes, orbiting moons, overhead stars, and speech bubbles.
- **Anti-Blindness High-Contrast Spec:** Deliberately bold **`32x4px`** horizontal micro-bar (`1px` `#08070d` ink frame + `1px` dark-slate under-bevel + vivid `#dc2626` crimson HP + blinding `#f5efe2` trailing ghost drain + crisp `2px` bright cyan Shield strip along its top edge) staying live at every `COMMIT_HIT_GATE` even while `11%` black bars fade the outer HUD away — ensuring players catch every Crit chunk immediately.

### E. 4-Tier Endless Cycle Procedural Boss Evolution (Zero Extra Sprites — Q39A Upgrade)

Returning Milestone Bosses in Endless Chase (`R31+`) evolve visually across 4 distinct tiers via `cycleTier = clamp(cycle, 0, 3)` synced directly to the escalating Endless biome atmospheres:

| Run Tier         | Rounds    | Nameplate Suffix | Procedural Visual Escalation (Zero Extra Sprites)                                                                                                                                      |
| :--------------- | :-------- | :--------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Original Run** | `R1-R30`  | _(None)_         | Canonical palette & pristine Turn-1 silhouette.                                                                                                                                        |
| **Cycle II**     | `R31-R60` | **`II`**         | Faint pulsing **amber-gold back-rim (`1px` `lightBuf`)** + pre-weathered battle scuffs active from Turn 1.                                                                             |
| **Cycle III**    | `R61-R90` | **`III`**        | Intense **crimson-violet rim aura**, continuous drifting shoulder embers/void motes, and glowing eyes/visor slits active from Turn 1.                                                  |
| **Cycle IV+**    | `R91+`    | **`IV`, `V`...** | **Abyssal Eclipse Apex** — periodic `1px` dark-crimson/void-gold static arcs (`heresy_arc_crackle`-lite) flickering around weapon & crown matching the Blood Moon / Ash-Storm endgame. |

### F. Uncapped Scrollable `#devlab` Enemy & Boss Inspector (Pass `3D-R1..B12` — Q41A)

Hosted cleanly inside `#devlab`'s scrollable right control rail with zero arbitrary control cap:

- **Selectors:** All **12 Milestone Bosses** + all **12 `move_primitives.ts`** regulars, `complete / disheveled / tattered` wear toggle, and **4-Tier Endless Cycle (`Orig / II / III / IV+`)** toggle.
- **Action Triggers:** **`Move 1 / Move 2 / Move 3`**, **`Charge Ramp (0 -> 1)`** scrub slider + non-breaking interrupt test, **`Unleash Ultimate`**, **`1.0s Desperation Surge`**, **`Enemy Backlash`**, **`Guard Break -> Staggered -> 1.2s Refill`**, **`Mid-Flurry Last Rites Test`** (with selectable lethal hit selector: **`Hit 1 / Hit 5 / Hit 9 / Hit 10`**), and **`3.6s Boss Intro`**.
- **Live Telemetry:** `0.25x` / `1.0x` slow-mo scrub + `[Y]` Physics Overlay displaying Hero left-runway skids, `ground_drag_yank`, `grab_and_throw`, `envImpulseSlots` shockwaves, and `envLightSnuff`.

---

## 6. Cross-Bible Sync Ledger (Canonical v2.6 Pre-Pass Alignment — Q42A)

Before handing Antigravity its next implementation prompt, these **7 global locks** supersede any older v1 notes across all prior documents:

1. **Commercial Brand vs. Internal Codename:** Player-facing title is **`CALCULIST`** (Studio: **Mathinik**) centralized in `src/config/brand.ts` (zero `"v2"` in UI/Home logo); internal repo, `calculist_db`, `CALCULIST_SPEC.md`, and `calculist-craft` remain untouched.
2. **Canonical Concede Status (`SURRENDERED`):** All Pause concedes across R1-R30 and R31+ Endless record universal **`SURRENDERED`** (paired with the 10 composed Weapon-Keyed Surrender Tableaus and 15-State Surrender FSM Fallback Matrix in `WEAPON_CHOREOGRAPHY_BIBLE.md` v2.0).
3. **R30 Outro Dimensional Weapon Dismissal:** Active Hero weapons & floating props glow-dissolve cleanly into nowhere right before the `~2.5s` two-handed Citadel Gates / Tower Doors push (`WORLD_AND_BIOMES_BIBLE.md` v2.0), glow-materializing back upon entering Endless Chase.
4. **Titan Guard Lock (`T1`):** All 12 Milestones remain staggerable — **Titans (`3 / 4 / 4`)**, **Champions (`6 / 8`)**, **Pinnacles (`10`)** — mirrored cleanly in the 5-slot overlapping Guard pip HUD (`Regulars = 0 Guard`).
5. **Permanent Boss Desperation Latch (`<= 30% HP`):** Once triggered on a Champion/Pinnacle, `desperationTriggered = true` stays latched for the entire battle (even if healed above `30%`) and fires the full `1.0s` radial-airburst escalation on their first turn after latching (`src/core/combat/enemy_ai.ts` minor 1-field latch note for Pass `3D`).
6. **Universal Under-Foot Micro-HP Bar (`FLOOR_Y + 5px`):** Supersedes the overhead placement in `PROPOSAL_UI_AND_HUD.md` Section 4 — all fighters (Hero + Regulars + Milestones) render their high-contrast `32x4px` real-time micro-HP/Shield bar cleanly beneath their boots (`FLOOR_Y + 5px`), leaving the upper screen unobstructed for crowns, moons, and bubbles.
7. **Debrief Economy & Endless Relic Auto-Skip:** Combat coin drops bank raw base Runic Gold per cleared wave (`lastPaidRound`); Debrief sequentially stamps Difficulty then each active Edict (accelerating with stack count) across all 3 outcomes; owned Endless (`R31+`) Relics skip the Relic modal and fold `+100` RG directly into the boss's coin burst.
