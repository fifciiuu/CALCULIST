# CALCULIST — 15-Hero Roster, Ascended Skin Sets, Poses & Almanac Seeds Bible

> **Player-Facing & Codebase Title:** **`CALCULIST`** _(Studio: **Mathinik** | Canonical Domain Noun: **`Hero`** / `HeroId` / `heroes.ts` — queued for one clean mechanical `Pass 0-RENAME` before `Pass 2B-PHYS-1`)_
>
> **Status:** Production-Locked Reference (Batches 1-3 + Q22-A Split Complete — Ready for Notebook Source Lock & Planner `v2.6` Spec Consolidation)
>
> **Scope:** Authoritative visual, racial/skin-tone diversity, anatomical, Base vs. Ascended Skin Set, non-combat animation (Home Campfire, `CONTINUE` Reveal, `150ms` Pedestal Poke, Shop Unlock Flourish), `64x64` (`@2x`/`@4x`) 3-expression portrait, and 1-2 line Almanac lore-seed blueprint for all **15 launch Heroes** across Passes `2E-1..3`, `3A`, `3B`, and `3C`.

---

## 1. Global Roster, Diversity, Floating Melee & Portrait Laws

### A. Balanced Gender, Skin-Tone & Fantasy Race Precedent (All 15 Heroes)

Launch heroes read as **15 distinct individuals** with varied builds, tailoring, skin tones, and fantasy races — never 15 pale cloned hoods:

- **Gender & Silhouette Split:** **6 Masculine** (_Vagrant Bladesman_, _Flagellant Reaver_, _Bastion Warden_, _Cinder Apostate_, _Bloodforged Ravager_, _Vengeful Justiciar_) · **6 Feminine** (_Aether Lancer_, _Runefist Ascetic_, _Sanguine Scribe_, _Gallows Marksman_, _Nightblade Calculist_, _Spellblade Heretic_) · **3 Masked / Androgynous Enigmas** (_Blight Astrologer_, _Gilded Cutthroat_, _Void Architect_).
- **Non-Human Race Precedent (4 Fantasy Races Woven Across Both Base & Hybrid Tiers):**
  - **Diverse Humans (`10`):** Full spectrum of skin tones — deep warm ebony, obsidian-brown, rich dark brown, warm umber, sun-bronzed brown, scarred olive-tan, Mediterranean olive, pale steel-light, and cool ash-ivory (visible on hands, faces, cracked visors, and `64x64` / `256x256` portraits).
  - **Moon Elf (`Aether Lancer` — Base):** Sun-bronze skin, sharp pointed ears sweeping past her defector cowl, luminous silver-lit eyes.
  - **Blight-Touched Sylvan Druid (`Blight Astrologer` — Base):** Antler-twig brass-wrapped cowl peeking beneath moss-black hood, bark-scarred olive-jade hands (tied directly to _Silverpine Wilds_ lore).
  - **Ash-Skinned Dark Elf (`Spellblade Heretic` — Hybrid):** Charcoal-slate skin, pointed ears sweeping past her cracked iron halo-crown, silver-white hair, glowing indigo irises.
  - **Highborn Vampire (`Gilded Cutthroat` — Hybrid):** Porcelain-ash skin, crimson-gold slit eyes behind a Venetian antique-gold half-mask, subtle fangs bared on low-HP expressions.
  - **Star-Touched Ascendant Enigma (`Void Architect` — Capstone Hybrid):** Featureless star-flecked obsidian void face framed by orbiting brass geometry rings.

### B. Skeleton Archetype, `ArmorWeightTier` & Floating Melee Kinematics

- **Authentic Mapping (Non-Hovering Mages & Hovering Melee Both Allowed):**
  - **`HeavyBrute` + `plate` (`+25 kg`, `2` Heroes):** _Bastion Warden_, _Bloodforged Ravager_.
  - **`Humanoid` + `plate` (`+25 kg`, `2` Heroes):** _Vengeful Justiciar_, _Spellblade Heretic_ (half-plate).
  - **`Humanoid` + `medium` (`+10 kg`, `6` Heroes):** _Vagrant Bladesman_, _Flagellant Reaver_, _Aether Lancer_, _Gallows Marksman_, _Nightblade Calculist_, _Gilded Cutthroat_.
  - **`Humanoid` + `cloth` (`+0 kg`, `2` Heroes):** _Runefist Ascetic_, _Cinder Apostate_ _(grounded casters — proving mages do not have to float!)_.
  - **`FloatingCaster` + `cloth` (`+0 kg`, `3` Heroes):** _Sanguine Scribe_, _Blight Astrologer_, _Void Architect_.
- **Floating Melee Kinematics (`Void Architect` Spear & Rare Floating Melee Enemies):** Hovering melee rigs **never** execute awkward knee-bend sprints or grounded jumps. On melee approach (`laneT: 0 -> 1.0`), they **pitch forward into a predatory glide-lunge** (ankles trailing smoothly behind, parting biome dust via their repulsor wake), drive strikes through full torso/shoulder rotational torque, and glide cleanly back to `homeX` on their critically-damped hover spring.

### C. 6-Angle `64x64` Portraits, 3-Tier Emotional Escalation & `+3%` Wear Hysteresis Pointer

- **6 Distinct Camera Compositions (`64x64` Native -> `@2x` `128x128` / `@4x` `256x256` Dossier):** Distribute _Stoic 3/4 Profile_, _Over-the-Shoulder Glance_, _Low-Angle Authority_, _Shadowed Hood-Tilt_, _Piercing Direct Front Gaze_, and _High-Collar Side Profile_ across the cast so no two adjacent roster tiles feel like copy-paste mugshots.
- **Dynamic Emotional Escalation Across Wear Tiers (`portrait_cache.ts`):**
  - **`complete` (`> 65%` HP):** Composed, cold, measured expression.
  - **`disheveled` (`31% - 65%` HP):** Narrowed eyes, set jaw, tense battle-hardened focus + first armor/visor scuffs.
  - **`tattered` (`<= 30%` HP):** Fierce desperate glare, bared teeth/fangs, windswept hair, or blazing eyes peeking through shattered visors/masks.
- **Cross-Bible Wear Hysteresis Override Pointer _(Canonical Detail in `AUDIO_SEALS_AND_CONTROLS_BIBLE.md` v2.6 Sync Addendum)_:** Downward drops remain `<= 65%` (`disheveled`) and `<= 30%` (`tattered`). Upward healing uses a **`+3%` hysteresis buffer** (`tattered -> disheveled` at `>= 33%` HP; `disheveled -> complete` at `>= 68%` HP) tracked purely in-memory inside `src/presentation/` (zero `SaveService` bloat; fresh battle / resume initializes cleanly from raw `hp / maxHp`). Milestone Bosses who heal past `33%` visually repair back to `disheveled` while mechanical Desperation stays permanently latched.

---

## 2. Modular Skin Set Architecture, Ascended VFX Scaling & Zero-Overlap Navigation (`Q22-A`)

### A. Strict Naming Separation (`SkinSetDefinition` vs. Individual Skins vs. Standalones)

To prevent naming collisions as future skin bundles and standalone cosmetics grow, **Set Names**, **Character Skin Names**, and **Weapon Skin Names** are strictly distinct entities, and **standalone skins carry NO set name**:

```ts
export interface SkinSetDefinition {
  readonly setId: string;
  readonly setName: string; // Distinct theme title (e.g., "Ash-Crowned Regalia")
  readonly heroId: HeroId;
  readonly characterSkinId: string; // Distinct hero look name (e.g., "Ash-Crowned Duelist")
  readonly weaponSkinIds: readonly string[]; // 1 for Base Heroes, 2 (Slot A + B) for Hybrids
  readonly source: "ascended_r30" | "shop_bundle";
}

export interface CharacterSkinDef {
  readonly id: string;
  readonly name: string; // Shown directly; NEVER shares string with setName
  readonly heroId: HeroId;
  readonly setId?: string; // OMITTED for standalone skins created on a whim (zero set label!)
  readonly tier: "base" | "ascended" | "premium";
  readonly vfxTier: "standard" | "ascended";
}

export interface WeaponSkinDef {
  readonly id: string;
  readonly name: string; // Distinct blade/catalyst name
  readonly weaponType: WeaponType;
  readonly heroId?: HeroId; // Optional hero lock or shared weapon skin
  readonly setId?: string; // OMITTED for standalone weapon skins (zero set label!)
  readonly tier: "base" | "ascended" | "premium";
  readonly vfxTier: "standard" | "ascended";
}
```

- **Independent Mix-and-Match Slots (`SaveService` per Hero):** Every Hero persists `equippedCharacterSkinId` and `equippedWeaponSkinIds` (separate Slot A and Slot B on Hybrids). Players can freely equip an Ascended Character with a Base weapon, a Base Character with an Ascended weapon, or mix standalone skins.
- **Base Look Deliberate Headroom:** Default `R1-R30` Base looks use grounded escapee gear and canonical Base Weapon silhouettes so earning the Ascended Skin Set on an R30 clear feels like a true prestige leap.

### B. Ascended VFX & Lingering Silhouette Trail Multiplier (`vfxTier === 'ascended'`)

Equipping an **Ascended Character Skin** or **Ascended Weapon Skin** upgrades combat presentation cleanly above Base gear while preserving `$480 \times 270$` silhouette clarity and black-core Heresy contrast:

- **Brighter & Bigger FX (`~15-20%` Scale Bump):** Wider 2.5D slash smears, shock-rings, and rune bursts + hotter `lightBuf` outer rim bloom (strictly clamped to `globalAlpha <= 0.72`) — **including amplified `OBSIDIAN_CRIMSON` Heresy lightning forks, glare vertices, and detonation rings**.
- **Longer Lingering Silhouette Trails (Independent Per Slot):**
  - _Ascended Weapon Skin equipped:_ Extends `WeaponTipTrailBuffer` ribbon fade and boosts weapon-swing velocity motion blur from `1-2` to **`2-3` crisp lingering stepped pixel echoes**.
  - _Ascended Character Skin equipped:_ Boosts sprint dash, back-hop, acrobatic flip, and `eclipse_warp_strips` body trails to **`2-3` lingering stepped silhouette echoes** with subtle hero-palette rim tint.

### C. R30 Ascended Unlock Ceremony & Instant `EQUIP` / `CLAIM`

- **Unlock Rule:** Clearing **Round 30 on ANY difficulty** (Overworld or Nethercore) with a Hero permanently unlocks that Hero's full **Ascended Skin Set** (Character Skin + Weapon Skin(s)).
- **Zero-Miss Presentation:**
  - If choosing **`KEEP RUNNING`** (Endless Chase) on first R30 clear with that Hero: Pops a dedicated **Ascended Skin Set Unlocked Modal** _strictly BEFORE_ the R30 Pinnacle Relic Modal, offering **`EQUIP`** (immediately equips the full Ascended Set for R31 Endless!) or **`CLAIM`** (adds to collection keeping current skins).
  - If choosing **`CONCLUDE ESCAPE`**: Displays the Ascended Skin Set unlock showcase card directly on **Debrief** with **`EQUIP`** / **`CLAIM`** so players who don't enter Endless still celebrate and equip their unlock cleanly.

### D. Zero-Overlap 3-Role Navigation Split (`HEROES` · `SHOP` · 4-Tab `CODEX` — Q22-A Locked)

Supersedes `PROPOSAL_UI_AND_HUD.md` Section 6's 5-tab Codex and Briefing quick-skin ideas so zero screens duplicate one another:

1. **`HEROES` (Roster, Almanac & Wardrobe Hub):** Houses all 15 Heroes — live `$480 \times 270$` pedestal, spammable `150ms` pokes, **`[ COMBAT ]`** stats/passive, **`[ ALMANAC ]`** 3-paragraph biography, and **`[ SKINS ]`** independent Character + Weapon A/B mix-and-match equipper. Locked Hybrids display dimmed/chained on the pedestal with a single **`SHOP`** button (strictly `"SHOP"`, never `"VIEW IN SHOP"`) jumping straight to that Hybrid in Shop.
2. **`SHOP` (Buy-Only Storefront + Instant Post-Buy `EQUIP` / `CLAIM`):** Tab 1 **`HEROES`** (5 Hybrids + future heroes), Tab 2 **`SKINS`** (future themed Skin Sets & standalone skins). Zero wardrobe browsing clutter — and right after completing a purchase (and watching the `~1.1s` chain-shatter celebration), players can hit **`EQUIP`** right then and there (globally updating Briefing/Home/Heroes immediately for effortless mass-buying!) or **`CLAIM`** (bank without swapping).
3. **`CODEX` (Pure 4-Tab World, Rules & Controls Reference — Zero Heroes Tab):**

- **`PURSUERS`** (all 60 enemies + Almanac + Move List)
- **`RELIQUARY`** (Major Relics, 12 Covenants, `[LONE]` Sigils)
- **`AFFLICTIONS`** (`BASE DOTS` + cross-highlighted `6 FUSION DOTS` + Hard CC / Debuffs / Crit Buffs)
- **`FORMULA GRIMOIRE`** (Overworld math tips, live `8/12-BIT` `BIN/DEC/HEX` converter, **plus the dedicated Controls & Keybinds Reference** replacing forced first-run onboarding popups).

4. **Briefing Step 1:** Clean Hero selection only (**zero `[ SKINS ]` shortcut pill on Briefing**); reflects whatever Character/Weapon skins are currently equipped via `HEROES` or post-purchase `EQUIP`.

---

## 3. Master 15-Hero Ascended Skin Set Naming Matrix (Zero Duplicate Names)

| \#  | Hero Name (`HeroId`)                              | Ascended **Set Name**       | Ascended **Character Skin**        | Ascended **Weapon Skin(s)**                                    |
| :-- | :------------------------------------------------ | :-------------------------- | :--------------------------------- | :------------------------------------------------------------- |
| 1   | **Vagrant Bladesman** (`vagrant_bladesman`)       | _Ash-Crowned Regalia_       | _Ash-Crowned Duelist_              | _Gale-Fullered Longsword_                                      |
| 2   | **Flagellant Reaver** (`flagellant_reaver`)       | _Penitent Ironwork_         | _Iron Penitent_                    | _Chain-Bound Headsman_                                         |
| 3   | **Bastion Warden** (`bastion_warden`)             | _Bulwark of the Breach_     | _Cathedral Bulwark_                | _Fortress Runeslab_                                            |
| 4   | **Aether Lancer** (`aether_lancer`)               | _Astral Defector's Panoply_ | _Star-Pierced Defector_            | _Cobalt Star-Halberd_                                          |
| 5   | **Runefist Ascetic** (`runefist_ascetic`)         | _Vestments of the Mantra_   | _Gilded Mantra_                    | _Temple-Script Cestus_                                         |
| 6   | **Cinder Apostate** (`cinder_apostate`)           | _Heresy of the Pyre_        | _Pyre Heretic_                     | _Brazier-Heart Catalyst_                                       |
| 7   | **Sanguine Scribe** (`sanguine_scribe`)           | _Crimson Audit Trappings_   | _Archivist of Crimson Ink_         | _Gilded Blood-Codex_                                           |
| 8   | **Gallows Marksman** (`gallows_marksman`)         | _Nightwatch Huntsman Kit_   | _Moonlit Huntswoman_               | _Raven-Horn Reflex Bow_                                        |
| 9   | **Nightblade Calculist** (`nightblade_calculist`) | _Zero-Second Shroud_        | _Zero-Second Phantom_              | _Mirror-Crescent Stilettos_                                    |
| 10  | **Blight Astrologer** (`blight_astrologer`)       | _Pestilent Orrery Garb_     | _Plague-Star Herald_               | _Armillary Blight-Sphere_                                      |
| 11  | **Spellblade Heretic** (`spellblade_heretic`)     | _Umbral Theorem Vesture_    | _Sovereign of Forbidden Script_    | A: _Runescribed Eclipse Blade_ · B: _Star-Clasped Grimoire_    |
| 12  | **Gilded Cutthroat** (`gilded_cutthroat`)         | _Aristocrat's Blood-Mint_   | _Sovereign of the Gilded Fang_     | A: _Bullion Fang Stilettos_ · B: _Amethyst Sovereign Wand_     |
| 13  | **Bloodforged Ravager** (`bloodforged_ravager`)   | _Crucible Warplate_         | _Crucible Juggernaut_              | A: _Slag-Vein Executioner_ · B: _Molten Anvil Gauntlets_       |
| 14  | **Vengeful Justiciar** (`vengeful_justiciar`)     | _Seraphic Wrath Panoply_    | _Alabaster Seraph of Wrath_        | A: _Ivory Judgment Broadblade_ · B: _Winged Seraphic Greatbow_ |
| 15  | **Void Architect** (`void_architect`)             | _Unwritten Axiom Array_     | _Sovereign of the Unwritten Axiom_ | A: _Twin-Prong Starlight Lance_ · B: _Singularity Crown Orb_   |

---

## 4. Detailed Roster — The 10 Free Base Heroes (Passes `2E-1` & `2E-2`)

### 1. **Vagrant Bladesman** (`vagrant_bladesman` — Sword · `PHYS`)

- **Identity:** Masculine Human | Scarred olive-tan skin | `Humanoid / medium` | Palette: Cold Steel Silver (`#cbd5e1`) + `wind_ribbons`.
- **Base vs. Ascended (_Ash-Crowned Regalia_):** **Base** = tattered slate cloak, single rusted left pauldron, plain notched iron longsword. **Ascended (_Ash-Crowned Duelist_ + _Gale-Fullered Longsword_)** = twin fluted silver-steel wolf pauldrons, crimson-lined mantle, gleaming wind-etched silver fuller longsword.
- **Portrait (`Low-Angle 3/4`):** `complete` weathered calm -> `disheveled` scarred grimace -> `tattered` furious side-glare through torn hood.
- **Non-Combat Poses:** **Campfire** = whetting sword edge slowly with a stone shard. **Reveal (`~500ms`)** = flicks whetstone aside, snaps blade upright into two-handed guard. **Poke (`150ms`)** = crisp half-draw thumb-ring metallic _shing_ off crossguard.
- **Almanac Lore Seed:** A disgraced border-watch swordsman who tallied enemy formations on fenceposts before realizing his own counts were treason; fights like a stray hound who refuses to stop moving.

### 2. **Flagellant Reaver** (`flagellant_reaver` — Axe · `PHYS`)

- **Identity:** Masculine Human | Weathered Mediterranean olive skin | `Humanoid / medium` | Palette: Cold Steel Core + Rusty Oxblood-Iron (`#b91c1c`) + `ember_soot`.
- **Base vs. Ascended (_Penitent Ironwork_):** **Base** = bare chain-wrapped forearms, rusted iron penitent collar, spiked mask, crude bearded iron axe. **Ascended (_Iron Penitent_ + _Chain-Bound Headsman_)** = seared dark-iron rib-harness, glowing ember-forged spiked crown-mask, notched oxblood-steel executioner axe wrapped in glowing chain links.
- **Portrait (`Piercing Direct Front Gaze`):** `complete` hollow stoic mask -> `disheveled` narrowed eyes behind iron slits -> `tattered` blazing red-lit glare through split iron mask.
- **Non-Combat Poses:** **Campfire** = sitting hunched, pulling forearm chains taut between scarred knuckles. **Reveal** = stomps upright, hefting bearded axe onto chest cradle. **Poke** = rattles forearm chains with a single thudding shoulder knock of the haft.
- **Almanac Lore Seed:** Formerly an Inquisition debt-collector who carved interest tallies into his own iron collar until he turned the ledger on his masters; welcomes pain because it proves his numbers still balance.

### 3. **Bastion Warden** (`bastion_warden` — Greatsword · `PHYS`)

- **Identity:** Masculine Human | Scarred pale steel-light skin beneath visor | `HeavyBrute / plate` | Palette: Smoky Charcoal-Iron (`#94a3b8`) + `forge_sparks`.
- **Base vs. Ascended (_Bulwark of the Breach_):** **Base** = battered charcoal-steel sallet helm, square riveted pauldrons, torn navy-gray tabard, plain heavy iron slab. **Ascended (_Cathedral Bulwark_ + _Fortress Runeslab_)** = lion-crested fluted silver-plate helm with twin iron brow-guards, gilded-steel mantle cloak, massive runic-channel fortress greatsword.
- **Portrait (`Low-Angle Authority`):** `complete` immovable visor shadow -> `disheveled` dented brow plate darkening -> `tattered` shattered half-sallet exposing bloodied stoic brow & clenched jaw.
- **Non-Combat Poses:** **Campfire** = seated heavily on stone slab, gauntlets stacked atop planted greatsword pommel. **Reveal** = heaves buried slab cleanly out of earth in one grounded surge. **Poke** = slams armored heel down and gives the massive flat of the blade a dull, resonant iron knock.
- **Almanac Lore Seed:** A fortress gate-captain imprisoned for refusing to lower the portcullis on fleeing commoners; treats every duel like holding a crumbling bridge alone until dawn.

### 4. **Aether Lancer** (`aether_lancer` — Spear · `MAGIC`)

- **Identity:** Feminine **Moon Elf** | Sun-weathered bronze skin, pointed ears, silver-lit eyes | `Humanoid / medium` | Palette: Pale Ice-Cobalt (`#38bdf8` / `#1d4ed8`) + `star_shards`.
- **Base vs. Ascended (_Astral Defector's Panoply_):** **Base** = pointed inquisitor-defector cowl, silver shoulder mantle, banded indigo tunic, plain leaf-bladed iron spear + frayed ribbon. **Ascended (_Star-Pierced Defector_ + _Cobalt Star-Halberd_)** = silver-crest open circlet over braided pale hair, layered cobalt-and-silver cuirass, gleaming star-forged halberd-lance trailing twin luminous ribbons.
- **Portrait (`Over-the-Shoulder Glance`):** `complete` cool detached poise -> `disheveled` sharp focused scowl -> `tattered` fierce windswept hair & glowing cobalt eye-flash.
- **Non-Combat Poses:** **Campfire** = seated cross-legged tying an indigo ribbon cleanly around her spear's cross-lug. **Reveal** = spins shaft crisply upright and drops straight into low piercing stance. **Poke** = snaps iron butt lightly onto stone, sending a tiny pale-cobalt star glint up the tip.
- **Almanac Lore Seed:** An elite Moon-Elf Sanctum outrider who mapped ley-line angles for the Order until she realized the Grand Inquisitor was rigging the math to burn her home parish; fast, precise, and ice-cold under pressure.

### 5. **Runefist Ascetic** (`runefist_ascetic` — Gauntlets · `MAGIC`)

- **Identity:** Feminine Human | Deep warm ebony skin | `Humanoid / cloth` _(grounded mage!)_ | Palette: Pale Gold-Ivory (`#f59e0b` / `#fef3c7`) + `rune_motes`.
- **Base vs. Ascended (_Vestments of the Mantra_):** **Base** = cloth-bandaged forearms etched with dim script, sleeveless charcoal monk robes, wooden prayer beads, linen blindfold, riveted iron knuckle-guards. **Ascended (_Gilded Mantra_ + _Temple-Script Cestus_)** = layered ivory-and-bronze monastic vestments, floating amber prayer-bead halo behind shoulders, carved script-glowing bronze-and-ivory temple gauntlets.
- **Portrait (`High-Collar Side Profile`):** `complete` serene monastic stillness -> `disheveled` set jaw, furrowed brow beneath blindfold -> `tattered` torn blindfold revealing one piercing gold-lit eye & bared teeth.
- **Non-Combat Poses:** **Campfire** = meditating upright in lotus stance, quietly clicking prayer beads between plated thumbs. **Reveal** = uncoils into tight boxer stance rolling both shoulders as gold-ivory script flares on her knuckles. **Poke** = crisp twin chest-level knuckle tap throwing 4-5 warm gold-ivory sparks.
- **Almanac Lore Seed:** A blindfolded cloister calculator who memorized entire prime tables by tapping rhythms against stone pillars; broke her vow of silence only when the Inquisition smashed her abbey's abacus.

### 6. **Cinder Apostate** (`cinder_apostate` — Wand · `MAGIC`)

- **Identity:** Masculine Human | Soot-dusted warm brown skin | `Humanoid / cloth` _(grounded mage!)_ | Palette: Crackling Ember-Orange (`#f97316`) + `ember_soot`.
- **Base vs. Ascended (_Heresy of the Pyre_):** **Base** = charred ash-gray acolyte robe, cracked brass hip censer, wide soot-stained hood, gnarled charred-wood wand. **Ascended (_Pyre Heretic_ + _Brazier-Heart Catalyst_)** = ember-trimmed obsidian vestments, twin smoking brass shoulder-censers, ornate scorched-iron and amber-crystal catalyst wand.
- **Portrait (`Shadowed Hood-Tilt`):** `complete` dry amused shadow beneath hood -> `disheveled` orange firelight flickering across tense smirk -> `tattered` hood torn back showing wild soot-streaked glare.
- **Non-Combat Poses:** **Campfire** = leaning forward prodding the campfire logs with his wand tip, coaxing tiny spark whorls. **Reveal** = whips wand up in tight ember flourish snapping hood shadow over brow. **Poke** = lazy wrist flick snapping a single crackling orange cinder-pop off the tip.
- **Almanac Lore Seed:** A cathedral book-burner who read the forbidden equations before tossing them into the brazier; wears soot like cologne and laughs loudest when the math gets dangerously hot.

### 7. **Sanguine Scribe** (`sanguine_scribe` — Tome · `MAGIC`)

- **Identity:** Feminine Human | Warm umber brown skin | `FloatingCaster / cloth` | Palette: Warm Gold Core + Burgundy-Rose (`#be123c` / `#fbbf24`) + `ink_drops`.
- **Base vs. Ascended (_Crimson Audit Trappings_):** **Base** = burgundy leather scholar's mantle, round brass spectacles, ink-vial belt, plain leather-bound chained Tome. **Ascended (_Archivist of Crimson Ink_ + _Gilded Blood-Codex_)** = high-collared velvet-burgundy & antique-gold cathedral robe, glowing crimson monocle-sigil, ornate gold-clasped floating grimoire trailing luminous ribbon bookmarks.
- **Portrait (`Stoic 3/4 Profile`):** `complete` clinical calm behind spectacles -> `disheveled` adjusting spectacles tensely -> `tattered` one cracked lens flashing burgundy-gold fury.
- **Non-Combat Poses:** **Campfire** = hovering low over a stone, dipping a quill into her belt vial to annotate her floating Tome. **Reveal** = snaps quill away as Tome whips wide open into combat hover. **Poke** = crisp two-finger flick snapping 3 glowing crimson-gold pages loudly forward.
- **Almanac Lore Seed:** A meticulous royal auditor jailed for refusing to falsify casualty ledgers; treats combat like red-inking an incompetent clerk's homework — calm, clinical, and deeply insulted by sloppy arithmetic.

### 8. **Gallows Marksman** (`gallows_marksman` — Bow · `PHYS`)

- **Identity:** Feminine Human | Rich dark brown skin | `Humanoid / medium` | Palette: Taut Ivory-Silver (`#e5e7eb`) + `wind_ribbons`.
- **Base vs. Ascended (_Nightwatch Huntsman Kit_):** **Base** = weathered wide-brimmed hunter's hat, dark-olive hooded half-cape, simple yew recurve warbow. **Ascended (_Moonlit Huntswoman_ + _Raven-Horn Reflex Bow_)** = silver-buckled tri-cornered witch-hunter hat with pale raven feather, layered slate-and-silver longcoat, carved horn-and-steel reflex warbow.
- **Portrait (`Over-the-Shoulder Glance`):** `complete` unreadable shadow under hat brim -> `disheveled` dead-eyed marksman squint -> `tattered` hat brim torn/tilted exposing fierce narrowed hunter glare.
- **Non-Combat Poses:** **Campfire** = seated on a log checking the straightness of an imaginary arrow shaft along her sightline before dismissing the spark. **Reveal** = rises cleanly, raising recurve stave as silver-white arrow condenses onto rest. **Poke** = plucks taut bowstring once with a crisp 3-frame vibration wave and resonant gutstring _thrum_.
- **Almanac Lore Seed:** A hangman's daughter who learned wind-drop and trajectory by shooting frayed nooses cleanly in half from the treeline; speaks rarely and measures every boss solely in yards and ribs.

### 9. **Nightblade Calculist** (`nightblade_calculist` — Throwing Daggers · `PHYS`)

- **Identity:** Feminine Human | Cool pale ash-ivory skin | `Humanoid / medium` | Palette: Icy Slate-Silver (`#e2e8f0` / `#64748b`) + `frost_shards`.
- **Base vs. Ascended (_Zero-Second Shroud_):** **Base** = fitted midnight-charcoal leather, iron-buckled bandolier, simple cloth lower-face scarf, plain twin iron throwing knives. **Ascended (_Zero-Second Phantom_ + _Mirror-Crescent Stilettos_)** = sleek frost-silver trimmed shadow-coat with split twin-tail scarf, etched silver half-visor across nose bridge, crescent-notched mirror-steel throwing blades.
- **Portrait (`High-Collar Side Profile`):** `complete` poised predatory glance -> `disheveled` sharp icy eyes narrowing over scarf -> `tattered` scarf ripped loose revealing cold, lethal grin.
- **Non-Combat Poses:** **Campfire** = perched crouched on a rock, flipping a single summoned frost-silver dagger lazily end-over-end. **Reveal** = catches spinning knife mid-air in reverse grip dropping into coiled assassin crouch. **Poke** = blistering two-hand twin-blade cross-flick throwing icy silver sparks.
- **Almanac Lore Seed:** A clockwork-obsessed cutpurse who timed cathedral guard rotations down to the half-second until the Order locked her in the deepest oubliette; treats the solve timer as a personal insult to beat.

### 10. **Blight Astrologer** (`blight_astrologer` — Astral Orb · `MAGIC`)

- **Identity:** Masked/Enigmatic **Blight-Touched Sylvan Druid** | Bark-scarred olive-jade hands, antler-twig brass-wrapped cowl peeking beneath moss-black hood | `FloatingCaster / cloth` | Palette: Chartreuse-Verdigris (`#84cc16` / `#14532d`) + `blight_spores`.
- **Base vs. Ascended (_Pestilent Orrery Garb_):** **Base** = deep moss-black hooded cloak with subtle twig-antler cowl tips, dull brass crescent collar, plain cracked glass orb swirling with chartreuse mist. **Ascended (_Plague-Star Herald_ + _Armillary Blight-Sphere_)** = high-crested verdigris-and-obsidian celestial druid robe, rotating miniature brass-and-emerald armillary halo behind shoulders, faceted planetary-ringed blight orb.
- **Portrait (`Shadowed Hood-Tilt`):** `complete` serene eerie hood shadow -> `disheveled` glowing chartreuse eye-dots sharpening -> `tattered` hood torn exposing pale star-marked wooden druid mask & blazing verdigris eyes.
- **Non-Combat Poses:** **Campfire** = hovering silently with knees tucked, orbiting cracked glass orb slowly around shadowed face. **Reveal** = unfurls sleeves wide as orb snaps sharply forward into palm orbit with chartreuse spore pulse. **Poke** = lazy circular finger twirl splitting orb into a `300ms` hovering triangle pulse before snapping back.
- **Almanac Lore Seed:** A plague-ward sylvan stargazer from the deep _Silverpine_ borderlands who predicted eclipses and rot from the same tarnished brass chart; neither the Inquisition nor the other prisoners have ever seen beneath their moss-black hood.

---

## 5. Detailed Roster — The 5 Shop Hybrid Heroes (Pass `2E-3`)

_(Hybrids visibly sling their inactive weapon on `back_holster` at `0.68x` scale with damped strap sway, alternate Weapon A & B on `150ms` pedestal pokes, and perform a bespoke `~750ms` dual-weapon Unlock Flourish right after their Shop padlock/chains shatter.)_

### 11. **Spellblade Heretic** (`spellblade_heretic` — `350 RG` · Sword + Tome · `PHYS + MAGIC`)

- **Identity:** Feminine **Ash-Skinned Dark Elf** | Charcoal-slate skin, pointed ears sweeping past cracked iron halo-crown, silver-white hair, glowing indigo irises | `Humanoid / plate` (half-plate) | Palette: Arcane Indigo-Silver (`#818cf8`) + `rune_motes`.
- **Base vs. Ascended (_Umbral Theorem Vesture_):** **Base** = half-plate iron breastplate over tattered midnight surcoat, plain iron longsword + bound spellbook. **Ascended (_Sovereign of Forbidden Script_ + _Runescribed Eclipse Blade_ / _Star-Clasped Grimoire_)** = silver-filigreed eclipse cuirass with floating indigo scripture ribbons, rune-fullered crystal-steel longsword + star-clasped floating grimoire.
- **Portrait (`Stoic 3/4 Profile`):** `complete` aristocratic elven poise -> `disheveled` glowing indigo eyes narrowing -> `tattered` cracked halo-crown & fierce bared-fang scowl.
- **Non-Combat Poses:** **Campfire** = sitting upright reading hovering Tome while resting one palm on planted sword pommel. **Reveal** = snaps Tome shut into off-shoulder hover and draws Sword into guard. **Pokes (A/B):** _Sword_ = crisp one-hand indigo glint twirl; _Tome_ = snaps pages open puffing indigo rune motes. **Shop Unlock (`~750ms`):** Chains shatter -> snaps Tome open -> `85ms` quick Glow-Swap draws Sword in sweeping steel-indigo arc.
- **Almanac Lore Seed:** An umbral-elf court duelist exiled from the outer marches for inscribing combat geometry directly onto her own blade; refuses to separate steel from theorem.

### 12. **Gilded Cutthroat** (`gilded_cutthroat` — `600 RG` · Throwing Daggers + Wand · `PHYS + MAGIC`)

- **Identity:** Masked/Enigmatic **Highborn Vampire** | Porcelain-ash skin, crimson-gold slit eyes behind Venetian antique-gold half-mask, subtle fangs on low-HP grimaces | `Humanoid / medium` | Palette: Royal Plum-Violet + Antique Brass-Gold (`#a855f7` / `#d97706`) + `gold_dust`.
- **Base vs. Ascended (_Aristocrat's Blood-Mint_):** **Base** = antique-gold Venetian half-mask, deep plum velvet coat with tarnished brass trim, plain iron knives + bone wand. **Ascended (_Sovereign of the Gilded Fang_ + _Bullion Fang Stilettos_ / _Amethyst Sovereign Wand_)** = jeweled crown-filigree mask with high velvet collar, gold-embroidered cloak dripping antique-gold motes, gold-inlaid stiletto daggers + amethyst-capped gold scepter-wand.
- **Portrait (`Over-the-Shoulder Glance`):** `complete` cool amused aristocratic tilt -> `disheveled` narrowed crimson eyes -> `tattered` cracked gold mask revealing cold fanged snarl.
- **Non-Combat Poses:** **Campfire** = reclining casually against a stone, balancing a dagger upright on one gloved fingertip while wand glows faintly at hip. **Reveal** = snaps blade into reverse grip with trail of antique-gold dust. **Pokes (A/B):** _Daggers_ = brass-white twin fan-snap; _Wand_ = arrogant wrist-flick tossing a tiny plum-gold spark puff. **Shop Unlock (`~750ms`):** Chains shatter -> bows mockingly with flourish of gold dust -> twin Glow-Swap flipping Daggers to Wand.
- **Almanac Lore Seed:** A centuries-old crimson noble arrested not for feeding, but for laundering Inquisition tithes through impossible compound interest; treats every duel like an evening parlor game.

### 13. **Bloodforged Ravager** (`bloodforged_ravager` — `900 RG` · Axe + Gauntlets · `PHYS + TRUE`)

- **Identity:** Masculine Giant-Blooded Human | Deep obsidian-brown forge-scarred skin along forearms & throat | `HeavyBrute / plate` | Palette: Molten Forge-Amber / Slag-Bronze (`#f59e0b` / `#ea580c`) + `forge_sparks`.
- **Base vs. Ascended (_Crucible Warplate_):** **Base** = horned blackened-iron greathelm, heavy chain mantle, plain notched iron axe + dark plated gauntlets. **Ascended (_Crucible Juggernaut_ + _Slag-Vein Executioner_ / _Molten Anvil Gauntlets_)** = twin-horned volcanic-iron crown-helm venting live amber heat haze, slag-veined magma breastplate, glowing crucible-edge executioner axe + molten-knuckle anvil gauntlets.
- **Portrait (`Piercing Direct Front Gaze`):** `complete` furnace-dark imposing helm -> `disheveled` amber heat rising behind visor -> `tattered` split helm horn & ferocious white-hot glare.
- **Non-Combat Poses:** **Campfire** = seated heavily over fire, holding both plated gauntlets directly into flames to temper the iron. **Reveal** = stands with ground-thudding stomp as axe Glow-Materializes straight across his chest cradle. **Pokes (A/B):** _Axe_ = heavy two-hand shoulder slam throwing orange sparks; _Gauntlets_ = violent molten fist-crack sending forge embers outward. **Shop Unlock (`~750ms`):** Chains shatter -> smashes both molten gauntlets together -> quick Glow-Swap hefts glowing axe overhead.
- **Almanac Lore Seed:** A master smelter who forged the Citadel's own prison bars before realizing furnace ratios could temper living bone and steel alike; never cools down once the fight starts.

### 14. **Vengeful Justiciar** (`vengeful_justiciar` — `1,200 RG` · Greatsword + Bow · `PHYS + TRUE`)

- **Identity:** Masculine Human | Sun-bronzed / warm-brown weathered jaw & scarred brow beneath winged helm | `Humanoid / plate` | Palette: Blinding Alabaster + Penitent Rose-Gold (`#fff1f2` / `#f43f5e`) + `star_shards`.
- **Base vs. Ascended (_Seraphic Wrath Panoply_):** **Base** = weathered ivory-and-iron winged helm, crimson penitent scarf, plain heavy iron slab + yew warbow. **Ascended (_Alabaster Seraph of Wrath_ + _Ivory Judgment Broadblade_ / _Winged Seraphic Greatbow_)** = pristine bone-white and rose-gold seraphic winged helm with long twin crimson battle-ribbons, engraved alabaster cuirass, radiant ivory-veined cathedral greatsword + iron-winged gilded greatbow.
- **Portrait (`Low-Angle Authority`):** `complete` austere cathedral vigil -> `disheveled` cold unforgiving brow shadow -> `tattered` shattered ivory wing exposing bloodied determined glare.
- **Non-Combat Poses:** **Campfire** = kneeling upright in silent vigil beside fire, crimson scarf stirring in wind, hands folded over greatsword hilt. **Reveal** = rises smoothly, hefting slab into trailing Marcus stance as rose-gold aura rings his boots. **Pokes (A/B):** _Greatsword_ = sharp vertical hilt-check glint; _Bow_ = brief rose-white phantom arrow condense-and-release pulse. **Shop Unlock (`~750ms`):** Chains shatter -> drives Greatsword cleanly into dais -> quick Glow-Swap draws Greatbow skyward in rose-gold flash.
- **Almanac Lore Seed:** Once the Order's highest executioner until he audited the Grand Inquisitor's own decrees and found them fraudulent; hunts his former brothers with cold, liturgical precision.

### 15. **Void Architect** (`void_architect` — `1,500 RG` · Spear + Astral Orb · `MAGIC + TRUE` — Capstone)

- **Identity:** Masked/Enigmatic **Star-Touched Ascendant** | Featureless star-flecked void face beneath orbiting brass geometry rings | `FloatingCaster / cloth` _(floating melee Spear uses predatory forward hover-pitch glide-lunge!)_ | Palette: Monochrome Starlight + Deep Abyssal Violet (`#f8fafc` / `#4c1d95`) + `rune_motes` / `star_shards`.
- **Base vs. Ascended (_Unwritten Axiom Array_):** **Base** = tall obsidian miter-hood, starry-black mantle, 3 tarnished brass triangles, plain iron spear + eclipsed dark orb. **Ascended (_Sovereign of the Unwritten Axiom_ + _Twin-Prong Starlight Lance_ / _Singularity Crown Orb_)** = towering fractured-crown astronomical cowl with floating geometric halo rings, constellation-lined abyssal mantle, twin-pronged geometric starlight lance + ringed void-eclipse singularity orb.
- **Portrait (`Piercing Direct Front Gaze`):** `complete` impassive cosmic geometry -> `disheveled` brass halo triangles accelerating -> `tattered` miter-hood torn revealing blinding starlight-violet geometric eye-sigil.
- **Non-Combat Poses:** **Campfire** = hovering cross-legged high above firelight while 3 brass triangles slowly align and invert above open palms. **Reveal** = snaps erect in mid-air as all 3 triangles lock into formation and spear Glow-Materializes horizontally beside them. **Pokes (A/B):** _Spear_ = zero-step predatory hover-tilt thrust glint; _Astral Orb_ = snaps all 3 brass triangles into crisp starlight-violet ring pulse. **Shop Unlock (`~750ms`):** Chains shatter -> all 3 brass triangles flare starlight-white -> spins Spear and Eclipse Orb simultaneously around their hovering frame.
- **Almanac Lore Seed:** The rumored original architect of the Forbidden Tower who solved an equation that unhooked their own body from gravity and time; the Order built three floors of prison just to slow them down.

---

## 6. Phased Rollout & `Pass 0-RENAME` Note

- **`Pass 0-RENAME` (Clean Pre-Stage-2 Refactor, Zero Logic Changes):** Before `Pass 2B-PHYS-1`, execute one dedicated mechanical pass renaming `mathinikV2` -> `calculist` (`calculist_db`, `CALCULIST_SPEC.md`, `calculist-craft`, `com.mathinik.calculist`, window title `CALCULIST`) and `Class` -> `Hero` (`HeroId`, `heroId`, `src/data/heroes.ts`, `recentHeroIds`) verified strictly by `npm run check` green.
- **Passes `2E-1..3`:** Implement Base + Ascended modular skin registries (`SkinSetDefinition`, `CharacterSkinDef`, `WeaponSkinDef` with optional `setId`), Ascended VFX/trail scaling, floating melee glide-lunge, 6-angle 3-expression `64x64` portraits (`+3%` upward wear hysteresis), and all Campfire / Reveal / Poke / Shop Unlock animations (5 Heroes per pass).
- **Passes `3A` & `3C`:** Wire the zero-overlap **`HEROES`** (roster + Almanac + `[SKINS]` wardrobe + `"SHOP"` jump on locked Hybrids), **`SHOP`** (buy-only + instant post-buy **`EQUIP`** / **`CLAIM`**), and **4-Tab `CODEX`** (`PURSUERS`, `RELIQUARY`, `AFFLICTIONS`, `FORMULA GRIMOIRE` + Controls) + R30 Ascended Set Unlock modal/Debrief card, expanding every Almanac Lore Seed into rich 3-paragraph biographies with `no-ai-slop` active.
