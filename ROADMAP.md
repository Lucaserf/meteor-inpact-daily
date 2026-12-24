# Tectonic Impact — Roadmap to Deployment

A staged, part-by-part plan to take **Tectonic Impact** (our 3D geodesic volcanic planet cascade game) from prototype to live public deployment.

---

## Part 1 — 3D Spherical Geodesic Core & Mechanics Lock-In *(Done)*
**Goal:** Build the playable 3D rotatable Goldberg-sphere planet with real geological intuition and lock down the **constant physics** before investing in full WebGL2 shaders.
- Built the seamless **252-tile `GP(5,0)` 3D geodesic planet** ([sim.js](file:///home/lserfilippi/dailyslop/sim.js)) with **Spherical Voronoi Tectonic Plates**, 3-Way Elevation Physics, Directional Faults, strictly Mountain-ridge **Perched Glacier Lakes** (downhill meltwater quench trap), and spaced **Deep Super-Calderas (`4×` value)**.
- Built the interactive 3D globe renderer ([main.js](file:///home/lserfilippi/dailyslop/main.js)) with quaternion drag-to-orbit, meteor descent impact, faceted 3D mountains & icy summit glaciers, zero-number post-run diagnostic fracture/flood veins, pulsing near-miss bridges, prior-best footprint ghost, and 3D planetary Heatmap Reveal.
- Locked constant physics to **1 Meteor · `Faultline Tectonic`** across all daily planets.

---

## Part 2 — Daily Planet Curator, Difficulty Distribution & Instant-Load Pipeline *(Done)*
**Goal:** Guarantee every calendar day (`Planet #001`–`#365`) is a curated, non-trivial, 100% deterministic world that loads instantaneously.
- Built offline **Daily Planet Curator** ([curate_daily.js](file:///home/lserfilippi/dailyslop/curate_daily.js)) filtering candidate seeds against strict quality gates (mountain-only glaciers, `optOfCrust 38–82%`, `smoothness >= 0.82`, non-trivial naive hot-spot/mountain/caldera scores, direct caldera click never optimal).
- Generated a **seeded, non-fixed random 365-day difficulty schedule** with anti-streak pacing maintaining **40% Devious (`146`) / 40% Medium-High (`146`) / 20% Approachable (`73`)** — always **1 Meteor**.
- Pre-baked all 365 validated daily planets (`Planet #001`–`#365`) with unique procedural catalog names, archetypes, seeds, and cached `100.0%` optimal tile/score into [daily_manifest.js](file:///home/lserfilippi/dailyslop/daily_manifest.js) for `< 5 ms` instant startup (with lazy on-demand full heatmap computation).

---

## Part 3 — Full GPU Visual Upgrade (WebGL2 / WebGPU Shaders)
**Goal:** Elevate the clean 3D prototype into a jaw-dropping, studio-grade 60 FPS GPU planetary showcase while keeping `sim.js` as the exact deterministic physics brain.
- Custom **WebGL2 / lightweight PBR planet shaders**:
  - Real 3D beveled crust geometry with normal-mapped basalt rock, glowing animated magma lava cracks, procedural ocean waves & sun specular glint, and atmospheric Fresnel halo glow against a subtle starfield.
  - **Volumetric spherical shockwave distortion** wrapping across the planet surface + glowing seismic fissure propagation.
  - **GPU particle bursts:** Fiery meteor entry trail, molten lava & rocky debris shards lifting off in ballistic arcs around the sphere's gravity, rising ash plumes.
  - **HDR selective bloom** + sleek animated **3D planetary thermal scan heatmap** shader with vertical golden beacon beam on the `100.0%` tile.
- Mobile GPU performance scaling (adaptive DPR & particle budget for smooth 60 FPS on phones).
- **Done when:** Triggering a wrap-around planetary eruption looks breathtaking at 60 FPS on both desktop and mobile while keeping every geological cue unmistakably legible.

---

## Part 4 — Procedural Audio & Tactile Impact Juice
**Goal:** Give meteor impacts and seismic chains visceral physical weight using zero-download Web Audio API synthesis.
- Atmospheric whoosh + deep sub-bass planetary impact boom when the meteorite strikes.
- **Pitch-escalating volcanic/crystalline eruption resonance** as chains sweep across continents (deeper bass rumble for giant Mass-3 calderas, sharper cracks for shallow fault plates, muffled thud across ash basins).
- Subtle tactile camera micro-shake scaled by eruption intensity + triumphant harmonic chord on `95%+` / `100.0%` + clean persisted **Mute** toggle.
- **Done when:** Dropping a meteor feels punchy and cinematic both with sound on and muted.

---

## Part 5 — Daily Product Loop, Persistence & Viral Shareability
**Goal:** Turn the 3D globe into a sticky, shareable daily habit.
- Clean player-first HUD (remove Dev Lab from production; keep accessible via `?lab=1`).
- Lightweight 3-second first-visit visual prompt ("Drag to spin · Tap crust to drop meteorite").
- Colorblind accessibility pass: pair magma glow color with unmistakable crack geometry/density so fragility reads 100% without relying on hue alone.
- `localStorage` persistence: daily progress, streak counter, best scores, and medal history (`Bronze / Silver / Gold / Apex / Perfect`, plus **"First Impact"** badge for `95%+` on Run 1).
- Zero-spoiler clipboard Share Card (e.g., `TECTONIC #042 · Run 1 → Run 4` progress bars + tier) and UTC countdown to tomorrow's planet (plus post-daily Free Practice / Random Planet mode).
- **Done when:** A new player can play today's planet, refresh safely, inspect the 3D heatmap & `100%` replay, and copy a clean share card.

---

## Part 6 — Production Packaging, Mobile Polish & QA
**Goal:** Harden for real public mobile & desktop traffic.
- Production bundling (Vite, minified assets, zero external runtime CDNs).
- Mobile UX perfection: smooth one-finger orbit vs. tap disambiguation (deadzone so spinning never triggers accidental meteor drops!), portrait/landscape responsive layout, safe-area padding, no pull-to-refresh interference.
- Custom planetary SVG favicon, PWA web manifest, and high-craft OpenGraph social preview image for group-chat links.
- Cross-browser QA (Chrome, Firefox, Safari desktop & iOS/Android), UTC rollover test, and Lighthouse `95+` audit.
- **Done when:** Production build passes mobile/desktop QA with zero errors and `< 1s` load time.

---

## Part 7 — Deployment & Launch
**Goal:** Ship live worldwide with automated deploys and lightweight telemetry.
- Deploy static build to **Cloudflare Pages** or **Vercel** with custom domain, HTTPS, and automatic git deploys.
- Add privacy-friendly cookie-free analytics (Cloudflare Web Analytics or Plausible) to monitor daily completions and score curves.
- Verify live URL, link unfurling in messaging apps, and plan post-launch features (Past Planets Archive, optional global daily percentile bar).
- **Done when:** Live public URL smoothly serves Planet `#001` globally.
