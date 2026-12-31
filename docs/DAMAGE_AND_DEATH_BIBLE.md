# CALCULIST — 3-State Battle Damage, Weapon-Keyed Hero Defeat & Pinnacle Shutdown Bible

> **Status:** Production-Locked Reference (Ready for Notebook Source lock; zero double-work on temporary Pass `2A/2B` placeholder dummies)
>
> **Scope:** Authoritative architecture and choreography for **Retro-Snap 3-State Battle Wear (`complete` / `disheveled` / `tattered`)**, Combat-vs-Portrait wear separation, **10 Weapon-Keyed Hero Defeat animations**, **Tiered Regular & Milestone Collapses**, and **Bespoke `~5.2s` Pinnacle Shutdowns** across Passes `2C`, `2E-1..3`, `3B`, and `3D-B1..B12`.

---

## 1. Retro-Snap 3-State Battle Wear Architecture

Battle wear is a **purely derived presentation state** computed directly from `hp / maxHp` on every render tick — requiring zero new fields in `SaveService`, zero extra animation spreadsheets across 75 fighters, and zero heal-fade or hysteresis buffers that can desync or strobe.

### A. Thresholds & Retro Snap Rule

| Wear Tier        | HP Threshold                 | Gameplay & Visual Sync                                                                                                                                                         |
| :--------------- | :--------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`complete`**   | `hp / maxHp > 0.65`          | Pristine silhouette, clean armor bevels, steady `12 FPS` idle loop.                                                                                                            |
| **`disheveled`** | `0.31 <= hp / maxHp <= 0.65` | First visible armor/cloth scars, subtle posture tension, quicker breathing cadence.                                                                                            |
| **`tattered`**   | `hp / maxHp <= 0.30`         | **Exact 1:1 sync with Boss Desperation (`<= 30% HP`) and the Desperation Bell Toll.** Shredded cloth, cracked helms/plates, exposed construct cores, and heavy posture shifts. |

- **Pure Retro Snap (No Fade/Stitch Shimmer):** When HP crosses a threshold downward (taking damage) or upward (lifesteal / round-clear heal), the rig and portrait **snap cleanly** to the new wear tier on that exact frame — authentic to 32-bit pixel games, zero extra fade timers, and zero flashing glow loops.
- **Persistent Exploration Carry-Over:** If a Hero finishes a wave `disheveled` or `tattered` (especially under _Vigil of the Sleepless_ where round-clear heal is `0`), that exact wear state and heavier guarded stride persist through the `3.0s` corridor walk — and appear live beside the **Campfire Home Screen** when resuming a low-HP `Save & Quit` (`CONTINUE`) run.

### B. Combat Rig vs. Circular `64x64` HUD Portrait Split

Splitting micro-facial wear from silhouette armor wear keeps `480x270` combat sprites crisp and cheap to code while giving close-up HUD plates rich personality:

- **On-Canvas Combat Rig (`480x270`):** Strictly **armor, cloth, and silhouette wear** (chipped/missing pauldrons, jagged torn cloak hems, cracked plates, soot/blood speckles, core vents, and hunched/frenzied posture). Zero unreadable 1px facial micro-scars on tiny combat heads.
- **Circular `64x64` HUD Portraits (`portrait_cache.ts`):** Lazily cached strictly by **`(unitId, wearState)`** (maximum 3 tiny offscreen `64x64` bitmaps per fighter, generated only when a tier is first entered). Close-up personal damage lives here: **cracked visors, roughed-up hair, brow cuts, facial scars, torn hoods, and soot smudges**.
- **Tier-Drop Ring Jolt:** Whenever a fighter drops downward into `disheveled` or `tattered`, fire a crisp 2-frame integer micro-jolt (`±1px`) on their circular HUD portrait frame so the player immediately catches the visual shift out of the corner of their eye.

### C. The 3-Layer Procedural Wear Stack (Zero Asset Bloat)

Every Hero and Pursuer inherits wear automatically through three lightweight data rules rather than 3x spritesheets:

1. **Socket Layer Visibility (`wearMask`):** Character armor/accessory recipes tag visibility per tier (e.g., `pauldron_lead: hideOn('tattered')`, `helm_crack: showOn('disheveled', 'tattered')`, `cloak_hem: jaggedMask('disheveled' | 'tattered')`).
2. **Deterministic Overlay Seed (`wearSeed`):** Fixed per-unit deterministic seed locks pixel cracks, dents, and soot specks onto exact local bone coordinates so wear never swims like static across animation frames.
3. **Archetype Posture & Breathing Modifiers (`tattered`):**
   - **Heroes:** Slight `-2px` braced torso hunch, lowered weapon guard angle, `1.25x` faster `12 FPS` breathing loop, heavier guarded walk stride.
   - **Regular Pursuers:** Shift `-2px` backward into a tighter, wary guard posture.
   - **Milestones (Titans / Champions / Pinnacles):** Lean `+2px` aggressively forward with faster `12 FPS` cloak whip and heavier breathing — visually signaling cornered Desperation rage without UI text clutter.

### D. Material-Accurate Wear Matrix (All 5 Base Skeletons)

| Skeleton Archetype                                                            | `disheveled` (`31% - 65% HP`)                                                                                 | `tattered` (`<= 30% HP`)                                                                                                                                               |
| :---------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`Humanoid`** _(Most Heroes & Soldiers)_                                     | Chipped helm/hood edge, notched cloak hem, `1-2` dark scuff streaks on breastplate, slightly quicker breath.  | Missing/broken lead pauldron, shredded jagged cape, soot/crimson speckles on steel, `-2px` braced hunch (HUD portrait adds cracked visor / brow scar / roughed hair).  |
| **`HeavyBrute`** _(Bastion Warden, Malakor, Vane, Aldric)_                    | Dented breastplate cracks, nicked collar/shoulder stocks, scuffed tabard.                                     | Snapped helm crest/horn or split executioner hood, deep dark armor fissures, ragged sash, visible heavy exhale puffs.                                                  |
| **`FloatingCaster`** _(Astrologer, Scribe, Vesper, Carmilla, Noctis, Vaelor)_ | Frayed robe sleeves, slight irregular bob wobble in hover cycle, stray loose ink/mana motes shedding off hem. | Torn/singed lower vestments, cracked crown/blindfold silhouette, unstable jerky hover amplitude, flickering arcane wisps leaking off torso.                            |
| **`ClockworkConstruct`** _(Automata & Arch-Construct Malphas)_                | Hairline fractures on brass/obsidian plates, occasional `1px` amber spark pop from shoulder joints.           | Split chest/visor plates exposing the **flickering yellow-amber/crimson furnace core**, intermittent steam puffs, stuttered `1-2` frame mechanical twitch in idle.     |
| **`ColossalPinnacle`** _(Aurelius & Pinnacle Rigs)_                           | Cracked gilded cathedral filigree, notched mantle hem, `1-2` halo spikes dimmed/tilted.                       | **Shattered gilded mask half**, snapped halo spikes, shredded crimson-and-gold vestments, venting **flickering yellow-gold cathedral sparks** from exposed core seams. |

---

## 2. Universal Collapse, Anti-Clipping & FSM Invariants

1. **Zero New Core FSM States:** Every Hero defeat, Regular fall, Milestone 5-beat collapse, and bespoke Pinnacle shutdown runs strictly inside the existing `DEATH_COLLAPSE` phase (`src/core/combat/fsm.ts`), with `11%` black bars OFF and enemy Defeat dialogue playing simultaneously (fading completely before any modal opens). Hero defeat bypasses `VICTORY_FLOURISH` straight to Debrief.
2. **Incapacitated Lore Rule (Zero Vaporization):** Defeated pursuers collapse physically onto `FLOOR_Y` and scroll naturally off-screen left (`visibleMinX - 48`) during the next `3.0s` corridor walk, preserving canonical Endless Chase continuity.
3. **`lethalEndPose` Continuity (`'standing' | 'grounded_flat' | 'suspended_plop'`):** Passed by `BattleChoreographer` into `DEATH_COLLAPSE` so any fighter killed while already flattened (`Greatsword` Crit, `Gauntlets` Uppercut/Apex Spike, heavy tumble-skids) or plopped (`Spear` Heresy) **never stands back up just to fall down again**.
4. **Floor-Burial Scissor Mask (`y <= FLOOR_Y`):** Reuses Greatsword's strict `y <= FLOOR_Y` clip mask + `1-2px` dark stone-seam shadow + `4-6` pixel stone-grit burst on impact so every planted Sword, Greatsword, Axe, Dagger, Spear, or 3-prong Scepter-Halberd visibly embeds _inside_ the floor without hovering tips or pixel bleed below `FLOOR_Y`.
5. **Front-Plane Weapon Plant Layering:** Local draw order (`backArm -> torso -> plantedWeapon -> frontArm/hands`) anchors planted weapons slightly _ahead_ of the front knee with gauntlets layered cleanly over the grip/pommel so steel never slices visually through the chest, knee, or helm.
6. **Micro-Weight Dust & Zero Persistent Decals:** Every knee-drop, fist-brace, weapon clatter, and body thud emits integer `1-2px` floor dust puffs (`combatFxPool`) and drapes `12 FPS` cloth onto `FLOOR_Y`; all dust and shatter shards fade cleanly with zero persistent floor decals.

---

## 3. All 10 Weapon-Keyed Hero Defeat Animations (`~2.2s - 2.5s`)

Hero Defeat is keyed strictly to **`activeWeapon`** (running on the hero's `tattered` rig), delivering 10 iconic dark-fantasy final tableaus that automatically cover all 15 launch classes, all 5 Shop Hybrids, and future expansion classes with zero per-class extra animation work.

- **Standing vs. Grounded Fallback:** Plays the full weapon-keyed kneeling/collapse tableau when killed upright (`standing`); if killed while already floored (`grounded_flat`), skips the kneeling setup and executes the flat collapse + weapon drop/shatter directly on `FLOOR_Y`.

| #   | Active Weapon        | Tableau Name          | Beat-by-Beat Choreography (`~2.2s - 2.5s`, Tattered Rig)                                                                                                                                                                                                                                       |
| :-- | :------------------- | :-------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Sword**            | _The Vigil Kneel_     | Staggers back -> jams longsword point-down into `FLOOR_Y` ahead of front knee (`y <= FLOOR_Y` clip mask + dust ring + dark seam) -> drops heavy onto one knee clasping **both gauntlets cleanly over grip & pommel** -> head slumps dead against pommel, dying upright propped on their blade. |
| 2   | **Greatsword**       | _The Monolith Brace_  | Heavy stagger -> drives `~25%` of the broad slab straight into `FLOOR_Y` (wide stone-chip puff) -> drops onto one knee gripping crossguard/pommel with `hand_main` while `hand_off` hangs limp onto stone, cloak draping onto `FLOOR_Y`, head bowed low against the buried slab.               |
| 3   | **Axe**              | _Wedged Executioner_  | Drops heavy onto both knees (dust puff) as the top-heavy bearded head pitches forward and bites its crescent toe slanted into `FLOOR_Y` -> hero briefly braces one forearm on the haft (`~320ms`) before slipping sideways flat onto the stone while the axe stays wedged upright beside them. |
| 4   | **Spear**            | _The Broken Sentinel_ | Jabs iron leaf-blade diagonally downward into `FLOOR_Y` as a crutch (stone spark) -> hand slides down shaft as knees hit stone -> slumps forward onto one knee against the angled spear before tipping onto the stone while the planted shaft leans upright.                                   |
| 5   | **Gauntlets**        | _Knuckles on Stone_   | Violent stagger -> drops heavy onto both knees slamming **both plated fists straight onto `FLOOR_Y`** (twin crisp dust bursts) -> strained `~350ms` tremble attempting to push back up -> arms give out and hero collapses face-down onto stone.                                               |
| 6   | **Wand**             | _Snuffed Ember_       | Knees buckle as glowing wand tip sputters out into a thin curl of pale gray smoke -> wand slips from limp fingers, bounces once on `FLOOR_Y` with a dry tap -> hero pitches sideways onto stone as the last ember dies.                                                                        |
| 7   | **Tome**             | _Unbound Pages_       | Floating grimoire violently loses levitation mid-stagger and **drops flat open onto `FLOOR_Y`** (dust puff + `4-5` dead parchment pages fluttering upward and fading cleanly) -> hero drops to one knee reaching toward it, then slumps sideways beside the open book.                         |
| 8   | **Bow**              | _Snapped String_      | Bowstring visibly **snaps** (crisp 2-frame whip recoil) as hero buckles onto one knee -> unstrung bow slips from `hand_off`, clatters flat across `FLOOR_Y` with dust -> hero collapses beside the stave.                                                                                      |
| 9   | **Throwing Daggers** | _Pinned Catch_        | Staggers back and jams **one dagger point-down into `FLOOR_Y`** to catch themselves on one knee (crisp iron-on-stone spark) while second knife slips from `hand_off` and spins/bounces across stone -> slumps flat beside the planted blade.                                                   |
| 10  | **Astral Orb**       | _Gravity Shatter_     | Stance breaks -> hovering Orb **loses gravity**, drops straight onto `FLOOR_Y`, and **shatters like cracked glass** into `8-10` dimming pixel shards and fading cosmic mist right as hero collapses onto stone (zero dead orb left hovering mid-air).                                          |

---

## 4. Tiered Enemy Collapses & Bespoke `~5.2s` Pinnacle Shutdowns

### Tier 1 — Regular Pursuers (`~1.15s` Standing / `~0.60s` Grounded)

- **Standing Fall (`~1.15s`):** `260ms` lethal hitstop freeze -> `240ms` stagger reel (weapon slips loose) -> `220ms` drop onto one knee + `200ms` slumped hang -> `230ms` collapse flat onto `FLOOR_Y` with stone dust + dropped weapon bouncing once.
- **Grounded Finality (`~0.60s`, on `grounded_flat` / `suspended_plop`):** `0.00-0.18s` heavy bounce/settle + flat dust plume -> `0.18-0.42s` weapon slips sideways from limp hand and bounces once -> `0.42-0.60s` final slump/cloak settle -> `VICTORY_FLOURISH`.
- **Corridor Continuity Micro-Detail:** Right before a collapsed Regular scrolls off `visibleMinX` during the next `3.0s` corridor walk, trigger a subtle 2-frame groan/hand-twitch confirming they survived to return in Endless Chase.

### Tier 2 — Titans & Champions (`~4.8s` 5-Beat Collapse on Tattered Rig)

- _Grounded Entry Shortcut:_ If killed while `grounded_flat` or `suspended_plop`, skip Beats 1-2 (`standing stagger reel`) and transition straight from ground impact into **Beat 3 (pushing heavily onto one knee)**.

1. **`0.00-0.28s` — Lethal Impact & Woodcut Kill Cam:** `260ms` lethal freeze. If the killing blow is a **Crit or Heresy Crit**, the first `180ms` drops the entire `480x270` canvas into stark **2-color ink-and-crimson woodcut silhouette contrast** right on impact before snapping full color back (respecting the `Impact Flash` setting).
2. **`0.28-1.05s` — Violent Stagger Reel:** Heavy recoil as their oversized weapon slips loose and clatters or embeds onto `FLOOR_Y`.
3. **`1.05-2.10s` — The Heavy Knee-Drop:** Drops onto one knee with stone dust; helm/head bows low while their Defeat line plays simultaneously.
4. **`2.10-3.55s` — Strained Defiant Tremble:** One hand braces against `FLOOR_Y` trying to force themselves upright while armor cracks and vents sparks.
   - _Bespoke Construct Beat (`Arch-Construct Malphas`, Nethercore R20):_ His detached floating gauntlets flicker erratically, lose levitation, and **crash heavily onto `FLOOR_Y`** one after the other (`~280ms` apart) with stone dust while his exposed crimson furnace core sputters.
5. **`3.55-4.85s` — Final Collapse:** Strength gives out -> slow pitch forward onto both hands -> heavy final collapse flat onto `FLOOR_Y` with wide dust plume and settling cloak -> `VICTORY_FLOURISH`.

### Tier 3A — Overworld R30 Pinnacle: **Grand Inquisitor Aurelius** (_"The Fall of the Halo"_, `~5.2s`, Tattered Rig)

- **Weapon Silhouette Lock:** Tri-pronged gilded cathedral **Scepter-Halberd** (central elongated spear-lance flanked by two curved ceremonial side-prongs).

1. **`0.00-0.30s` (Woodcut Impact & Halo Fracture):** `260ms` lethal hitstop (`180ms` Woodcut Kill Cam on Crit/Heresy) -> **3 floating iron halo spikes behind his crown violently snap and scatter outward** with bright gold-crimson sparks.
2. **`0.30-1.20s` (3-Prong Cathedral Burial — Zero Clipping):** Staggers heavily backward and **drives the 3-prong cathedral head straight DOWN into `FLOOR_Y`** (`y <= FLOOR_Y` scissor-clip mask + marble-chip burst + dark seam shadow so all three prongs bite cleanly inside the stone) while remaining halo spikes drop out of orbit.
3. **`1.20-2.45s` (The Cathedral Knee-Drop):** Gilded leg-plates buckle -> thunderous drop onto one knee (`2px` floor dust quake), one gauntleted hand clutching the planted Scepter-Halberd shaft while his booming Defeat line finishes.
4. **`2.45-4.10s` (Flickering Yellow-Gold Power-Down):** Exposed golden chest filigree, shattered mask visor slit, and halberd finial **flicker erratically in yellow-gold** (`ON 120ms -> OFF 80ms -> BRIGHT FLARE 60ms -> DIM 140ms -> FINAL SPUTTER 40ms`) synced with a descending hollow cathedral-organ drone winding down in `2B-SFX` -> snaps completely dead to **cold weathered iron-gray** with 2 thin curls of pale white smoke rising from visor and chest core.
5. **`4.10-5.20s` (Tombstone Leave-Behind Collapse):** Gauntleted fingers slip cleanly off the haft — leaving the **3-prong Scepter-Halberd planted dead-upright in the marble like a grave marker** (zero giant-polearm clipping through falling plate) while Aurelius pitches slowly forward flat beside it in a wide plume of dust and tattered vestments (both scroll left together on Endless entry) -> `VICTORY_FLOURISH` -> Citadel Gates Outro.

### Tier 3B — Nethercore R30 Pinnacle: **High Thaumaturge Vaelor** (_"The Eclipse Unraveling"_, `~5.2s`, Tattered Rig)

1. **`0.00-0.30s` (Woodcut Impact & Moon Fracture):** `260ms` lethal hitstop (`180ms` Woodcut Kill Cam on Crit/Heresy) -> the **3 orbiting eclipsed moons** violently jerk off-axis with jagged violet-gold lightning cracks.
2. **`0.30-1.25s` (Loss of Levitation — First Touch of `FLOOR_Y`):** Levitation glitches (`±3px` vertical shudder), fractured void grimoire rips open spilling glowing pages, and gravity catches him for the first time — slamming him brutally onto both knees on `FLOOR_Y`.
3. **`1.25-2.50s` (Moons Crashing Out of Orbit):** One by one (`~280ms` stagger), the 3 darkened eclipsed moons lose their violet-gold corona, drop straight onto `FLOOR_Y`, and shatter into dull obsidian dust motes while his ominous Defeat line plays.
4. **`2.50-4.15s` (Flickering Astral-Gold & Violet Power-Down):** Glowing hollow eyes beneath his tattered cathedral hood and cracked robe runes **flicker erratically between pale-yellow/gold and fading abyssal violet** before sputtering completely dark -> his grimoire slams shut onto `FLOOR_Y` beside his knee with a thin hiss of violet-gray smoke.
5. **`4.15-5.20s` (Hollow Robe Collapse):** With zero magic holding his gaunt frame upright, Vaelor slumps slowly sideways and collapses flat into a heap of tattered dark-purple robes on `FLOOR_Y` -> `VICTORY_FLOURISH` -> Tower Doors Outro.

---

## 5. Phased Rollout Map (Zero Double-Work on Placeholders)

| Pass             | Exact Scope                                                                                                                                                                                                                                                  |
| :--------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`2C`**         | `lethalEndPose` grounded finality hook, 2-color Woodcut Milestone Kill Cam (gated by `Impact Flash` setting), and `(unitId, wearState)` key contract inside `portrait_cache.ts`.                                                                             |
| **`2E-1..3`**    | 15 Hero `wearMask` + `wearSeed` armor/cloth recipes, Retro-Snap posture/breathing shifts, `64x64` personal-damage portraits (cracked visors/scars/hair), and all **10 Weapon-Keyed Hero Defeat animations** (zero duplicate work on placeholder mannequins). |
| **`3B`**         | Circular HUD portrait tier-drop 2-frame ring-jolt + Living Campfire Home hero reflecting active `Save & Quit` wear state.                                                                                                                                    |
| **`3D-R1..R12`** | Regular Pursuer `wearMask` recipes + pre-cull 2-frame corridor-scroll twitch.                                                                                                                                                                                |
| **`3D-B1..B12`** | Milestone 5-beat Tattered collapses (including Malphas's crashing gauntlets) and bespoke `~5.2s` **Aurelius** (3-prong tombstone plant + flickering yellow-gold power-down) & **Vaelor** (3 crashing moons + flickering gold-violet power-down) shutdowns.   |
