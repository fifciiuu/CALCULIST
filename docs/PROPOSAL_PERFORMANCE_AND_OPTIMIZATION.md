# CALCULIST — Performance & Optimization Proposal (Stage 2D -> Stage 4A)

**Status:** Ready for Pass-by-Pass Integration (Zero Core Edits Required)  
**Target Architecture:** Native `640x360` Dual-Buffer Canvas 2D (`428x280` Portrait, `640..854x360` Adaptive-Wide) over `480x270` Logical World Space, Vanilla TypeScript + Vite SPA, `calculist_db` IndexedDB, `pixelfx`, `plinkfx`, Tauri v2 Desktop & Capacitor Mobile.  
**Core Rule:** Every optimization below lives strictly in `src/presentation/`, `src/styles/`, `scripts/`, or `vite.config.ts`—keeping Milestone 1 (`src/core/**`, `src/storage/**`) 100% sealed.

---

## 0. Canonical Performance Budgets

At native $120\text{ Hz}$ on mobile, the entire main thread has **$8.33\text{ ms}$** per frame to run `MasterClock`, physics, Canvas 2D rasterization, HUD updates, and browser compositing.

| Subsystem                                                 | Hard Budget                                                           | Why It Matters                                                             |
| :-------------------------------------------------------- | :-------------------------------------------------------------------- | :------------------------------------------------------------------------- |
| **Core Turn Resolution (`src/core/`)**                    | $\le 1.0\text{ ms}$ p95 _(currently $0.084\text{ ms}$ median)_        | Instant answer verification with zero input stall.                         |
| **Parametric Physics (`src/presentation/physics/`)**      | $\le 1.0\text{ ms/frame}$ _(currently $0.04\text{--}0.07\text{ ms}$)_ | Leaves $> 7\text{ ms}$ headroom for rendering and HUD.                     |
| **Full Arena Render (`colorBuf` + `lightBuf` + Present)** | $\le 3.5\text{ ms/frame}$ on mid-tier Android                         | Guarantees locked $120\text{ Hz}$ during Crit flurries and Boss Ultimates. |
| **Battle HUD Live Tick (`PLAYER_TURN`)**                  | $\le 0.4\text{ ms/frame}$ (0 layout reflows)                          | Keeps the frame-synced Solve Timer bar razor-exact.                        |
| **Mobile Numpad Input-to-Paint Latency**                  | $\le 16\text{ ms}$ (fires on `pointerdown`)                           | Prevents missed $30\%$ Crit cutoffs caused by `click` finger-lift lag.     |
| **Cold Start / Time-to-Campfire**                         | $\le 250\text{ ms}$ on mobile; initial JS $\le 120\text{ kB}$ gzip    | Offline SPA should feel instant like a native console cartridge.           |
| **Background / Menu Idle Power**                          | $0$ hidden-canvas ticks; `AudioContext` suspended                     | Stops mobile thermal throttling and battery drain on static screens.       |

---

## 1. Native `640x360` Dual-Buffer Canvas 2D Optimizations (Passes 2C–2E & 3A)

Upgrading from `480x270` ($129{,}600\text{ px}$) to `640x360` ($230{,}400\text{ px}$, and up to $307{,}440\text{ px}$ on `854x360` adaptive-wide) increases per-buffer pixel fill by $1.78\times$ to $2.37\times$. These six patterns keep dual-buffer rendering effortless at $120\text{ Hz}$.

### 1.1 `lightBuf` Active-Light Fast Path & Dirty-Rect Scissoring

- **Problem:** Clearing and compositing a full `640x360` `lightBuf` every frame wastes GPU fill-rate on calm frames where no additive glow (sparks, beams, flashes, torch halos) is active.
- **Optimization:** Track a boolean `lightBufDirty` plus a tight bounding rectangle `(minX, minY, maxX, maxY)` whenever any emitter draws into `lightBuf`.
  - If `lightBufDirty === false`, **skip clearing and skip compositing `lightBuf` completely** for that frame.
  - When active, clear and composite only the clamped dirty rect (`drawImage(lightBuf, rx, ry, rw, rh, rx, ry, rw, rh)`) on the present pass.
- **Where:** `src/presentation/render/compositor.ts` (Pass 2D-1 or Pass 2B-VFX polish).

### 1.2 Pre-Baked Offscreen Parallax Biome Strips (8 Biomes — Passes 2D-1..2D-3)

- **Problem:** Drawing hundreds of stone bricks, gothic arches, pillars, stalactites, and spruce silhouettes via `fillRect()` every frame at $120\text{ Hz}$ burns thousands of Canvas 2D draw calls per second.
- **Optimization:** When a biome loads (or shifts on Wave 11 / 21), pre-render each static parallax depth layer (`0.15x` sky/distant silhouettes, `0.40x` mid-ground pillars/arches, `0.70x` near walls, `1.0x` tiled stone `FLOOR_Y` strip) **once** onto seamlessly tileable offscreen canvases.
  - During `render()`, each static layer costs **1–2 integer `drawImage()` blits** using `getCameraLayerOffsetPxX()`.
  - Only live animated elements (wall torches, drifting ash, wind streaks, blood/debris) render per frame on top.
  - Dispose/reuse the 4 layer buffers on biome transition so memory stays flat across Endless runs.

### 1.3 Context Flags: `{ alpha: false }` Display vs. `willReadFrequently` Scratch Split

- **Problem:** Default transparent 2D canvases force the browser compositor to alpha-blend every pixel of the arena over the DOM behind it. Conversely, accidentally setting `willReadFrequently: true` on a display canvas forces slow CPU software readbacks.
- **Optimization:**
  - Initialize the main opaque arena display `<canvas>` with `getContext('2d', { alpha: false })`.
  - Apply `{ willReadFrequently: true }` **exclusively** to offscreen scratch buffers that call `getImageData()` / `putImageData()`, and keep `colorBuf`, `lightBuf`, and the display canvas GPU-accelerated (`willReadFrequently: false`).

### 1.4 On-Demand Portrait, Mastery Seal & `pixel_font.ts` Glyph Atlas Caching

- **Problem:** Stage 3 renders `64x64` portraits in the Battle HUD, 6 mini-portraits in the LASS FLIP Timeline, 60 Pursuer tiles in Codex, 15 Heroes in the Heroes Hub, 56 Mastery Seals in Achievements, and dozens of floating damage numbers during multi-hit Crits. Re-running full skeleton rasterizers or bitmap glyph loops every frame wastes CPU.
- **Optimization:**
  - **Portrait & Tile Cache (`portrait_cache.ts`):** Render each requested Hero/Pursuer portrait (`64x64`) and Mastery Seal (`32x32`) **once on demand** into a keyed `OffscreenCanvas` / `HTMLCanvasElement` (or `ImageBitmap`) cache keyed by `${entityId}:${skinId}:${wearState}`. Invalidate only when `wearState` (`complete -> disheveled -> tattered`) or equipped skin changes.
  - **Damage Floater Glyph Atlas (`pixel_font.ts`):** Pre-bake digits `0-9`, `-`, `+`, `!`, `%`, and common verdict tags (`CRIT`, `GRAZE`, `DODGE`, `BLOCK`, `WARD`) in the 5 verdict palettes onto tiny cached strip canvases once at boot, then blit damage floaters via integer `drawImage()` instead of per-pixel `fillRect` loops on every frame.

### 1.5 Strict Zero-Allocation Frame Loop & Expensive Canvas 2D Call Bans

- **Problem:** Creating temporary arrays, `{ x, y }` structs, or `ctx.createLinearGradient()` objects inside `requestAnimationFrame` triggers micro-GC pauses on mobile ($4\text{--}12\text{ ms}$ frame drops), and `ctx.shadowBlur` craters mobile Canvas 2D throughput while blurring crisp pixel edges.
- **Optimization:**
  - **Zero `ctx.shadowBlur` anywhere in `src/presentation/**`** (promote to `scripts/guardrail_rules.mjs`).
  - **Cache gradients and `Path2D` objects** on biome/viewport init rather than calling `createLinearGradient()` / `createRadialGradient()` inside `render()`.
  - **Minimize `ctx.save()` / `ctx.restore()` nesting:** Prefer flat state resets (`ctx.globalAlpha = 1`, `ctx.globalCompositeOperation = 'source-over'`) in tight particle/debris loops.
  - **Zero heap allocations per frame** across all upcoming Stage 2C–2E VFX emitters (matching `pools.ts`, `blood_fx.ts`, `secondary_motion.ts`, and `env_debris_audio.ts`).

### 1.6 Dirty-Flagged 12 FPS Menu Dioramas & Hard Canvas Detach on Route Swaps

- **Problem:** Home's Campfire diorama, Briefing's 120-frame hover-only Realm thumbnails, and Shop/Codex/Heroes pedestals run procedural art at **$12\text{ FPS}$** (every $83.33\text{ ms}$). Blitting identical pixels at $120\text{ Hz}$ burns $10\times$ the necessary GPU work on menus.
- **Optimization:**
  - **Step-Gated Redraw:** Track `lastDrawnFrameIndex` on 12 FPS menu/pedestal canvases; skip re-rasterization and `present()` whenever the discrete frame index hasn't advanced (temporarily unlocking full display Hz strictly during active $150\text{ ms}$ interactive pokes or the $1.1\text{ s}$ Shop chain-shatter unlock).
  - **Strict Hover Pause (Briefing Step 2):** Animate Realm thumbnails strictly while hovered/focused; render frame `0` once when idle and hold zero active timers/rAF callbacks otherwise.
  - **Hard Scene Detach (`SceneRouter`):** When transitioning away from Home, Briefing, Heroes, Shop, or Codex, immediately unsubscribe their canvas loops from `ClockDriver` / `MasterClock` so zero hidden canvases tick in the background.

---

## 2. Stage 3 Battle HUD, DOM & Mobile Latency Optimizations (Passes 3A–3C)

### 2.1 GPU-Composited `transform: scaleX()` for Solve Timer & Ghost HP Bars

- **Problem:** Updating `bar.style.width = "${pct}%"` at $120\text{ Hz}$ during `PLAYER_TURN` triggers browser **Layout (Reflow) -> Paint -> Composite** on every single frame.
- **Optimization:**
  - Drive the frame-synced Solve Timer Bar, HP bar, Shield trim, and Ghost Bar exclusively via `transform: scaleX(${clampedRatio})` with `transform-origin: left center`.
  - Keep `transition: none` on both `transform` and `background-color` for the Solve Timer so crossing the $30\%$, $60\%$, and $80\%$ bands snaps frame-exact with **zero layout reflow**.
  - Render the $30\%$ and $60\%$ divider notches as static `pointer-events: none` child overlays so they never scale with the bar fill.

### 2.2 Dirty-Checked DOM Mutations & Read-Before-Write FLIP Batching

- **Problem:** Assigning `timerEl.textContent = "8.4s"` 120 times per second when the string only changes 10 times per second still invalidates DOM text nodes. Mixing `getBoundingClientRect()` reads with `style.transform` writes forces synchronous layout thrashing.
- **Optimization:**
  - **String Dirty-Checking:** Cache `lastTimerLabel`, `lastHpLabel`, `lastGoldLabel`, and `lastBandClass` in `battle_hud.ts`; only touch the DOM when the string or class actually changes.
  - **Strict Read-Before-Write Batching:** In the **LASS FLIP Turn Timeline** and **Origin-Aware Modal Blooms**, execute 100% of `getBoundingClientRect()` measurements in a single read pass _before_ applying any `style.transform` / `classList` mutations.

### 2.3 Zero-Lag Mobile Numpad (`pointerdown` + `touch-action: manipulation`)

- **Problem:** Standard `click` listeners wait for `pointerup` (finger lift), adding **$60\text{--}120\text{ ms}$** of dead latency to every tap. In a 3-digit Overworld or 4-digit Hex speed-math solve, that eats up to half a second of the $30\%$ Crit window.
- **Optimization:**
  - Fire digit keys (`0-9`, `A-F`, `.`, `DEL`) on the Realm-Adaptive Mobile Numpad on **`pointerdown`** (preventing ghost `click` duplication), paired with CSS `touch-action: manipulation` and `user-select: none` to kill browser double-tap zoom delays.
  - Keep `REROLL`, `SKIP`, `PURCHASE`, `CLAIM`, and `QUIT` on `click` (with `uiActionLock`), and `RESET PROFILE` / `SURRENDER` on Hold-to-Confirm so accidental fat-finger brushes never trigger irreversible actions.

### 2.4 Lazy-Mounted Codex/Hub Views, `content-visibility: auto` & CSS Containment

- **Problem:** Mounting 60 Pursuer cards, 56 Achievements, 42 `[LONE]` Sigils, 12 Covenants, and 150 Pause Chronicle rows simultaneously bloats initial DOM style calculation and scroll paint.
- **Optimization:**
  - **Lazy Tab Mounting:** Instantiate each of the 5 v2.6 Codex tabs (`PURSUERS`, `RELIQUARY`, `AFFLICTIONS`, `FORMULA GRIMOIRE`, `CONTROLS`) and the `ACHIEVEMENTS` hub only on first visit, and tear down or park inactive DOM cleanly.
  - **Skip Off-Screen Paint (`content-visibility: auto`):** Apply `content-visibility: auto; contain-intrinsic-size: auto <cardHeight>px;` to below-the-fold Pursuer tiles, Achievement cards, Sigil rows, and Chronicle ledger entries so the browser skips style/layout/paint for scrolled-out items.
  - **Render-Only Active Pedestal:** Never run 60 live `12 FPS` Pursuer canvases inside the 4-column Pursuer grid; render cached static silhouette/portrait bitmaps in the grid and run **only one** live animated `640x360` pedestal canvas on the right pane for the selected Pursuer.
  - **CSS Containment:** Apply `contain: layout style paint` on independent HUD plates (Hero Plate, Enemy Plate, Center Timeline, Bottom Cockpit) so updating Hero HP never forces style recalculation on the Enemy Plate.

---

## 3. Procedural Audio (`plinkfx`) & Mobile Battery Optimizations (Pass 2D)

### 3.1 Lazy Pre-Rendered `AudioBuffer` Cache & Hard Voice Polyphony Cap

- **Problem:** Constructing fresh procedural Web Audio filter/oscillator node graphs on the main thread during rapid 4-hit Gauntlets flurries, multi-coin `VICTORY_FLOURISH` pickups, and debris bounces causes audio glitches and CPU spikes on mobile WebViews.
- **Optimization:**
  - **Offline Pre-Bake on First Gesture:** After the user's first interaction unlocks `AudioContext`, lazily render deterministic `plinkfx` SFX recipes into cached `AudioBuffer`s via `OfflineAudioContext` in small idle batches (`requestIdleCallback` with fallback), so in-combat playback is just a cheap `AudioBufferSourceNode` one-shot.
  - **Hard Voice Cap (`MAX_ACTIVE_VOICES = 10`):** Combine your existing `env_debris_audio.ts` $25\text{--}45\text{ ms}$ `PhysicsAudioEvent` coalescer with a hard cap on simultaneous SFX voices inside `AudioDirector` (evicting lowest-priority debris ticks before ever dropping a Crit impact, Guard Break, or Verdict chime).

### 3.2 `AudioContext.suspend()` on Mute & Backgrounding

- **Problem:** Leaving an unlocked `AudioContext` running at `gain = 0` while muted or while the phone is locked keeps the OS audio DSP thread awake and drains battery.
- **Optimization:** Call `audioCtx.suspend()` whenever `settings.masterVolume === 0` or `document.hidden` / Capacitor `appStateChange(false)` fires, and `audioCtx.resume()` cleanly when unmuted or foregrounded.

---

## 4. Bundle Splitting, Cold Start & IndexedDB Hygiene (Passes 3C, 3D & 4A)

### 4.1 Route & Lore Code-Splitting in Vite (`vite.config.ts` / `SceneRouter`)

- **Problem:** By Pass 3D-B12, 60 Pursuers (portraits, moves, multi-paragraph Almanac lore, 300+ barks), 15 Hero biographies, 56 Achievement specs, and the Formula Grimoire interactive sandbox will form the largest chunk of static JS—yet 90% of it is untouched when launching straight into the Home Campfire or a Battle.
- **Optimization:**
  - Dynamically `import()` non-critical hubs (`codex_page.ts`, `achievements_page.ts`, `shop_page.ts`, `heroes_page.ts`) inside `SceneRouter`.
  - Keep **Almanac lore prose** in separate data modules (`src/data/lore/pursuer_almanac.ts`, `src/data/lore/hero_almanac.ts`) loaded strictly when the player clicks the `[ALMANAC]` drawer tab or opens Codex—never pulled into the core Battle bundle.
  - Keep `src/dev/**` (`#devlab`) strictly behind `if (import.meta.env.DEV)` (already verified `0` hits in `dist/`).

### 4.2 Offline `.woff2` Preloading & Zero Font-Swap Layout Shift

- **Problem:** Late-loading local fonts cause numeric readouts (`HP`, `Runic Gold`, `Equation`) to jump horizontally on first mount.
- **Optimization:** Add `<link rel="preload" as="font" type="font/woff2" crossorigin>` for the primary slashed-zero monospace and gothic heading `.woff2` files in `index.html`, and pair with `font-display: block` (safe for 100% local offline files that resolve in $< 5\text{ ms}$ inside Tauri/Capacitor) plus `font-variant-numeric: tabular-nums`.

### 4.3 Debounced Settings Saves vs. Immediate Atomic Wave Anchors

- **Problem:** Calling `SaveService.saveProfile()` on every `input` event while dragging Settings audio sliders (`Master`, `Music`, `SFX`) fires dozens of redundant IndexedDB transactions per second.
- **Optimization:** Keep `commitWaveClearAnchor` and `PURCHASE` writes immediate and atomic inside `SaveService`. Strictly inside `settings_modal.ts` (presentation layer), apply volume changes live to `AudioDirector` immediately while debouncing `saveProfile()` by $150\text{ ms}$ trailing (plus an explicit immediate flush when the modal closes).

---

## 5. Immediate DX & CI Speed Fix (Apply Anytime — Fixes Pass 2B-HD-1 Flakes)

### 5.1 Cap Vitest `maxWorkers` on Windows (`vitest.config.ts` / `package.json`)

- **Real Issue Spotted in Pass 2B-HD-1 Logs:** Running bare `npx vitest run` spawned up to 45 concurrent workers under Windows CPU contention, triggering 6 false timeout/benchmark flakes (`405/411`) across untouched suites (`math.test.ts`, `physics_env.test.ts`) even though `npx vitest run --maxWorkers=1` passed `411/411` cleanly with $0.0378\text{ ms/frame}$ physics speed.
- **Optimization:** Lock a deterministic worker ceiling in `vite.config.ts` (`test: { maxWorkers: 4 }` or `maxWorkers: Math.min(4, os.cpus().length)`), and keep benchmark timing tests resilient against cold JIT warmup by running a brief 50-iteration untimed warmup loop before measuring `performance.now()`. This eliminates fake Windows CI flakes _and_ shortens `npm.cmd run check` wall-clock time.

### 5.2 Three New Deterministic Performance Rules in `scripts/guardrail_rules.mjs`

Turn the easiest performance regressions into $0$-token static build checks:

1. **`NO_SHADOW_BLUR` (`src/presentation/**`):** Ban `.shadowBlur` assignments so no agent ever blurs pixel edges or tanks mobile Canvas 2D FPS.
2. **`NO_CTX_SCALE_ON_BUFFERS` (`src/presentation/render/**`):** Enforce the Pass 2B-HD-1 `0 ctx.scale()` invariant on pixel-art buffers so mixels can never creep back in.
3. **`NO_STATIC_ALMANAC_IN_BATTLE` (`src/presentation/battle/**`):\*\* Prevent battle rendering/HUD modules from statically importing large Stage 3D Almanac prose files, preserving fast Battle cold-start bundles.

---

## 6. Pass-by-Pass Integration Roadmap (Zero Early Churn)

Do **not** implement all of these at once. Drop each optimization into the exact v2.6 pass where its files are already open:

| Target Pass                                             | Optimizations to Fold In                                                                                                                                                                                                          | Impact                                                             |
| :------------------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------- |
| **Next Hygiene / Before 2C**                            | **5.1** Cap Vitest `maxWorkers` (kills Windows CPU-contention flakes immediately) + **5.2** `NO_SHADOW_BLUR` / `NO_CTX_SCALE_ON_BUFFERS` AST rules.                                                                               | Instant CI reliability + permanent guardrails.                     |
| **Pass 2D-1..2D-3 (Biomes & `plinkfx`)**                | **1.1** `lightBuf` dirty-rect fast path, **1.2** Pre-baked offscreen parallax strips, **1.3** `{ alpha: false }` display canvas, **3.1** Lazy `AudioBuffer` cache + voice cap, **3.2** `AudioContext.suspend()`.                  | Locked $120\text{ Hz}$ combat + cool mobile thermals.              |
| **Pass 3A (Styles, Home, Briefing, Settings)**          | **1.4** `portrait_cache.ts` & `pixel_font.ts` glyph atlas, **1.6** Dirty-flagged $12\text{ FPS}$ campfire/pedestals + hover pause + route detach, **4.2** `.woff2` preload, **4.3** Debounced slider saves.                       | $< 250\text{ ms}$ Time-to-Campfire + zero idle battery drain.      |
| **Pass 3B (Battle HUD & Mobile Numpads)**               | **2.1** `transform: scaleX()` frame-synced Solve Timer & Ghost HP, **2.2** Dirty-checked DOM text + Read-Before-Write LASS FLIP, **2.3** `pointerdown` Mobile Numpad + `touch-action: manipulation`, **2.4** HUD CSS containment. | Native-feeling mobile speed-math + $0$ reflows at $120\text{ Hz}$. |
| **Pass 3C–3D (Shop, Codex, Achievements, 60 Pursuers)** | **2.4** Lazy-mounted 5-Tab Codex + `content-visibility: auto` + single live Pursuer pedestal, **4.1** Route & Almanac lore lazy `import()` chunks + **5.2** `NO_STATIC_ALMANAC_IN_BATTLE`.                                        | Keeps 60 Pursuers & 56 Seals snappy on budget phones.              |
| **Pass 4A (Tauri v2 & Capacitor Release)**              | Verify production bundle size budget ($\le 120\text{ kB}$ gzip initial entry), profile real $120\text{ Hz}$ Android WebView frame times via `Chrome DevTools` / `Android CLI` plugins, and confirm $0$ `#devlab` hits.            | Verified console-grade ship gate.                                  |
