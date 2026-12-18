# Gravity Well Sandbox & Streamlined Solar System Explorer

This plan adds an interactive **3D Gravity Well & Escape Velocity Sandbox** to explore any Solar System planet, the Sun, or any selected Gaia catalog star—combining spacetime curvature geometry, launchable test probes, Earth/Sun gravity depth comparison, and interior/atmosphere breakdowns. At the same time, it removes redundant tools confirmed as unnecessary (`Eyepiece`, `Sound Envelope` tuning, `XR View` / `VR Dual-Eye`, `Kinematics` / `Sky Map` / `HR Diagram` tabs, and `Saved Bookmarks` / `Save Query` controls) so the interface remains focused, fast, and easy to understand.

## User Review & Critical Decisions

> [!IMPORTANT]
> All core scope and removal decisions below reflect your confirmed choices. Click **Proceed** to begin implementation cleanly across the application.

- **Confirmed Feature Scope**: **Escape Velocity & Orbital Pull Sandbox** centered around any selectable Solar System planet, the Sun, or active catalog star.
- **Confirmed Gravity Well Insights**: Includes (1) Escape velocity, surface gravity & weight ratio, (2) Earth vs. Sun gravity depth comparison, (3) Launchable test probe showing orbital capture, impact, or escape, and (4) Interior core structure & atmosphere breakdown.
- **Confirmed Workspace Removals**: Remove `Eyepiece` overlay & `Sound Envelope` knobs, `XR View` & `VR Dual-Eye` toggles, `Kinematics`, `Sky Map`, & `HR Diagram` tabs, and all `Saved Bookmarks` / `Save Query` controls.

---

## 1. Overview & Core Concept

- **What It Does**: Adds a dedicated **Gravity Well** stage alongside **3D Space** and **Exoplanet Transit**. Selecting any planet (`Mercury` through `Neptune`), `The Sun`, or a catalog star warps a 3D spacetime grid into a proportional gravitational funnel, lets you fire test probes at adjustable speeds and launch angles to observe elliptical capture versus escape, and pairs the 3D funnel with Earth/Sun gravity comparisons and planetary/stellar cross-section data.
- **Target Audience / Persona**: Students, astronomy learners, and enthusiasts who want an intuitive, visual way to grasp *why* different worlds hold onto atmospheres, satellites, and light without wading through complex telescope controls or clutter.
- **Key Value**: Transforms abstract astrophysics numbers (mass, radius, escape speed, $g$-force) into an immediate cause-and-effect 3D experiment while cutting top-bar and tab clutter in half.

---

## 2. User Experience & Visual Design

### Key User Flows

1. **Streamlined Workspace Entry**:
   - The top bar simplifies to the title (`GaiaQuery AI`), just two core workspace tools (**Star Audio** and **Telescope View**), and the live catalog connection indicator.
   - The stage view switcher shrinks from 5 tabs to 3 crisp, single-line tabs: **3D Space**, **Gravity Well**, and **Exoplanet Transit**.
2. **Selecting Any Planet, the Sun, or a Catalog Star**:
   - Entering **Gravity Well** reveals a clean horizontal **Solar System & Star Selector Strip** across the top of the stage (`Sun`, `Mercury`, `Venus`, `Earth`, `Mars`, `Jupiter`, `Saturn`, `Uranus`, `Neptune`, plus the currently active Gaia catalog star when selected).
   - Clicking any body smoothly animates the 3D funnel depth, surface globe color/rings/atmosphere shader, and physical telemetry cards.
3. **Launching a Test Probe (Orbital Pull & Escape Sandbox)**:
   - A compact **Bottom Sandbox Dock** over the 3D canvas provides **Launch Speed (`km/s`)**, **Launch Angle (`°`)**, **Start Orbit Altitude (`R`)**, quick preset chips (**Circular Orbit**, **Elliptical Loop**, **Escape Speed**), and a primary **Launch Probe** action.
   - Pressing **Launch Probe** fires an illuminated probe along the warped well surface, tracing its glowing orbital trail and reporting live velocity, radial distance, and outcome (**Stable Orbit**, **Captured Loop**, **Surface Impact**, or **Escaped Gravity Well**).
4. **Comparing Gravity & Inspecting Interior / Atmosphere**:
   - A side-by-side drawer/tray cleanly pairs:
     - **Escape Velocity & Weight Calculator**: $v_\text{esc}$, surface gravity ($m/s^2$ and Earth $g$), plus instant weight conversion for a 70 kg person or spacecraft.
     - **Earth & Sun Depth Profile**: Synchronized funnel-depth profile SVG comparing the selected body's potential well against Earth ($11.2\text{ km/s}$) and the Sun ($617.7\text{ km/s}$).
     - **Interior Layers & Atmosphere**: Visual concentric cutaway bar showing Core / Mantle / Crust or Stellar Core / Radiative / Convective layers and exact gas composition percentages.

### Visual Identity & Theme

- **Aesthetic Direction**: Calibrated Aerospace Telemetry Console — clean, dark instrument panels framing an unobstructed central 3D canvas.
- **Color Palette & Mood (60-30-10)**:
  - *Primary Canvas (`60%`)*: Deep Space Obsidian (`#04040A`) behind the 3D spacetime mesh and helical orbits.
  - *Structural Surfaces (`30%`)*: Flat Slate Console (`#080B16`) with crisp hairline borders (`#1E293B`, no heavy blur over WebGL).
  - *Telemetry Accents (`10%`)*: Laser Sky Cyan (`#38BDF8`) for active navigation and equipotential contour rings, Telemetry Amber (`#F59E0B`) for solar depth and escape trajectories, Emerald (`#34D399`) for stable orbit status.
- **Typography & Hierarchy**: Display headings in `Space Grotesk` / geometric sans, clean body labels, and `tabular-nums` monospace (`JetBrains Mono`) for all live orbital velocities, escape thresholds, and gravity ratios so numbers never jitter during probe flight.
- **Zero Clutter Discipline**: No pill badge clusters, no animated pulsing dots on static labels, and single-line controls (`whitespace-nowrap shrink-0`).

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1: Dedicated Interactive Well Mesh + Physics Sandbox vs. Overcrowding the Helical Universe View**
  - *Chosen Approach*: Render the Gravity Well inside the dedicated **Gravity Well** tab using the shared Three.js canvas (switching cleanly between the **Helical Solar System**, **Gravity Well Funnel**, and **Exoplanet Transit**).
  - *Why*: Rendering a deep funnel mesh directly underneath moving helical planets would visually collide with planetary wakes and confuse students. Giving Gravity Well its own focused stage keeps orbital scale accurate and unobstructed.
  - *Alternatives Considered*: Overlay funnels under every planet simultaneously in the universe view (rejected due to extreme visual noise and scale distortion between Mercury and Jupiter).

- **Decision 2: Logarithmic Funnel Scaling with True Numerical Physics**
  - *Chosen Approach*: Run the test probe trajectory math in normalized Newtonian orbital mechanics scaled to each body's real escape velocity and surface radius, while squashing visual well depth cleanly on a calibrated log curve so both tiny Mars ($5.0\text{ km/s}$) and massive Sun ($617.7\text{ km/s}$) look dramatic and readable without clipping off-screen.
  - *Why*: Linear scaling would make terrestrial wells invisible beside the Sun or Jupiter.

- **Decision 3: Aggressive Removal of Confirmed Unnecessary Features**
  - *Chosen Approach*: Fully remove Eyepiece frames/zoom popovers, Sound Envelope ADSR sliders, XR/VR buttons & stereo split rendering, Kinematics / Sky Map / HR Diagram chart tabs, and Bookmark drawers/local-storage archive buttons. Keep **Star Catalog**, **Spectral & Brightness Filters**, **CSV/FITS Export**, **Telescope View** (with real observatory distance limits), **Simple Star Audio Toggle**, **3D Space (Helical Orbits)**, **Exoplanet Transit**, and the new **Gravity Well Sandbox**.
  - *Why*: Eliminating unused modes frees top-bar space, cuts viewport height overhead on laptops and Android screens, and keeps attention squarely on planetary and stellar understanding.

---

## 4. Technical Architecture & Data Strategy

### Architecture & Component Flow

```
┌────────────────────────────────────────────────────────────────────────────┐
│ Streamlined Top Bar                                                        │
│ [ GaiaQuery AI ]   [ Star Audio ]  [ Telescope View ]   ● ESA Live         │
└────────────────────────────────────────────────────────────────────────────┘
       │
       ├──► Search & Filter Column (Left)
       │      ├── Natural-Language Sky Query + Presets (no Save Query clutter)
       │      ├── Spectral Class (O–M) & Apparent Magnitude Filter Bar
       │      └── Concise Star Catalog Table (Select Star -> Inspect Everywhere)
       │
       └──► Interactive Space Stage (Right / Main Flex-1)
              ├── 3-Tab Mode Bar: [ 3D Space ]  [ Gravity Well ]  [ Transit ]
              │
              ├──► 3D WebGL Canvas Stage (Shared Lifecycle, Zero Re-mount)
              │      ├── 3D Space: Sun-Apex Helical Orbits + Catalog Stars
              │      ├── Gravity Well: Deformed Spacetime Grid + Test Probe RK4
              │      └── Transit: Host Star Orb + Transiting Exoplanet
              │
              └──► Gravity Well Inspector & Probe Controls (Active in Well Mode)
                     ├── Top Selector Strip: Sun, 8 Planets, or Selected Star
                     ├── Floating Bottom Probe Dock: Speed, Angle, Alt, Launch
                     └── Physics & Anatomy Tray:
                           • Escape Speed, Surface g & 70 kg Explorer Weight
                           • Earth vs. Sun Well-Depth Curve SVG Comparison
                           • Core-to-Atmosphere Layer & Gas Composition Strip
```

### Data Model & Physics State

- **Extended Celestial Body Profiles**: Extend each Solar System body (`Sun`, `Mercury`–`Neptune`) with verified astrophysical fields:
  - `massKg` / `massEarths`, `gravityMs2`, `gravityEarthRatio`, `escapeVelocityKms`, `meanRadiusKm`, `wellDepthVisual`.
  - `interiorLayers`: Ordered core-to-surface radius percentages, colors, and physical state (e.g., `Solid Iron Core`, `Liquid Metallic Hydrogen`, `Rocky Mantle`).
  - `atmosphereGases`: Major atmospheric or photospheric constituents with percentages.
- **Catalog Star Bridge**: When a user selects any Gaia star from the catalog while inside **Gravity Well**, dynamically estimate its stellar mass ($M_\odot$ from luminosity-mass scaling $L \propto M^{3.5}$), radius (Stefan-Boltzmann $L = R^2 T^4$), surface gravity, and escape velocity so every catalog star can also be launched into with a test probe.
- **Real-Time Probe Integrator (`GravityWellSandbox`)**:
  - Uses sub-stepped 2D polar/Cartesian Newtonian acceleration $\vec{a} = -\mu \vec{r} / |\vec{r}|^3$ mapped onto the 3D funnel surface $y(r) = -\text{wellDepth} / \sqrt{r^2 + r_{\text{core}}^2}$.
  - Tracks live instantaneous speed (`km/s`), radial distance (`R_body`), orbital state (`orbiting`, `escaped`, `impacted`, `ready`), and trail ring buffer without allocating objects per frame.

### Interactive State & Handler Mapping

- **Body Selection**: Clicking any planet/Sun chip or table star updates `activeWellBody`, smoothly damps the 3D funnel depth & central globe appearance, clears old probe trails, and recomputes Earth/Sun comparison curves.
- **Probe Sandbox**: Adjusting sliders or preset buttons (`Circular`, `Elliptical`, `Escape`) previews the initial velocity vector arrow at the probe launchpad; clicking `Launch Probe` starts physics stepping inside `requestAnimationFrame` with live telemetry updating the HUD readout.
- **Cleaned-Up App State**: Drops unused `xrActive`, `vrSplitEye`, `eyepieceMode`, `envelopeTuning`, `bookmarkedStars`, `bookmarkedQueries`, and obsolete chart tab handlers while keeping `TelescopeViewOverlay`, `SpectralFilterBar`, `StarCatalogTable`, `ExoplanetTransitChart`, and `StarSonificationEngine` wired cleanly.
