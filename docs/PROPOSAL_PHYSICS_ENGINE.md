# CALCULIST — Parametric Physics, Anatomy & Environmental Reactivity Proposal

> **Document Status:** Standalone Opt-In Architecture Proposal (Q1-Q100 Complete — Pending Deep Review by Creator, Planner & Antigravity)
>
> **Core Thesis — "Realistic Form, Mythic Force":** Replace rigid puppet-like interpolation with **Parametric Analytical Physics** (`src/presentation/physics/`): honest human/construct anatomy caps, real weapon weight & balance points, active dynamic footwork, asymmetric gravity (superhuman launch upward, honest heavy drop downward), and mutual fighter-environment coupling — while maintaining a **100% firewall from `src/core/`**, native **30 / 60 / 90 / 120 / 144+ Hz** refresh parity, `<= 650`-line module caps, and `< 1.0 ms/frame` zero-allocation performance.
>
> **Non-Goal (Explicitly Rejected):** Zero rigid-body physics engines (no Box2D, Rapier, or unconstrained pixel ragdolls) and zero Realm III / live gravity-mutator bloat (CALCULIST remains strictly 2 medieval realms; new settings belong in a future v3 sequel).

---

## 1. Executive Go / No-Go Scorecard (Triple-Gate Veto Audit)

Per **Q12D**, every proposed subsystem must survive all three veto gates:

1. **Snappiness & Game-Feel Gate:** Must amplify choreography weight and crunch; never add floatiness, sluggish windups, or delayed Impact Gates.
2. **`480 x 270` Readability Gate:** Must never muddy fighter silhouettes, telegraphs, or floor shadows at native pixel resolution.
3. **Code-Cap & Regression Gate:** Must stay `<= 650` lines/file, `< 1.0 ms/frame` zero-allocation, deterministic across native display Hz, and cleanly isolated into tiny micro-passes.

| Tier / Subsystem                                                                              | Snappiness             | `480x270` Clarity                               | Complexity / Regression Risk                  | Verdict & Recommended Action                                                                                                                               |
| :-------------------------------------------------------------------------------------------- | :--------------------- | :---------------------------------------------- | :-------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Tier 1A:** Mass Tables, Asymmetric Gravity, Coulomb Skids & Runway Clamp                    | **PASS (High Impact)** | **PASS**                                        | **LOW** (pure closed-form math)               | **STRONG GO** — Highest feel-per-line-of-code upgrade in the proposal.                                                                                     |
| **Tier 1B:** 5-Skeleton `AnatomyProfile`, Tiered Wrist-Lock, Whip-Lag & Glow-Swap Dip         | **PASS (High Impact)** | **PASS**                                        | **LOW-MED** (upgrades `ik_solver.ts`)         | **STRONG GO** — Permanently kills broken wrists, clipping swaps, and weightless blades.                                                                    |
| **Tier 1C:** Dynamic Flinch/Dodge Footwork & Phase-Driven 2-Bone Leg IK                       | **PASS (High Impact)** | **PASS**                                        | **MEDIUM** (requires clean multi-hit clamp)   | **GO (Dedicated Micro-Pass)** — Eliminates "planted mannequin feet" puppet look.                                                                           |
| **Tier 2A:** Clash Tension (`defenderCues`), Burial/Twang, Parry Rebound & Block Ricochets    | **PASS (High Impact)** | **PASS**                                        | **MEDIUM** (requires careful clash alignment) | **GO** — Makes crits, Axe X-guard crushes, and Golden Wards feel electric.                                                                                 |
| **Tier 2B:** `12 FPS` Verlet Cloth, Rigid Pendulums, Micro-Ribbons & Hover Springs            | **PASS**               | **CAUTION** (strict Z-clamp required)           | **MEDIUM** (`<= 16` nodes/fighter cap)        | **CONDITIONAL GO** — Ship behind strict `backCape` Z-clamp & `Ambient Physics` boolean.                                                                    |
| **Tier 2C:** Velocity-Gated Stepped Pixel Motion Blur                                         | **PASS**               | **CAUTION** (can noise up dashes if over-tuned) | **LOW** (~35-50 lines, zero shaders)          | **CONDITIONAL GO** — Keep opacity/echo count razor-tight (`1-2` echoes strictly above speed threshold).                                                    |
| **Tier 3A:** 8-Biome Surface Matrix, Walking/Landing Dust & `FloatingCaster` Floor Wake       | **PASS**               | **PASS** (bounded `<= 8px` walk puffs)          | **LOW-MED** (pure `colorBuf` pool)            | **GO (Slot in Pass `2D`)** — Grounds fighters visually onto every biome floor.                                                                             |
| **Tier 3B:** Mutual `envImpulseSlots`, Torch Blowback/Snuff, Rim Shift & Parametric `plinkfx` | **PASS (Huge Polish)** | **CAUTION** (wind streaks must stay subtle)     | **MEDIUM** (touches biome & audio layers)     | **GO WITH SAFETY TRIM VALVE** — Pre-flag stair pebble cascades, ceiling dust, and wind/mist bending as first-to-trim if `480x270` ever reads noisy (Q98A). |

### Honest Architectural Risks for Planner & Antigravity Review

1. **Clash Alignment Across Varying Boss Heights (`Q39A`):** A kneeling `Humanoid` X-guard catch against an Axe lines up differently than a `HeavyBrute` or `ColossalPinnacle`. _Mitigation:_ `defenderCues` target the attacker's live `weaponContactSocket` via IK on `Humanoid`/`HeavyBrute`, and automatically fall back to a heavy armored brace posture on `FloatingCaster` / `ColossalPinnacle`.
2. **Multi-Hit Leg Churn (`Q33A`):** Full step-backs on 4-hit Gauntlet flurries create comedic tap-dancing. _Mitigation:_ Strictly enforce Micro-Brace Slides (`1-3px`) on setup hits and reserve full lifted Catch-Steps (`-5px` to `-10px`) strictly for Normal, Heavy, and Finisher impacts.
3. **120 Hz Mobile Frame Budget (`Q11A`):** At `120 Hz`, total frame budget is `8.33 ms`. _Mitigation:_ Hard `< 1.0 ms/frame` physics budget enforced via zero-allocation `Float32Array` node pools (`<= 16` nodes/fighter) and a separate `96`-slot `debrisPool`.
4. **Scoped Roster & Future Sequel Cleanliness (`Q89B`, `Q38` Note):** Zero live gravity-warping mutators in CALCULIST. All tables remain cleanly data-driven so a future v3 sequel (e.g., katana / monk staff realms) can swap catalogs without rewriting solvers. _(Unrelated art note logged for Pass `2E`: balance gender diversity across launch hero silhouettes, armor tailoring, hairstyles, and `64x64` portraits.)_

---

## 2. Core Mathematical Laws & Closed-Form Equations

All Tier 1 combat kinematics execute as **pure closed-form functions of `elapsedMs`** (guaranteeing 100% `hit.t` Impact Gate accuracy, identical trajectories across `30 / 60 / 90 / 120 / 144 Hz`, and instant forward/backward `#devlab` scrubbing). Simulation runs in pure `float` space and snaps strictly at draw time via `snapPx(v) = Math.floor(v + 0.5)` (**Q8A**).

### 2.1 Canonical Scale & Heroic Arcade Gravity (Q6A, Q26A, Q27A)

- **Spatial Scale:** Canonical `Humanoid` height $\approx 46\text{ px} \approx 1.77\text{ m} \implies S \approx 26\text{ px/m}$.
- **Base Heroic Gravity:** $g_0 = 680\text{ px/s}^2$ ($\approx 2.6\times$ real Earth gravity for snappy _Dead Cells_ / _Blasphemous_ cadence).
- **Asymmetric Launch vs. Honest-Weight Fall (Q4 / Q26A):**
  - **Launch Velocity (Mythic Upward Force):** Sub-linear mass resistance plus Crit/Heresy mass-bypass lets heavy armor/constructs genuinely lift:
    $$v_{y0} = -\frac{J_{\text{lift}} \cdot \beta_{\text{tier}}}{\left(m_{\text{total}} / 75\right)^{0.45}}$$
    where $m_{\text{total}} = m_{\text{body}} + m_{\text{armor}} + m_{\text{weapon}}$, and $\beta_{\text{tier}} = 1.0$ (Normal), $1.25$ (Crit), $1.50$ (Heresy).
- **Velocity-Window Apex Stall (Q5A / Q27A):** When $|v_y| < 35\text{ px/s}$, effective gravity dips smoothly to $0.55 g_0$ (or clip-driven `gravityScale(t)` down to $0.05\text{-}0.08 g_0$ during Bow Sky-Hover and Spear's `60ms` plop hang).
- **Descent Acceleration (Honest Heavy Anvil Drop):** The instant $v_y > 0$, downward acceleration scales up with real mass:
  $$g_{\text{fall}}(m) = 1.35 \cdot g_0 \cdot \left(\frac{m_{\text{total}}}{75}\right)^{0.22}$$
- **Landing Kinetic Energy (Drives Dust Plume, Knee Compression & Floor Thud — Q22A, Q37A):**
  $$E_k = \frac{1}{2} m_{\text{total}} \left(\frac{v_{\text{impact}}}{S}\right)^2$$

### 2.2 Pre-Solved Coulomb Friction Skids & Static-Friction Pulls (Q28A, Q29A, Q30A, Q31A)

- **Runway-Clamped Initial Velocity (Zero Invisible Wall Rebounds):** Given biome surface friction $\mu_k$ and available corridor runway $D_{\max} = \max(0, x_{\text{bound}} - x_{\text{start}} - \text{bodyHalfW} - 8)$:
  $$v_{x,\text{raw}} = \frac{J_{\text{push}}}{\left(m_{\text{total}} / 75\right)^{0.55}}, \qquad v_{x0} = \min\left(v_{x,\text{raw}},\ \sqrt{2 \cdot \mu_{\text{eff}} \cdot g_0 \cdot D_{\max}}\right)$$
- **Two-Stage Skid Deceleration:**
  - `0% -> 75%` of slide duration: constant Coulomb friction $a_x = -\mu_k g_0$.
  - `75% -> 100%` of slide duration (**Boot Dig-In**): friction ramps to $1.6 \mu_k g_0$ while shedding biome-matched heel sparks or plowed soil/ash.
- **High-Impulse Skip-Bounce (Q29A):** For Heresy finisher blasts on `Humanoid` / `FloatingCaster`, inject 1 low parabolic skip ($h \in [3, 6]\text{ px}$, restitution $e = 0.28$) before the grounded skid; `HeavyBrute`, `ClockworkConstruct`, and `ColossalPinnacle` use $e = 0$ (pure heavy trench plow).
- **Pull / Yank Breakaway (Q31A):** `-X` pulls (`Axe` Hook-Yank, `Astral Orb` Singularity) hold a `45-60ms` static-friction ($\mu_s$) resistance tremor (`1-2px`) before breaking footing into a scraping $\mu_k$ slide.

### 2.3 Damped Harmonic Vibration, Whip-Lag & Overshoot (Q18A, Q19A, Q41A, Q44A, Q48A)

- **Shaft Twang, Pinned Projectiles & Melee Block Rebound:**
  $$\Delta\theta(t) = A_0 \cdot e^{-\zeta \omega_n t} \sin(\omega_n t)$$
  Used identically for `Bow Crit` `180ms` chest pin, `Spear Heresy` `>= 500ms` floor-pinned shaft flex, `Bow` string pluck, and **Melee Parry Bounce-Back** (`10-18 deg` procedural rebound on `hand_main` when striking Silver Block / Golden Ward — zero extra hand-authored animations needed for multi-hit flurries).
- **Kinematic Whip-Lag (Q19A):** Distal arm/weapon evaluation samples `t_distal = max(0, elapsedMs - lagMs)` during active windup-to-strike transitions, where $\text{lagMs} = \text{clamp}(4.0 \cdot m_{\text{weapon}} \cdot r_{\text{com}},\ 0,\ 35)\text{ ms}$.
- **Coupled Bow Limb Flex (Q44A):** $\text{limbFlex}(d) = k_{\text{bow}} \cdot d^2$, with a live 2-segment V-string anchored between flexed tips and `hand_main`.

### 2.4 Walking Dust Scaling & Mutual Environment Impulse Field (Q64A, Q66A, Q76A, Q79A)

- **Boot-Plant Dust Energy:**
  $$E_{\text{step}} = (m_{\text{body}} + m_{\text{armor}} + m_{\text{weapon}}) \cdot v_{\text{stride}} \cdot \text{surface.dustiness}$$
  Maps smoothly to ankle-height dust puffs (`2-3px` light robed stride up to `5-7px` plated Greatsword stride, hard-capped at `<= 8px` height so feet and contact shadows stay crisp).
- **Unified Wind + 6-Slot Mutual Impulse Field (`envImpulseSlots`):**
  $$\vec{V}_{\text{air}}(x, y, t) = \vec{W}_{\text{biome}}(x, t) + \sum_{i=0}^{5} \vec{I}_i \cdot \left(1 - \frac{t - t_i}{\tau_i}\right) \cdot \exp\left(-\frac{\|\vec{p} - \vec{p}_i\|^2}{2 R_i^2}\right)$$
  Evaluated in `< 0.05 ms/frame`. Fighters inject impulses on dashes, heavy swings, landings, and blasts; wind streaks, mist bands, wall flames, hanging chains/banners, and drifting ambient motes all sample $\vec{V}_{\text{air}}$ cleanly.
- **1D Nearest-Light Rim Shift (Q79A):** Zero ray-tracing. Sample the nearest `0.70x` world-X light source `dx = nearestLightX - fighterX` (`< 0.002 ms/frame`) to smoothly flip front-rim vs. back-rim intensity as fighters walk or skid past torches/braziers.

---

## 3. Canonical Data Tables & TypeScript Contracts

### 3.1 Skeleton Mass & `AnatomyProfile` Caps (Q13A, Q16A)

| Skeleton Archetype   | `baseMassKg` | `shoulderRangeRad` | `minElbowFlexRad`         | `maxTorsoPitchRad` | `footworkMode`     |
| :------------------- | :----------- | :----------------- | :------------------------ | :----------------- | :----------------- |
| `Humanoid`           | `75`         | `[-2.55, +1.85]`   | `0.06` (`0.05` Gauntlets) | `[-0.38, +0.48]`   | `grounded_agile`   |
| `HeavyBrute`         | `150`        | `[-2.20, +1.55]`   | `0.14`                    | `[-0.28, +0.36]`   | `grounded_heavy`   |
| `FloatingCaster`     | `60`         | `[-2.45, +1.95]`   | `0.10`                    | `[-0.35, +0.40]`   | `hover_spring`     |
| `ClockworkConstruct` | `230`        | `[-2.10, +1.50]`   | `0.18` (stepped stops)    | `[-0.18, +0.24]`   | `grounded_rigid`   |
| `ColossalPinnacle`   | `480`        | `[-1.95, +1.40]`   | `0.16`                    | `[-0.16, +0.22]`   | `monumental_brace` |

- **Armor Mass Modifiers (Q13A):** `cloth = +0 kg`, `medium = +10 kg`, `plate = +25 kg`.

### 3.2 Weapon Inertia, Balance & Wrist-Torque Table (Q14A, Q17A, Q18A)

| Weapon       | `massKg` | `comRatio` (`0` pommel -> `1` tip) | `maxWristBreakRad`          | `whipLagMs`        | `overshootDeg` | `catchDipPx` |
| :----------- | :------- | :--------------------------------- | :-------------------------- | :----------------- | :------------- | :----------- |
| `daggers`    | `0.4`    | `0.30`                             | `0.65` ($\approx 37^\circ$) | `0`                | `0`            | `1`          |
| `wand`       | `0.5`    | `0.42`                             | `0.65` ($\approx 37^\circ$) | `0`                | `0`            | `1`          |
| `tome`       | `1.4`    | `0.50`                             | `0.55` ($\approx 32^\circ$) | `0` (spring orbit) | `0`            | `2`          |
| `bow`        | `1.6`    | `0.48`                             | `0.42` ($\approx 24^\circ$) | `6`                | `1.5`          | `2`          |
| `sword`      | `1.8`    | `0.32`                             | `0.42` ($\approx 24^\circ$) | `14`               | `3.5`          | `3`          |
| `astral_orb` | `2.0`    | `0.50`                             | `0.55` ($\approx 32^\circ$) | `0` (spring orbit) | `0`            | `2`          |
| `spear`      | `2.4`    | `0.54`                             | `0.22` ($\approx 12^\circ$) | `18`               | `3.5`          | `5`          |
| `gauntlets`  | `2.6`    | `0.50`                             | `0.35` ($\approx 20^\circ$) | `0`                | `1.0`          | `2`          |
| `axe`        | `3.8`    | `0.78` (top-heavy)                 | `0.22` ($\approx 12^\circ$) | `28`               | `7.5`          | `5`          |
| `greatsword` | `8.5`    | `0.62` (fantasy slab)              | `0.22` ($\approx 12^\circ$) | `35`               | `9.5`          | `6`          |

### 3.3 Full 8-Biome `BiomeSurfaceProfile` Matrix (Q63A, Q70A, Q77A, Q80A, Q82A)

| Biome                           | Material ID           | Friction $\mu_k$ | Hardness / Restitution $e$ | Dustiness | Skid Shedding                         | Dig & Ceiling Fall Debris                           |
| :------------------------------ | :-------------------- | :--------------- | :------------------------- | :-------- | :------------------------------------ | :-------------------------------------------------- |
| **OW S1 — Prison Cells**        | `damp_cobble`         | `0.85`           | `0.38`                     | `0.65`    | Damp grit + plate sparks              | Cobble chips; ceiling dust + water drips            |
| **OW S2 — Castle Keep**         | `ashlar_stone`        | `0.84`           | `0.40`                     | `0.80`    | Stone dust + plate sparks             | Ashlar grit; ceiling vault dust                     |
| **OW S3 — Sanctum**             | `polished_marble`     | `0.72`           | `0.48`                     | `0.55`    | Crisp steel heel sparks               | Ivory marble splinters; fine cathedral dust         |
| **OW Endless — Spruce Forest**  | `forest_loam`         | `0.95`           | `0.15`                     | `0.75`    | Plowed earth & needles (no sparks)    | Dark loam clods + pine needles (ceiling = needles)  |
| **NC S1 — High Spire (Blue)**   | `arcane_slate_blue`   | `0.78`           | `0.42`                     | `0.60`    | Dark slate dust + faint cyan static   | Navy slate chips; spire dust                        |
| **NC S2 — Mid Tower (Red)**     | `arcane_obsidian_red` | `0.78`           | `0.44`                     | `0.65`    | Dark soot + faint ruby sparks         | Obsidian shards; vault soot                         |
| **NC S3 — Tower Base (Purple)** | `arcane_monolith`     | `0.76`           | `0.45`                     | `0.70`    | Arcane ash + violet sparks            | Fractured slate; hovering obsidian slivers          |
| **NC Endless — Volcanoes**      | `volcanic_basalt`     | `0.82`           | `0.35`                     | `1.15`    | Thick billowing ash + glowing cinders | Basalt shards + thermal ash (ceiling = falling ash) |

### 3.4 Key TypeScript Interfaces (`src/presentation/physics/physics_types.ts`)

```ts
export type ArmorWeightTier = "cloth" | "medium" | "plate";
export type SurfaceMaterialId =
  | "damp_cobble"
  | "ashlar_stone"
  | "polished_marble"
  | "forest_loam"
  | "arcane_slate_blue"
  | "arcane_obsidian_red"
  | "arcane_monolith"
  | "volcanic_basalt";

export interface AnatomyProfile {
  readonly baseMassKg: number;
  readonly shoulderMinRad: number;
  readonly shoulderMaxRad: number;
  readonly minElbowFlexRad: number;
  readonly maxTorsoPitchBackRad: number;
  readonly maxTorsoPitchFwdRad: number;
  readonly footworkMode:
    | "grounded_agile"
    | "grounded_heavy"
    | "grounded_rigid"
    | "hover_spring"
    | "monumental_brace";
}

export interface WeaponPhysicsProfile {
  readonly massKg: number;
  readonly comRatio: number;
  readonly maxWristBreakRad: number;
  readonly whipLagMs: number;
  readonly overshootDeg: number;
  readonly catchDipPx: number;
  readonly floorImpalementMinDwellMs: number; // >= 500ms on ground pins (Q50A)
}

export interface DefenderCue {
  readonly tMs: number;
  readonly durationMs: number;
  readonly kind:
    | "x_guard_catch"
    | "guard_strain"
    | "guard_crush_drop"
    | "resist_dig_in";
  readonly pressForce: number;
}

export interface EnvImpulseSlot {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  elapsedMs: number;
  durationMs: number;
}

export interface PhysicsAudioEvent {
  readonly kind:
    | "impact"
    | "footstep"
    | "skid"
    | "bounce"
    | "vacuum_dip"
    | "light_snuff";
  readonly worldX: number; // Mapped to StereoPannerNode [-0.45, +0.45]
  readonly impactEnergy: number; // Modulates plinkfx pitch & low-end weight
  readonly massRatio: number;
  readonly materialId: SurfaceMaterialId;
}
```

---

## 4. Signature Systems Specification (Cross-Cutting Upgrades)

### 4.1 Interpolated Glow-Swap & Complementary `back_holster` (Q20A, Q23A, Q38A)

- Hybrids keep their inactive weapon visibly slung on `back_holster` with subtle `1-2px` damped strap sway so dual-weapon prestige reads immediately on frame 1.
- On any weapon swap (standard turn switch or Hybrid Heresy quick-swap), zero awkward arm-behind-back unholster clipping occurs:
  1. Weapon A dissolves from `hand_main` in a hero-palette (or `OBSIDIAN_CRIMSON` + red lightning) spark flash while simultaneously materializing onto `back_holster`.
  2. Rig smoothly interpolates from Weapon A's stance straight into Weapon B's idle/ready stance.
  3. Weapon B simultaneously dissolves off `back_holster` and materializes directly into `hand_main`, triggering its `massKg`-scaled **Catch-Impulse Dip (`1-6px`)** on arrival.

### 4.2 Dynamic Footwork, Active 2-Bone Leg IK & Bidirectional Clashes (Q24A, Q28A, Q33A-Q35A, Q39A)

- **Tiered Flinch Footwork (Grounded Rigs):**
  - _Light / Rapid Setup Hits:_ `1-3px` **Micro-Brace Slide** with sole friction dust (prevents multi-hit leg tap-dancing).
  - _Normal / Heavy / Finisher Hits:_ **True Catch-Step** — rear boot lifts `2-3px`, arcs `-5px` to `-10px` back, stomps down with heel dust, and recovers cleanly into guard.
- **4-Stage Athletic Dodge Footwork:** `hitIndex 0` (`-6px` rear-foot slip-step) -> `hitIndex 1` (`-12px` split-stance duck-step) -> `hitIndex 2` (`-18px` deep counter-lunge sway) -> `hitIndex 3+` (`4-6px` tucked hop-back weave clamped inside `arenaRightBound`).
- **Phase-Driven Leg IK + Acrobatic Overrides:** Analytical 2-bone leg IK drives Crouch Load -> Toe-Off Extension -> Mid-Air Knee Tuck -> Landing Reach automatically, while explicit clip overrides guarantee razor-clean flips and spins (Throwing Daggers backflip, Bow Sky-Hover).
- **Bidirectional Clash Beats (`defenderCues`):** Allows defenders to actively catch/resist heavy Crits (e.g., **Updated Axe Standard Crit Proposal:** 2 diagonal cuts -> vertical overhead drop caught by kneeling defender's crossed X-guard -> `350ms` `24-30 Hz` tension tremor + knee sink + grinding boot dust -> Axe presses down shattering the guard and dropping target briefly onto `FLOOR_Y`).

### 4.3 `FloatingCaster` Floor Grounding & Recovery Edge Cases (Q59A, Q65A)

- **Cruise Hover:** Rides a damped vertical spring `8-12px` above `FLOOR_Y`, emitting zero boot dust and instead parting loose ground dust/ash/needles beneath them (`±3px` gentle repulsor wake).
- **Knockdown / Pin Shutdown:** Floor slams (`Greatsword` Crit) and `Spear` Javelin Pins disable the hover spring (`suspensionDisabled = true`) so gravity drops them honestly onto `FLOOR_Y` with full body-weight dust and floor-draped robes.
- **Arcane Re-Ignition Lift (`~240ms`):** On survival recovery, fires a downward palm pulse (radial floor dust/rune tick) ramping the hover spring `0 -> 1` cleanly and peeling their draped robe hem off `FLOOR_Y` last.

### 4.4 Secondary Motion, Velocity Pixel Motion Blur & Singularity Light Snuff (Q51A-Q62A, Q76A)

- **Unified Secondary Pool (`<= 16` Nodes/Fighter in `Float32Array`):**
  - `12 FPS` 4-node Verlet capes/robes with hard `node.y <= FLOOR_Y` floor-draping constraint and split fluttering strips in `tattered` wear (`<= 30% HP`).
  - `1-3` link rigid damped angular pendulums for chains, flails, and censers.
  - `2-3` node responsive micro-ribbons for hair, scarves, helm plumes, and Tome ribbons.
  - Critically-damped 2D springs with hit-jolt perturbation for floating `Tome`, `Astral Orb`, `Void Architect` triangles, `Vaelor` moons, and `Malphas` gauntlets.
- **Velocity-Gated Stepped Pixel Motion Blur (Q57C):** Zero GPU Gaussian blur. Emits `1-2` crisp stepped pixel echoes / directional `1-2px` streaks strictly above speed thresholds on: vibrating shafts (`Spear` pin, `Bow` pin, parry rebound), fast projectiles/ricochets, acrobatic bursts (`Daggers` flips, `Bow` lightning leap), and `1` subtle dark trailing edge echo on fast melee sprint dashes & heavy swings.
- **Singularity Light Snuff (`envLightSnuff` — Q76A):** During extreme reality-warping inhales (`Astral Orb` Event Horizon, `Void Architect` capstone, `Vaelor` Eclipse), temporarily snuffs all `0.70x` biome torches, candles, and braziers dead-black alongside the `140-220ms` vacuum audio dip — then explosively re-ignites and bends flames backward on detonation.

### 4.5 Parametric `plinkfx` Audio & Performance Guardrails (Q81A-Q88A, Q90A-Q99A)

- **Physics-to-Audio Bridge:** Passes `{ worldX, impactEnergy, massRatio, materialId }` into `AudioDirector` to scale impact pitch/low-end weight, surface-matched footsteps/skids, decaying multi-bounce prop taps (`clank... tink.. tk`), bounded stereo pan (`[-0.45, +0.45]`), `25-45ms` energy-priority anti-spam coalescing, hitstop motion-audio hold, and a `windField`-modulated quiet ambient bed under the `SFX` mixer channel.
- **Pure Boolean Settings Toggle (Q95A):** Single **`Ambient Physics: ON / OFF`** boolean in Settings (zero `Reduced` tiers, zero value mutations). `OFF` skips Tier 2/3 decorative solvers while keeping Tier 1 kinematics, anatomy caps, and footwork 100% active.
- **Determinism & `#devlab` Tooling:** Turn-seeded presentation PRNG `(turnSeed, hitIndex)` guarantees identical Stage 4 LAN PvP visuals; `#devlab` `[Y]` overlay displays mass, velocity vectors, impulse rings, pool usage, `ms/frame`, and **red joint-cap violation flashes** plus ephemeral global physics sliders (clean-resetting Verlet/debris on backward scrub).

---

## 5. Architecture: 5 Single-Responsibility Modules (`<= 650` Lines Each)

Located strictly inside `src/presentation/physics/` (zero imports by `src/core/`):

| File                                            | Target Size  | Exclusive Responsibility                                                                                                                                                                                                                                    |
| :---------------------------------------------- | :----------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/presentation/physics/physics_types.ts`     | `~220 lines` | Mass tables, `AnatomyProfile` presets, `WeaponPhysicsProfile`, 8-biome `BiomeSurfaceProfile`, `DefenderCue`, `PhysicsAudioEvent`, feature flag & boolean toggle types.                                                                                      |
| `src/presentation/physics/kinematics_solver.ts` | `~400 lines` | Pure closed-form `f(elapsedMs)` asymmetric gravity, apex stall, runway-clamped Coulomb skids, skip-bounces, pull breakaways, dynamic flinch/dodge footwork, phase-driven 2-bone leg IK, contact shadows & landing $E_k$.                                    |
| `src/presentation/physics/contact_solver.ts`    | `~380 lines` | `defenderCues` clash force-tension, blade burial penetration & pry-out, damped harmonic shaft twang & melee parry rebound, coupled bowstring flex, ballistic projectile tangents, dome-normal block ricochets & `comRatio` dropped prop clatter.            |
| `src/presentation/physics/secondary_motion.ts`  | `~420 lines` | Pre-allocated `Float32Array` pool (`<= 16` nodes/fighter): `12 FPS` 4-node Verlet cloth + `FLOOR_Y` draping, rigid metal pendulums, micro-ribbons, hover/orbit springs, `FloatingCaster` re-ignition lift, glow-swap catch dip & stepped pixel motion blur. |
| `src/presentation/physics/env_field.ts`         | `~360 lines` | `windField(x, t)`, 6-slot `envImpulseSlots`, `96`-slot `debrisPool` (`<= 700ms` fade, cold `colorBuf` vs. hot `lightBuf`), walking/stair dust scaling, ceiling fall, `envLightSnuff`, 1D nearest-light rim shift & `PhysicsAudioEvent` coalescer.           |

- **CI Guardrail Suite (`tests/physics.test.ts` — Q93A):** Asserts zero `NaN`/`Infinity` across `30/60/90/120 Hz` `dt` steps, zero runway wall-overshoots on `480x270` & `320x210` Portrait, strict `tipY <= FLOOR_Y - 2` unless `allowFloorBurial`, zero `AnatomyProfile` angle breaches, zero pool overflows, and deterministic PRNG replay parity.

---

## 6. Ultra-Bite-Sized Micro-Pass Insertion Plan (~2 Features Per Chat — Q97A)

Every pass is additive with safe opt-in defaults (`Q99A`) so existing `2B-0` / `2B-M1` clips and all 144+ Vitest specs stay green after every single commit:

| Micro-Pass      | Roadmap Slot                  | Exact 2-Feature Scope                                                                                                                                                                                                          |
| :-------------- | :---------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`2B-PHYS-1`** | Before `2B-M1b`               | `physics_types.ts` + `kinematics_solver.ts` (Mass/Surface tables, Asymmetric Gravity, Coulomb Skids, Runway Clamp, Landing $E_k$ & `tests/physics.test.ts`).                                                                   |
| **`2B-PHYS-2`** | Before `2B-M1b`               | `AnatomyProfile` 5-skeleton joint caps, Tiered Wrist-Lock, Whip-Lag/Overshoot, Glow-Swap Catch Dip + `#devlab` `[Y]` telemetry & red violation flash.                                                                          |
| **`2B-PHYS-3`** | Before `2B-M1b`               | Dynamic Flinch/Dodge Footwork (Micro-Brace Slide, Catch-Step, 4-Stage Athletic Dodge) + Phase-Driven 2-Bone Leg IK + Contact Shadow Solver.                                                                                    |
| **`2B-PHYS-4`** | Paired w/ `2B-M2..M5`         | `contact_solver.ts` Part 1: `defenderCues` Bidirectional Clash Tension (Axe X-Guard Crush), Floor-Burial Penetration/Pry-Out (`>= 500ms` pin dwell), Shaft Twang & Melee Parry Bounce-Back.                                    |
| **`2B-PHYS-5`** | Paired w/ `2B-R1..R5`         | `contact_solver.ts` Part 2: Coupled Bowstring Flex, Ballistic Projectile Tangents/Spin, Dome-Normal Block Ricochets, Cast Recoil & `comRatio` Dropped Prop Clatter.                                                            |
| **`2B-PHYS-6`** | Paired w/ `2B-VFX`            | `secondary_motion.ts`: `12 FPS` Verlet Cloth (`FLOOR_Y` draping + `tattered` strips), Rigid Pendulums, Micro-Ribbons, Hover/Orbit Springs, `FloatingCaster` Re-Ignition & Velocity Pixel Motion Blur.                          |
| **`2D-PHYS-7`** | Paired w/ `2D` Biomes & Audio | `env_field.ts`: 8-Biome Surface Matrix, Walking/Sparse-Stair/Impact Plumes, 6-Slot Mutual `envImpulseSlots`, Torch Blowback & `envLightSnuff`, 1D Rim Shift, Parametric `plinkfx` Audio & `Ambient Physics: ON / OFF` setting. |

---

## 7. Complete Q1-Q100 Locked Decision Index

### Batch 1 — Architecture, Determinism & Mythic Force (Q1-Q12)

- **Q1A:** 3 Independent Opt-In Tiers (Tier 1 Kinematics/Anatomy, Tier 2 Secondary/Contact, Tier 3 Surfaces/Ambient).
- **Q2A:** Hybrid Model (closed-form `f(elapsedMs)` for combat kinematics; fixed-step `1/120s` micro-solver for visual cloth/debris).
- **Q3A:** Dual-Property Model (`massKg` drives form/sag/landings/dust; `heroicStrength` drives mythic lifts/knockbacks).
- **Q4 (Custom Split):** Asymmetric Launch (`impulse / m^0.45` + Crit/Heresy mass-bypass upward) vs. Honest-Weight Fall (`1.35 * g * (m/75)^0.22` downward, landing $E_k$ scaling smoke/dust plume & floor thud).
- **Q5A:** Continuous `gravityScale(t)` envelopes for hovers and hangs.
- **Q6A:** Heroic Arcade Gravity (`~2.4x-2.8x` Earth, `~680 px/s^2`).
- **Q7A:** Pressurized Hitstop Freeze (`0.08x` micro-creep on debris/cloth while fighters freeze and shake runs at display Hz).
- **Q8A:** Smooth native display-Hz float simulation + `snapPx()` draw + `12 FPS` stepped cloth/idle.
- **Q9A:** 100% Presentation-Only Firewall (`src/presentation/physics/`).
- **Q10A:** Insert Tier 1 early before `2B-M1b` weapon rebuilds; fold Tier 3 into `2D`.
- **Q11A (Native Hz Override):** Strict zero-allocation typed pools + `< 1.0 ms/frame` budget across **Desktop AND Mobile at native display FPS (`30 / 60 / 90 / 120 / 144+ Hz`)**.
- **Q12D:** Equal Triple-Gate Veto (Snappiness + `480x270` Readability + File-Cap/Regression Hygiene).

### Batch 2 — Mass, Anatomy & Weapon Inertia (Q13-Q25)

- **Q13A:** 5 Skeleton Base Masses + 3-tier Armor Modifier (`Cloth +0`, `Medium +10`, `Plate +25`).
- **Q14A:** Weapon `massKg` + Center-of-Mass balance ratio (`comRatio`).
- **Q15A:** Subtle mass-driven idle carry posture sag (`1-2px` lower knee bend, deeper `12 FPS` breath).
- **Q16A:** 5 Per-Skeleton `AnatomyProfile` joint-cap presets.
- **Q17A:** Tiered wrist-lock caps by weapon weight (`0.22 rad` heavy 2H, `0.42 rad` Sword/Bow, `0.65 rad` Wand/Daggers).
- **Q18A (+ Choreography Priority):** Damped heavy follow-through overshoot amplifying carefully choreographed clips.
- **Q19A:** Scrub-safe `0-35ms` kinematic whip-lag down hip->torso->arm->weapon chain scaled by mass.
- **Q20A (+ Glow-Swap Overhaul):** Universal mass-scaled Catch-Impulse Dip (`1-6px`) paired with interpolated glow-materialize weapon swaps.
- **Q21A:** Damped spring-lag orbit for floating props (`Tome`, `Astral Orb`, `FloatingCaster`, `Vaelor` moons).
- **Q22A:** Velocity $\times$ Mass landing knee-compression & impact solver.
- **Q23A:** Subtle `1-2px` damped `back_holster` strap sway on Hybrids.
- **Q24A (+ Footwork Mandate):** Mass-scaled flinch recoil & recovery paired with dynamic footwork (zero planted mannequin feet).
- **Q25A:** Clip-authored `handSlide` protected by physics grip-reach clamps.

### Batch 3 — Gravity, Knockback, Lift & Dynamic Footwork (Q26-Q38)

- **Q26A:** Split ascent (`1.0x g`) vs. mass-scaled heavy descent (`1.35x g * (m/75)^0.22`).
- **Q27A:** Automatic velocity-window apex stall (`0.55x g` near `|vy| < 35 px/s`) + clip hover overrides (`0.05x-0.08x g`).
- **Q28A (+ Bidirectional Clashes):** Real Coulomb friction ($\mu_k g$) + `1.6x` boot dig-in over final `25%` slide; unlocked bidirectional Crit/Heresy defender clashes (e.g., Axe kneeling X-guard catch & crush).
- **Q29A:** 1 low parabolic skip-bounce (`e = 0.28`) on Heresy blasts for light/medium foes; grounded trench plow (`e = 0`) for heavy archetypes.
- **Q30A:** Pre-solved runway energy budget (`v0` clamped analytically, zero invisible wall rebounds).
- **Q31A:** `45-60ms` static-friction ($\mu_s$) resistance tremor before `-X` pulls break loose.
- **Q32A:** Bounded velocity-coupled airborne body pitch.
- **Q33A:** Tiered smart-step flinch footwork (Micro-Brace Slide on light/setup hits; lifted Catch-Step on Normal/Heavy/Finishers).
- **Q34A:** Full 4-stage athletic dodge footwork (`slip-step -> split-stance duck -> deep sway -> tucked hop-back weave`).
- **Q35 (Quality-First Hybrid):** Phase-driven 2-bone leg IK + explicit acrobatic clip overrides for flips, spins, and hovers.
- **Q36A:** Altitude + velocity contact shadow solver pinned on `FLOOR_Y`.
- **Q37A:** Kinetic-energy threshold vertical camera thud (`1-3px`) on heavy body drops.
- **Q38A (+ Diversity Note):** Complementary phase glow between `hand_main` and `back_holster` so Hybrids visibly display dual weapons at all times.

### Batch 4 — Melee & Ranged Contact Physics (Q39-Q50)

- **Q39A:** Live force-tension solver (`24-30 Hz` `1px` tremor, knee sink, boot dust, blade-lock sparks) for clashes.
- **Q40A (+ Biome Dig):** Kinetic floor-burial depth + biome-matched dig debris + `~90ms` static-friction pry-out tremor.
- **Q41A (+ Motion Blur Seed):** Damped harmonic angular twang on pinned projectiles/shafts + subtle shaft motion-blur streaks.
- **Q42A:** Tangent-velocity spark inheritance + 1 `FLOOR_Y` bounce (`e = 0.35`).
- **Q43A:** Momentum-driven Newton's 3rd Law cast recoil across all ranged kits (up to `-12px` hero skid on Wand Heresy Rail).
- **Q44A:** Coupled bow tension-curve solver (`flex ∝ d^2`, V-string standing wave, dual curling ends on Bow Defeat).
- **Q45A:** True parabolic tangent alignment ($\text{atan2}(v_y, v_x)$) on arrows/javelin + continuous spin $\omega$ on daggers.
- **Q46B:** Keep magic spell trails and red lightning purely decorative/local to projectiles & weapons (zero spatial metal/floor attraction).
- **Q47A:** True dome-normal reflection + chaotic tumble spin + 1 floor bounce (`220ms` fade) on Silver Block / Golden Ward ranged ricochets.
- **Q48A:** Elastic procedural melee blade bounce-back (`10-18 deg`) on Silver Block / Golden Ward (auto-handles multi-hit flurries with zero extra animations).
- **Q49A:** `comRatio`-weighted dropped weapon clatter, `Astral Orb` glass shatter & `Tome` page flutter on defeat.
- **Q50A (+ `>= 500ms` Dwell Rule):** Damped shaft flex + hanging gravity sag on Spear Javelin Pin; mandatory `>= 500ms` readable dwell minimum on all floor impalements (body-only pins stay tighter at `180-260ms`).

### Batch 5 — Secondary Motion & Motion Blur (Q51-Q62)

- **Q51A:** Lightweight `12 FPS` 4-node Verlet cape/robe chain.
- **Q52A:** Radial combat shockwave impulse injection into both fighters' cloth/hair.
- **Q53A:** Hard `node.y <= FLOOR_Y` floor-draping friction constraint on kneels & collapses.
- **Q54A:** Split hem strips + lighter erratic flutter in `tattered` (`<= 30% HP`) wear state.
- **Q55A:** Rigid damped angular pendulum solver (`1-3` links) for metal chains, censers, and flails.
- **Q56A:** Responsive `2-3` node micro-ribbon solver for plumes, scarves, hair, and scrolls.
- **Q57C:** Velocity-gated stepped pixel motion blur across vibrating shafts, fast projectiles/ricochets, acrobatic bursts, AND `1` subtle dark trailing edge echo on fast melee sprint dashes & heavy swings (zero Gaussian blur).
- **Q58A:** Critically-damped 2D spring + hit-jolt perturbation on orbiting/floating props.
- **Q59A:** `FloatingCaster` vertical repulsion spring + knockback dip-recover + grounded knockdown shutdown.
- **Q60A:** Visible unified per-biome `windField(x, t)` with mutual fighter-environment coupling.
- **Q61A:** Strict silhouette Z-order clamp (`backCape` behind body, `frontScarf` beneath weapons/slashes).
- **Q62A (Adjusted):** Pre-allocated `Float32Array` budget capped at **`<= 16` active physics nodes per fighter**.

### Batch 6 — Surface & Micro-Debris Physics (Q63-Q75)

- **Q63A:** Full 8-biome `BiomeSurfaceProfile` friction/hardness/dust/debris matrix.
- **Q64A:** Continuous `mass * strideSpeed * dustiness` walking dust puff formula (capped `<= 8px` height).
- **Q65A:** `FloatingCaster` hover ground-wake dust parting + `~240ms` palm-down Arcane Re-Ignition Lift recovery.
- **Q66A:** Visible `1px` wind streaks + 6-slot mutual `envImpulseSlots` bending streaks, mist, motes, and banners.
- **Q67A (Sparse):** Gravity-cascading stair tread grit firing occasionally on heavy mass-weighted steps (every 2-3 steps, not every step).
- **Q68A:** Two-layer aerodynamic heavy impact plumes (fast outward ground ring + slow rising wind-drifting core smoke).
- **Q69A:** Twin-V biome dig debris spray + 1 bounce on floor burials/impales.
- **Q70A:** Material-coupled skid shedding (plate heel sparks on stone/marble vs. plowed earth/needles/ash on soft/volcanic biomes).
- **Q71A:** Dedicated pre-allocated `96`-slot `debrisPool` with strict `<= 700ms` fade-out (zero persistent floor decals).
- **Q72A:** Strict cold/hot buffer split (`colorBuf` for mundane dust/chips/smoke; `lightBuf` strictly for incandescent sparks/cinders/magic).
- **Q73A:** Coupled foreground `1.35x` walk-only silhouette wind sway + sprint draft kick.
- **Q74A:** `Tattered` (`<= 30% HP`) heavy scuffed stride dust & shedding grit/sparks.
- **Q75A:** Full surface/debris physics reuse across Intro & Outro cutscenes (full R30 Outro choreography queued for the 8-Biome pass).

### Batch 7 — Ambient World Reactivity & Audio Coupling (Q76-Q88)

- **Q76A (+ Singularity Light Snuff):** Live `0.70x` torch/brazier/candle flame blowback + `envLightSnuff` cue snuffing wall lights dead-black during pinpoint singularity inhales and explosively re-igniting them on detonation.
- **Q77A (+ Volcanic Ash):** Delayed sparse ceiling fall on heavy floor thuds (stone/marble dust indoors, pine needles in Forest, falling ash/cinders in Volcanoes).
- **Q78A:** Shockwave-excited world props (Prison water drips & manacles, Keep/Sanctum banners & censers, Forest ground mist).
- **Q79A:** Fast 1D nearest-light dynamic `1px` rim-light shift (`< 0.002 ms/frame`).
- **Q80A:** Volcanic thermal updraft buoyancy + Nethercore Tower Base hovering obsidian shard springs.
- **Q81A:** Parametric `plinkfx` impact audio payload (`impactEnergy`, `massRatio`, `materialId`).
- **Q82A:** Surface-matched footstep and skid friction audio via `BiomeSurfaceProfile`.
- **Q83A:** Velocity-decaying multi-bounce prop & ricochet audio taps.
- **Q84A:** Subtle bounded stereo panning (`pan in [-0.45, +0.45]`).
- **Q85A:** `140-220ms` reverse-swell vacuum pressure-dip audio before extreme physics payoffs.
- **Q86A:** `25-45ms` per-category micro-cooldown + energy-priority audio coalescing protecting `DynamicsCompressorNode`.
- **Q87A:** Crisp impact ring-out during hitstop while pausing sliding scrapes & bounce taps until hitstop releases.
- **Q88A:** Whisper-quiet `windField`-modulated procedural biome ambient bed routed under the `SFX` mixer channel.

### Batch 8 — Future-Proofing, `#devlab` Telemetry & Governance (Q89-Q100)

- **Q89B:** Hardcoded CALCULIST physics constants only (no Realm III live gravity-warping modifiers; save new realms/themes for v3 sequel).
- **Q90A:** Turn-seeded presentation PRNG `(turnSeed, hitIndex)` for identical Stage 4 LAN PvP visuals.
- **Q91A:** `#devlab` `[Y]` physics telemetry HUD + bright red `AnatomyProfile` joint-cap violation flashes.
- **Q92A:** Ephemeral global physics tuning sliders strictly inside `#devlab` (no per-action rotation/speed UI rabbit hole).
- **Q93A:** Full deterministic Vitest CI suite (`tests/physics.test.ts`) verifying `30/60/90/120 Hz` stability, bounds, floor clamps, and pool safety.
- **Q94A:** 5 single-responsibility modules `<= 650` lines each inside `src/presentation/physics/`.
- **Q95A (Strict Boolean):** Pure **`Ambient Physics: ON / OFF`** toggle in Settings (zero `Reduced` tiers or mutated values; `OFF` skips Tier 2/3 decorative solvers).
- **Q96A:** Clean reset on `#devlab` backward scrub + live forward step for stateful Verlet/debris solvers.
- **Q97A (Ultra-Bite-Sized):** 7 surgical micro-passes (~2 features per chat) aligned cleanly to the existing roadmap.
- **Q98A:** Pre-flagged first-to-trim safety valve strictly for `480x270` readability: Tier 3 stair pebble cascades, ceiling dust, and wind/mist bending.
- **Q99A:** Additive opt-in defaults + feature flag keeping all existing `2B-0` / `2B-M1` clips and 144+ Vitest specs green on merge.
- **Q100A:** Complete Decision-Ready Architecture Spec with Go/No-Go Scorecard, exact math & TS contracts, Q1-Q100 index, and micro-pass map.
