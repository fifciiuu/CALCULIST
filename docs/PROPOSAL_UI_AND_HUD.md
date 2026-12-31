# CALCULIST — Full UI, HUD & UX Design Proposal

> **Player-Facing Commercial Title:** **`CALCULIST`** _(Studio Credit: **Mathinik**)_
>
> **Internal Repository Codename:** `calculist` _(Keep repo path, `calculist_db`, `CALCULIST_SPEC.md`, `calculist-craft`, and internal identifiers untouched to prevent import breakage, save wipes, or agent confusion.)_
>
> **Document Status:** Two-Layer Design Blueprint (Q1-Q50 + Brand & Logo Lock Complete — Ready for Notebook Source Lock & `/impeccable` Collaboration across Passes `3A`, `3B`, `3C`, and `4A`)
>
> **How Antigravity & `/impeccable` Must Read This Document:** Every screen below is explicitly divided into two lanes so `/impeccable` is **never** handcuffed into rigid boilerplate:
>
> 1. **Hard Functional Contracts (Non-Negotiable):** Exact UX behaviors, brand isolation, FSM/modal safety rules, economy timing, touch targets (`>= 48px`), zero-delay timer sync, pixel-grid integer scaling, and accessibility invariants.
> 2. **Flexible Visual Proposals (Starting Baseline for `/impeccable`):** Reference layouts, proportions, logo craft, material treatments, and spacing that `/impeccable` is explicitly invited to elevate, rebalance, and refine into cohesive 32-bit dark-fantasy craft (_Blasphemous_ / _Dead Cells_ contrast).

---

## 1. Brand Isolation, Visual Material Language, Cursors & Pixel Asset Pipeline

### A. Brand Separation Contract (`src/config/brand.ts`)

- **Single Source of Public Brand:** Export `GAME_TITLE = 'CALCULIST'`, `STUDIO_NAME = 'Mathinik'`, and `BUILD_VERSION` from one lightweight `src/config/brand.ts` module wired strictly to player-facing surfaces:
  1. `index.html` `<title>` (`CALCULIST`)
  2. Home Screen Title Logo Lockup (**zero `"v2"` anywhere in the logo**)
  3. Tauri v2 desktop window title & Capacitor mobile app display name (Pass `4A`)
  4. Store metadata & public-facing `README`
- **Internal Codename Stability:** Never mass-rename internal folders, `calculist_db`, skill names, or internal test fixtures — players only ever see **`CALCULIST`** (and optional **`Mathinik`** studio credit).

### B. Hard Functional Contracts (Global)

- **Zero-Framework Modular Token CSS (`src/styles/`):** Strict split across `tokens.css`, `layout.css`, `components.css`, `menus.css`, and `battle_hud.css`. Zero external CSS frameworks, zero rounded SaaS card aesthetics, zero blurry drop-shadow slop, zero raw Unicode emojis, and zero native browser `title="..."` tooltips.
- **Local Offline Fonts & Tabular Numerals:** All typography loads exclusively from bundled `public/fonts/*.woff2`. Every equation, timer, HP/Shield value, stat readout, and Runic Gold counter MUST use **slashed-zero monospace with `font-variant-numeric: tabular-nums`** so live ticking values never jitter horizontally.
- **Global Modal Dismissal Law:**
  - **Non-Mandatory Modals** (_Pause_, _Settings_, _Shop Purchase Confirm_, _Heretic Dossier_, _Portrait Picker_, _Quit Confirm_, _Surrender Confirm_, _Reset Profile Confirm_) MUST dismiss cleanly on **`Esc`** OR **clicking outside** the modal frame, with focus trapping and weighted entry motion.
  - **Mandatory Choice Modals** (_Sigil Draft_, _Relic Claim_, _Escape Complete_) MUST explicitly block backdrop-click and `Esc` dismissal so players can never lose a reward or softlock a run.
- **Reusable `pixelfx` Preset Mandate:** Campfire flames, wall torches, and combat attack VFX should inspect and adapt real presets inside `node_modules/pixelfx` rather than re-inventing every primitive from scratch.
- **Icon-Backed Controls (Zero Text-Only AI Slop):** Every major navigation button, menu action, tab, and modal action carries a custom crisp pixel icon aligned to the Integer Pixel Asset Pipeline below.

### C. Integer Pixel Asset Pipeline (Zero Mixels, Zero Blurry Downscaling)

Never shrink a dense `128x128` image into a `24px` button (which destroys 80% of the pixels). Match native pixel grids strictly to integer CSS scale factors with `image-rendering: pixelated`:

| Asset Category                                                                                                 | Native Pixel Grid | Rendered Display Size                    | Implementation Seam                                                                                                                                                             |
| :------------------------------------------------------------------------------------------------------------- | :---------------- | :--------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Menu, Tab & Action Icons** _(Sword, Coin Pouch, Grimoire, Cog, Crossed Lances, Shield, Lock, Pencil, Quill)_ | **`16x16` px**    | `16x16` (`1x`) or `32x32` (`2x`)         | Modular inline pixel-SVG catalog in `src/presentation/ui/pixel_icons.ts`.                                                                                                       |
| **Runic Gold Currency Token**                                                                                  | **`16x16` px**    | `16x16` (`1x`) or `24-32px`              | Inline pixel SVG **Notched Octagonal Coin** (beveled burnished gold, `#08070d` ink contour, warm top-left bevel, recessed dark diamond-sigil rune, `2-frame` idle glint sheen). |
| **Difficulty Horned Crests**                                                                                   | **`24x24` px**    | `24x24` (`1x`) or `48x48` (`2x`)         | 4 escalating inline pixel-SVG horned skull/demon crests growing progressively nastier across `EASY -> MEDIUM -> HARD -> NIGHTMARE`.                                             |
| **Mastery Seal / Achievement Icons**                                                                           | **`32x32` px**    | `64x64` (`2x`) or **`128x128` (`4x`)**   | Crisp chunky pixel sprites (`public/assets/seals/` or cached canvas bitmaps) rendered at exact integer multiples.                                                               |
| **Heretic Profile Portraits** _(Distinct Hero Head Poses + Future Vanquished Bosses)_                          | **`64x64` px**    | `128x128` (`2x`) or **`256x256` (`4x`)** | Authorable `64x64` PNG drop-ins in `public/assets/portraits/` (or enhanced cached `64x64` canvas portraits) scaled strictly at `2x` / `4x` integer pixels.                      |

### D. Desktop Custom Pixel Cursors (`24x24` Inline SVG — Resolving the Quill Clash)

Scoped strictly to `@media (hover: hover) and (pointer: fine)` so touch devices stay clean:

- **Default Pointer:** **Forged Iron Dagger Pointer** (angled silver-steel blade + tiny antique-gold crossguard — frees the Quill icon exclusively for _"Edit Name"_ inside the Heretic Dossier!).
- **Interactive Hover (`pointer`):** **Gilded Pointing Gauntlet**.
- **Text Input (`text`):** Slim **Iron-Gold Nib I-Beam**.

### E. Flexible Visual Proposals (Baseline for `/impeccable`)

- **Panel Architecture:** Sharp `0px` corners framed with `2px` outer `#08070d` ink contour + `1px` inner chamfered iron/stone highlight (`#2f2b3a` top-left, `#12101a` bottom-right) + `4x4px` notched iron corner rivets over deep obsidian-slate (`rgba(11, 10, 17, 0.88)`).
- **4 Forged Button Tiers (Desktop `40-48px`, Mobile touch floor `>= 48px`):**
  - **Primary CTA (`START`, `CONTINUE`, `ESCAPE`, `PURCHASE`, `CLAIM`):** `48px` tall, deep crimson-iron fill (`#7f1d1d -> #991b1b`), `2px` burnished antique-gold trim (`#d4a84b`), `#f5efe2` ivory label, inner top-edge glint.
  - **Secondary (`SHOP`, `CODEX`, `SETTINGS`, `BACK`, `NEXT`, `QUIT`):** `40px` tall, weathered obsidian-iron (`#1a1724 -> #262134`), `2px` cool-steel border (`#4b465c`), `#dcd4c4` parchment text.
  - **Danger (`SURRENDER`, `RESET PROFILE`):** `40px` tall, dried-blood slate (`#2b1015`), `2px` dull crimson border (`#b91c1c`), flaring `#ef4444` on hover.
  - **Locked / Disabled (`DUEL`, No-Save `CONTINUE`, Sealed Nightmare):** `45%` opacity, flat `#121018` charcoal, muted iron border, zero hover lift.
- **Weighted Medieval Motion (`cubic-bezier(0.22, 1, 0.36, 1)`, `150-180ms`):** Hover brightens border + `1px` inner sheen sweep + subtle `2px` rightward nudge on vertical menu items (zero rubbery scale bounce); Active press executes physical `translateY(2px)` stone-slab depression + muted `plinkfx` click; Keyboard focus renders a crisp `2px` pale-gold outline offset `2px` outside the ink border.
- **5-Step Typography Scale:** Display Logo Lockup (`~88-112px` tall bespoke crest) -> Page/Modal Titles `22-26px` uppercase (`0.08em` tracking) -> Button/Card Headers `14-16px` (`0.06em`) -> Rule Text `13-14px` (`line-height: 1.4`) -> Slashed-zero `tabular-nums` Monospace for all math/timers/stats.
- **Unified Menu Top Bar (`56px` Desktop / `48px` Mobile):** Shared across Briefing, Shop, and Codex (`← HOME` left, Page Title or Briefing Stepper center, Runic Gold Pill right) for zero vertical layout jump across `SceneRouter` transitions (`~220ms` `#scene-curtain` cross-sweep).

---

## 2. Home Screen & `CALCULIST` Title Logo Lockup (`src/presentation/ui/home_page.ts`)

### Hard Functional Contracts

- **Living Campfire Backdrop:** Full-bleed `100dvh` `480x270` animated campfire diorama (adapting `pixelfx`'s campfire preset), showing `1-5` `recentClassIds` Fisher-Yates shuffled across curated stone/log seats with shared `disheveled`/`tattered` wear camouflage whenever an `activeRun` exists (strictly silent poses, zero dialogue).
- **Always-Visible `CONTINUE` & Static `START`:** `CONTINUE` ALWAYS renders at the top of the menu stack — **greyed out and unselectable** when no `activeRun` exists. Clicking **`START`** leaves all campfire heroes peacefully resting and routes straight to Briefing; clicking **`CONTINUE`** locks UI (`uiActionLock`), fades the left rail (`~200ms`), plays the active runner's silent `~450-550ms` stand-up weapon-ready reveal around the fire, and sweeps `#scene-curtain` into Battle.
- **Profile Trigger & Settings Modal:** Top-left displays the clickable Heretic Profile badge (active portrait + username) opening the **Heretic Dossier Modal** (Section 7B). Clicking **`SETTINGS`** opens the reusable **Settings Modal** (Section 7A) directly over the campfire. **`DUEL`** (renamed from `LAN PVP`) sits disabled/locked with a padlock icon and muted `SOON` badge.
- **Zero Version Tag in Title:** The Home screen logo displays strictly **`CALCULIST`** (never `"Mathinik v2"` or `"v2"`). Any build/version stamp (`v1.0`) sits strictly as an unobtrusive `10px` muted slate mark in the far bottom-right corner alongside a subtle `MATHINIK` studio credit if desired.

### Flexible Visual Proposal — `CALCULIST` Title Logo Lockup (Baseline for `/impeccable`)

- **Placement & Footprint:**
  - _Desktop (`1280x800` - `1920x1080`):_ Anchored directly atop the Left Command Rail (`width: 100%` of the `270-340px` rail, `height: ~88-112px`), maintaining `20-24px` vertical breathing clearance above `CONTINUE`.
  - _Portrait Mobile (`390x844`):_ Centered horizontally in the upper `18%` moonlit sky band above the campfire diorama.
- **Bespoke Engraved Crest Craft (Never a Bare Webpage `<h1>`):**
  - Render **`CALCULIST`** as a crisp **bespoke pixel-art / engraved inline SVG wordmark** with sharp chiseled gothic-serif uppercase letterforms (`C` and `T` subtly taller/flared to anchor the silhouette cleanly).
  - **Surface Material:** Weathered **bone-ivory to cold steel-silver** vertical bevel (`#f5efe2 -> #94a3b8`), bounded by a crisp `2px` `#08070d` ink contour + `2px` hard drop-offset and `1-2` subtle forged steel notches.
  - **Campfire Light Integration:** Subtle warm amber-gold rim highlight strictly along the lower-right bevel edges of the letters so the wordmark feels physically illuminated by the live campfire sitting to its right.
  - **Under-Rule Emblem:** Directly beneath the lettering sits a sharp **horizontal wrought-iron blade divider** centered around a single glowing **crimson-gold diamond sigil** (tying together the Runic Gold octagonal rune and Heresy motif).

### Flexible Visual Proposal — Home Composition & Button Stack (Baseline for `/impeccable`)

- **Desktop (`1280x800` - `1920x1080`):** Campfire anchors center-right (`worldX ≈ 270`); a soft horizontal dark-ink scrim (`rgba(8,7,13,0.90) -> transparent`) covers the left `38%` so the right `62%` campfire stays 100% unobstructed.
- **Left Command Rail (`width: clamp(270px, 28vw, 340px)`, anchored `left: clamp(32px, 5vw, 72px)`, vertically centered):**
  - Top: **`CALCULIST`** bespoke gothic crest lockup + wrought-iron sigil divider.
  - Below: Clean **6-row full-width single-column vertical stack** (`gap: 10px`, every button carrying a crisp `16x16` pixel icon on the left):
    1. **`CONTINUE`** (`52px` tall; when active, Primary crimson-gold style showing a subtle `11px` monospace sub-line like `OVERWORLD · R14 · VAGRANT BLADESMAN`; when inactive, dimmed charcoal & unselectable).
    2. **`START`** (`48px` tall; Primary if no `activeRun`, elevated steel-gold Secondary if `CONTINUE` sits above).
    3. **`SHOP`** (`42px` tall Secondary + coin-pouch/anvil icon).
    4. **`CODEX`** (`42px` tall Secondary + grimoire icon).
    5. **`SETTINGS`** (`42px` tall Secondary + wrought-iron cog icon).
    6. **`DUEL`** (`40px` tall Locked/Disabled + crossed-lances icon + padlock / `SOON`).
- **Top Corners (`padding: 20px 28px`):** Top-Left = clickable Heretic Profile Pill (`40x40` portrait thumbnail + name + subtle hover highlight); Top-Right = **Runic Gold Pill** (`16x16` octagonal coin + `tabular-nums` career balance).
- **Portrait Mobile (`390x844`):** Top `44%` frames the full campfire + centered **`CALCULIST`** crest; bottom `56%` holds the full-width 6-button stack (`>= 48px` row height) over a bottom-up dark vignette.

---

## 3. 3-Step Briefing Wizard (`src/presentation/ui/briefing_page.ts`)

### Hard Functional Contracts

- **Recall & Zero-Prose Discipline:** Automatically recalls `profile.lastLoadout`. Zero flavor paragraphs on any step. All 3 stepper tabs (`1. CLASS · 2. REALM · 3. EDICTS`) are directly clickable at any time (`ArrowUp/Down` cycles Step 1 classes, `Enter` advances/launches on Step 3, `Esc` steps back to `HOME`).
- **Step 1 — Class & Locked Hybrid Preview:**
  - Tabs: `ALL`, `MELEE`, `RANGED`, `HYBRID`. Clicking an unowned Shop Hybrid previews it on the right pedestal with **poke disabled** without overriding the currently equipped owned class in the bottom ribbon.
  - Locked Hybrid visuals: List row `40x40` portrait shows **dimmed icon + padlock ONLY (no chains)**; Pedestal renders the dimmed rig behind a **central padlock + full horizontal middle chains**, with a clickable **`PURCHASE`** CTA button directly underneath that routes straight to that exact Hybrid in `SHOP` ready to buy.
- **Step 2 — Hover-Only Seamless Realm Thumbnails & Hard-R30 Nightmare Gate:**
  - Twin `OVERWORLD` and `NETHERCORE` cards render bespoke animated scenes from `biome_renderer.ts` that animate **strictly on hover** using a seamless **`120`-frame loop** (`frame 120 === frame 0`, `10.0s` at `12 FPS`, respecting `Particles` & `prefers-reduced-motion`).
  - Switching Realms clears mismatched Realm Edicts while preserving active General Edicts.
  - 4 Difficulty cards (`EASY 0.75x`, `MEDIUM 1.00x`, `HARD 1.30x`, `NIGHTMARE 2.00x`) with escalating pixel-SVG **horned skull/demon crests** and **zero static caption or sample equation box**.
  - **Per-Realm Nightmare Unseal:** Nightmare stays wax-sealed (`CLEAR HARD R30 TO UNSEAL` + padlock) until `clearedHardOverworld` / `clearedHardNethercore` is true for the selected Realm.
- **Step 3 — Edicts & Launch:**
  - Filter tabs `ALL (10)`, `GENERAL (5)`, and active realm (`OVERWORLD (5)` or `NETHERCORE (5)` — never displaying the unselected realm's 5).
  - Keeps **`CLEAR ALL`** (greyed/disabled at `0` active); zero `STANDARD OATH` badge.
  - Each Edict card displays its wax-seal toggle, name, `+10% RG` (`+30%` Blood Tithe), green inline pixel-SVG **vertically stacked double upward arrowheads** upside line, and red inline pixel-SVG **vertically stacked double downward arrowheads** challenge line.
- **Bottom Loadout Ribbon Contracts:** Uses full **`OVERWORLD`** / **`NETHERCORE`** names (never abbreviated), **`NO OATHS`** when `0` Edicts are active, primary launch label strictly **`ESCAPE`** on Step 3 (never `"BEGIN ESCAPE"`), and **omits any live Runic Gold multiplier** (multiplier appears strictly on Step 3 Edict seals and during the Debrief stamp ceremony).

### Flexible Visual Proposal (Baseline for `/impeccable`)

- **Persistent Frame (`100dvh`, zero outer scroll):** `56px` Top Stepper + `68px` Bottom Loadout Ribbon leaving `~84%` viewport height for step content.
- **Centered Bottom Loadout Ribbon (`18B` Layout):**
  - _Left:_ `40x40` equipped Hero portrait + Class Name | Full Realm tag (`OVERWORLD` / `NETHERCORE`).
  - _Center:_ Secondary **`BACK`** (`100px`, hidden on Step 1) + **`NEXT ->`** (`130px` on Steps 1-2) morphing into glowing crimson-gold Primary **`ESCAPE`** (`180x46px`) on Step 3.
  - _Right:_ Difficulty crest + label (`HARD`) | Oath chip (`3 OATHS` or muted `NO OATHS`).
- **Step 1 Split (`38%` Left / `62%` Right):**
  - _Left (`clamp(300px, 36vw, 420px)`):_ `34px` filter tabs over scrollable `56px` rows (`40x40` portrait, Class Name, `16x16` weapon SVG, damage-type pip; `3px` left antique-gold bar on equipped row).
  - _Right:_ Top `~55%` live `16:9` Torchlit Pedestal (`150ms` spammable poke, alternating A/B on Hybrids; `PURCHASE` button directly beneath on locked Hybrids) -> Engraved Signature Passive strip -> Compact `2x3` horizontal stat bars (`HP`, `ATK`, `SPD`, `DEF`, `RES`, `PEN`) with `tabular-nums` integers.
- **Step 2 Vertical Split:** Top `~52%` side-by-side `16:9` animated Realm cards (`gap: 20px`) -> Bottom `4`-column Difficulty card row (`height: ~104px`, centered horned crest + Difficulty title + RG multiplier tag).
- **Step 3 Grid:** `40px` filter strip (`ALL / GENERAL / REALM` left; `CLEAR ALL` right) over a crisp **`2-column x 5-row`** wax-seal card grid (`min-height: 76px` per card, fitting cleanly on `1080p` without scroll).
- **Mobile Adaptation:** Portrait (`390x844`) pins Step 1 pedestal/passive to top `38%` over scrollable rows, stacks Realm cards above a `2x2` Difficulty grid, and stacks Step 3 Edicts in `1` column; Landscape (`844x390`) keeps the `2`-column Desktop split with slim `44px` top/bottom bars.

---

## 4. Battle Arena HUD & Cockpit (`src/presentation/ui/battle_hud.ts`)

### Hard Functional Contracts

- **Adaptive-Wide HUD Centering:** On Desktop (`480-640x270`), the entire Battle HUD anchors inside a **centered `16:9`-safe inner container** so HUD plates never drift into ultrawide flanks. When `11%` black bars slide in (`320ms`), the outer HUD fades smoothly `1 -> 0` in lockstep.
- **Real-Time Overhead Micro-HP Bar (On-Canvas):** Both fighters carry a razor-slim micro-HP (+ thin cyan Shield) bar hovering directly above their head (`~26-30px x 3-4px`, `1px` `#08070d` ink border, instant chunking + ghost drain) that stays **live at every `COMMIT_HIT_GATE` even while black bars fade the top HUD away**. Hero Equation Bubbles and Enemy Dialogue Bubbles MUST anchor strictly **above** this overhead bar with zero overlap.
- **Mirrored 5-Slot Overlapping Agility & Milestone Guard Pips:**
  - _Hero Agility:_ `5` overlapping pip sockets (`1-5` cool-silver fills, `6-10` bright-gold overlays).
  - _Enemy Guard (Titans / Champions / Pinnacles ONLY; completely omitted on Regulars):_ Mirrors the exact **`5`-slot overlapping pip gauge** (`1-5` steel-iron base fills, `6-10` gold overlays). Lower-stack Titans (`3` or `4` stacks) render active pips alongside visibly greyed-out inactive sockets; pulses blazing gold during Ultimate Charge; shatters and refills over `1.2s` on Staggered.
- **Zero-Delay Frame-Sync Solve Timer Bar (Fixes v1 Color Lag):** Cohesive vertical-sheen bar with crisp `2px` divider notches at **`30%`** (Crit cutoff) and **`60%`** (Normal cutoff). Both `width` and zone color MUST update synchronously off `elapsed / timeLimit` with **`transition: none`** on width/color so crossing `30%`, `60%`, or `80%` snaps instantaneously (`Burnished Gold -> Steel-Green -> Deep Navy -> Flickering Crimson`).
- **Runic Gold Coin-Drop Magnet Target:** The top-center Runic Gold pill fades back in early during `VICTORY_FLOURISH` (peeking cleanly above the top cinema bar) to physically catch the staggered bouncing octagonal coins and tick live in `tabular-nums` with a `2-frame` gold glint.
- **Opposite-End Click/Tap-Only Active Verbs:** `REROLL` (far left) and `SKIP` (far right) MUST be `>= 48x48px`, strictly click/tap-only (no typing-interference hotkeys), displaying remaining charge pips and — when empty — strictly the raw remaining battle integer (e.g., `2`, **no `"BTL"` suffix**).
- **Forgiving Input & Realm-Adaptive Mobile Numpads:** Auto-focused Desktop input (`3px` empty-Enter shake, panic-mash sanitizer, `4.0s` Fading Ink ember bar underneath). Mobile uses `inputmode="none"` and dynamically swaps across **3 context-aware grids** (`>= 48px` minimum touch target):
  1. _Overworld Standard:_ `3x4` (`0-9`, `DEL`, `SUBMIT`, dynamically adding `.` under _Fractured Scales_).
  2. _Nethercore Binary:_ Giant twin **`0`** and **`1`** thumb slabs (`~110px` tall) above `DEL` + `SUBMIT`.
  3. _Nethercore Hex:_ Compact `4x4` grid (`A-F` indigo-trimmed + `0-9` + `DEL` / `SUBMIT`).

### Flexible Visual Proposal (Baseline for `/impeccable`)

- **Desktop Top 3-Zone Mirrored Header (`height: ~86px`, `padding: 12px 16px`):**
  - _Left (`~34%`) — Hero Plate:_ Circular `64x64` wear-synced portrait (`±1px` 2-frame ring-jolt on wear drop, overlapping gold `x5` Combo Crest on bottom-left rim) beside 3 stacked rows: (1) Class Name + `HP / MAX` + cyan `+SHIELD`, (2) `14px` crimson HP bar (pale-ivory Ghost Bar `150ms` hold -> `300ms` drain) + `4px` cyan Shield trim, (3) 5-slot overlapping Agility gauge + `16x16` Status/Buff icons.
  - _Center (`~32%`) — Utility & LASS FLIP Timeline:_ Top `24px` micro-bar (`R14 · IRONKEEP` | Runic Gold Magnet Pill | `28x28px` Pause `||` icon button) over the `36px` horizontal **LASS FLIP Turn Timeline** (`5-6` `28x28` mini-portrait chips, zero arrows, active turn `1.1x` on far left).
  - _Right (`~34%`) — Enemy Plate:_ Exact mirror — circular `64x64` portrait (crimson pulse during Ultimate Charge, `TITAN / CHAMPION / PINNACLE` badge tucked beneath ring) beside HP/Shield/Ghost bars, mirrored 5-slot Milestone Guard gauge, and Statuses.
- **On-Canvas Speech & Equation Bubbles:** Stepped-pixel obsidian/parchment frames anchored above overhead micro-HP bars — Hero Equation Bubble shifts across all 5 Verdict border colors before fading out; Enemy Dialogue Bubble runs `32 chars/sec` typewriter with bottom-right `SPACE` chevron on completion.
- **Desktop Bottom Answer Cockpit (`height: ~104px`, `max-width: 680px`, centered over darkened `22px` sub-floor vignette):** Full-width `6px` frame-synced Solve Timer Fuse Bar along top edge -> `REROLL` (`56x52px`) far left | Mirrored Monospace Equation + `44px` Answer Input Box centered | `SKIP` (`56x52px`) far right.
- **Mobile Portrait (`390x844`):** Top `42%` (`320x210` arena under slim `48px` mirrored plates w/ `40x40` portraits & `4`-chip mini Timeline) -> Middle `74px` timer + equation + read-only display + `48x48px` `REROLL`/`SKIP` -> Bottom `45%` Realm-Adaptive Numpad (`>= 52px` keys, `6px` gutters).
- **Mobile Landscape (`844x390`) 2-Column Cockpit:** Left `62%` (`~523x390`: `46px` slim HUD + fixed-aspect `480x270` canvas + `54px` timer/equation readout) | Right `38%` (`~321x390`: top `REROLL`/`SKIP` row + full-height adaptive numpad with oversized crimson-gold `SUBMIT` bottom-right).

---

## 5. In-Battle Modals & Debrief (`src/presentation/ui/modals/` & `debrief_page.ts`)

### A. Pause Modal (Dismissible via `Esc` or Outside Click)

- **Hard Functional Contracts:**
  - Displays pulsing amber live-clock warning (`TRIAL LIVE — 8.4s`) during `PLAYER_TURN` (MasterClock keeps running); freezes MasterClock cleanly in all other phases.
  - **4 Tabs:** **`BATTLE`** · **`CHRONICLE`** _(strictly NO entry count number on tab)_ · **`BUILD`** · **`SETTINGS`** (reuses Settings controls cleanly).
  - Inside **`BATTLE`**: **`RESUME`**, **`QUIT`**, and **`SURRENDER`** (greyed/disabled on `INTRO / CORRIDOR / STAIRS / DEATH_COLLAPSE / VICTORY_FLOURISH / OUTRO` per the 15-State Surrender Fallback Matrix).
  - **Dedicated 2-Step Confirmation Modals (No Inline Label Flips):** Clicking **`QUIT`** opens a confirmation modal (_"Are you sure you want to quit? Your progress will be saved."_, gray **`CANCEL`** left, **`QUIT`** right). Clicking **`SURRENDER`** opens a confirmation modal (_"Surrender this escape? Your banked Runic Gold will be kept."_, gray **`CANCEL`** left, crimson **`SURRENDER`** right). Both dismiss via `Esc` or outside click.
  - **`CHRONICLE` Content Contract (150-Entry Ring Buffer, Newest Top):** Explicitly logs color-coded encounters (**`"Encountered Enemy: [Name]"`** tinted by Regular / Titan / Champion / Pinnacle tier) AND detailed real-priority DoT/Fusion tick entries mirroring `dot_tick.ts` (e.g., exact Fusion name, damage dealt, Shield shred, Guard clamp, Slow %, and remaining turns).
  - **`BUILD` Tab:** Clean read-only snapshot of Hero Passive, active Relics, Covenant progress pips (`2/3`), and `[LONE]` Sigils.
- **Flexible Visual Proposal:** Compact centered wrought-iron slate (`max-width: 440px`) with `28px` monospace Chronicle ledger rows (`[T12]` stamp + `2px` color-coded left pip).

### B. Sigil Draft (`REWARD_MODAL`) & Relic Award Modal (Mandatory — No Outside-Click Close)

- **Hard Functional Contracts:**
  - **Sigil Draft:** 3 vertical cards pick 1; `2` Redraws (`3` w/ _Fate Weaver_). Mouse/Touch clicks claim immediately; Keyboard `1 / 2 / 3` highlights card with **`CLAIM`** badge (never `"CONFIRM"`), and 2nd press / `Enter` claims.
  - **Minimalist `[R]` Keycap:** Desktop Redraw button displays a crisp minimalist **white-edged square keycap icon with `R` inside** beside remaining charges (`disabled` at `0`), flanked by a **`VIEW BUILD`** drawer toggle.
  - **Relic Modal (`R10 / R20` & `R30` Endless Entry):** Single shrine card with strictly **`CLAIM`** CTA.
  - **Endless Owned-Relic Auto-Skip (`R31+`):** Mirrors empty-pool Sigil skipping — whenever a player defeats an Endless Champion/Pinnacle whose Relic is already owned, **skip the Relic Modal completely** and fold the `+100` Runic Gold bonus straight into the boss's physical coin burst!
- **Flexible Visual Proposal:** `max-width: 860px` 3-card tarot spread (`~250x340px` cards, rarity top trim, `48x48` Sigil icon, `[LONE]` vs `[COVENANT 1/3]` diamond pips); Relic shrine `max-width: 440px` (`64x64` icon over subtle rotating rune halo).

### C. `Escape Complete` Modal (R30 Outro — Mandatory Choice)

- **Hard Functional Contracts:** Appears over black right after the `10-15s` Citadel Gates / Tower Doors outro. Displays a **`NIGHTMARE UNSEALED`** crimson-gold wax banner on first Hard R30 clear.
- **Vertical Stacked Hierarchy (`38B`):** Top full-width Primary CTA **`KEEP RUNNING`** carrying strictly the sub-label **`ENDLESS CHASE`** (zero `"+ PINNACLE RELIC"` text); Bottom full-width Secondary CTA **`CONCLUDE ESCAPE`**.

### D. Debrief & Collapsible `Trial Ledger` (`debrief_page.ts`)

- **Hard Functional Contracts:**
  - **3 Canonical Outcomes:** **`ESCAPED`** (antique gold), **`DEFEATED`** (dried crimson), **`SURRENDERED`** (weathered iron — universal for all concedes across R1-R30 & Endless).
  - **Sequential Accelerating Wax-Seal Multiplier Ceremony (All 3 Outcomes):** Combat coins bank raw base Runic Gold per fight; at Debrief, the payout ceremony displays `BASE GOLD` -> slams the **Difficulty wax seal first** (`0.75x - 2.00x`) -> sequentially stamps **each active Edict wax seal one-by-one** (accelerating cadence cleanly when many Edicts are stacked) with `plinkfx` thuds while `TOTAL EARNED` ticks upward live (`Space` or click completes tally instantly).
  - **`Trial Ledger` Zero-Solve Fallback:** Filter pills (`ALL` · `WRONG` · `GRAZE`) over `EQUATION | YOURS | ANSWER | TIME` monospace rows. Explicit `0%` accuracy guard (`Number.isFinite`). If **`0` equations were solved**, display a neutral **`NO EQUATIONS RECORDED`** state (never falsely stamping _Flawless_); if `>= 1` solved with `0` mistakes, display antique-gold **`FLAWLESS LEDGER — ZERO ERRORS`**.
- **Flexible Visual Proposal:** Centered gothic ledger (`max-width: 720px`) with top outcome banner + horned difficulty crest, animated stamp payout bar, compact 4-tile stats strip (`ACCURACY`, `CRIT RATE`, `BEST COMBO`, `MEDIAN SOLVE` + per-op medians), expandable `TRIAL LEDGER` drawer button, and bottom `HOME` + `RUN AGAIN` (`lastLoadout` intact) actions.

---

## 6. Shop & 5-Tab Lazy Codex (`src/presentation/ui/shop_page.ts`, `codex_page.ts`)

### A. Shop (`CLASSES` & `WEAPON SKINS`)

- **Hard Functional Contracts:**
  - 2 Tabs: **`CLASSES`** (5 Shop Hybrids, `350 -> 1,500 RG`) and **`WEAPON SKINS`** (`COMING IN V2.1` placeholder slab). **Zero attack test buttons** (owned heroes trigger spammable `150ms` alternating A/B pokes on pedestal tap/click).
  - **2-Step Purchase Confirmation Modal (Anti-Fat-Finger):** Clicking a character's price pill NEVER buys immediately — opens a dismissible modal (`Esc` / outside click) showing `64x64` portrait top-left, short description, `2x3` stats, gray **`CANCEL`** left, and **`PURCHASE`** right.
  - **Insufficient Gold Behavior:** Both the list price pill AND the modal `PURCHASE` button render in muted **crimson-gold**; the list price pill **remains clickable** so players can inspect the confirmation modal, where `PURCHASE` is locked as **`INSUFFICIENT GOLD`**.
  - **Pedestal Unlock Celebration (`~1.1s` VFX + SFX):** Confirming a valid purchase closes the modal (`120ms`) and immediately animates on the live Torchlit Pedestal: (1) horizontal middle chains & padlock strain and **shatter into gravity-obeying iron links** across `FLOOR_Y` + golden `pixelfx` burst + metallic chain-snap & resonant medieval chord in `plinkfx`; (2) dim shroud lifts into a **`~750ms` bespoke Hybrid dual-weapon Unlock Flourish**; (3) antique-gold **`OWNED`** seal stamps onto the list row as top-right Runic Gold ticks down live.
- **Flexible Visual Proposal:** Briefing-symmetric `38%` left list (`64px` Hybrid rows w/ twin weapon icons & price/`OWNED` pill) / `62%` right live Torchlit Pedestal, Signature Passive & `2x3` stat bars (`max-width: 480px` confirmation modal).

### B. 5-Tab Lazy Codex (`CLASSES`, `PURSUERS`, `RELIQUARY`, `AFFLICTIONS`, `FORMULA GRIMOIRE`)

- **Hard Functional Contracts:**
  - **PvZ-Almanac 2-Tab Lore Integration (`CLASSES` & `PURSUERS`):** Right showcase splits cleanly into Top `~48%` live `480x270` Torchlit Pedestal + Bottom `~52%` **2-Tab Almanac Drawer**:
    - **`[ COMBAT ]`** — Signature Passive, `2x3` Stat Bars, and (for vanquished pursuers) Move List.
    - **`[ ALMANAC ]`** — Cleanly padded dark-parchment scroll housing the full **3-paragraph Class / Boss personality biography** or **1-paragraph Regular entry** (zero cramped slits, zero prose bleeding into Briefing).
  - **`PURSUERS` Progression Rules:** Unmet foes render as **pure black silhouettes running live `12 FPS` idle** (zero `"???"`, poke disabled); encountering unlocks portrait/title/Almanac; defeating adds an angled crimson wax **`VANQUISHED`** stamp + Move List.
  - **`RELIQUARY`:** Zero subtoggles — continuous sections for **Major Relics (`6`)**, **Covenants (`12` 3-piece bands)**, and **`[LONE]` Sigils**.
  - **`AFFLICTIONS` Base + Fusion Split (`45A` Custom):** Top row renders **`BASE DOTS`** (`4` full-description cards: `BLAZE`, `BLEED`, `POISON`, `BLIGHT`); directly below renders **`FUSION DOTS`** (`6` `2x3` recipe cards showing `[Base A] + [Base B] -> FUSION` + full rule). Hovering or clicking any Base DoT card **cross-highlights the 3 Fusion cards below** that depend on it. Followed beneath by **Hard CC (`3`)**, **Debuffs (`6`)**, and **Crit Buffs (`6`)**.
  - **`FORMULA GRIMOIRE`:** Overworld chain & solve-band reference left; live **`8-BIT / 12-BIT` Interactive Converter** right with clickable pixel bit-switches (`128..1`), synchronized slashed-zero `BIN / DEC / HEX` inputs, and an `AND / OR / XOR / SHIFT` sandbox tester.
- **Flexible Visual Proposal:** `PURSUERS` left pane uses Realm (`OVERWORLD / NETHERCORE`) + Tier (`ALL / REGULAR / TITAN / CHAMPION / PINNACLE`) filter pills above a scannable **`4-column` pixel tile grid** (`60` enemies browsed effortlessly without endless vertical scrolling).

---

## 7. Settings Modal & Heretic Dossier Modal

### A. Reusable Settings Modal (Opened From Home & Pause — Dismissible via `Esc` / Outside Click)

- **Hard Functional Contracts:**
  - **`AUDIO`:** `Master`, `Music`, `SFX` stepped sliders + clickable pixel mute icons + `tabular-nums` `%` (**zero release test blips**).
  - **`VISUALS & PHYSICS`:** Strictly 4 pure boolean **`ON | OFF`** switches (`Screen Shake`, `Impact Flash`, `Particles`, **`Ambient Physics`**) with **zero inline prose notes**. Place crisp `16x16` circular iron-rimmed **`?`** info badges directly right of **`Impact Flash`** and **`Ambient Physics`** — hovering (Desktop) or tapping (Mobile) reveals a clean obsidian popover listing explicit **`ON:`** and **`OFF:`** behavior.
  - **`ACCOUNT & SAVE` (No Local JSON Export/Import):** Includes a cleanly parked **`CLOUD ACCOUNT (GOOGLE PLAY / EMAIL — SOON)`** seam wired to an async `SyncAdapter` hook inside `SaveService`, above a Danger **`RESET PROFILE`** button opening a **2-step confirmation modal** (gray **`CANCEL`** left, crimson **`RESET`** right with brief deliberate unlock beat).
- **Flexible Visual Proposal:** Centered wrought-iron modal (`max-width: 580px`) with clear horizontal section rules and crisp icon-backed switches.

### B. Heretic Dossier Modal (Opened via Home Top-Left Portrait — Dismissible via `Esc` / Outside Click)

- **Hard Functional Contracts:**
  - **Two-Modal Portrait Picker:** Displays active Heretic portrait (`64x64` native @ `2x` `128x128` / `4x` `256x256` integer scale) with a crisp bottom-right **pencil/frame badge**. Clicking opens a **2nd Portrait Picker Modal** (`Esc` / outside click safe) displaying all unlocked hero head poses (plus future locked vanquished Milestone Boss portrait slots) with gray **`CANCEL`** left and Primary **`CONFIRM`** right.
  - **Unambiguous Name Edit:** Displays username beside a crisp **`16x16` Quill Icon** on the right signaling click-to-edit (`1-16` sanitized chars, `Enter` or blur commits to IndexedDB; zero clash with Desktop's Iron Dagger default cursor).
  - **Solo-First Career Ledger & Offline Mastery Seals:** Right pane houses a `2x3` **`CAREER LEDGER`** (`ESCAPES`, `BEST OW`, `BEST NC`, `BEST COMBO`, `MEDIAN SOLVE`, `LIFETIME RG`) above offline **`MASTERY SEALS`** (`32x32` native @ `2x`/`4x` integer pixel seals — e.g., _Nightmare Unsealed_, _Flawless Ledger_, _Full-Oath Escape_) stamping crimson-gold wax when earned and doubling as your crest when LAN **Duel** ships in Pass `4B`.
- **Flexible Visual Proposal:** Balanced `2`-column dossier card (`max-width: 680px`; `~220px` identity left column + flexible ledger/seals right column, stacking cleanly on Portrait Mobile).

---

## 8. Phased Implementation Map (`Passes 3A, 3B, 3C & 4A`)

| Pass          | Scope & `/impeccable` Integration                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| :------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`Pass 3A`** | `src/config/brand.ts` (`CALCULIST` / **Mathinik**), Modular CSS (`tokens / layout / components / menus`), `pixel_icons.ts` (`16x16` SVGs + `24x24` horned difficulty crests + Iron Dagger/Gauntlet/Nib cursors), `SceneRouter`, Home Screen (`pixelfx` campfire + bespoke **`CALCULIST`** engraved crest + always-visible `CONTINUE` + Heretic Dossier + Portrait Picker), 3-Step Briefing (hover-only `120`-frame biomes, Hard-R30 Nightmare gate, centered `ESCAPE` ribbon), and reusable Settings Modal (`?` popovers + `SyncAdapter` seam).            |
| **`Pass 3B`** | `battle_hud.css` & `battle_hud.ts` (Desktop `16:9`-safe plates, on-canvas real-time overhead micro-HP bar, mirrored 5-slot Guard pips, zero-delay frame-sync timer, Runic Gold coin-magnet pill, Portrait `390x844` & Landscape `844x390` adaptive numpads), Pause Modal (`BATTLE / CHRONICLE / BUILD / SETTINGS` + 2-step `QUIT` & `SURRENDER` modals), Sigil Draft (`[R]` keycap + `CLAIM`), Relic Modal (Endless owned-Relic auto-skip), `Escape Complete`, and Debrief (sequential accelerating wax-seal stamps + `Trial Ledger` zero-solve fallback). |
| **`Pass 3C`** | Shop (`CLASSES` / `WEAPON SKINS`, crimson-gold insufficient-gold flow, 2-step confirmation modal, `~1.1s` chain-shatter + Hybrid Unlock Flourish) + 5-Tab Lazy Codex (2-tab `[COMBAT]`/`[ALMANAC]` PvZ-lore drawer, `4-col` `PURSUERS` grid, `BASE DOTS` + cross-highlighted `6 FUSION DOTS`, live `8/12-BIT` `FORMULA GRIMOIRE`).                                                                                                                                                                                                                         |
| **`Pass 4A`** | Full `/impeccable` critique & visual elevation sweep across all viewports (`1920x1080`, `1280x800`, `390x844`, `844x390`), `hallmark` craft pass, `CALCULIST` Tauri/Capacitor packaging, and 60-action Playwright UI chaos QA.                                                                                                                                                                                                                                                                                                                             |
