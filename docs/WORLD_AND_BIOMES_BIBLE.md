# CALCULIST — World, 8 Biomes, Cinematics & 15-State Quit-Fallback Bible (v2.0)

> **Status:** Production-Locked Reference (v2.0 Sync — Aligned 1:1 with `WEAPON_CHOREOGRAPHY_BIBLE.md` v2.0, `PROPOSAL_PHYSICS_ENGINE.md`, and `DAMAGE_AND_DEATH_BIBLE.md`; ready for Notebook Source lock)
>
> **Scope:** Authoritative architectural, lighting, parallax, cutscene, Home/Shop stage, Runic Gold coin-drop, acoustic-bed, and `SaveService` quit/crash/surrender resume-safety blueprint across Passes `2D`, `2E-1..3`, `3A`, `3B`, and `3D`.

---

## 1. Global World Grammar & Readability Laws (Q1-Q10)

Every biome, landmark bay, staircase, and cutscene tile inside `src/presentation/render/biome_renderer.ts` obeys these ten foundational invariants:

1. **Red/Purple Biome vs. Heresy Crimson Contrast Law (Q1A):**

- All background walls (`0.15x`, `0.40x`, `0.70x`) stay strictly capped at **low value ($\le 28\%$ lightness) and muted/desaturated dark tones** (dried blood-charcoal, deep plum-slate, smoky basalt) so `OBSIDIAN_CRIMSON` Heresy VFX (`#08070d` void core + electric `#ff172b` rim + red lightning) and hero silhouettes pop cleanly at `$480 \times 270$`.
- During active Heresy Crits, ambient background brightness dips smoothly by `~35%` (stacking cleanly with `envLightSnuff` during reality-warping Singularities).

2. **4-Tier Escalating Landmark Bay Hierarchy (Q2A):**

- **Tier 1 — Regular (R1-4, R6-9, etc.):** Standard repeating modular corridor bays with deterministic prop variation.
- **Tier 2 — Titan (R5, R15, R25):** Corridor scrolls seamlessly into a distinctive mid-scale landmark alcove framing the Titan.
- **Tier 3 — Champion (R10, R20):** Grand reinforced architectural gallery centered at `worldX = 240`, leading directly into the Stage Staircase archway after victory.
- **Tier 4 — Pinnacle (R30):** Monumental bespoke set-piece arena centered dead-on `worldX = 240` for **Grand Inquisitor Aurelius** and **High Thaumaturge Vaelor**.

3. **Modular Seamless Corridor Tiling & Overscan Safety (Q3A, Q10A):**

- Each biome authors **3-4 deterministic interlocking architectural modules** (_Archway_, _Torch/Brazier Alcove_, _Story Prop Bay_, _Weathered/Damaged Wall_) sequenced cleanly via `Mulberry32(runSeed)` so 30 rounds of corridor walking never look like short repeating wallpaper.
- All corridors, landmark bays, special intro/outro rooms, and staircase archways tile seamlessly across `[-96..576]` (`[visibleMinX - 64 .. visibleMaxX + 64]`) with zero seams up to `$640 \times 270$` ultrawide under max camera lead + `7px` shake.
- All Milestone/Pinnacle centerpieces anchor around **`worldX = 240`** (keeping `$320 \times 210$` Portrait framing centered on the spectacle) with symmetrical overscan wings extending outward.

4. **Progressive Elevation & Day-Cycle Sightlines (Q4A):**

- **Overworld (Ascend Into Moonlit Night):** Pitch-black cell vents (_Prison_) -> stormlit lancet windows (_Ironkeep_) -> soaring stained-glass cathedral windows (_Sanctum_) -> open **bright, luminous moonlit night** (_Silverpine Wilds_ — crisp silver-blue moonbeams & lit mist, never muddy dark soup).
- **Nethercore (Night-to-Next-Day Sunset Arc):** **Pure starry midnight** open observatory (_Astral Highspire_) -> sealed underground vaults (_Crimson Vaults_) -> bottomless inverted cavern chasm (_Chasm of Unknowing_) -> **indigo-to-burnt-orange next-day sunset** (_Ashen Caldera_ — visually proving the tower descent took an entire grueling day).

5. **54px Floor & Sub-Floor Cutaway Strip (`FLOOR_Y = 216` to `y = 270`, Q5A):**

- Top `12px`: bevelled perspective walking ledge (`1.0x` floor plane with flagstones, grates, marble filigree, forest roots, or scorched basalt).
- Upper `~20px` cutaway: rich recessed gothic/biome detail (drainage grates, carved stone arches, gold inlay, mossy roots, glowing hairline magma fissures).
- Bottom `~22px`: smooth dark vignette fade into near-black `#08070d` so Desktop bottom input chrome stays effortlessly legible.

6. **Cinema-Bar Framing-Safe Band (`y = 32..236`, Q6A):**

- All major architectural focal points (wall flames, rose-window centers, astrolabe rings, tucked caldera sun, full moon, boss crowns) sit inside `y = 32..236` so `11%` top and bottom black bars frame the composition like a widescreen film rather than clipping centerpieces.

7. **3-Step Atmospheric Depth Haze (Q7A):**

- Automatic depth separation with zero blur: `0.15x` Far Backdrop shifts `~45%` toward the biome's deep fog/shadow tone, `0.40x` Mid Architecture shifts `~20%`, and `0.70x` Near Wall / `1.0x` Floor stay razor-crisp.

8. **Zero-Blob Pixel Legibility Law & Seeded Fixed-Slot Props (Q8A, Q22A, Q34A):**

- Environmental "Math as Blasphemy" lore props must read instantaneously at native `1x` pixels (large chalked geometric triangles & tallies, bold crimson-wax-sealed decrees, wall-embedded gilded reliefs, floating chained grimoires). Zero tiny 4px ambiguous smudges.
- Every modular wall bay defines **2-3 curated safe prop anchor slots** selected deterministically by `Mulberry32(runSeed)` so runs feel visually fresh with zero overlapping art.

9. **Canonical Chapter Opening Walks (`6.0s`, Black Bars OFF, Q15, Q39A):**

- Entering any new chapter (after R1 escape, after R10/R20 stairs, or entering R31 Endless) extends corridor duration smoothly via `walkDurationMs = isChapterOpening ? 6000 : 3000` at constant `px/s` velocity with **black bars OFF**.
- An engraved **Top-Center Gothic Ribbon** (`CHAPTER II` eyebrow above `IRONKEEP BASTION`, underlined by a `1px` notched gold-iron rule at `$y \approx 38$`, zero modal box) fades in at `0.5s` and out by `5.2s`, paired with a `~1.5s` regional chord swell. `SPACE TO SKIP` (`3.5x` fast-forward) remains available after `0.5s` on repeat runs.

10. **Runic Gold `$16 \times 16$` Icon & Physical Defeat Coin Drops (Q9A, Q41A):**

- **Visual Token (`DESIGN.md`):** `$16 \times 16$` inline pixel SVG **Notched Octagonal Coin** — heavy beveled burnished gold, `#08070d` ink contour, warm top-left specular bevel, recessed dark diamond-sigil rune stamped dead center, with a subtle `2-frame` idle glint sheen on HUD/Shop/Debrief counters.
- **Physical Defeat Coin Burst (`Q41A`):** Every defeated foe bursts Notched Octagonal Runic Gold coins on lethal collapse — dynamically scaled by tier and active difficulty/Edict multiplier (`3-5` Regular, `7-9` Titan, `11-14` Champion, `16-20` Pinnacle). Coins arc upward under `$1.0\times g$`, bounce `1-2` times on `FLOOR_Y` (staggered metallic `plinkfx` clinks), rise `4-6px` into a `~380ms` hovering glint during `VICTORY_FLOURISH`, then peel off (`~35ms` stagger) and zip magnetically into the HUD Runic Gold counter — banking gold immediately per cleared wave so players can concede/surrender early without remorse.

---

## 2. Official 8-Chapter Roster & Master Visual Matrix

| Realm & Stage         | Official Chapter Title                    | Sky / Lighting & Palette Identity                                              | `0.15x` Far & `0.40x` Mid Parallax                                                                         | `0.70x` Near Wall, `1.0x` Floor & `1.35x` Walk-Only FG                                                                                                                                       | Reactive Impulse Spectacle (`biome.triggerImpulse`, Q40A)                                                                                      |
| :-------------------- | :---------------------------------------- | :----------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------- |
| **OW S1 (R1-10)**     | `CHAPTER I` — **Prison of the Condemned** | Flooded oubliette; cold pitch-slate + warm amber torchlight                    | High barred vents w/ cold moonlight shafts; damp moss-streaked cellblock arches                            | Iron cell doors, chalked geometric triangle/tally blocks, hanging manacles; wet cobble w/ iron grates & ceiling drips; FG: rusted cell bars / chains                                         | High vents flash cold moonlight/lightning + hanging wall chains rattle violently                                                               |
| **OW S2 (R11-20)**    | `CHAPTER II` — **Ironkeep Bastion**       | Stormlit war-hall; cool ashlar stone + muted crimson + amber braziers          | Rolling storm clouds & distant lightning through tall lancet windows; vaulted ashlar pillars               | Swaying tattered crimson banners, halberd/shield racks, crimson-wax decrees; heavy fitted flagstones + arched cutaway; FG: stone pillar / banner hem                                         | Distant storm lightning illuminates lancet windows + crimson banners whip hard                                                                 |
| **OW S3 (R21-30)**    | `CHAPTER III` — **Sanctum of Absolution** | Soaring cathedral; white-veined dark marble + crimson-gold glass               | Towering crimson-and-gold stained-glass rose/lancet windows; ribbed marble vaults                          | Marble pilasters, tilted astrolabe relief, chained gilded censers; dark polished marble w/ `1px` gold filigree; FG: marble column / censer                                                   | Diagonal stained-glass shafts flare brightly + gilded censers swing shedding golden incense sparks                                             |
| **OW Endless (R31+)** | `CHAPTER IV` — **Silverpine Wilds**       | **Bright luminous moonlit night**; silver-blue backlight + deep spruce emerald | Huge bright crisp full moon backlighting jagged spruce ridges; silver-rimmed pine groves                   | Swaying dark-emerald trunks, rune milestone obelisks, torn crimson patrol pennants; soft loam + mossy roots + lit mist; FG: swaying pine trunk / fern                                        | Bright full moon flares a crisp silver halo (**dims on `envLightSnuff` Singularities**) + pine boughs surge & mist parts                       |
| **NC S1 (R1-10)**     | `CHAPTER I` — **Astral Highspire**        | **Pure starry midnight**; midnight indigo + copper + icy cyan/sapphire         | Crisp starry night sky, drifting high clouds & rotating giant brass astrolabe rings; open indigo arches    | Chiseled navy-slate walls, copper lightning-conduit trim, etched circle-grid plates, cyan braziers; astral-tile floor; FG: indigo spire pillar / copper chain                                | Background brass astrolabe rings spin rapidly + copper conduits arc jagged ice-blue static forks                                               |
| **NC S2 (R11-20)**    | `CHAPTER II` — **Crimson Vaults**         | Sealed subterranean archive; muted burgundy-charcoal obsidian ($\le 28\%$ L)   | Zero exterior sky; towering dark-obsidian vaults & recessed chained floating grimoire shelves              | Soot-brick walls w/ dim breathing maroon mortar veins, floating wax candles, iron candelabra; scarred iron-grate walkways; FG: obsidian arch / crimson scroll                                | Dim maroon mortar veins surge bright red down the corridor + chained grimoires rattle                                                          |
| **NC S3 (R21-30)**    | `CHAPTER III` — **Chasm of Unknowing**    | Fractured inverted abyss; deep plum-violet void + pale-violet glow             | Bottomless plum-violet cavern chasm w/ giant counter-rotating dim sigil rings; unhinged floating monoliths | Broken bridge arches, floating glyph monoliths (`$\Sigma$` / `$\neq$` / diamond rune), violet crystal lanterns; fractured bridge flagstones w/ rising depth fog; FG: drifting obsidian shard | Giant distant eclipse/sigil rings jolt faster + floating monolith shards pulse bright violet                                                   |
| **NC Endless (R31+)** | `CHAPTER IV` — **Ashen Caldera**          | **Indigo-to-orange next-day sunset**; burnt amber + dusky plum + basalt        | Sunset sky + **blazing orange sun tucked cleanly between volcanic peaks**; distant cliffs & lava falls     | Cracked volcanic crags, shattered bronze Tower markers, sluggish magma rivers; scorched basalt w/ glowing magma cutaway cracks; FG: jagged basalt spire                                      | **Tucked sun flares up (snuffs/dims on `envLightSnuff` Singularities) + volcanoes blast vertical lava geysers straight to top edge of screen** |

---

## 3. 4-Tier Milestone & Pinnacle Landmark Bays (R5-R30 & Endless)

| Realm          | Tier 2 — Titans (`R5 / R15 / R25`)                                                                                                                                                                                                                                                                                                                    | Tier 3 — Champions (`R10 / R20`)                                                                                                                                                                                                                                                                                             | Tier 4 — Pinnacles (`R30`) & Endless Outdoor Landmarks (`R31+`)                                                                                                                                                                                                                                                                                                                                                                                  |
| :------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Overworld**  | **R5 (Malakor):** _Iron Portcullis Gatehouse_ (half-lowered spiked iron gate, hanging key-chains, twin braziers).<br>**R15 (Seraphine):** _Crimson War-Room Arch_ (crossed banners framing wall shield crest & twin candelabra).<br>**R25 (Morvath):** _The Pyre Alcove_ (3 giant blazing incense braziers over scorched altar rail).                 | **R10 (Vane):** _Subterranean Execution Gallery_ (timber-and-iron gallows arch at `worldX = 240`, tattered crimson drape, floor chains -> UP-Stairs).<br>**R20 (Aldric):** _Grand Knight's Nave_ (stormlit double-lancet window at `worldX = 240`, twin stone knight reliefs -> gilded UP-Stairs).                           | **R30 (Aurelius):** _The Grand Rose Throne Nave_ — colossal crimson-gold stained-glass Rose Window dead-center at `worldX = 240` flanked by gilded halo-pillars (framing his 3-prong halberd collapse).<br>**Endless (_Silverpine Wilds_):** Titans = _Inquisition Watch-Shrine_; Champions = _Moonlit Stone Bridge_ (`worldX = 240`); R60+ Pinnacle = _Ancient Standing-Stone Clearing_ framing giant full moon.                                |
| **Nethercore** | **R5 (Vesper):** _The Astrolabe Alcove_ (giant rotating brass-and-sapphire armillary ring inside arch + floating parchment).<br>**R15 (Carmilla):** _The Loom Vault_ (taut dark-crimson ritual threads & ringed floating candelabras).<br>**R25 (Noctis):** _The Inkwell Arch_ (twin jagged violet monoliths weeping upward-drifting dark ink motes). | **R10 (Voltaris):** _The Lightning Spire Gallery_ (twin copper Tesla-gothic pylons flanking open starry storm-arch at `worldX = 240`, static forks -> DOWN-Stairs).<br>**R20 (Malphas):** _The Furnace Crucible_ (riveted dark-iron foundry vault w/ pulsing grated furnace heart at `worldX = 240` -> abyssal DOWN-Stairs). | **R30 (Vaelor):** _The Eclipse Dais_ — shattered circular stone bridge-dais at `worldX = 240` backed by a gigantic slowly rotating pale-violet & obsidian Eclipse Sigil in the open chasm (framing his moon-crash shutdown).<br>**Endless (_Ashen Caldera_):** Titans = _Obsidian Waystone Shrine_; Champions = _Basalt Span Over Magma Gorge_ (`worldX = 240`); R60+ Pinnacle = _The Caldera Overlook_ framing the tucked sun & volcanic plume. |

---

## 4. Bespoke R1 Intros, Stair Transitions, `10-15s` R30 Outros & Endless Cycles

### A. R1 Weaponless Intros & 10 Bespoke Intro-Only Weapon Breaches (Q11, Q23A)

- **Overworld — Iron Cell Escape:** Hero wakes weaponless chained to cell stone -> strains & shatters shackles (`8-12` rigid iron links clatter & bounce across `FLOOR_Y`) -> drops to `FLOOR_Y` -> active weapon Glow-Materializes into `hand_main` -> hero steps up to the **rusted iron cell gate** and fires their **1-beat bespoke intro-only breach** (`~0.8-1.0s` envelope, `140ms` hitstop + hero-palette burst), blowing the gate off its hinges into `CHAPTER I` (`6.0s` walk).
- **Nethercore — 4-Tether Rune Chamber:** Hero starts levitating bound by 4 diagonal glowing rune chains -> surges snapping all 4 tethers -> drops under `$1.0\times g$` onto `FLOOR_Y` (real landing knee-compression + arcane dust) -> active weapon Glow-Materializes -> hero steps up to the shimmering obsidian-and-sapphire **Cracked Runic Barrier Seal** and fires their exact **1-beat bespoke intro-only breach**, shattering the seal into tumbling glowing shards into `CHAPTER I` (`6.0s` walk).
- **The 10 Intro-Only Door/Seal Breaches (Synced 1:1 With `WEAPON_CHOREOGRAPHY_BIBLE.md` v2.0):**
  1. **Sword:** High two-handed **Vertical Execution Split** cleaving center gate/seal into blowing halves.
  2. **Axe:** Heavy `handSlide` **Diagonal Executioner Chop (`\`)** shearing cleanly through lock/seal.
  3. **Greatsword:** Colossal two-handed **Overhead Monolith Smash** obliterating the barrier with a two-layer dust plume.
  4. **Spear:** Low-braced two-handed **Battering-Ram Lunge Thrust** punching dead-center through gate/seal.
  5. **Gauntlets:** Deep coiled boxer **Door-Blowing Straight Haymaker** firing a massive knuckle shock-cone tearing the gate/seal clean off its frame.
  6. **Bow:** Ferocious two-handed **Heavy Wooden Stave-Bash** smashing the bars/seal wide open (zero awkward point-blank arrow).
  7. **Throwing Daggers:** Blistering close-range **Twin-Dagger X-Cross Cleave (`X`)** carving straight across lock/seal in a bright hero-palette X-flare.
  8. **Wand:** Wrist-braced **Point-Blank Overcharge Blast** blowing gate/seal cleanly off its frame.
  9. **Tome:** Floating Tome snaps wide open, stamps an oversized **Point-Blank Breaching Glyph** onto gate/seal, and detonates it outward in one booming clap.
  10. **Astral Orb:** Open-palm **Point-Blank Gravity Implosion** slamming the pulsing Orb straight onto gate/seal (brief inward suck -> explosive outward breach).
- **Skip Rule:** Unskippable on a player's first clear per realm (`seenIntroOverworld` / `seenIntroNethercore`); `SPACE TO SKIP` unlocks after `0.5s` on all repeat runs.

### B. Staircase Archways (`$12 \times 6\text{px}$` `2:1` Steps After R10 & R20 Champions, Q38A)

- After R10/R20 `REWARD_MODAL` closes, the corridor transitions into a carved **Staircase Archway** whose masonry trim and first 6-8 steps **visibly blend architectural material & lighting into the upcoming chapter** (Prison cobble -> Keep ashlar + storm draft; Keep flagstone -> Sanctum gold-marble + stained-glass glow; Highspire slate -> Crimson obsidian; Mid-Tower iron -> floating violet chasm steps).
- Hero traverses discrete `$12 \times 6\text{px}$` ($\approx 26.6^\circ$) steps via `12 FPS` tread-stepping gait (smooth slope glide for `FloatingCaster`) with diagonal `snapPx()` camera pan (`+dx, -dy` UP in Overworld / `+dx, +dy` DOWN in Nethercore) and sparse heavy-step cascading tread grit, walking completely off-screen right as the `400ms` black curtain closes -> emerges off the final 3 steps straight into the new chapter's **`6.0s` Chapter Opening Walk** (black bars OFF, top-center gothic ribbon).

### C. Full `10-15s` R30 Victory Outros & Dimensional Weapon Dismissal (Q18A Custom, Q30A, v2.0 Sync)

Both R30 Outros play right after the Pinnacle's `~5.2s` shutdown and the hero's `VICTORY_FLOURISH`, giving hero and player genuine weight and emotional decompression before the _Escape Complete_ modal.

- **Universal R30 Dimensional Weapon Dismissal (`WeaponCue` Sync):** Right as the hero steps up to the colossal Citadel Gates or Tower Doors, their active weapon (and floating Tome/Orb — plus any Hybrid off-weapon, zero goofy dual-holster clutter) **cleanly glow-dissolves into nowhere** (`mainSlot = 'none', offSlot = 'none'`, hero-palette motes) so **both hands are completely free** for the `~2.5s` heavy two-handed push. Choosing `[KEEP RUNNING]` into Endless Chase cleanly Glow-Materializes their weapon back into `hand_main` on entry.

- **Overworld (`~12-14s`) — _The Unlocked Citadel Gates_ (Aurelius's Pride):**
  1. `0.0-2.0s`: Hero walks purposefully past Aurelius's collapsed plate and upright 3-prong halberd as the **colossal twin iron-and-gold Citadel Gates** scroll into frame — standing **completely unlocked** (Aurelius never imagined anyone reaching them). Bright silver-blue moonlight leaks fiercely through the center seam; hero's weapon glow-dissolves cleanly into nowhere as they reach the doors.
  2. `2.0-4.6s`: With both hands free, hero plants both boots and **pushes the monstrous iron-and-gold doors heavily open over `~2.5s`** (heavy grinding stone/iron rumble + `envImpulseSlots` wind gust whipping tattered cloak & golden cathedral dust outward).
  3. `4.6-6.2s`: Blinding bright moonlight floods across the marble floor revealing distant _Silverpine Wilds_ silhouettes; hero steps cleanly outside onto the threshold.
  4. `6.2-10.2s`: **`~4.0s` Decompression Beat** — triumphant warm lute-and-brass swell rises as the empty-handed hero drops their shoulders and breathes in the cool alpine night air under silver moonlight.
  5. `10.2-13.2s`: Hero **looks back once over their shoulder** at the looming Citadel behind them -> turns forward and **jogs steadily off-screen right into freedom** as the canvas fades smoothly to black -> _Escape Complete_ modal.

- **Nethercore (`~12-14s`) — _The Unsealing Tower Doors Into Sunset Ash_:**
  1. `0.0-2.0s`: Hero walks past Vaelor's collapsed robes and shattered moons as the **colossal obsidian Tower Base Doors** scroll in; with Vaelor fallen, the dim violet seal rings across the stone flicker and crack dead on approach while the hero's weapon glow-dissolves cleanly into nowhere.
  2. `2.0-4.6s`: With both hands free, hero plants boots and **heaves the raw dead-weight obsidian slab open over `~2.5s`** (grinding basalt rumble + rush of warm thermal mountain air swirling volcanic ash & cloak inward then outward).
  3. `4.6-6.2s`: **Indigo-to-burnt-orange next-day sunset light** pours across the purple chamber revealing smoking caldera peaks and distant magma ridges; hero steps outside onto the basalt ledge.
  4. `6.2-10.2s`: **`~4.0s` Decompression Beat** — sweeping dark-fantasy horn/organ-resolve chord swells as warm sunset rim light wraps the empty-handed hero's weathered armor amid slow drifting ash.
  5. `10.2-13.2s`: Hero **looks back once over their shoulder** at the dark Forbidden Tower -> turns forward and **jogs steadily off-screen right** toward _Ashen Caldera_ -> fade to black -> _Escape Complete_ modal.

### D. Curtainless `6.0s` Endless Cycle Crossfades (`R60 -> R61`, `R90 -> R91`, Q42A Custom)

- Entering Endless Chase at R31 transitions cleanly from _Escape Complete_ (`"THE HUNT CONTINUES"` -> weapon Glow-Materializes -> `6.0s` Chapter IV opening walk).
- Advancing across Endless cycles (`Cycle I -> Cycle II -> Cycle III+`) uses **ZERO black curtains**: runs a continuous **`6.0s` curtainless corridor walk** (black bars OFF) driven by a normalized `cycleBlendT` (`0 -> 1`) crossfade beneath the engraved top-center ribbon (`CYCLE II — SILVERPINE WILDS` / `ASHEN CALDERA`):
  - **Silverpine Wilds:** `Cycle I` = bright silver-blue full moon -> `Cycle II` = sharper pale-amber eclipse-rimmed moon + denser swirling mist -> `Cycle III+` = eerie **crimson-ringed blood moon** backlighting the spruce ridges.
  - **Ashen Caldera:** `Cycle I` = indigo-to-orange sunset -> `Cycle II` = deeper smoldering crimson-gold dusk + heavier falling ash -> `Cycle III+` = blazing **eclipse-orange ash-storm** with heightened distant volcanic rim glow.

---

## 5. Non-Battle Stages & Procedural Biome Acoustic Beds (Q35-Q37, Q43-Q44)

### A. Home Screen — Shuffled Campfire Roulette (`Q35A` Custom)

- **Backdrop (`$480 \times 270$`):** Moonlit Borderland Campfire Clearing — warm stone-ringed fire anchored center-right (`$worldX \approx 270$`, leaving the left third calm for title & buttons), backed by weathered gothic archway ruins and swaying spruce silhouettes under a starry indigo night sky.
- **Shuffled `recentClassIds` (`1-5` Played Heroes, Zero Filler):** On each Home mount, run a fresh **Fisher-Yates shuffle** across the 5 curated stone-ledge/log seat coordinates around the fire so the active `activeRun` hero never occupies a predictable "nearest" seat.
- **Shared Wear Camouflage:** Whenever an `activeRun` is paused in `disheveled` or `tattered` wear, **mirror that exact wear tier across all visible campfire heroes** so you cannot immediately tell at a glance who owns the active run.
- **Silent Reveal Beat (`CONTINUE`, Zero Dialogue):** Every hero runs a dedicated Home-only resting idle (strictly silent poses, zero dialogue bubbles). Clicking `CONTINUE` triggers a **`~450-550ms` silent reveal**: whichever shuffled hero owns the run smoothly rises into their unique weapon-ready stance (firelight flaring their `1px` rim while the others remain resting) as the black curtain sweeps into Battle.

### B. Briefing & Shop Stages (Q36A, Q37A)

- **Modular Gothic Armory Pedestal (`Step 1` & `Shop`):** Shared `$480 \times 270$` beveled stone dais on `FLOOR_Y`, twin flickering iron braziers, dark ashlar arch, rising dust motes, subtle category banner/sigil shift (`MELEE` / `RANGED` / `HYBRID`), hero-palette `lightBuf` floor rim on `150ms`-cooldown poke, and dimmed chained-padlock silhouette overlay for locked Shop Hybrids.
- **Animated Realm Thumbnails (`Step 2`):** Live `MasterClock`-driven `biome_renderer.ts` miniatures — _Overworld_ renders a torchlit _Ironkeep / Sanctum_ arch with swaying crimson banner and moonlit lancet window; _Nethercore_ renders a pure-nighttime _Astral Highspire_ observatory arch with rotating brass astrolabe ring and rising star motes.

### C. Procedural Biome Acoustic Beds (Q43A — Coupled to `windField(x, t)` Under `SFX` Bus)

| Chapter                     | Procedural Whisper-Quiet Acoustic Bed                                                               |
| :-------------------------- | :-------------------------------------------------------------------------------------------------- |
| **Prison of the Condemned** | Damp cellar draft + sparse water-drip plinks + faint distant chain clink                            |
| **Ironkeep Bastion**        | Low stone-hall wind + distant storm-rumble resonance + hearth brazier crackle                       |
| **Sanctum of Absolution**   | Hollow cathedral nave air + subtle swinging censer chain chime + soft brazier hush                  |
| **Silverpine Wilds**        | Crisp cool alpine wind rushing through pine boughs + faint nocturnal forest ambience                |
| **Astral Highspire**        | High-altitude whistling night wind + faint crystalline astrolabe hum + rare tiny static snap        |
| **Crimson Vaults**          | Deep sealed-stone resonance + slow muffled arcane pulse (synced to mortar veins) + soft candle hiss |
| **Chasm of Unknowing**      | Hollow abyssal wind drone + faint eerie harmonic void shimmer                                       |
| **Ashen Caldera**           | Deep subterranean volcanic rumble + warm thermal mountain wind + crisp crackling cinder hiss        |

_(Plus `~1.5s` moody regional chord swell on `6.0s` Chapter Title reveals and sweeping triumphant lute-brass / dark-organ resolve swells during the `10-15s` R30 Outros.)_

### D. `#devlab` World & Cutscene QA Rail (`Pass 2D`, Q44A)

Add clean inspection controls to `#devlab` for: **All 8 Biomes**, **Bay Tier (`REGULAR / TITAN / CHAMPION / PINNACLE`)**, **Chapter Walk (`6.0s` Overlay)**, **Stair Transition (`UP / DOWN`)**, **R1 Intro (10 Weapon Breaches) / R30 Outro (`10-15s` + Weapon Dismissal)**, **Biome Impulse / Sun & Moon (`FLARE / SNUFF`)**, **Endless Cycle (`C1 / C2 / C3` Crossfade)**, and **Coin Drop Burst** — verifying every biome and cutscene live at `2x` and via Playwright contact sheets before Pass `3A` menus wire in.

---

## 6. Engineering Appendix — Complete 15-State FSM Quit, Crash & Surrender Fallback Matrix

To guarantee **zero softlocks, zero lost progress, zero double-gold exploits, and zero Alt+F4 save-scumming** across both clean `Pause -> Save & Quit`, sudden kills (refresh, Alt+F4, mobile OS kill), and `Pause -> Abandon Run`, `SaveService` never serializes mid-animation frames.

### Core Persistence Invariants

1. **Atomic Commit-Before-Animate Law:** The exact millisecond `src/core/` resolves an outcome (`TurnResolution`, lethal `DOT_TICK`, `REWARD_MODAL` pick, `R30` clear, or confirmed `Abandon Run`), `SaveService` commits the resulting deterministic **Resume Anchor** (or deletes `activeRun` on Defeat/Surrender) to IndexedDB _before_ the visual animation completes.
2. **Idempotent Per-Wave Gold Banking (`lastPaidRound`):** Every wave's Runic Gold payout banks to `profile.runicGold` immediately on lethal commit guarded by monotonic `activeRun.lastPaidRound`. Coins are never lost if a player quits/surrenders early and never doubled on reload.
3. **6 Canonical Resume Anchors:** `R1_INTRO`, `POST_DRAFT_CORRIDOR`, `TURN_BOUNDARY`, `WAVE_CLEARED_DRAFT`, `PENDING_STAIRS`, `R30_OUTRO_PENDING`.

### Exact Quit / Crash Fallback Behavior Across All 15 Canonical `BattlePhase` States

| FSM State(s) on Quit / Crash                                                                                                    | Committed IndexedDB Anchor                                                               | Exact Reload Behavior (Zero Bugs, Zero Exploits)                                                                                                                                                                                                                    |
| :------------------------------------------------------------------------------------------------------------------------------ | :--------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **`INTRO`** _(R1 Cell / 4-Tether Break)_                                                                                        | `R1_INTRO`                                                                               | Replays the R1 weaponless intro cleanly (`SPACE TO SKIP` unlocked if realm intro already seen).                                                                                                                                                                     |
| **`CORRIDOR`** _(3.0s / 6.0s Chapter / 6.0s Cycle walk)_                                                                        | `POST_DRAFT_CORRIDOR(round: N)`                                                          | Resumes at start of Round `N`'s corridor walk preserving any `6.0s` Chapter/Cycle overlay flag — **never** repeats Round `N-1`.                                                                                                                                     |
| **`NAMEPLATE`**, **`ENEMY_INTRO`**                                                                                              | `POST_DRAFT_CORRIDOR(round: N)`                                                          | Resumes cleanly into Round `N`'s approach & nameplate (honoring `seenBossIntros` so seen bosses skip straight to Turn 1).                                                                                                                                           |
| **`TURN_STEP`**, **`DOT_TICK`** _(non-lethal)_, **`WEAPON_SWAP`**, **`PLAYER_TURN`**                                            | `TURN_BOUNDARY(round: N)`                                                                | Resumes on exact turn preserving HP, Shield, Guard, Combo, Statuses, `activeWeaponSlot`, once-per-battle flags, `rngState`, and **`lockedProblemSeed`** (identical equation, fresh solve clock).                                                                    |
| **`VERDICT_HOLD`**, **`ACTION_CINEMATIC`** _(both survive)_                                                                     | Next `TURN_BOUNDARY(round: N)` _(committed on resolve)_                                  | Post-hit HP/Shield/Status are already committed — Alt+F4 mid-Backlash or mid-Ultimate reloads cleanly into post-hit state (zero damage-dodging exploits).                                                                                                           |
| **`DOT_TICK`** _(lethal)_, **`ACTION_CINEMATIC`** _(lethal)_, **`DEATH_COLLAPSE`**, **`VICTORY_FLOURISH`** — **Enemy Defeated** | `WAVE_CLEARED_DRAFT(round: N)` _(or `R30_OUTRO_PENDING` at R30)_                         | Wave Runic Gold is already banked (`lastPaidRound = N`). Reload opens directly onto **`REWARD_MODAL`** (same 3 locked Sigils + redraw count) or **`Escape Complete`** at R30 — **never** repeats the fight, **never** loses or doubles gold.                        |
| **`DOT_TICK`** _(lethal)_, **`ACTION_CINEMATIC`** _(lethal)_, **`DEATH_COLLAPSE`** — **Hero Defeated**                          | **`activeRun` deleted immediately**                                                      | Prior cleared waves' Runic Gold is already safe in `profile.runicGold`. Reloading cannot resurrect a dead run; Home loads with `CONTINUE` cleared.                                                                                                                  |
| **`REWARD_MODAL`** _(Sigil Draft & Relic Pick)_                                                                                 | `WAVE_CLEARED_DRAFT(round: N)`                                                           | Reloads onto **`REWARD_MODAL`** with the exact same 3 rolled Sigils, `remainingRedraws`, and pending Champion Relic (zero draft re-roll exploits).                                                                                                                  |
| **`STAIRS`** _(R10 & R20 Champion Staircase)_                                                                                   | `PENDING_STAIRS(nextRound: 11 \| 21)` _(committed when R10/R20 `REWARD_MODAL` closes)_   | **Never repeats the Champion fight.** Chosen Sigil & Champion Relic are already applied; reload replays the `~2.2s` stair climb/descent smoothly into the next chapter's `6.0s` opening walk (then advances anchor to `POST_DRAFT_CORRIDOR`).                       |
| **`OUTRO`** _(R30 `10-15s` Gates/Doors & `Escape Complete`)_                                                                    | `R30_OUTRO_PENDING` _(Hard R30 Nightmare unseal + R30 gold already banked to `profile`)_ | **Never repeats Aurelius or Vaelor.** Quitting during the `10-15s` door push or modal reloads straight onto **`Escape Complete`** (`[CONCLUDE ESCAPE]` wipes `activeRun` -> Debrief `ESCAPED`; `[KEEP RUNNING]` commits `POST_DRAFT_CORRIDOR(31)` + Endless Relic). |

### Canonical `SURRENDERED` Contract & 15-State Surrender Fallback Hook (v2.0 Sync)

- **Universal `SURRENDERED` Verdict (R1-R30 & Endless R31+):** Triggering **`ABANDON RUN`** (2-step confirm inside Pause) deletes `activeRun` immediately on confirm, keeps all prior `lastPaidRound` Runic Gold safe in `profile.runicGold`, plays the hero's composed **`~1.85-2.0s` Weapon-Keyed Surrender Tableau** (black bars OFF — full per-weapon details in `WEAPON_CHOREOGRAPHY_BIBLE.md` v2.0 Section 9), and opens Debrief with universal status **`SURRENDERED`** (canonically explaining why heroes repeatedly end up back in chains, with an open v3 sequel hook).
- **Zero-Snap FSM Gating:**
  - **Disabled / Greyed Out in Pause:** `INTRO`, `CORRIDOR`, `STAIRS`, `DEATH_COLLAPSE`, `VICTORY_FLOURISH`, `OUTRO`.
  - **Immediate `~80ms` Smooth Blend -> Surrender Tableau:** `PLAYER_TURN`, `NAMEPLATE`, `ENEMY_INTRO`, `TURN_STEP`, `WEAPON_SWAP`, `REWARD_MODAL`, and non-lethal `DOT_TICK`.
  - **Queued Finish-Then-Yield (`pendingSurrender = true`):** `VERDICT_HOLD`, `ACTION_CINEMATIC` — lets the active strike/hop resolve cleanly back to home anchors (lethal takes priority if it kills either side), then smoothly blends (`~80ms`) into the Surrender Tableau with zero mid-air teleporting.
