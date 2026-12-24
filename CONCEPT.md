# Tectonic Impact — 3D Daily Seismic Cascade Game

> **Core Pitch:** A daily, web-based, GPU-ready **3D planetary physics puzzle**. Every day generates a brand-new miniature tectonic planet built from real **Spherical Voronoi Tectonic Plates** on a seamless **3D geodesic sphere** (`GP(5,0)` Goldberg polyhedron) featuring coherent **Convergent Mountain Spines, Divergent Magma Rift Valleys, Transform Shear Faults, Sloped Hills, Flat Sedimentary Plains, Perched Glacier Lakes, Deep Super-Calderas, Dusty Ash Basins, and Deep Oceans**. Using **100% constant physics** that you master over days and weeks, you spin the globe, drop a **meteorite** onto the crust, and chain tectonic rifts, slopes, and calderas while avoiding glacier ruptures that flood and quench valleys below. Your score is expressed as **`% of Optimal`** relative to an exact pre-calculated global optimum, with **zero numbers on the planet**.

---

## 1. Core Mechanics (Validated Constant-Physics Candidate)

1. **Spherical Voronoi Tectonic Plates:** Every planet is partitioned into 7–9 drifting tectonic plates (with organic domain-warped boundaries and Euler-pole drift velocities):
   - **Convergent Subduction Seams:** Colliding plates push up towering **Mountain Spines (Elev 3)** flanked by **Hills (Elev 2)**.
   - **Divergent Rift Valleys:** Separating plates tear open glowing, fragile **Magma Rift Valleys** that carry fractures across continents.
   - **Transform Shear Corridors:** Sliding plate borders create active strike-slip fault corridors whose crack grain runs parallel to the seam.
2. **Directional Tectonic Faults:** Every crust plate shows sweeping parallel shear fissures aligned naturally with plate boundaries and drift. Fractures shoot strongly along the fault grain (`1.5×`) and weakly sideways (`0.32×`), creating snaking chain reactions rather than dull circular explosions.
3. **3-Way Elevation Physics (Mountains / Hills / Plains):**
   - **Mountains (Elev 3, Faceted 3D Peaks):** Deliver punchy **downhill gravitational avalanches (`+44%` per elevation step down)**, while steep `Plain → Mountain` uphill cliffs resist strongly.
   - **Hills (Elev 2, Terraced Uplands):** Natural stepping-stone ramps bridging Plains and Mountains.
   - **Plains (Elev 1, Flat Sedimentary Basins):** Long-range seismic waveguides (`+36%` reach, `+32%` flat-basin resonance across contiguous plains).
   - *Echoes intentionally removed:* Basalt/cliff echoes were dropped after 25-planet testing showed pure Voronoi + Elevation + Glaciers yields sharper decisions and zero clutter.
4. **Perched Glacier Lakes (Downhill Meltwater Quench Trap):** 3 high-elevation frozen summit reservoirs sit strictly on **Mountain ridges (Elev 3)** overlooking volatile valleys. Cracking a glacier does **not** score points — instead, it unleashes a rapid **downhill meltwater flood** (up to 4 hops downhill) that drops valley magma stress to `0.08`, turns rock into wet slate-blue quenched crust (`0.35×` shock resistance), and cuts off approaching seismic waves with rising steam!
5. **Deep Super-Calderas (`4×` Value Landmarks):** 4 spaced golden-ringed volcanic craters sit across distinct tectonic plates with thicker volcanic caps. Clicking directly on a caldera rarely wins (`~58%`), whereas routing seismic momentum through rifts and downhill slopes to chain 2–3 calderas pushes toward `100%`. Locked ON for all Daily Planets (toggleable in Sandbox Physics Lab).
6. **Ash Basins & Deep Oceans:** Powdery ochre ash basins absorb crossing tremors (`76%` damping), while deep sapphire oceans strongly block crust waves (`86%` damping).

---

## 2. Geological Visual Vocabulary & Post-Run Diagnostics (Zero Numbers on the Globe)

| Feature | Physical Role | Visual Cue on the 3D Globe |
| :--- | :--- | :--- |
| **Super-Calderas** | `4×` value landmark + `+16%` pulse (thicker cap) | Dark volcanic bowl with pulsing golden-white magma core & rim; glows molten gold when awakened. |
| **Glacier Lakes** | Hazard — ruptures into downhill quench flood | Bright icy cyan-white summit lake; ruptures into glowing cyan downhill flood arcs, wet blue-slate rock & steam puffs. |
| **Mountains (Elev 3)** | Downhill surge (`+44%`/step) + uphill cliff barrier | Tall extruded 3D faceted pyramidal granite peaks along convergent seams. |
| **Hills (Elev 2)** | Stepping-stone ramps | Mid-height terraced rocky uplands with inner contour bevels. |
| **Plains (Elev 1)** | Fast, long-range flat seismic waveguides | Low dark sedimentary basins. |
| **Magma Fault Grain** | Fragility + directional wave channel | Glowing pulsing orange-red parallel fissures aligned with plate boundaries. |
| **Ash Basins** | Absorbs shockwaves | Dusty warm-ochre powdery silt coating & speckles. |
| **Deep Oceans** | Water barrier / strong damping | Deep sapphire-navy water with subtle sunlight specular glint. |

### Zero-Number Post-Run Storytelling (Learning Runs 1 → 4)
- **Fracture Propagation Veins:** Glowing amber-gold geodesic arcs connect every shattered plate back to the neighbor that cracked it (`parentTile`), showing the exact path your cascade took.
- **Glacier Flood Trails:** Bright cyan geodesic arcs trace every downhill meltwater flood (`floodParent`) so you immediately see which glacier sabotaged your valley.
- **Critical Near-Miss Bridges:** Unbroken plates that absorbed `>= 72%` of their remaining breaking threshold pulse with bright amber-white rims & fissures, revealing the exact bridge that *almost* connected a second continent.
- **Prior-Best Footprint Ghost:** Clearing the board (`Reset`) while planning Runs 2–4 outlines your best shattered footprint in soft gold so you can aim for an adjacent ridge or rift without guessing where your previous run stopped.

---

## 3. Daily Loop & Exact `100.0%` Optimum

- **Seamless `GP(5,0)` Goldberg Polyhedron (`252` tiles: 240 hexagons + 12 pentagons)** — exact spherical geodesic distances, zero flat borders, deterministic seeded generation, and pre-baked 365-day curated manifest ([daily_manifest.js](file:///home/lserfilippi/dailyslop/daily_manifest.js)) with **`~3 ms` instant startup** (lazy full heatmap in `< 90 ms`).
- **Curated Random Difficulty Distribution (Always 1 Meteor):** 40% Devious (`146`), 40% Medium-High (`146`), 20% Approachable (`73`) with anti-streak pacing.
- **4 Daily Meteor Strikes:** Spin the planet, drop a meteorite, read the fracture veins, cyan quench trails, and pulsing near-miss bridges to climb from Run 1 → Run 4 (`Bronze / Silver / Gold / Apex / Perfect`), then reveal the **3D Planetary Thermal Heatmap** + golden `100.0%` beacon & live optimal replay.
