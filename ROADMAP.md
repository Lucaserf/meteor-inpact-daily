# Tectonic Impact — Roadmap to Deployment

A staged, part-by-part plan to take **Tectonic Impact** (our 3D geodesic Voronoi tectonic planet game) from prototype to live public deployment.

**Current Status:** Parts 1–4 complete · Next up: **Part 5 (Daily Product Loop, Persistence & Viral Shareability)**.

---

## Part 1 — 3D Spherical Geodesic Core & Mechanics Lock-In *(Done)*
**Goal:** Build the playable 3D rotatable Goldberg-sphere planet with real geological intuition and lock down **100% constant physics** before investing in WebGL2 shaders.
- Built the seamless **252-tile `GP(5,0)` 3D geodesic planet** ([sim.js](file:///home/lserfilippi/dailyslop/sim.js)) with **Spherical Voronoi Tectonic Plates**, **3-Way Elevation Physics** (Plains / Hills / Mountains), **Directional Tectonic Faults**, strictly Mountain-ridge **Perched Glacier Lakes** (downhill meltwater quench trap), and spaced **Deep Super-Calderas (`4×` value, thicker volcanic caps)**.
- Built the zero-dependency 3D globe prototype ([main.js](file:///home/lserfilippi/dailyslop/main.js)) with quaternion drag-to-orbit + inertia, meteor descent impact, 3D faceted granite peaks & icy summit glaciers, zero-number post-run diagnostics (amber fracture veins, cyan flood paths, pulsing `≥ 72%` near-miss bridges, prior-best footprint ghost), and 3D planetary Heatmap Reveal.
- Locked constant daily physics to **1 Meteor · `Faultline Tectonic`** with all four core mechanics ON (echoes and antipodal focus intentionally removed after 25-planet testing).

---

## Part 2 — Daily Planet Curator, Difficulty Distribution & Instant-Load Pipeline *(Done)*
**Goal:** Guarantee every calendar day (`Planet #001`–`#365`) is a curated, non-trivial, 100% deterministic world that loads instantaneously.
- Built offline **Daily Planet Curator** ([curate_daily.js](file:///home/lserfilippi/dailyslop/curate_daily.js)) filtering candidate seeds against strict quality gates (all 3 glaciers strictly on Mountains, `optOfCrust 38–82%`, `smoothness ≥ 0.82`, direct caldera click never optimal, strong anti-naive caps).
- Generated a **seeded, non-fixed random 365-day difficulty schedule** with anti-streak pacing maintaining **40% Devious (`146`) / 40% Medium-High (`146`) / 20% Approachable (`73`)** — always **1 Meteor**.
- Pre-baked all 365 validated daily planets (`Planet #001 · Tecton-IX` through `#365`) with unique catalog names, archetypes, seeds, and cached `100.0%` optimal tile/score into [daily_manifest.js](file:///home/lserfilippi/dailyslop/daily_manifest.js) (`69.3 KB`, `file://`-safe) for **`~3 ms` instant startup** (full heatmap computes lazily on demand).

---

## Part 3 — Full GPU Visual Upgrade (Pure WebGL2 Shaders) *(Done)*
**Goal:** Elevate the clean 3D Canvas prototype into a jaw-dropping, studio-grade 60 FPS GPU planetary showcase while keeping [sim.js](file:///home/lserfilippi/dailyslop/sim.js) as the exact deterministic physics brain (pure WebGL2, zero external runtime libraries, automatic Canvas 2D fallback).
- Built pure WebGL2 HDR GPU renderer ([renderer_gl.js](file:///home/lserfilippi/dailyslop/renderer_gl.js)) wired into [main.js](file:///home/lserfilippi/dailyslop/main.js), [index.html](file:///home/lserfilippi/dailyslop/index.html), and [style.css](file:///home/lserfilippi/dailyslop/style.css) with live `WebGL2 / Canvas 2D` switcher, Visual Lab tuning controls (`Copy Settings`), and `#renderer-badge` indicator.
- **Stylized `Obsidian Night` Diorama & Multi-Level Terrain:** Dark obsidian palette (`bloom 0.70`) with 3-point sunlit + cool lunar shadow-side silhouette lighting, varied multi-height faceted Mountain ranges (`1.102–1.186`), terraced rolling Hills, crisp **Mountain Glacier Lakes** with recessed glowing summit tarns, and full-hexagon borderless churning molten lava **Super-Calderas**.
- **Clean Idle Globe, Physics-Accurate Aiming & Spectacle:** **Twin Edge Arcs** directional fault glow, subtle idle rising caldera embers & glacier frost glints, terrain-hugging shockwaves/rings/veins (zero tall-mountain clipping), **Tap-to-Aim + Confirm** (`Drop Meteor` / `Space`) with scroll/pinch zoom and physics-accurate Glacier flood & Caldera blast previews, signature Super-Caldera golden double-shockwaves & Glacier frost-shatter/steam plumes, toggleable **Compare Best** footprint ghost, clickable **Run 1–4** aftermath inspection, and compact post-run event chips (`Plates · Calderas · Glaciers`).
- **2-Tier HDR Selective Bloom, ACES Tone Mapping & Picking:** MSAA offscreen scene FBO + half/quarter-res separable Gaussian bloom (HDR & LDR/iGPU-tuned) + ACES filmic composite, exact 3D Möller–Trumbore ray-triangle picking at every zoom level, adaptive mobile DPR/particle scaling, and `webglcontextlost`/`webglcontextrestored` recovery.

---

## Part 4 — Procedural Audio & Tactile Impact Juice *(Done)*
**Goal:** Give meteor impacts, volcanic chains, glacier floods, and caldera awakenings visceral physical weight using zero-download Web Audio API synthesis.
- Built zero-dependency procedural Web Audio synthesizer ([audio.js](file:///home/lserfilippi/dailyslop/audio.js)) with dynamics compression, synthesized cavern impulse-response reverb, voice polyphony throttling, and `localStorage`-persisted Mute toggle (`#btn-mute` + `M` key).
- **Meteor Impact & Aiming:** Subtle elevation/feature-pitched stone aim cues, atmospheric meteor entry whoosh synced to descent speed (`0.25×`–`2×`), and deep sub-bass planetary impact boom scaled by elevation.
- **Terrain-Aware Chain Resonance:** Escalating obsidian pentatonic fracture harmonics paired with distinct physical rock textures — granite landslide rumble for **Mountains**, basalt snaps for **Hills**, sharp cracks for **Plains**, and muffled dusty thumps in **Ash Basins**.
- **Signature Feature Audio & Tactile Juice:**
  - **Glacier Lake Rupture:** Sparkling crystalline ice-shard burst + rushing cold water surge + sizzling valley quench steam hiss.
  - **Super-Caldera Awakening:** Deep climbing brassy volcanic power-fifth horn (`1st`–`4th` caldera) + sub-bass drop + magma geyser roar.
  - **Tactile Feedback:** Velocity-damped harmonic camera micro-shake + subtle zoom impact punch (works muted too) + radiant resolution chords on `88%` / `95%+` / `100.0%`.

---

## Part 5 — Daily Product Loop, Persistence & Viral Shareability
**Goal:** Turn the 3D globe into a focused, zero-friction, shareable daily habit.
- **Player-First Daily HUD:** Hide the **Physics Lab** and raw curator debug numbers (`Median / Top-10% / Smoothness`) from production Daily players (keep accessible via `?lab=1`), keeping today's **Planet #XXX · Name**, optional difficulty tier pill, and clean 4-run scoreboard front and center.
- **Zero-Friction Aiming & Diagnostics:**
  - Lightweight 3-second first-visit prompt (`"Drag to spin · Tap crust to drop meteorite"`).
  - Clean toggle for the **Prior-Best Footprint Ghost** on Runs 2–4 (no need to hit Reset to compare), plus optional **Tap-to-Aim / Confirm** safeguard on touch screens so accidental taps never waste a daily meteor.
  - **Colorblind accessibility pass:** Pair magma heat, glacier ice, and caldera gold with unmistakable geometry/crack density so every cue reads 100% without relying on hue alone.
- **Persistence (`localStorage`):** Save today's runs (keyed by UTC day / `catalogNumber`), streak counter, lifetime best/average %, medal history (`Bronze / Silver / Gold / Apex / Perfect` + **"First Impact"** badge for `95%+` on Run 1), and post-completion **Archive / Free Practice** browser (locked out of spoiling today's board until finished).
- **Zero-Spoiler Share Card & UTC Countdown:** One-click clipboard card (e.g., `TECTONIC #001 · Tecton-IX (Medium-High)` · Run 1 → Run 4 progress bars · calderas awakened / glaciers dodged · score & tier) + live UTC countdown to tomorrow's planet.
- **Done when:** A new player can play today's planet, refresh mid-game without losing progress, inspect the 3D heatmap & `100%` replay, and paste a crisp zero-spoiler share card.

---

## Part 6 — Production Packaging, Mobile Polish & QA
**Goal:** Harden for real public mobile & desktop traffic with automated integrity checks.
- **Production Bundling & Integrity Gate:** Vite production bundle (minified, zero external runtime CDNs, `daily_manifest.js` gzips to `~15 KB`), plus an **automated pre-build manifest integrity script** confirming all 365 manifest entries match live `sim.js` optima `100%` (preventing silent physics desyncs).
- **Mobile UX Perfection:** Smooth one-finger orbit vs. tap deadzone (`< 6 px`), portrait/landscape responsive layout, safe-area padding, `overscroll-behavior: none` (no pull-to-refresh while orbiting), and smooth touch ergonomics.
- **Brand & Social Metadata:** Custom planetary SVG favicon, PWA web manifest, and high-craft OpenGraph social preview image for group-chat link unfurling.
- **Cross-Browser QA:** Chrome, Firefox, Safari (desktop + iOS/Android), WebGL2 context-loss & Canvas 2D fallback test, UTC midnight rollover test, and Lighthouse `95+` audit.
- **Done when:** Production build passes automated manifest integrity, mobile/desktop QA with zero errors, and `< 1s` load time.

---

## Part 7 — Deployment & Launch
**Goal:** Ship live worldwide with automated deploys and lightweight privacy-friendly telemetry.
- Set production `EPOCH_UTC` launch date in [curate_daily.js](file:///home/lserfilippi/dailyslop/curate_daily.js) / [daily_manifest.js](file:///home/lserfilippi/dailyslop/daily_manifest.js) so Launch Day serves `Planet #001`.
- Deploy static build to **Cloudflare Pages** or **Vercel** with custom domain, HTTPS, and automatic git deploys.
- Add cookie-free analytics (Cloudflare Web Analytics or Plausible) to monitor daily completions, 4-run climb curves, and 40/40/20 tier balance (`Devious / Medium-High / Approachable`).
- Verify live URL, messaging-app link unfurling, and plan post-launch additions (Past Planets Archive browser, optional anonymous global daily percentile bar).
- **Done when:** Live public URL smoothly serves `Planet #001` globally at 60 FPS.
