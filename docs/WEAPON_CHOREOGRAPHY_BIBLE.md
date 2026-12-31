# CALCULIST — 10-Weapon Choreography, Bidirectional Clashes, Intro Breaches & Surrender Bible (v2.0)

> **Status:** Production-Locked Reference (v2.0 Overhaul — Synced with `PROPOSAL_PHYSICS_ENGINE.md`, `DAMAGE_AND_DEATH_BIBLE.md`, and `WORLD_AND_BIOMES_BIBLE.md`; ready for Notebook Source lock)
>
> **Scope:** Authoritative choreography, parametric physics & anatomy coupling, bidirectional `defenderCues` clashes, two-tier Interpolated Glow-Swaps, 4-layer Hero VFX color hierarchy, scalable `ActionScriptId` / `WeaponCue` / `AnchorTrack` contracts, 10 bespoke Intro-Only Obstacle Breaches, 10 composed Weapon-Keyed Surrender Tableaus (`SURRENDERED` + 15-State Fallback Matrix), `VICTORY_FLOURISH`, and the 5 Shop Hybrid Quick-Swap Heresy Crits across Passes `2B-PHYS-1..6`, `2B-M1b..M5`, `2B-R1..R5`, `2B-VFX / 2B-HERESY`, `2B-SFX`, `2D`, and `2E`.

---

## 1. Universal Combat, Physics, Anatomy & Layering Laws (v2.0)

Every weapon clip registered in `src/presentation/render/clips/clip_registry.ts` obeys these seven upgraded global invariants:

1. **Law 1 — Canonical Grip Rail, Tiered Wrist-Locks & Mass-Driven Torque:**
   - Every hilted or hafted weapon anchors strictly along its weapon axis:
     `blade/head (+axis) -> crossguard/collar -> hand_main (camera-near arm, origin 0) -> exposed grip/haft (-axis) -> hand_off (camera-far arm on pommel or sliding shaft)`.
   - Never render a handle protruding in front of `hand_main`.
   - **Strict Local Draw Order:** `backArm (hand_off) -> torso -> weapon -> frontArm (hand_main)` with a 3-layer `2-3px` gauntleted knuckle-wrap overlay so fingers visibly clamp the grip on every frame.
   - **5-Skeleton `AnatomyProfile` & Tiered Wrist-Break Caps (Upgraded from flat `0.45 rad`):**
     - Heavy two-handers (**Greatsword, Axe, Spear**): `|weaponAngle - leadForearmAxis| <= 0.22 rad` ($\approx 12^\circ$), making weightless wrist-flicks mathematically impossible.
     - Balanced martial (**Sword, Bow**): `<= 0.42 rad` ($\approx 24^\circ$).
     - Nimble casters/skirmishers (**Wand, Throwing Daggers**): `<= 0.65 rad` ($\approx 37^\circ$); **Gauntlets** unlock elbow flexion down to `0.05 rad` on punch peaks.
   - **Mass, Center-of-Mass (`comRatio`), Whip-Lag & Overshoot:** Every weapon carries real `massKg` and `comRatio` (`0.0` pommel -> `1.0` tip) driving subtle idle posture sag (`1-2px`), scrub-safe `0-35ms` kinematic whip-lag down the `hip -> torso -> arm -> weapon` chain, and damped follow-through overshoot (`~2-4 deg` Sword/Spear, `~6-10 deg` Axe/Greatsword) — strictly amplifying tightly choreographed poses, never replacing them.

2. **Law 2 — Dynamic Footwork, Phase-Driven Leg IK & Two-Tier Interpolated Glow-Swaps:**
   - **Dash-to-Windup Blend:** `0%-65%` of `dashMs` runs a grounded forward sprint carrying the weapon steadily; `65%-100%` smoothly blends torso twist, shoulders, and arms into opening windup ($\le 0.35\text{ rad}$ per `16ms` step).
   - **Dynamic Footwork & Active 2-Bone Leg IK (Zero Planted Mannequin Feet):** Analytical 2-bone leg IK drives Crouch Load -> Toe-Off -> Mid-Air Tuck -> Mass-Scaled Landing Knee Compression automatically (with explicit acrobatic clip overrides on flips, spins, and hovers). Grounded flinches use `1-3px` **Micro-Brace Slides** on rapid setup hits and lifted **Catch-Steps** (`-5px` to `-10px`) on Normal/Heavy/Finishers; dodges execute full **4-Stage Athletic Dodge Footwork** (`slip-step -> split-stance duck -> deep counter-lunge sway -> tucked hop-back weave`).
   - **Return to Home (`recoveryMs`):** Never flip the sprite to run backward. Execute a compact **tucked-knee coiled back-hop** facing the enemy (`~55ms` crouch -> `~260-280ms` low parabolic leap / smooth glide for `FloatingCaster` -> `60-80ms` landing knee-compression & heel dust). Exceptions: **Sword Heresy Crit** & **Throwing Daggers Heresy Crit** blink cleanly home via `eclipse_warp_strips`, and **Greatsword Heresy Crit** uses a heavy grounded two-step retreat.
   - **Two-Tier Interpolated Glow-Materialize Swaps & Complementary `back_holster`:**
     - Hybrids keep their inactive weapon visibly slung on `back_holster` ($0.68\times$ subdued slate scale with subtle `1-2px` damped strap sway) so dual-weapon prestige reads immediately on frame 1.
     - Zero arm-behind-back unholster clipping: on every swap, Weapon A dissolves from `hand_main` while simultaneously materializing onto `back_holster` -> rig interpolates smoothly into Weapon B's stance -> Weapon B dissolves off `back_holster` and materializes into `hand_main` with a `massKg`-scaled **Catch-Impulse Dip (`1-6px`)**:
       - **Standard Turn-Start Glow-Swap (`WEAPON_SWAP`):** **`~180-220ms`** (readable idle-to-idle stance interpolation + full `catchDipPx` settle).
       - **Mid-Combo Hybrid Heresy Quick-Swap (`WeaponCue` & Entry Normalization):** **`~75-95ms`** hyper-snappy `OBSIDIAN_CRIMSON` lightning-flash swap that skips neutral idle completely and snaps straight into the next strike's windup momentum with a compressed micro-dip.
     - **R30 Outro Dimensional Weapon Dismissal (`WORLD_AND_BIOMES_BIBLE` Sync):** Stepping up to the Citadel Gates / Tower Doors cleanly glow-dissolves active weapons and floating props into nowhere (`mainSlot = 'none', offSlot = 'none'`, zero dual-holster clutter) freeing both hands for the `~2.5s` heavy gate heave, then glow-materializes them back on Endless entry.

3. **Law 3 — 2.5D Perspective Slashes & Velocity-Gated Pixel Motion Blur:**
   - Horizontal (`—`) and Diagonal (`\`, `/`) swings render as tilted foreshortened Z-plane ellipses (`perspectiveTiltRad`, `depthSquash`, bright thick near-side cutting edge vs. darker tapered far-side wrap). Tall vertical crescents remain strictly reserved for genuine overhead vertical chops (`Sword` Heresy Hit 4, `Axe` Crit Hit 3 / Heresy Hit 4, `Greatsword` Crit Hit 2).
   - **Stepped Pixel Motion Blur (Zero Gaussian Blur):** Strictly above velocity thresholds, emit `1-2` crisp stepped pixel echoes or `1-2px` directional shaft streaks on vibrating pinned shafts, fast projectiles/ricochets, acrobatic bursts, and `1` subtle dark trailing edge echo on fast melee sprint dashes & heavy swings (completely OFF on idles, walks, and slow windups).

4. **Momentum Runway Law (Zero Weak Front-Low Lifts):**
   - Heavy two-handed weapons never lift weakly upward from a dead stop in front of the knees. Rising/horizontal carry-ups (`Greatsword` Crit Hit 1) must begin **behind the rear hip/knee** to build physical runway; otherwise, chain **two downward diagonals** (`Sword` Crit Hits 1 & 2, `Axe` Crit Hits 1 & 2).

5. **Floor Plane, Biome-Aware Burial Scissor & `>= 500ms` Impalement Dwell Law:**
   - Strict `tipY <= FLOOR_Y - 2` clamp on all idle, dash, Normal, Graze, and Whiff frames.
   - Explicit `allowFloorBurial` applies a **`y <= FLOOR_Y` scissor/clip mask** + `1-2px` dark floor-seam shadow + **Twin-V biome-matched dig debris** (`BiomeSurfaceProfile` — cobble chips, marble splinters, forest loam/needles, volcanic basalt shards, zero hardcoded stone dust) + `~90ms` static-friction pry-out tremor when pulled free.
   - **Readable Impalement Dwell Minimum:** All **floor impalements** (`Spear` Heresy Javelin Pin, `Greatsword` burials, `Vengeful Justiciar` / `Void Architect` floor pins) enforce a strict **`>= 500ms` dwell minimum** so players register the damped shaft twang, biome dig chips, and hanging weight sag before recall or pry-out. **Body-only pins** (`Bow Crit` chest pin) stay tighter at `180-260ms`.
   - **Zero Persistent Floor Decals:** All craters, dust, sparks, chips (`96`-slot `debrisPool`), and ricochets fade cleanly within `<= 700ms`.

6. **Bidirectional Aiming, Summoned Ammo & Block Contact Physics:**
   - Small heroes angle melee arcs, spear thrusts, and ranged shots cleanly upward toward `HeavyBrute` and `ColossalPinnacle` hurtboxes; tall bosses aim downward at `hero.hurtboxCenter`.
   - **Summoned Martial Ammo:** `Bow` arrows (`~90ms`) and `Throwing Daggers` (`~60ms`) condense directly into `hand_main` / `hand_off` matching the active visual tier (`Hero Base`, `HERO_OVERDRIVE`, `OBSIDIAN_CRIMSON`).
   - **Procedural Melee Parry Bounce-Back (`Silver Block` / `Golden Ward`):** Striking a 100% Shield Block or Golden `IMMUNE` ward applies a `$10^\circ\text{-}18^\circ$` damped harmonic rebound on `hand_main` with a crisp clang spark ring — automatically handling multi-hit flurries (`Sword`, `Gauntlets`, `Spear`) with zero extra hand-authored animations.

7. **Deliberate Weight-Scaled Pacing, Native Refresh Parity & Pressurized Hitstop:**
   - All Tier 1 kinematics evaluate as pure closed-form `f(elapsedMs)` running identically across **`30 / 60 / 90 / 120 / 144+ Hz`** on both Desktop and Mobile (`< 1.0 ms/frame` physics budget).
   - During hitstop (`0 / 100 / 90 / 220 / 260ms`), fighters freeze while airborne sparks, dust, and cloth micro-creep at `$0.08\times$` speed and integer shake vibrates at display Hz.
   - Reality-warping Heresy inhales (`Astral Orb`, `Void Architect`) fire `envLightSnuff` (snuffing `0.70x` wall flames & dimming the _Silverpine_ Moon / _Ashen Caldera_ Sun alongside a `140-220ms` vacuum audio dip) before exploding back on detonation.

---

## 2. Production-Grade Scalable Architecture (Contracts A, B, C & D)

Four declarative data contracts let CALCULIST scale effortlessly to **30+ Heroes**, **Bidirectional Clashes**, **Shop Hybrid Quick-Swap Heresies**, **Intro Breaches**, **Surrenders**, and **Future Skins/Bosses** without ever rewriting `choreographer.ts`:

### Contract A — First-Class `ActionScriptId` Binding (Core + Presentation Single Source of Truth)

```ts
type VerdictClipKey =
  | 'normal' | 'crit' | 'graze' | 'whiff' | 'backlash'
  | 'heresy_normal' | 'heresy_crit' | 'victory_flourish'
  | 'intro_breach' | 'surrender';

scriptOverrides?: Partial<Record<VerdictClipKey, ActionScriptId>>;
```

- **Deterministic Resolution Chain:** `skin?.scriptOverrides?.[key] ?? actor.scriptOverrides?.[key] ?? weapon.defaultScripts[key]`.
- `WeaponClipRegistry` keys clips directly by **`ActionScriptId`** with guaranteed 1:1 Impact Gate parity across Vitest, `sim:balance`, Solo, and Stage 4 LAN PvP.

### Contract B — Pure Scrub-Safe `WeaponCue` Track (Two-Tier Glow-Swaps, Dual-Wield & Pinned Props)

```ts
interface WeaponCue {
  tMs: number;
  mainSlot: "A" | "B" | "none";
  offSlot?: "A" | "B" | "floating_A" | "floating_B" | "none";
  holsterSlot?: "A" | "B" | "none";
  pinnedWorldWeapon?: "A" | "B" | null;
  swapSpeed?: "standard" | "heresy_quick"; // ~180-220ms vs. ~75-95ms mid-combo
  swapFx?:
    | "none"
    | "glow_materialize"
    | "crimson_lightning"
    | "eclipse_warp_strips";
}
```

- **Pure Evaluation (`resolveWeaponPresentation(cues, elapsedMs)`):** Samples strictly from the latest cue with `cue.tMs <= elapsedMs`. Immune to pause, hitstop, and `#devlab` scrubbing; never mutates `BattleState.hero.activeWeapon` or disrupts the `AABB` varietal stance cadence.
- **Entry-Weapon Normalization:** If a Hybrid's signature Heresy Crit opens on Slot `'A'` while `BattleState` rolled Slot `'B'`, the choreographer inserts a deterministic `~80ms` `heresy_quick` crimson-lightning glow-swap pre-roll into `entrySlot`.

### Contract C — Normalized Anchor-Space Locomotion (`AnchorTrack` / `laneT`)

- `laneT = 0.0` -> `attackerHomeX` (`114` Desktop / `150` Portrait)
- `laneT = 1.0` -> parametric `dashX` (`clamp(targetHurtboxX - reachPx - target.bodyHalfW, ...)`)
- `laneT = 'standoff'` -> parametric mid-range standoff (`max(attackerHomeX + 12, dashX - 24)`)
- `laneT = 'crossup'` -> runway-clamped behind-target position (`min(visibleMaxX - 18, targetX + target.bodyHalfW + heroCrossUpClearance)`)
- Vertical offsets (`yOffsetPx`) automatically clamp beneath `safeCeilingY` (well clear of the `11%` top black cinema bar on both `$480 \times 270$` and `$320 \times 210$`).

### Contract D — Bidirectional Defender Interaction Track (`defenderCues`) _(NEW in v2.0)_

Replaces passive "punching bag" targets during Crits and Heresy Crits with live, scrub-safe defender counter-reactions composed from **8 reusable procedural cues**:

```ts
type DefenderCueKind =
  | "failed_sidestep" // Exaggerated -8..-12px lean/step + foot dust (100-130ms, ZERO silver ghosts)
  | "desperate_guard_break" // Deliberate arms/weapon block (110-150ms, raw sparks, NO silver dome) -> shattered open
  | "x_guard_clash" // Kneeling/braced X-lock (360-400ms, 24-30 Hz tremor, knee sink, grind sparks) -> crushed
  | "resist_dig_in" // Heels dig into FLOOR_Y leaning back (45-60ms static-friction snag + plowed grit)
  | "shield_eyes_brace" // Forearm thrown across visor/face bracing against beams, stars, or sky-nukes
  | "scramble_rise" // Hand-on-floor desperate push-up after knockdown before follow-up hits
  | "air_flail_catch" // Helpless mid-air twist/reach while launched, hoisted, or pinned on shaft
  | "panic_backpedal"; // Short 1-2 step frantic stumble backward trying to escape an imminent finisher

interface DefenderCue {
  readonly tMs: number;
  readonly durationMs: number;
  readonly kind: DefenderCueKind;
  readonly pressForce?: number;
}
```

- **First-Time-Readable Deliberateness & Visual Separation Law:**
  - Cosmetic failed blocks (`desperate_guard_break`, `x_guard_clash`) emit **ZERO silver dome/hex auras** and **ZERO silver barrier clangs** — strictly raw metallic/armor strain sparks, grinding iron audio, and clear `110-150ms` (`360-400ms` on clash) hold readability before shattering into a full-damage Hit-Flash + bold `8x11` Crit floater.
  - Cosmetic failed dodges (`failed_sidestep`) emit **ZERO cool-silver Dodge ghosts** — strictly a bold `-8px` to `-12px` committed sidestep/lean + plant-foot dust held `100-130ms` right before getting clipped mid-recovery.
- **5-Skeleton Archetype-True Cue Translation:**
  - `Humanoid` / `HeavyBrute`: Full physical arm/weapon X-guards, knee drops, sidestep leans, and boot dig-ins targeting the attacker's live `weaponContactSocket`.
  - `ClockworkConstruct`: Detached/heavy gauntlets lock into an interlocking mechanical shield-plate venting sparks while leg pistons compress stiffly.
  - `FloatingCaster`: Palms snap up a **jagged, visibly cracking translucent ward-pane** (distinct from Silver Block) that shatters on break while hover altitude dips violently toward `FLOOR_Y` instead of kneeling.
  - `ColossalPinnacle`: Never collapses onto both knees during non-lethal clashes — executes a **stiff one-armed deflection check** or heavy single-knee brace violently forced wide open.
- **Interaction Density Law:** **Normal** and **Graze** strikes stay fast and crisp (relying on Dynamic Footwork Catch-Steps & Micro-Brace Slides); `defenderCues` fire strictly on **Standard Crits** (1 sharp beat) and **Heresy Crits** (1-2 escalating beats).

---

## 3. Global 4-Layer Visual Color Hierarchy, Hero VFX Identity & Heresy Rules

### A. Ownership Split (`HeroVfxProfile`)

Visual color is owned by the **Hero (`HeroVfxProfile`)**, NOT hardcoded onto the Weapon, while **Heresy** unites the entire roster under one unmistakable forbidden theme:

```ts
interface HeroVfxProfile {
  basePalette: { core: string; mid: string; rim: string; glow: string };
  critRim: string; // Hyper-saturated hero hue for Standard Crit ("Hero Overdrive")
  critGlow: string; // Additive lightBuf bloom accent for Standard Crit
  trailFlavor: TrailFlavorId; // 'wind_ribbons' | 'forge_sparks' | 'rune_motes' | 'ember_soot'
  // | 'gold_dust' | 'blight_spores' | 'ink_drops' | 'frost_shards' | 'star_shards'
  weaponTrimVariant?: string; // Optional procedural hilt/blade variation sharing the exact grip rail
}
```

| Layer                                            | Visual Rule                                                                                                                                                                                                                                                                         | Outline & Glow Rule                                                                                                                                             |
| :----------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. Normal / Graze (`Hero Base`)**              | Driven 100% by `hero.vfxProfile.basePalette` + `trailFlavor`. **No duplicate hue on heroes sharing the same weapon**.                                                                                                                                                               | Standard `1px` `#08070d` ink contour.                                                                                                                           |
| **2. Standard Crit (`HERO_OVERDRIVE`)**          | Blazing **stark white core (`#ffffff` / `#f8fafc`)** wrapped in that hero's hyper-saturated `critRim` & `critGlow` + burnished steel-gold 4-point finisher glints.                                                                                                                  | `1px` `#08070d` ink; **single `2px` deep dark-red outline** (`#450a0a` / `#5c0711`) on Crit Bow arrows, Crit Dagger finishers & Boss Ultimates.                 |
| **3. Heresy / Arch-Heresy (`OBSIDIAN_CRIMSON`)** | **The Great Unifier.** Overrides `hero.vfxProfile` across _every_ outcome into inverted **pitch-black void core (`#08070d` / `#0d0910`)** rimmed & veined with **hyper-bright electric crimson (`#ff172b` / `#ff0028`)** (`#fff1f2` hot vertices) + `heresy_arc_crackle` lightning. | Stepped crimson back-glow + void core painted together inside **`colorBuf`**; additive **`lightBuf`** bloom strictly on outer electric-crimson rims & hot tips. |
| **4. Universal Readability Signals (Immutable)** | **Never tinted by `hero.vfxProfile`:** Defender hit-flashes (`PHYSICAL` stark white, `MAGIC` solid cyan, `TRUE` white-crimson), **Silver Block** ripples, **Golden Ward / `Last Rites`** domes, and **cool-silver Dodge ghosts**.                                                   | Strict 50ms combat-state readability across all heroes & biomes.                                                                                                |

- **Red-Leaning Hero Guardrail:** Warm/red base classes (`Flagellant Reaver`, `Sanguine Scribe`, `Vengeful Justiciar`) MUST use **bright light cores (`#e2e8f0` / `#fef3c7` / `#fff1f2`) + muted rust/burgundy/rose-gold rims** on Normal and Standard Crit so they never collide visually with Heresy's inverted black-core `#ff172b` aesthetic.

### B. Launch 15-Class Per-Weapon Color & `trailFlavor` Separation Matrix

| Shared Weapon  | Base Hero (Signature Hue + `trailFlavor`)                                                  | Hybrid Hero (Contrasting Hue + `trailFlavor`)                                                |
| :------------- | :----------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------- |
| **Sword**      | **Vagrant Bladesman** — Cold Steel Silver (`#cbd5e1`) + `wind_ribbons`                     | **Spellblade Heretic** — Arcane Indigo-Silver (`#818cf8`) + `rune_motes`                     |
| **Axe**        | **Flagellant Reaver** — Cold Steel Core + Rusty Oxblood-Iron (`#b91c1c`) + `ember_soot`    | **Bloodforged Ravager** — Molten Forge-Amber / Obsidian-White (`#f59e0b`) + `forge_sparks`   |
| **Greatsword** | **Bastion Warden** — Smoky Charcoal-Iron (`#94a3b8`) + `forge_sparks`                      | **Vengeful Justiciar** — Blinding Alabaster + Penitent Rose-Gold (`#f43f5e`) + `star_shards` |
| **Spear**      | **Aether Lancer** — Pale Ice-Cobalt (`#38bdf8` / `#1d4ed8`) + `star_shards`                | **Void Architect** — Monochrome Starlight + Deep Abyssal Violet (`#4c1d95`) + `rune_motes`   |
| **Gauntlets**  | **Runefist Ascetic** — Pale Gold-Ivory (`#f59e0b` / `#fef3c7`) + `rune_motes`              | **Bloodforged Ravager** — Burnt Bronze / Molten Slag-Amber (`#ea580c`) + `forge_sparks`      |
| **Wand**       | **Cinder Apostate** — Crackling Ember-Orange (`#f97316`) + `ember_soot`                    | **Gilded Cutthroat** — Royal Plum-Violet + Antique Gold (`#a855f7`) + `gold_dust`            |
| **Tome**       | **Sanguine Scribe** — Warm Gold Core + Burgundy-Rose (`#be123c` / `#fbbf24`) + `ink_drops` | **Spellblade Heretic** — Sharp Indigo-Silver Script (`#818cf8`) + `rune_motes`               |
| **Bow**        | **Gallows Marksman** — Taut Ivory-Silver (`#e5e7eb`) + `wind_ribbons`                      | **Vengeful Justiciar** — Alabaster-Rose Lance Trails (`#fff1f2` / `#e11d48`) + `star_shards` |
| **Daggers**    | **Nightblade Calculist** — Icy Slate-Silver (`#e2e8f0` / `#64748b`) + `frost_shards`       | **Gilded Cutthroat** — Antique Brass-Gold (`#d97706` / `#fef08a`) + `gold_dust`              |
| **Astral Orb** | **Blight Astrologer** — Chartreuse-Verdigris (`#84cc16` / `#14532d`) + `blight_spores`     | **Void Architect** — Monochrome Starlight + Abyssal Violet (`#4c1d95`) + `star_shards`       |

### C. Global Heresy Mechanics & Shared `eclipse_warp_strips` Primitive

- **Heresy Crits = Strictly Undodgeable** (symmetric with Champion/Pinnacle Ultimates) and obey the **"+1 Action"** escalation pattern beyond Standard Crit.
- **Heresy Non-Crits (`Normal` / `Graze` / `Whiff` / `Backlash`):** Reuse standard rig clips translated into `OBSIDIAN_CRIMSON` + local decorative `heresy_arc_crackle` lightning forks.
- **`eclipse_warp_strips` (`~160ms` Cross-Up / `~110ms` Return):** `0-40ms` Vertical Shred (`#08070d` silhouette + `#ff172b` rim + 6-10 vertical crimson-rimmed black needles) -> `40-85ms` Column Stretch & Pinch (`1-3px` pitch-black strips with `#fff1f2` tips) -> `~20ms` `1px` electric-crimson directional thread -> `85-160ms` Reverse Materialize shedding 3-4 peeling wisps.

---

## 4. Universal Displacement, Asymmetric Gravity, Grounded Death & Ricochets

- **Asymmetric Launch vs. Anvil Descent:** Upward launches use sub-linear mass resistance (`impulse / (m/75)^0.45`) with Crit/Heresy mass-bypass + automatic `$0.55\times g$` apex stall near $|v_y| < 35\text{ px/s}$; downward falls ramp acceleration to `$1.35\times g \cdot (m/75)^{0.22}$` so heavy armor slams `FLOOR_Y` with landing $E_k$-scaled **two-layer dust plumes** (fast outward ground ring + slow rising wind-drifting core smoke) and kinetic `1-3px` floor thuds.
- **Pre-Solved Runway-Clamped Coulomb Skids:** Initial skid velocity $v_{x0}$ is clamped analytically against available runway ($D_{\max} = x_{\text{bound}} - x_{\text{start}} - \text{bodyHalfW} - 8$) so targets never bounce off invisible walls. Slides run Coulomb friction ($-\mu_k g$) ramping to `$1.6\times$` **Boot Dig-In** over the final `25%` (shedding biome-matched heel sparks or plowed soil/ash). Heresy blasts inject `1` low skip-bounce ($e = 0.28$) on `Humanoid`/`FloatingCaster` and pure grounded trench plowing ($e = 0$) on `HeavyBrute`/`ClockworkConstruct`/`ColossalPinnacle`.
- **Static-Friction Pull Breakaways (`-X`):** Pulls (`Axe` Hook-Yank, `Astral Orb` Singularity) hold a `45-60ms` $\mu_s$ `resist_dig_in` tension tremor (`1-2px`) before snapping footing into a scraping slide.
- **Grounded Death Continuity (`lethalEndPose` & `FloatingCaster` Recovery):** `BattleChoreographer` passes `lethalEndPose: 'standing' | 'grounded_flat' | 'suspended_plop'` into `DEATH_COLLAPSE` so flattened/plopped Regulars never stand back up to die (`~0.60s` Grounded Finality vs. `~1.15s` Standing Fall; Milestones skip Beats 1-2 straight to one knee). Surviving floored `FloatingCaster` units execute a `~240ms` palm-down **Arcane Re-Ignition Lift** peeling draped robes off `FLOOR_Y`.
- **Dome-Normal Ranged Ricochets (`Silver Block` / `Golden Ward`):** Arrows and Throwing Daggers compute true reflection vectors off the curved barrier dome ($e \approx 0.45$), pick up chaotic tumble spin ($35^\circ\text{-}65^\circ$/frame), bounce once off `FLOOR_Y` with velocity-decayed `plinkfx` tap, and dissolve over `~220ms`; Wand bolts and Tome runes shatter along the reflection tangent into 3-4 skittering shards.

---

## 5. Master 10-Weapon Summary Matrix (v2.0)

| \#  | Weapon               | Pass     | Pacing (Norm / Crit / Heresy) | Standard Crit (`HERO_OVERDRIVE` + `defenderCues`)                                                                                                                   | Heresy Crit (`OBSIDIAN_CRIMSON` + `defenderCues`)                                                                                                                                                                                                                                                                 | Intro Breach (`1-Beat`) / Surrender (`~1.9s`)                                           |
| :-- | :------------------- | :------- | :---------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------- |
| 1   | **Sword**            | `2B-M1b` | `1.40s / 2.35s / 4.2s`        | 3-Hit `\`, `/` (`desperate_guard_break` shattered) -> `—` (`+20px` skid)                                                                                            | **4-Hit Ping-Pong Cross-Up:** Skid `+38px` -> warp behind -> panicked `failed_sidestep` caught by `$90^\circ$` cleave -> warp home                                                                                                                                                                                | Vertical Execution Split / Lay flat on `FLOOR_Y`, 1-knee open-palm bow                  |
| 2   | **Axe**              | `2B-M2`  | `1.65s / 3.3s / 4.8s`         | **3-Hit X-Guard Crush (`0.22/0.23/0.55`):** `\` -> `/` to 1 knee -> overhead drop caught in `~380ms` kneeling `x_guard_clash` -> skull crush onto `FLOOR_Y` (brief) | **4-Hit "No Escape" Yank-Crush:** `\` & `/` (`+32px`) -> `panic_backpedal` -> bearded hook (`resist_dig_in` snag) -> violent `-X` yank onto knees -> supercharged red-lightning `x_guard_clash` Crush into crater                                                                                                 | Diagonal Executioner Chop / Set bearded head flat on `FLOOR_Y`, haft vs. shin kneel     |
| 3   | **Greatsword**       | `2B-M3`  | `2.0s / 3.6s / 5.0s`          | 2-Hit Behind-Hip Carry-Up -> overhead `desperate_guard_break` smashed into **Floor-Slam Pancake** + burial                                                          | **3-Hit "The False Relief":** Floor-Slam pancake -> unhurried pry (`90ms` tug) + step-back -> `scramble_rise` + `shield_eyes_brace` -> zero-contact crimson air-wave (`+65px` skid) -> grounded retreat                                                                                                           | Overhead Monolith Smash / Lay slab flat beside boots, 1-knee forearms-on-thigh          |
| 4   | **Spear**            | `2B-M4`  | `1.35s / 2.45s / 5.4s`        | 3-Hit Low/High Double-Poke (single unbroken axis) -> `failed_sidestep` caught mid-lean by Full-Lunge Impale (`+28px`)                                               | **4-Hit "Javelin Pin & Gravity Plop":** 2 pokes -> sweep skid -> hop home -> `scramble_rise` + `desperate_guard_break` skewered into `>= 500ms` floor pin (`air_flail_catch`) -> warp recall (`catchDipPx`) -> `60ms` hang -> plop                                                                                | Battering-Ram Lunge Thrust / Balance & lay shaft flat on `FLOOR_Y`, upright kneel       |
| 5   | **Gauntlets**        | `2B-M5`  | `1.25s / 2.7s / 4.1s`         | 4-Hit Left Jab -> high-shell `desperate_guard_break` split open by Body Right -> Left Hook -> Rising Uppercut (`air_flail_catch` + anvil drop)                      | **5-Hit "Apex Spike":** Guard-split flurry -> extra-high uppercut (`-26px`, `air_flail_catch` + upward `shield_eyes_brace`) -> overhead warp -> Clasped Meteor Spike into crater -> land & back-hop                                                                                                               | Door-Blowing Straight Haymaker / Both knees, relaxed open palms on thighs               |
| 6   | **Wand**             | `2B-R1`  | `1.35s / 2.5s / 4.4s`         | 3-Hit 2 Priming Sparks -> `failed_sidestep` caught mid-lean by Braced Piercing Beam-Bolt (`+22px`)                                                                  | **4-Hit "Overcharge Recoil Rail":** 3 darts -> outstretched `desperate_guard_break` obliterated by screen-spanning rail (`-12px` hero skid / `+62px` foe blast) -> hop forward                                                                                                                                    | Point-Blank Overcharge Blast / Extinguish tip to `1px` smoke, set on `FLOOR_Y`, kneel   |
| 7   | **Tome**             | `2B-R2`  | `1.55s / 2.9s / 4.6s`         | 3-Hit 2 Flanking Seals -> overhead `desperate_guard_break` shattered by Grand Mandala (`-6px` Y-jolt + `+16px`)                                                     | **4-Hit "The Verdict Clamp":** 3 triangle cage seals -> `resist_dig_in` scrape -> `-14px` hoist (`air_flail_catch`) -> violent 2H Book-Snap implosion (`+52px`)                                                                                                                                                   | Point-Blank Rune Stamp / Pull down, close calmly, **set book flat on `FLOOR_Y`**, kneel |
| 8   | **Bow**              | `2B-R3`  | `1.40s / 2.9s / 5.4s`         | 3-Hit 2 Chest Shots -> `failed_sidestep` caught mid-lean by `$1.2\times$` High-Arc Arrow (`2px` `#450a0a`, `180ms` twang pin, `+18px`)                              | **4-Beat "Eclipse Sky-Hover":** Chest + head daze -> **sequential overlapping arrow rain (`450-550ms`, 16-20 arrows)** pinning foe in `shield_eyes_brace` + `panic_backpedal` while hero leaps & hovers -> futile upward `desperate_guard_break` cratered by `$1.5\times$` sky-nuke (`+62px`)                     | Heavy Wooden Stave-Bash / Lay intact warbow flat on `FLOOR_Y`, 1-knee bow               |
| 9   | **Throwing Daggers** | `2B-R4`  | `1.25s / 2.6s / 5.0s`         | 3-Hit Tuck-Spin Twin Fan -> crouch-weave `failed_sidestep` clipped by Predatory Heavy Blade (`2px` `#450a0a`, `+18px`)                                              | **5-Beat "Crimson Tether Execution":** Flip-fan 3 tethered knives (`desperate_guard_break`) -> warp **behind target (`crossup`)** -> panicked head-whip + reverse-grip throat/wrist slash **buckling foe onto knees** -> **warp cleanly home (`eclipse_warp_strips`)** -> landing wrist-snap detonation (`+58px`) | Twin-Dagger X-Cross Cleave / Lay both blades neatly crossed flat on `FLOOR_Y`, 1-knee   |
| 10  | **Astral Orb**       | `2B-R5`  | `1.60s / 3.1s / 5.2s`         | 3-Hit 3-Shard Split -> 2 Comet Dives -> `shield_eyes_brace` + `desperate_guard_break` crushed by Collapsing Star (Y knee-buckle)                                    | **4-Hit "Event Horizon Collapse":** Levitate + 3 eclipse orbits -> `envLightSnuff` singularity (`resist_dig_in` heels plowing floor -> `-20px` drag) -> dead-air pinpoint inhale -> arm-spread supernova (`+65px`)                                                                                                | Gravity Implosion Palm / Cupped palms dim orb to dying ember, 1-knee cradle             |

---

## 6. Detailed Blueprints — 5 Melee Weapons (`2B-M1b` to `2B-M5`)

_(Normals, Grazes, Whiffs, Backlashes, and `VICTORY_FLOURISH` inherit all v2.0 Physics, Footwork, Whip-Lag, Overshoot, Parry Bounce-Back, and Motion Blur upgrades automatically.)_

### 1. Sword (`2B-M1b`) — Weighty 2-Handed Longsword

- **Stance, Failures & Flourish (Locked):** Grounded knightly guard ($\approx -44^\circ$, wrist cap `<= 0.42 rad`). Normal (`~1.40s`) = dash-to-shoulder -> **2.5D Diagonal-Z (`\`)** -> tucked back-hop; Graze = forward stumble front-armor skim; Whiff = clean diagonal air cut; `VICTORY_FLOURISH` (`~1.75s`) = back-foot weight shift, 2H blood-flick sparks, controlled shoulder circle.
- **Standard Crit (`3 Hits`, `HERO_OVERDRIVE`, `~2.35s`):**
  1. **Hit 1 (`\`):** Forehand Downward Diagonal-Z across chest ending low by off-side hip.
  2. **Overhead Cross-Chamber (`~110ms`) & Defender Reaction:** Defender snaps up a deliberate **`desperate_guard_break`** (`~120ms` arm/weapon guard, raw sparks, zero silver dome).
  3. **Hit 2 (`/`):** Backhand Downward Diagonal-Z forms a 3D **X**, **violently battering the defender's guard wide open**.
  4. **Finisher Anticipation (`~380ms`):** Waist-level coil + air-pull + glint while defender stumbles trying to recover footing.
  5. **Hit 3 Finisher (`—`):** Wide Horizontal-Z slices across their exposed chest into a `+18-24px` standing Coulomb skid -> tucked back-hop.
- **Heresy Crit (`4 Hits: 0.15 / 0.15 / 0.25 / 0.45`, `OBSIDIAN_CRIMSON`, Undodgeable, `~4.2s` — "The Ping-Pong Cross-Up"):**
  1. **Hits 1-3:** Guard-shattering X -> Wide Horizontal-Z shoving enemy `+32-42px` (runway-clamped leaving cross-up space).
  2. **Blink #1 (`eclipse_warp_strips`):** Warps behind target (`laneT: 'crossup'`, `facing = -1`), blade hoisted overhead. Defender executes a **deliberate panicked head-whip & `failed_sidestep`** (`~140ms`, zero silver ghosts) lunging forward to escape.
  3. **Hit 4 Finisher (`$90^\circ$` Vertical Cleave):** Drops straight through their back mid-step, batting them **back left onto `enemyHomeX`**.
  4. **Blink #2 (`~110ms`):** Warps straight home to `heroHomeX` (`facing = +1`, zero back-hop).
- **Intro Breach & Composed Surrender:**
  - _Intro Breach:_ High two-handed **Vertical Execution Split** cleaving center gate/seal into blowing halves.
  - _Surrender (`~1.9s`):_ Lowers blade **flat across `FLOOR_Y`** ahead of boots, drops calmly onto one knee with open palms resting on thigh, bows head _(distinct from_ The Vigil Kneel _death)_.

### 2. Axe (`2B-M2`) — Bearded Executioner's Axe _(Rebuilt in v2.0)_

- **Stance, Failures & Flourish (Locked):** Full `axe_2h -> axe` rename; compact bearded head (`comRatio = 0.78`, wrist cap `<= 0.22 rad`, `handSlide` down on windup & back up to cradle on recovery). Normal (`~1.65s`) = weighty Diagonal-Z (`\`) chop; Graze = lower beard-toe scrape; Whiff = top-heavy inertia air chop; `VICTORY_FLOURISH` (`~2.0s`) = low grit-flick + `handSlide` choke-up -> weighted Shoulder-Rest Heft.
- **Standard Crit (`3 Hits: 0.22 / 0.23 / 0.55`, `HERO_OVERDRIVE`, `~3.3s` — "Kneeling X-Guard Crush"):**
  1. **Hit 1 (`0.22`) — Heavy Diagonal Cut (`\`):** Full-arm downward diagonal cleave biting into shoulder/chest.
  2. **Hit 2 (`0.23`) — Cross-Diagonal Cut (`/`):** Counter-diagonal sweep driving the staggering defender **down onto one knee**.
  3. **Overhead Drop & Deliberate `x_guard_clash` (`~380ms`):** Hero hoists overhead and drops straight vertically; kneeling defender violently throws crossed arms/weapon overhead catching the bearded blade (`24-30 Hz` `1px` tremor, knees sinking `2-4px`, boots grinding biome dust/sparks, continuous blade-lock sparks; `FloatingCaster` catches on a cracking ward-pane, `ColossalPinnacle` checks on a stiff one-arm brace).
  4. **Hit 3 Finisher (`0.55`) — Press-Down Skull Crush:** Hero shifts full body weight downward pushing the axe straight through their shattered guard, crushing them **flat onto `FLOOR_Y` for a brief recovery beat** (visibly shorter than Greatsword's long pancake) -> tucked back-hop.
- **Heresy Crit (`4 Hits: 0.14 / 0.16 / 0.18 / 0.52`, `OBSIDIAN_CRIMSON`, Undodgeable, `~4.8s` — "No Escape" Yank-Crush):**
  1. **Hits 1-2 (`0.14 / 0.16`):** Twin `OBSIDIAN_CRIMSON` diagonal cleaves (`\`, `/`) blasting enemy `+32px` down the hall.
  2. **Panic & Bearded Hook-Yank (`Hit 3 — 0.18`):** Defender stumbles into a deliberate **`panic_backpedal`** trying to flee -> Hero half-steps and hooks the curved beard behind their far shoulder -> **`45-60ms` `resist_dig_in` static-friction tug** (boots plowing dust!) -> **violent `-X` yank** ripping them point-blank onto their knees (`-26px` Humanoid / `-16px` HeavyBrute / `-8px` tug + `+10px` step-in on Pinnacle).
  3. **Hit 4 Finisher (`0.52`) — Supercharged Red-Lightning X-Guard Crush:** Rides the yank into an immediate red-lightning overhead **`x_guard_clash`** (`~340ms` blistering crimson tremor), shattering their last-second guard straight down into a `FLOOR_Y` crater -> tucked back-hop.
- **Intro Breach & Composed Surrender:**
  - _Intro Breach:_ Heavy `handSlide` **Diagonal Executioner Chop (`\`)** shearing cleanly through lock/seal.
  - _Surrender (`~1.9s`):_ Chokes up haft, **sets bearded head deliberately flat onto `FLOOR_Y`**, rests haft upright against shin, kneels calmly with head bowed _(distinct from_ Wedged Executioner _death)_.

### 3. Greatsword (`2B-M3`) — Deliberate Heavy Broadblade

- **Stance, Failures & Flourish (Locked):** Marcus low rear-drag counterweight (`massKg = 8.5`, `comRatio = 0.62`, wrist cap `<= 0.22 rad`). Normal (`~2.0s`) = rear-drag Horizontal-Z sweeping cleave; `VICTORY_FLOURISH` (`~2.4s`) = `25-30%` `y <= FLOOR_Y` floor burial -> release & double gauntlet hand-dust clap (smoke puffs) -> `~90ms` static-friction heave free.
- **Standard Crit (`2 Hits: 0.30 / 0.70`, `HERO_OVERDRIVE`, `~3.6s`):**
  1. **Hit 1 (`0.30`):** Behind-the-Back Horizontal-Z Carry-Up whipping momentum smoothly overhead.
  2. **Guillotine Hoist (`~480-520ms`) & Defender Brace:** Heavy counterweight hold as defender throws both arms/weapon overhead in a deliberate **`desperate_guard_break`** (`~150ms` readable brace).
  3. **Hit 2 Finisher (`0.70`) — Vertical Floor-Slam + Pancake:** Smashes straight through their raised guard burying steel inside `FLOOR_Y` (`allowFloorBurial`, Twin-V biome dig debris, `220ms` hitstop, `6px` vertical shake), **pancaking target flat onto `FLOOR_Y`** (`HeavyBrute` both knees, `ColossalPinnacle` deep one knee; lethal routes to `grounded_flat` finality).
- **Heresy Crit (`3 Hits: 0.20 / 0.35 / 0.45`, `OBSIDIAN_CRIMSON`, Undodgeable, `~5.0s` — "The False Relief"):**
  1. **Hits 1-2 (`0.20 / 0.35`):** Behind-the-Back Carry-Up -> Vertical Floor-Slam pancake + burial (`>= 500ms` dwell).
  2. **The Unhurried Fakeout (`~650-750ms`):** Hero pries slab free (`~90ms` static-friction tug + grit scatter) while stepping back to `laneT: 'standoff'`. Flattened enemy executes a deliberate **`scramble_rise` -> `shield_eyes_brace`** pushing onto one knee thinking the combo ended, then snapping a forearm across their visor as the blade draws.
  3. **Hit 3 Finisher (`0.45`) — Zero-Contact Crimson Air-Wave:** Horizontal-Z cuts empty air `~15px` short, launching a razor-thin obsidian-crimson vacuum crescent wave blasting them `+65px` in a skip-bounce tumble-skid -> heavy grounded two-step retreat home.
- **Intro Breach & Composed Surrender:**
  - _Intro Breach:_ Colossal two-handed **Overhead Monolith Smash** obliterating gate/seal with a two-layer dust plume.
  - _Surrender (`~2.0s`):_ Smoothly lays heavy slab **flat onto `FLOOR_Y` beside boots** (zero floor burial like _The Monolith Brace_ death), drops calmly onto one knee resting forearms across raised thigh, lowers head.

### 4. Spear (`2B-M4`) — Agile Precision Polearm

- **Stance, Single-Axis Integrity, Failures & Flourish (Locked):** `hand_main` rear piston + `hand_off` sliding guide (`handSlide`, wrist cap `<= 0.22 rad`). **Single-Axis Thrust Law:** Every thrust maintains **one unbroken aim line** from rear-cock through impact — whether horizontal (`$0^\circ$`), slight upward (`/`) for tall bosses, or slight downward for low-torso ribs — strictly banning any mid-lunge downward tip snap. Blade-locked shock-cones snap off _before_ retract. Normal (`~1.35s`) = `~100ms` rear-hip cock -> straight lunge; `VICTORY_FLOURISH` (`~1.85s`) = controlled 2H vertical pass -> firm Iron Butt-Plant on `FLOOR_Y`.
- **Standard Crit (`3 Hits: 0.20 / 0.20 / 0.60`, `HERO_OVERDRIVE`, `~2.45s`):**
  1. **Hits 1 & 2 (`0.20 / 0.20`):** Rapid tap-tap Low-Torso (clean low-angled axis) -> High-Chest pokes (`~160ms` apart).
  2. **Coiled Rear-Brace (`~380ms`) & Failed Dodge:** Shaft draws deep behind hip with tip glint -> defender commits to a deliberate **`failed_sidestep`** (`-10px` lean-back slip, `0` silver ghosts).
  3. **Hit 3 Finisher (`0.60`):** Full-Lunge Impale skewers straight into their mid-lean chest (+2 sonic rings, `+28px` standing skid) -> tucked back-hop.
- **Heresy Crit (`4 Hits: 0.14 / 0.14 / 0.22 / 0.50`, `OBSIDIAN_CRIMSON`, Undodgeable, `~5.4s` — "Javelin Pin & Gravity Plop"):**
  1. **Hits 1-3 (`0.14 / 0.14 / 0.22`):** Double-poke -> Horizontal Broadside Sweep knocking enemy flat (`+42px` runway-clamped leaving stone behind them).
  2. **Back-Hop & Javelin Sight (`~550-650ms`):** Hero hops home (`laneT: 0.0`) sighting downrange while floored enemy executes **`scramble_rise` + `desperate_guard_break`**.
  3. **Hit 4 Finisher (`0.50`) — Ballistic Javelin Pin (`>= 500ms` Dwell Minimum):** Blazing javelin (`\`, tangent-aligned $\text{atan2}(v_y, v_x)$) punches straight through their guard, skewering and burying deep into `FLOOR_Y` (`allowFloorBurial`, Twin-V biome dig debris, damped harmonic shaft twang + motion blur streak; `Humanoid`/`Construct`/`Caster` dangle `8-14px` airborne in **`air_flail_catch`**).
  4. **Weaponless Recall & Gravity Plop:** After full `>= 500ms` pin dwell, hero raises palm -> `eclipse_warp_strips` recalls shaft with **`5-6px` `catchDipPx` sudden-weight hand drop** -> `60ms` hang frame -> anvil gravity plop onto `FLOOR_Y` (`suspended_plop` finality on lethal).
- **Intro Breach & Composed Surrender:**
  - _Intro Breach:_ Low-braced two-handed **Battering-Ram Lunge Thrust** punching dead-center through gate/seal.
  - _Surrender (`~1.9s`):_ Balances spear horizontally across both palms, **lays shaft gently onto `FLOOR_Y`** ahead of boots, kneels upright with bowed head _(distinct from_ The Broken Sentinel _death)_.

### 5. Gauntlets (`2B-M5`) — Armored Brawler

- **Stance, Failures & Flourish (Locked):** Slim articulated steel-plate bracers (darker rear vs. bright steel lead, elbow flexion down to `0.05 rad`). Normal (`~1.25s`) = stepping armored straight + `10-14px` knuckle shock-cone; `VICTORY_FLOURISH` (`~1.85s`) = high-contrast chest knuckle-slam (`10-14` ivory/amber sparks with `#08070d` backing) -> loose boxer shoulder roll.
- **Standard Crit (`4 Hits`, `HERO_OVERDRIVE`, `~2.7s`):**
  1. **Hit 1 (High-Jaw Left Jab):** Snaps defender's chin -> defender snaps both forearms into a tight **high-shell `desperate_guard_break`**.
  2. **Hit 2 (Deep-Body Right Straight):** Punches straight _under_ their high guard into the solar plexus, visibly doubling them forward and snapping their arms wide open.
  3. **Hit 3 (High-Chin Left Hook):** Whips their exposed head sideways -> `~390ms` coiled right-shoulder crouch glint.
  4. **Hit 4 Finisher (Rising Right Uppercut):** Asymmetric mythic vertical launch straight up (`air_flail_catch` at `$0.55\times g$` apex stall, pinned shrinking shadow on `FLOOR_Y`) -> heavy anvil drop onto `FLOOR_Y` with two-layer dust plume (`grounded_flat` finality on lethal; progressive 4th-hit dodge weave supported).
- **Heresy Crit (`5 Hits`, `OBSIDIAN_CRIMSON`, Undodgeable, `~4.1s` — "Apex Spike"):**
  1. **Hits 1-4:** Guard-splitting black-crimson flurry launching target extra high (`-26px` apex).
  2. **Mid-Air Blink (`eclipse_warp_strips`):** Suspended enemy twists upward in **`air_flail_catch` + `shield_eyes_brace`** the split second hero warps straight above them (clamped under `safeCeilingY`).
  3. **Hit 5 Finisher (Clasped Meteor Spike):** Double-fist spike drives target straight into a `FLOOR_Y` crater + heavy biome debris -> hero lands beside crater with knee-compression dust -> coiled back-hop home.
- **Intro Breach & Composed Surrender:**
  - _Intro Breach:_ Deep coiled boxer **Door-Blowing Straight Haymaker** firing a massive knuckle shock-cone tearing the gate/seal clean off its frame.
  - _Surrender (`~1.85s`):_ Lowers both plated fists, unclenches fingers, drops smoothly onto both knees _(zero floor slam like_ Knuckles on Stone _death)_, rests open palms quietly on thighs, bows head.

---

## 7. Detailed Blueprints — 5 Ranged Weapons (`2B-R1` to `2B-R5`)

_(All 5 Ranged weapons obey Newton's 3rd Law cast recoil, Dome-Normal Block Ricochets, velocity-gated motion blur, and `comRatio` dropped prop clatter.)_

### 6. Wand (`2B-R1`) — High-Velocity Recoil Caster

- **Stance, Failures & Flourish (Locked):** Wrist cap `<= 0.65 rad`, `hand_off` braces casting wrist on Crits/Heresy. Normal (`~1.35s`) = shoulder/wrist whip bolt; `VICTORY_FLOURISH` (`~1.85s`) = downward-side ember whip (`10-12` sparks) -> eye-level `1px` smoke curl.
- **Standard Crit (`3 Hits: 0.15 / 0.15 / 0.70`, `HERO_OVERDRIVE`, `isContinuousRanged: true`, `~2.5s`):**
  1. **Hits 1 & 2 (`0.15 / 0.15`):** Two snappy wrist-flick priming sparks (`~140ms` apart).
  2. **Braced Muzzle Vortex (`~390ms`) & Failed Dodge:** Spinning Hero Overdrive vortex -> defender commits to a deliberate **`failed_sidestep`** (`-10px` lean, `0` silver ghosts) trying to clear the lane.
  3. **Hit 3 Finisher (`0.70`):** Blinding piercing beam-bolt catches them dead-center mid-lean, whipping caster cloak back and skidding target `+22px`.
- **Heresy Crit (`4 Hits: 0.10 / 0.10 / 0.15 / 0.65`, `OBSIDIAN_CRIMSON`, Undodgeable, `~4.4s` — "Overcharge Recoil Rail"):**
  1. **Hits 1-3 (`0.10 / 0.10 / 0.15`):** Three escalating black-crimson priming darts flickering with red lightning.
  2. **Two-Handed Eclipse Charge (`~480ms`) & Guard Overwhelm:** Both hands clamp wand as pitch-black vortex compresses -> defender plants boots throwing up a desperate outstretched **`desperate_guard_break`** (`~150ms` readable brace) against the oncoming wall of force.
  3. **Hit 4 Finisher (`0.65`) — Screen-Spanning Recoil Rail:** Colossal obsidian-crimson rail-beam **obliterates straight through their outstretched guard**, physically breaking hero's boot friction to **skid hero `-12px` backward** while blasting enemy `+62px` down the corridor (skip-bounce tumble-skid) -> crisp hop-step forward back onto `heroHomeX`.
- **Intro Breach & Composed Surrender:**
  - _Intro Breach:_ Wrist-braced **Point-Blank Overcharge Blast** blowing gate/seal cleanly off its frame.
  - _Surrender (`~1.85s`):_ Smoothly lowers wand tip toward `FLOOR_Y`, intentionally extinguishes glow into a quiet `1px` gray smoke curl _(distinct from_ Snuffed Ember _death)_, sets wand gently onto `FLOOR_Y`, kneels with bowed head.

### 7. Tome (`2B-R2`) — Oversized Ritual Caster (Spectacle-Compensated)

- **Stance, Failures & Flourish (Locked):** Hovering Tome rides a damped 2D spring with hit-jolt wobble; oversized multi-ring seals (`22-28px` Normal / `34-40px` Crit) + 3-4 fluttering glowing parchment strips. Normal (`~1.55s`) = single oversized rotating seal; `VICTORY_FLOURISH` (`~2.0s`) = heavy leather Book-Snap (ivory dust + embers) -> calm forearm tuck.
- **Standard Crit (`3 Hits: 0.20 / 0.20 / 0.60`, `HERO_OVERDRIVE`, `isContinuousRanged: true`, `~2.9s`):**
  1. **Hits 1 & 2 (`0.20 / 0.20`):** Twin wide flanking seals (`~180ms` apart) jolting defender left-then-right.
  2. **Grand Mandala Glint (`~390ms`) & Overhead Brace:** `34-40px` grand mandala blooms overhead -> defender whips both arms up in a deliberate overhead **`desperate_guard_break`**.
  3. **Hit 3 Finisher (`0.60`):** Mandala snaps down shattering their guard with a `-6px` telekinetic Y-jolt + `+16px` skid.
- **Heresy Crit (`4 Hits: 0.12 / 0.12 / 0.16 / 0.60`, `OBSIDIAN_CRIMSON`, Undodgeable, `~4.6s` — "The Verdict Clamp"):**
  1. **Hits 1-3 (`0.12 / 0.12 / 0.16`):** 3 oversized black-crimson ritual seals snap into a triangle cage around target.
  2. **The Suspension (`~420ms`):** Crimson lightning chains link all 3 seals -> defender scrapes boots (`resist_dig_in`) before being hoisted `-14px` off `FLOOR_Y` thrashing in **`air_flail_catch`**.
  3. **Hit 4 Finisher (`0.60`) — Book-Snap Implosion:** Hero violently slams floating Tome shut with both hands -> all 3 seals implode blasting enemy `+52px` back (`grounded_flat` finality on lethal).
- **Intro Breach & Composed Surrender:**
  - _Intro Breach:_ Floating Tome snaps wide open, stamps an oversized **Point-Blank Breaching Glyph** onto gate/seal, and detonates it outward in one booming clap.
  - _Surrender (`~1.95s`):_ Pulls floating Tome smoothly down into both hands, closes leather cover calmly _(zero page spill like_ Unbound Pages _death)_, **sets the closed book gently flat onto `FLOOR_Y`**, and kneels calmly with head bowed.

### 8. Bow (`2B-R3`) — Grounded Martial Ballistic Warbow

- **Stance, Failures & Flourish (Locked):** Coupled bow limb flex ($\text{flex} \propto d^2$), live 2-segment V-string standing wave, parabolic tangent arrow alignment ($\text{atan2}(v_y, v_x)$), summoned arrows (`~90ms`), 100% physical failures. Normal (`~1.40s`) = full draw -> fast flat steel arrow; `VICTORY_FLOURISH` (`~1.85s`) = lower stave -> taut single bowstring pluck (3-frame wave + spark + gutstring thrum).
- **Standard Crit (`3 Hits: 0.18 / 0.18 / 0.64`, `HERO_OVERDRIVE` + `2px` `#450a0a` Outline, `~2.9s`):**
  1. **Hits 1 & 2 (`0.18 / 0.18`):** Two crisp rapid chest shots (`~160ms` apart).
  2. **Heavy Warbow Draw (`~400ms`) & Failed Sidestep:** Full limb bend + broadhead glint -> defender commits to a deliberate **`failed_sidestep`** (`-10px` lean-back, `0` silver ghosts).
  3. **Hit 3 Finisher (`0.64`):** `$1.2\times$` heavy high-arc arrow (`2px` `#450a0a`) plunges into their chest mid-lean with a **`~180ms` damped harmonic pin-and-vibrate twang** + shaft motion-blur streak (`+18px` step-back).
- **Heresy Crit (`4-5 Beats: 0.10 / 0.10 / 0.25 / 0.55`, `OBSIDIAN_CRIMSON`, Undodgeable, `~5.4s` — "Eclipse Sky-Hover"):**
  1. **Hits 1 & 2 (`0.10 / 0.10`):** Chest + head daze shots snapping target back `+18px`.
  2. **Hit 3 (`0.25`) — Sequential Overlapping Arrow Rain (`~450-550ms`):** Hero looses 3 skyward black-crimson arrows splitting into **16-20 mini-arrows that cascade in overlapping staggered waves** (NOT all at once!), continuously battering and pushing the defender (`+32px`) in a frantic **`shield_eyes_brace` + `panic_backpedal`**.
  3. **Simultaneous High Lightning Leap & Hover (`~620ms`):** _While_ the sequential arrow waves keep the enemy staggered, hero launches sky-high trailing red lightning and **hovers mid-air** (clamped under `safeCeilingY`) overdrawing a monstrous `$1.5\times$` war-arrow (`~35-45 deg` downward) -> dazed target cranes sharply upward raising a futile **`desperate_guard_break`**.
  4. **Hit 4 Finisher (`0.55`) — Colossal Sky-Nuke Arrow:** `$1.5\times$` war-arrow (`2px` `#450a0a`) shatters their upward guard into a massive crimson-black crater shockwave (`+62px` tumble-skid) -> hero drops onto `heroHomeX` with knee-compression dust.
- **Intro Breach & Composed Surrender:**
  - _Intro Breach:_ Hero grips the warbow two-handed like a quarterstaff and delivers a ferocious **Heavy Wooden Stave-Bash**, cracking the gate lock / runic barrier wide open with a hero-palette shock burst.
  - _Surrender (`~1.9s`):_ Lowers warbow, **lays intact bow gently flat onto `FLOOR_Y`** _(string intact — distinct from_ Snapped String _death)_, drops calmly onto one knee, bows head.

### 9. Throwing Daggers (`2B-R4`) — Hyper-Nimble Assassin _(Upgraded Cross-Up & Warp Return)_

- **Stance, Failures & Flourish (Locked):** Wrist cap `<= 0.65 rad`, summoned blades (`~60ms`), continuous spin $\omega$ + velocity pixel blur, martial failures. Normal (`~1.25s`) = crouched half-spin shoulder whip; `VICTORY_FLOURISH` (`~1.80s`) = vertical end-over-end toss -> reverse-grip catch -> twin-blade metallic cross-check sparks.
- **Standard Crit (`3 Hits: 0.18 / 0.18 / 0.64`, `HERO_OVERDRIVE` + `2px` `#450a0a` Outline, `~2.6s`):**
  1. **Hits 1 & 2 (`0.18 / 0.18`):** Low mid-air tuck-spin twin knife fan (`~130ms` apart).
  2. **Predatory Crouch Windup (`~380ms`) & Failed Weave:** Full-shoulder back-twist with oversized heavy blade -> defender attempts a deliberate **`failed_sidestep` crouch-weave** (`0` silver ghosts).
  3. **Hit 3 Finisher (`0.64`):** Spinning whip-throw rips heavy blade (`2px` `#450a0a`) straight across their mid-lean guard (`+18px` skid).
- **Heresy Crit (`5 Beats: 0.10 / 0.10 / 0.12 / 0.28 / 0.40`, `OBSIDIAN_CRIMSON`, Undodgeable, `~5.0s` — "Crimson Tether Execution"):**
  1. **Hits 1-3 (`0.10 / 0.10 / 0.12`):** Forward flip-fan embeds **3 red-lightning tethered knives** through a hurried **`desperate_guard_break`** (`+14px` stagger).
  2. **Hit 4 (`0.28`) — Cross-Up Behind-Target Throat/Wrist Slash & Knee-Drop:** `eclipse_warp_strips` drops hero **strictly behind the enemy (`laneT: 'crossup'`, `facing = -1`)** -> defender whips head around in a panicked `failed_sidestep` -> reverse-grip oversized blade rips a blinding horizontal slash across their throat/wrists (`160ms` hitstop, lingering razor cut line), **visibly buckling the enemy down onto their knees** (`+20px` stagger).
  3. **Clean Warp Return (`eclipse_warp_strips`, `~110ms`):** Instead of a cross-screen hop, hero teleports effortlessly straight back onto `heroHomeX` (`facing = +1`, mirroring Sword Heresy) while the kneeling enemy clutches the glowing tethered hilts.
  4. **Hit 5 Finisher (`0.40`) — Arrival Wrist-Snap Detonation:** Exact frame hero solidifies on `heroHomeX`, hero snaps both wrists apart -> chain-detonates all 3 pinned blades + cut mark simultaneously, blasting the kneeling enemy `+58px` down the corridor (`grounded_flat` finality on lethal).
- **Intro Breach & Composed Surrender:**
  - _Intro Breach:_ Blistering close-range **Twin-Dagger X-Cross Cleave (`X`)** slicing cleanly across gate bars / runic seal in a bright hero-palette X-flare.
  - _Surrender (`~1.85s`):_ Flicks both daggers cleanly into reverse grip, drops smoothly onto one knee, **lays both blades neatly crossed flat on `FLOOR_Y`** _(distinct from_ Pinned Catch _death)_, lowers head.

### 10. Astral Orb (`2B-R5`) — Cosmic Gravity Conductor

- **Stance, Failures & Flourish (Locked):** Orb rides a critically-damped 2D spring with hit-jolt wobble; both hands conduct splits, pulls, and clenches. Normal (`~1.60s`) = ominous pulsing gravity sphere; `VICTORY_FLOURISH` (`~2.0s`) = wrist twirl tri-shard triangle orbit -> finger-snap magnetic lock + starlight burst.
- **Standard Crit (`3 Hits: 0.20 / 0.20 / 0.60`, `HERO_OVERDRIVE`, `isContinuousRanged: true`, `~3.1s`):**
  1. **Hits 1 & 2 (`0.20 / 0.20`):** Overhead 3-shard split -> twin opposite curved comet dives (`~170ms` apart).
  2. **Overhead Inhale (`~400ms`) & Brace:** Shard 3 swells into a blazing overhead star -> defender looks sharply up locking into **`shield_eyes_brace` + `desperate_guard_break`**.
  3. **Hit 3 Finisher (`0.60`):** Clenched fist collapses the overhead star straight through their raised arms into a heavy **gravity knee-buckle** + horizontal star-flare ring.
- **Heresy Crit (`4 Hits: 0.10 / 0.10 / 0.14 / 0.66`, `OBSIDIAN_CRIMSON`, Undodgeable, `~5.2s` — "Event Horizon Collapse"):**
  1. **Hits 1-3 (`0.10 / 0.10 / 0.14`):** Hero levitates `~6px` off `FLOOR_Y` while 3 obsidian-crimson eclipse orbs whip along interlocking orbits.
  2. **The Gravity Singularity (`~580ms`, `envLightSnuff` Active):** Orbs merge into one huge spinning pitch-black eclipse, **snuffing all `0.70x` biome torches/candles dead-black and dimming the _Silverpine_ Moon / _Ashen Caldera_ Sun** alongside a `140-220ms` vacuum audio dip. Defender locks violently into **`resist_dig_in`** (leaning far back, heels plowing biome grit/sparks across `FLOOR_Y` through the `45-60ms` static-friction snag before losing footing and getting dragged `-20px` toward the void!) -> compresses to a blinding `2px` dead-air pinpoint.
  3. **Hit 4 Finisher (`0.66`) — Arm-Spread Supernova:** Hero throws both arms wide -> pinpoint detonates in a screen-wide supernova blasting target `+65px` in a skip-bounce tumble-skid while **every biome torch, moon, and sun roars violently back to life** -> hero lands softly on `FLOOR_Y`.
- **Intro Breach & Composed Surrender:**
  - _Intro Breach:_ Open-palm **Point-Blank Gravity Implosion** slamming the pulsing Orb straight onto gate/seal (brief inward suck -> explosive outward breach).
  - _Surrender (`~1.95s`):_ Smoothly draws hovering Orb down into both cupped palms, **dims its glow quietly down to a faint dying ember** _(zero drop/shatter like_ Gravity Shatter _death)_, drops onto one knee cradling the darkened sphere, bows head.

---

## 8. Shop Hybrid Quick-Swap Heresy Crits _(v2.0 Target Specs — Deferrable to Pass `2E`)_

Built cleanly on Contracts A, B, C & D with **`~75-95ms` hyper-snappy `heresy_quick` Glow-Swaps** (skipping neutral idle straight into next strike momentum) and live `defenderCues`:

1. **Spellblade Heretic (`350 RG` — Sword + Tome) — _"Verdict Cross-Cut"_:** Floating Tome (`offSlot: 'floating_B'`) snaps open firing 2 `OBSIDIAN_CRIMSON` lock-seals (`desperate_guard_break`) -> `~85ms` quick Glow-Swap to Sword dashing across (`laneT: 1.0 -> 'crossup'`) ripping a double-diagonal X-cut through their staggered guard -> behind-the-back Tome slam chain-detonating both seals in a crimson-lightning pillar blasting foe back onto `enemyHomeX` while hero `eclipse_warp_strips` home.
2. **Gilded Cutthroat (`600 RG` — Throwing Daggers + Wand) — _"Gilded Crossfire"_:** Forward flip-fan embeds 3 red-lightning tethered daggers (`desperate_guard_break` + `panic_backpedal`) -> landing `~80ms` quick Glow-Swap Daggers -> Wand -> braced compressed crimson rail-beam fired dead-center into the middle hilt, chain-detonating all 3 blades outward (`+60px` enemy blast, `-8px` caster kickback).
3. **Bloodforged Ravager (`900 RG` — Axe + Gauntlets) — _"Anvil & Cleaver"_:** Bearded Axe hooks & yanks enemy point-blank (`45-60ms` `resist_dig_in` tug!) -> `~80ms` quick Glow-Swap Axe -> Gauntlets with red-lightning knuckle burst straight into a launching Rising Right Uppercut (`air_flail_catch`) -> mid-apex `~85ms` quick Glow-Swap Gauntlets -> Axe horizontal execution homerun batting falling target `+65px` in a skip-bounce trench skid.
4. **Vengeful Justiciar (`1,200 RG` — Greatsword + Bow) — _"Penitent Execution"_:** Vertical Greatsword cleave shatters `desperate_guard_break`, pancaking target onto `FLOOR_Y` and burying the slab beside them (`pinnedWorldWeapon: 'A'`, `>= 500ms` dwell) -> mid-flight `~85ms` quick Glow-Materialize Greatbow during lightning sky-hover -> floored enemy cranes up (`scramble_rise` + `shield_eyes_brace`) -> colossal `$1.5\times$` war-arrow plunges straight onto the buried Greatsword pommel, detonating a massive horizontal shockwave (`+62px` skid) before Greatsword Glow-Recalls onto `back_holster`.
5. **Void Architect (`1,500 RG` — Spear + Astral Orb — Capstone) — _"Axiom Singularity"_:** Orbiting brass triangles invert to void-crimson -> javelin throw through `desperate_guard_break` skewering & pinning enemy into `FLOOR_Y` (`pinnedWorldWeapon: 'A'`, `>= 500ms` dwell, `air_flail_catch`) -> `~85ms` quick Glow-Materialize Astral Orb collapsing an `OBSIDIAN_CRIMSON` Eclipse Singularity straight onto the buried spear shaft (**`envLightSnuff` snuffing all torches & dimming Moon/Sun into dead-air silence**) -> simultaneous `eclipse_warp_strips` Spear recall (`catchDipPx`) and screen-wide supernova blasting enemy `+65px` as all biome lights roar back to life.

---

## 9. Canonical `SURRENDERED` Flow & 15-State Surrender FSM Fallback Matrix

### A. Canonical Lore & Economy Contract

- **Universal `SURRENDERED` Status:** Every conceded run (whether R1-R30 or R31+ Endless — zero separate `"ENDLESS_CONCLUDED"` label on surrender) records **`SURRENDERED`** in Debrief. Canonically explains why every hero keeps ending up back in chains inside the Prison or Highspire across repeat runs (and keeps an open sequel hook for v3).
- **Zero Gold Loss, Zero Exploits:** Triggering **Abandon Run** (2-step confirm inside Pause) obeys the **Atomic Commit-Before-Animate Law**: `activeRun` wipes immediately upon confirm, while all Runic Gold banked from prior cleared waves via `lastPaidRound` remains 100% safe inside `profile.runicGold`.
- **Zero New Core FSM States:** All 10 Weapon-Keyed Surrender Tableaus (`~1.85-2.0s`, black bars OFF, composed yield distinct from violent `DEATH_COLLAPSE`) run cleanly in `src/presentation/` before handing off to Debrief.

### B. Exact 15-State `BattlePhase` Surrender Fallback Matrix (Zero Snapping / Zero Teleporting)

| `BattlePhase` When Pause Opens                                                                                                               | Pause Button State                     | Exact Surrender Execution & Blending Behavior                                                                                                                                                                                                                                                                                                                                                                                  |
| :------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`INTRO`**, **`CORRIDOR`**, **`STAIRS`**                                                                                                    | **Disabled / Greyed Out**              | Mid-traversal or R1 escape cutscene (no combat bay to yield in; player uses `Save & Quit` or waits for arrival).                                                                                                                                                                                                                                                                                                               |
| **`DEATH_COLLAPSE`**, **`VICTORY_FLOURISH`**, **`OUTRO`**                                                                                    | **Disabled / Greyed Out**              | Battle or R30 outcome is already resolved; let collapse/flourish/outro finish cleanly.                                                                                                                                                                                                                                                                                                                                         |
| **`PLAYER_TURN`**, **`NAMEPLATE`**, **`ENEMY_INTRO`**, **`TURN_STEP`**, **`WEAPON_SWAP`**, **`REWARD_MODAL`**, **`DOT_TICK`** _(non-lethal)_ | **Enabled (Immediate Blend)**          | On 2-step confirm: `activeRun` wipes immediately -> Pause closes (black bars OFF) -> enemy settles smoothly into `composed` idle (or stays collapsed on `REWARD_MODAL`) -> hero interpolates over **`~80ms`** from live stance into their `~1.85-2.0s` Weapon-Keyed Surrender Tableau -> Debrief (`SURRENDERED`).                                                                                                              |
| **`VERDICT_HOLD`**, **`ACTION_CINEMATIC`**                                                                                                   | **Enabled (Queued Finish-Then-Yield)** | On 2-step confirm: sets `pendingSurrender = true`, closes Pause, and locks further input -> **lets the active attack/projectile/hop finish naturally back to home anchors** (zero mid-air freezing or teleporting; if that strike kills either fighter, the lethal outcome takes priority!) -> on clean return-to-home, smoothly blends (`~80ms`) straight into the Weapon-Keyed Surrender Tableau -> Debrief (`SURRENDERED`). |

---

## 10. Phased Rollout Map (Interlocked With Physics Micro-Passes)

| Pass                                | Exact Scope                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| :---------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`2B-PHYS-1..3`**                  | `physics_types.ts` + `kinematics_solver.ts` (Mass/Surface tables, Asymmetric Gravity, Coulomb Skids, Runway Clamp, 5-Skeleton `AnatomyProfile` + Tiered Wrist-Locks, Whip-Lag/Overshoot, Two-Tier Glow-Swap Catch Dip, Dynamic Flinch/Dodge Footwork, Phase-Driven 2-Bone Leg IK & `#devlab` `[Y]` telemetry).                                                                                                                                             |
| **`2B-M1b`**                        | Sword 2H Longsword + Laws 1-3 + `perspective_slash.ts` + `HERO_OVERDRIVE` Guard-Shatter Crit + `ActionScriptId` / `WeaponCue` / `AnchorTrack` / `defenderCues` type scaffolds + Sword Intro Breach & Surrender.                                                                                                                                                                                                                                            |
| **`2B-PHYS-4`**                     | `contact_solver.ts` Part 1: `defenderCues` 8-cue reaction engine + 5-skeleton fallbacks, Clash Force-Tension (`x_guard_clash`), Floor-Burial Penetration/Pry-Out (`>= 500ms` dwell), Damped Shaft Twang & Procedural Melee Parry Bounce-Back.                                                                                                                                                                                                              |
| **`2B-M2..M5`**                     | **Axe** (`axe` rename + 3-Hit Kneeling X-Guard Crush Crit), **Greatsword** (Marcus counterweight + Floor-Slam Pancake + Hand-Dust Flourish), **Spear** (single-axis integrity + failed-sidestep Crit), **Gauntlets** (guard-split flurry + asymmetric vertical Uppercut) + respective Intro Breaches & Surrenders.                                                                                                                                         |
| **`2B-PHYS-5` + `2B-R1..R5`**       | `contact_solver.ts` Part 2 (Coupled Bowstring Flex, Ballistic Tangents/Spin, Dome-Normal Block Ricochets, Cast Recoil, `comRatio` Dropped Prop Clatter) + all 5 Ranged weapons (**Wand, Tome, Bow, Throwing Daggers, Astral Orb**) + Intro Breaches & Surrenders.                                                                                                                                                                                          |
| **`2B-PHYS-6` + `2B-VFX / HERESY`** | `secondary_motion.ts` (`12 FPS` Verlet cloth, rigid pendulums, micro-ribbons, hover springs, `FloatingCaster` Re-Ignition, Velocity Pixel Motion Blur) + Global `OBSIDIAN_CRIMSON`, `heresy_arc_crackle`, `eclipse_warp_strips`, core Heresy Crit undodgeable flag, `#devlab` `[H]` toggle, and all 10 Base Heresy Crits (including Axe Yank-Crush, Bow sequential arrow rain, Daggers behind-target knee-drop + warp return, Astral Orb `envLightSnuff`). |
| **`2B-SFX` & `2D` (`2D-PHYS-7`)**   | Parametric `plinkfx` audio pairing, 8 Biomes + `BiomeSurfaceProfile` + `envImpulseSlots` + R30 Outro dimensional weapon-dismissal + 15-State Quit/Surrender fallback wiring.                                                                                                                                                                                                                                                                               |
| **`2E` / Hybrid Heresy Pass**       | 15 Hero `HeroVfxProfile` palettes + `trailFlavor` emitters + 5 Shop Hybrid quick-swap Heresy Crits (`~75-95ms` `heresy_quick` Glow-Swaps via Contracts A/B/C/D with zero `choreographer.ts` rewrites).                                                                                                                                                                                                                                                     |
