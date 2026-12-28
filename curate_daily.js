#!/usr/bin/env node
/* Tectonic Impact — Offline Daily Planet Curator (Part 2)
 * Generates and validates 365 deterministic Daily Planets with locked constant physics:
 *   - Always 1 Meteor (Faultline Tectonic + Voronoi + Elevation + Mountain Glaciers + Super-Calderas)
 *   - Seeded non-fixed random difficulty schedule with exact distribution:
 *       20% Approachable (73 days)
 *       40% Medium-High  (146 days)
 *       40% Devious      (146 days)
 *   - Anti-streak pacing so difficulty feels organic and unpredictable
 *   - Outputs file://-safe daily_manifest.js with cached optimal tile & score for instant startup.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const Sim = require('./sim.js');

const TOTAL_DAYS = 365;
const TARGET_COUNTS = {
  approachable: 73, // 20.0%
  medium: 146,      // 40.0%
  devious: 146,     // 40.0%
};

const EPOCH_UTC = '2026-12-25'; // Planet #001 launch date

// Locked constant physics for all curated Daily Planets
const LOCKED_PHYSICS = Object.freeze({
  preset: 'faultline',
  strikes: 1,
  blastRadius: Sim.PRESETS.faultline.blastRadius,
  blastPower: Sim.PRESETS.faultline.blastPower,
  strikeBoost: Sim.DEFAULT_PARAMS.strikeBoost,
  chainDecay: Sim.PRESETS.faultline.chainDecay,
  relaxRate: Sim.PRESETS.faultline.relaxRate,
  dampStrength: Sim.PRESETS.faultline.dampStrength,
  oceanDamp: Sim.PRESETS.faultline.oceanDamp,
  partialCredit: Sim.PRESETS.faultline.partialCredit,
  directionalFaults: true,
  elevationPhysics: true,
  glacierQuench: true,
  superCalderas: true,
});

const ARCHETYPES = ['supercontinent', 'continents', 'ring_of_fire', 'ash_basins', 'archipelago'];

// Evocative geological/astronomical planet name generator (guaranteed unique for 365 days)
const NAME_PREFIXES = [
  'Aethel', 'Basalt', 'Cinder', 'Draco', 'Erebus', 'Fumar', 'Gneiss', 'Helios',
  'Ignis', 'Jovian', 'Kestrel', 'Lithos', 'Magmar', 'Nadir', 'Onyx', 'Pyros',
  'Quarz', 'Rhyol', 'Sable', 'Tephra', 'Umbra', 'Vesper', 'Wraith', 'Xenon',
  'Ymir', 'Zephyr', 'Alabast', 'Brimst', 'Calder', 'Diorit', 'Eclog', 'Felsic',
  'Gabbro', 'Hadean', 'Ilmen', 'Jasper', 'Komati', 'Lahar', 'Mafic', 'Norite',
  'Obsid', 'Perid', 'Riftia', 'Scand', 'Tecton', 'Ultram', 'Vulcan', 'Zircon',
];
const NAME_SUFFIXES = [
  'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX',
  'Prime', 'Minor', 'Major', 'Apex', 'Reach', 'Core', 'Spire', 'Drift', 'Vein',
];

function buildUniqueNames(count, rng) {
  const pool = [];
  for (const p of NAME_PREFIXES) {
    for (const s of NAME_SUFFIXES) {
      pool.push(`${p}-${s}`);
    }
  }
  // Fisher-Yates shuffle deterministically
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
  }
  return pool.slice(0, count);
}

// Compute naive heuristic scores (hot-spot, tallest/hottest mountain, hottest caldera)
function evaluateCandidate(seed, arch) {
  const params = Object.assign({}, LOCKED_PHYSICS, { archetype: arch });
  const planet = Sim.generatePlanet(seed, params);

  // Structural geography gate (cheap check before solving!)
  const crustCount = planet.activeIndices.length;
  if (crustCount < 130) return null;
  if (planet.glacierTiles.length !== 3) return null;
  for (const g of planet.glacierTiles) {
    if (planet.elev[g] !== 3) return null; // strictly mountain glaciers!
  }
  if (planet.calderaTiles.length !== 4) return null;

  const sol = Sim.computeHeatmapAndOptimum(planet, params);
  const a = sol.analytics;
  const optTile = sol.optimalStrikes[0];
  const optScore = sol.optimalScore;

  // Global quality gates across every daily planet
  if (a.optOfCrustPct < 38 || a.optOfCrustPct > 82) return null;
  if (a.neighborSmoothness < 0.82) return null;
  if (planet.isCaldera[optTile]) return null; // direct caldera click must never trivially win

  let hotT = -1, hotS = -1, mtnT = -1, mtnS = -1, calT = -1, calS = -1;
  for (const i of planet.activeIndices) {
    if (planet.isGlacier[i]) continue;
    if (planet.stress0[i] > hotS) { hotS = planet.stress0[i]; hotT = i; }
    if (planet.elev[i] === 3 && planet.stress0[i] > mtnS) { mtnS = planet.stress0[i]; mtnT = i; }
    if (planet.isCaldera[i] && planet.stress0[i] > calS) { calS = planet.stress0[i]; calT = i; }
  }
  const nHot = hotT >= 0 ? (sol.scoresByTile[hotT] / optScore) * 100 : 0;
  const nMtn = mtnT >= 0 ? (sol.scoresByTile[mtnT] / optScore) * 100 : 0;
  const nCal = calT >= 0 ? (sol.scoresByTile[calT] / optScore) * 100 : 0;
  const naiveMax = Math.max(nHot, nMtn, nCal);
  if (naiveMax > 85) return null;

  const optRun = Sim.runFullSim(planet, [optTile], params);

  return {
    seed,
    arch,
    optTile,
    optScore: Number(optScore.toFixed(4)),
    optElev: planet.elev[optTile],
    optCalderasHit: optRun.calderasHit,
    stats: {
      med: Number(a.medianPct.toFixed(1)),
      top10: Number(a.top10AreaPct.toFixed(1)),
      sm: Number(a.neighborSmoothness.toFixed(3)),
      optCr: Number(a.optOfCrustPct.toFixed(1)),
      naiveMax: Number(naiveMax.toFixed(1)),
    },
  };
}

function classifyTier(cand, buckets) {
  const { med, top10, sm, naiveMax } = cand.stats;

  // Check Devious first (strictest surgical peaks & strong anti-naive puzzle)
  if (
    buckets.devious.length < TARGET_COUNTS.devious &&
    top10 >= 1.5 && top10 <= 4.6 &&
    med >= 32 && med <= 59 &&
    sm >= 0.82 &&
    naiveMax <= 74 &&
    (naiveMax <= 68 || cand.optCalderasHit >= 2)
  ) {
    return 'devious';
  }

  // Check Approachable (generous top-10% landing zone & smooth gradient)
  if (
    buckets.approachable.length < TARGET_COUNTS.approachable &&
    top10 >= 7.2 && top10 <= 16.5 &&
    med >= 54 && med <= 77 &&
    sm >= 0.85 &&
    naiveMax <= 85
  ) {
    return 'approachable';
  }

  // Check Medium-High (balanced classic daily puzzle)
  if (
    buckets.medium.length < TARGET_COUNTS.medium &&
    top10 >= 4.0 && top10 <= 8.0 &&
    med >= 44 && med <= 68 &&
    sm >= 0.835 &&
    naiveMax <= 79
  ) {
    return 'medium';
  }

  return null;
}

// Build a pseudo-random 365-day tier sequence with exact 20/40/40 counts and anti-streak pacing
function buildRandomPacedSchedule(rng) {
  const remaining = {
    approachable: TARGET_COUNTS.approachable,
    medium: TARGET_COUNTS.medium,
    devious: TARGET_COUNTS.devious,
  };
  const seq = [];

  for (let d = 0; d < TOTAL_DAYS; d++) {
    const left = TOTAL_DAYS - d;
    const prev1 = seq[d - 1];
    const prev2 = seq[d - 2];
    const prev3 = seq[d - 3];

    // Prevent harsh streaks while preserving genuine day-to-day randomness
    const weights = {};
    let sumW = 0;
    for (const tier of ['approachable', 'medium', 'devious']) {
      let w = remaining[tier] / left;
      if (w <= 0) { weights[tier] = 0; continue; }
      if (tier === 'approachable' && prev1 === 'approachable') w *= 0.05; // almost never 2 easy in a row
      if (tier === 'devious' && prev1 === 'devious' && prev2 === 'devious') w *= 0.08; // rare 3-in-a-row
      if (tier === 'devious' && prev1 === 'devious' && prev2 === 'devious' && prev3 === 'devious') w = 0;
      if (tier === 'medium' && prev1 === 'medium' && prev2 === 'medium' && prev3 === 'medium') w *= 0.1;
      weights[tier] = w;
      sumW += w;
    }

    let pick = null;
    if (sumW > 0) {
      let r = rng() * sumW;
      for (const tier of ['approachable', 'medium', 'devious']) {
        r -= weights[tier];
        if (r <= 0 && remaining[tier] > 0) {
          pick = tier;
          break;
        }
      }
    }
    if (!pick) {
      // Fallback to whichever tier has remaining count
      pick = ['medium', 'devious', 'approachable'].find((t) => remaining[t] > 0);
    }
    seq.push(pick);
    remaining[pick]--;
  }
  return seq;
}

function curate() {
  const t0 = Date.now();
  const rng = Sim.mulberry32(20261225);
  const buckets = { approachable: [], medium: [], devious: [] };
  const archCounts = { supercontinent: 0, continents: 0, ring_of_fire: 0, ash_basins: 0, archipelago: 0 };

  let tested = 0;
  let seedCursor = 10001;

  console.log(`Curating ${TOTAL_DAYS} Daily Planets (Approachable=${TARGET_COUNTS.approachable}, Medium-High=${TARGET_COUNTS.medium}, Devious=${TARGET_COUNTS.devious})...`);

  while (
    buckets.approachable.length < TARGET_COUNTS.approachable ||
    buckets.medium.length < TARGET_COUNTS.medium ||
    buckets.devious.length < TARGET_COUNTS.devious
  ) {
    // Bias archetype lightly toward whichever archetypes are underrepresented + match remaining needed tiers
    const arch = ARCHETYPES[tested % ARCHETYPES.length];
    const seed = seedCursor;
    seedCursor += 1 + Math.floor(rng() * 17);
    tested++;

    const cand = evaluateCandidate(seed, arch);
    if (!cand) continue;

    const tier = classifyTier(cand, buckets);
    if (!tier) continue;

    buckets[tier].push(cand);
    archCounts[arch]++;

    const done = buckets.approachable.length + buckets.medium.length + buckets.devious.length;
    if (done % 50 === 0 || done === TOTAL_DAYS) {
      const sec = ((Date.now() - t0) / 1000).toFixed(1);
      console.log(`  [${sec}s] Curated ${done}/${TOTAL_DAYS} (tested ${tested}) -> A:${buckets.approachable.length}/${TARGET_COUNTS.approachable} M:${buckets.medium.length}/${TARGET_COUNTS.medium} D:${buckets.devious.length}/${TARGET_COUNTS.devious}`);
    }
  }

  // Shuffle within each tier bucket so archetypes mix organically across the year
  for (const tier of ['approachable', 'medium', 'devious']) {
    const arr = buckets[tier];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
  }

  const schedule = buildRandomPacedSchedule(rng);
  const names = buildUniqueNames(TOTAL_DAYS, rng);
  const ptr = { approachable: 0, medium: 0, devious: 0 };
  const planets = [];

  for (let d = 0; d < TOTAL_DAYS; d++) {
    const tier = schedule[d];
    const item = buckets[tier][ptr[tier]++];
    planets.push({
      day: d + 1,
      name: names[d],
      tier,
      arch: item.arch,
      seed: item.seed,
      optTile: item.optTile,
      optScore: item.optScore,
      stats: item.stats,
    });
  }

  // Write file://-safe daily_manifest.js
  const outPath = path.join(__dirname, 'daily_manifest.js');
  const payload = `/* Tectonic Impact — Pre-Baked 365-Day Curated Daily Planet Manifest
 * Auto-generated by curate_daily.js — DO NOT hand-edit.
 * Constant physics: 1 Meteor · Faultline Tectonic · Voronoi Plates · Elevation · Mountain Glaciers · Super-Calderas
 * Difficulty distribution: 20% Approachable (${TARGET_COUNTS.approachable}) · 40% Medium-High (${TARGET_COUNTS.medium}) · 40% Devious (${TARGET_COUNTS.devious})
 */
(function (root) {
  'use strict';

  const EPOCH_UTC = ${JSON.stringify(EPOCH_UTC)};
  const LOCKED_PHYSICS = ${JSON.stringify(LOCKED_PHYSICS, null, 2)};
  const PLANETS = ${JSON.stringify(planets)};

  function getUtcDayNumber(dateObj) {
    const d = dateObj || new Date();
    const utcNow = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    const parts = EPOCH_UTC.split('-').map(Number);
    const utcEpoch = Date.UTC(parts[0], parts[1] - 1, parts[2]);
    const diffDays = Math.floor((utcNow - utcEpoch) / 86400000);
    return diffDays + 1; // Day #1 on EPOCH_UTC
  }

  function getDailyPlanet(dayNum) {
    const num = Math.max(1, Math.floor(dayNum || getUtcDayNumber()));
    const idx = ((num - 1) % PLANETS.length + PLANETS.length) % PLANETS.length;
    return Object.assign({}, PLANETS[idx], { catalogNumber: num });
  }

  const api = {
    EPOCH_UTC,
    LOCKED_PHYSICS,
    TOTAL_DAYS: PLANETS.length,
    PLANETS,
    getUtcDayNumber,
    getDailyPlanet,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root && typeof window !== 'undefined') {
    root.TectonicDailyManifest = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
`;

  fs.writeFileSync(outPath, payload, 'utf8');
  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`\nWrote ${outPath} (${(Buffer.byteLength(payload) / 1024).toFixed(1)} KB) in ${elapsed}s.`);
  console.log('Archetype counts:', archCounts);
}

curate();
