# Tectonic Impact — Roadmap to Deployment

A staged, part-by-part plan to take **Tectonic Impact** (our 3D geodesic Voronoi tectonic planet game) from prototype to live public deployment.

**Current Status:** Parts 1–6 complete (production bundle via `npm run build`, live on LAN via [serve_lan.js](serve_lan.js)) · Next up: **Part 7 (Deployment & Launch)**.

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

## Part 5 — Daily Product Loop, Persistence & Viral Shareability *(Done)*
**Goal:** Turn the 3D globe into a focused, zero-friction, shareable daily habit.
- **Player-First Daily HUD:** Hidden **Sound Lab**, **Visual Lab**, **Physics Lab**, **Renderer** switcher, and raw curator spoiler stats (`Median / Top-10% / Smoothness`) from players by default, while keeping all dev labs 1 click away via `?lab=1` or the footer **`Lab`** pill.
- **Zero-Friction Aiming & Onboarding:**
  - Lightweight first-visit floating onboarding tip (`#onboard-toast`, dismissed on first interaction and persisted via `localStorage`).
  - Explicit **`Compare Best`** footprint toggle, clickable **Run 1–4** aftermath inspection, **Tap-to-Aim + Confirm** safeguard, and anti-spoiler guard preventing Practice mode from spoiling Today's unfinished daily planet.
- **Persistence (`localStorage` — `tectonic_daily_v1`):** Saves daily runs per curated planet, restores full interactive aftermath snapshots deterministically on page refresh, and tracks **`Streak`**, **`Played`**, **`Avg Best`**, **`Best Ever`**, and **`⚡ First Impact`** (`≥ 95%` on Run 1).
- **Zero-Spoiler `Copy Result` Share Card & UTC Countdown:** Prominent end-of-run **`Copy Result`** button with live preview card (10-block progress bars, `🌋` Calderas, `❄️` Glaciers, score & tier, streak, and clickable LAN/web URL), LAN/iOS-safe clipboard copy, and live UTC midnight countdown (`New Planet Ready!` rollover trigger).
- **Local Network Sharing:** Lightweight zero-dependency LAN static server ([serve_lan.js](file:///home/lserfilippi/dailyslop/serve_lan.js)) serving the game cleanly over local Wi-Fi/LAN.

---

## Part 6 — Production Packaging, Mobile Polish & QA *(Done)*
**Goal:** Harden for real public mobile & desktop traffic with automated integrity checks.
- **Production Bundling & Integrity Gate:** Built Vite 8 production bundle ([vite.config.mjs](vite.config.mjs), [entry.js](entry.js), [package.json](package.json)) with zero external runtime CDNs (`dist/` total `~78 KB` gzipped; `daily-manifest` chunk gzips to `13.2 KB`), gated by automated pre-build manifest verifier ([verify_manifest.js](verify_manifest.js)) confirming all **365/365** manifest entries match live `sim.js` optima `100%` (max score delta `0.000050`, exact `73/146/146` tier counts, mountain-glacier & caldera invariants), plus gzip-enabled `dist/` serving in [serve_lan.js](serve_lan.js).
- **Cold-Start GPU Optimization & Context-Loss Recovery:** Upgraded [renderer_gl.js](renderer_gl.js) 3D procedural noise to a hardware-trilinear `32³` `TEXTURE_3D` volume + non-blocking parallel shader compilation (`KHR_parallel_shader_compile`), cutting cold D3D11 load time from `15.7 s` to **`< 0.8 s`** (`175 ms` warm), and hardened `webglcontextlost`/`webglcontextrestored` for automatic zero-interruption Canvas 2D fallback & full WebGL2 recovery.
- **Mobile UX Perfection & UTC Rollover:** Hardened [main.js](main.js) and [style.css](style.css) with strict `< 6 px` one-finger orbit vs. tap deadzone, frame-rate-independent 120Hz inertia, iOS `gesturestart` guard, `ResizeObserver`, `viewport-fit=cover` safe-area padding, `overscroll-behavior: none`, dedicated portrait/landscape/tablet responsive layouts & coarse-pointer tap ergonomics, and accessible UTC midnight rollover (`<button id="utc-countdown">`, `visibilitychange` refresh, year-wrap `catalogNumber` preservation).
- **Brand & Social Metadata:** Crafted custom planetary SVG favicon ([public/favicon.svg](public/favicon.svg)), raster & maskable PWA icons (`favicon-32.png`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`), PWA manifest ([public/site.webmanifest](public/site.webmanifest)), and studio `1200×630` WebGL2 OpenGraph card ([public/og-preview.png](public/og-preview.png)) with optional `VITE_SITE_URL` absolute URL injection for Part 7 deploys.
- **Automated QA & Lighthouse `95+` Verification:** Passed full production QA against `dist/` (desktop, mobile portrait `390×844`, mobile landscape `844×390`, `WEBGL_lose_context` fallback + restore, pure no-WebGL2 Canvas 2D fallback, UTC midnight rollover, zero console/HTTP/CDN errors) and Lighthouse audits scoring **Desktop `96 / 100 / 100 / 100`** and **Mobile `98 / 100 / 100 / 100`** (Performance / Accessibility / Best Practices / SEO).

---

## Part 7 — Deployment & Launch
**Goal:** Ship live worldwide with automated deploys and lightweight privacy-friendly telemetry.
- Set production `EPOCH_UTC` launch date in [curate_daily.js](file:///home/lserfilippi/dailyslop/curate_daily.js) / [daily_manifest.js](file:///home/lserfilippi/dailyslop/daily_manifest.js) so Launch Day serves `Planet #001`.
- Deploy static build to **Cloudflare Pages** or **Vercel** with custom domain, HTTPS, and automatic git deploys.
- Add cookie-free analytics (Cloudflare Web Analytics or Plausible) to monitor daily completions, 4-run climb curves, and 40/40/20 tier balance (`Devious / Medium-High / Approachable`).
- Verify live URL, messaging-app link unfurling, and plan post-launch additions (Past Planets Archive browser, optional anonymous global daily percentile bar).
- **Done when:** Live public URL smoothly serves `Planet #001` globally at 60 FPS.
