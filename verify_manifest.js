#!/usr/bin/env node
/* Tectonic Impact — Automated Pre-Build Manifest Integrity Gate (Part 6)
 * Confirms all 365 curated daily_manifest.js planets match live sim.js physics & optima 100%,
 * preventing silent physics desyncs before any production bundle is emitted.
 *
 * Usage: node verify_manifest.js
 * Exit code: 0 on 100% pass, 1 on any mismatch or invariant violation.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const Sim = require('./sim.js');
const Manifest = require('./daily_manifest.js');

const EXPECTED_TOTAL = 365;
const EXPECTED_TIERS = { approachable: 73, medium: 146, devious: 146 };
const SCORE_EPS = 1e-3;
const STAT_EPS = 0.15;
const SMOOTH_EPS = 0.002;

function fail(errors) {
  console.error(`\n[MANIFEST INTEGRITY FAILED] ${errors.length} issue(s) found:`);
  for (const err of errors.slice(0, 25)) {
    console.error(`  - ${err}`);
  }
  if (errors.length > 25) {
    console.error(`  ... and ${errors.length - 25} more.`);
  }
  process.exit(1);
}

function main() {
  const t0 = Date.now();
  const errors = [];

  if (!Manifest || !Array.isArray(Manifest.PLANETS)) {
    fail(['daily_manifest.js did not export PLANETS array.']);
  }

  // 1. Manifest metadata & date helpers
  if (Manifest.TOTAL_DAYS !== EXPECTED_TOTAL || Manifest.PLANETS.length !== EXPECTED_TOTAL) {
    errors.push(`Expected ${EXPECTED_TOTAL} daily planets, got TOTAL_DAYS=${Manifest.TOTAL_DAYS}, PLANETS.length=${Manifest.PLANETS.length}.`);
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(Manifest.EPOCH_UTC || '')) {
    errors.push(`Invalid EPOCH_UTC format: ${JSON.stringify(Manifest.EPOCH_UTC)}`);
  } else {
    const [ey, em, ed] = Manifest.EPOCH_UTC.split('-').map(Number);
    const epochDate = new Date(Date.UTC(ey, em - 1, ed, 0, 0, 0));
    const nextDate = new Date(Date.UTC(ey, em - 1, ed + 1, 0, 0, 0));
    const yearLater = new Date(Date.UTC(ey, em - 1, ed + 365, 0, 0, 0));
    if (Manifest.getUtcDayNumber(epochDate) !== 1) {
      errors.push(`getUtcDayNumber(EPOCH_UTC) expected 1, got ${Manifest.getUtcDayNumber(epochDate)}`);
    }
    if (Manifest.getUtcDayNumber(nextDate) !== 2) {
      errors.push(`getUtcDayNumber(EPOCH_UTC + 1d) expected 2, got ${Manifest.getUtcDayNumber(nextDate)}`);
    }
    const day366 = Manifest.getDailyPlanet(366);
    if (!day366 || day366.day !== 1 || day366.catalogNumber !== 366) {
      errors.push(`getDailyPlanet(366) rollover wrap failed: ${JSON.stringify(day366 && { day: day366.day, catalogNumber: day366.catalogNumber })}`);
    }
    if (Manifest.getUtcDayNumber(yearLater) !== 366) {
      errors.push(`getUtcDayNumber(EPOCH_UTC + 365d) expected 366, got ${Manifest.getUtcDayNumber(yearLater)}`);
    }
  }

  // 2. Locked physics match live Sim.PRESETS.faultline & DEFAULT_PARAMS
  const lp = Manifest.LOCKED_PHYSICS || {};
  const fp = Sim.PRESETS.faultline;
  const expectedLocked = {
    preset: 'faultline',
    strikes: 1,
    blastRadius: fp.blastRadius,
    blastPower: fp.blastPower,
    strikeBoost: Sim.DEFAULT_PARAMS.strikeBoost,
    chainDecay: fp.chainDecay,
    relaxRate: fp.relaxRate,
    dampStrength: fp.dampStrength,
    oceanDamp: fp.oceanDamp,
    partialCredit: fp.partialCredit,
    directionalFaults: true,
    elevationPhysics: true,
    glacierQuench: true,
    superCalderas: true,
  };
  for (const key of Object.keys(expectedLocked)) {
    if (lp[key] !== expectedLocked[key]) {
      errors.push(`LOCKED_PHYSICS.${key} mismatch: manifest=${JSON.stringify(lp[key])} vs sim=${JSON.stringify(expectedLocked[key])}`);
    }
  }

  // 3. Per-planet full live simulation verification (all 365 entries)
  const tierCounts = { approachable: 0, medium: 0, devious: 0 };
  const seenNames = new Set();
  const seenSeeds = new Set();
  let maxScoreDelta = 0;

  for (let idx = 0; idx < Manifest.PLANETS.length; idx++) {
    const entry = Manifest.PLANETS[idx];
    const dayLabel = `Day #${String(idx + 1).padStart(3, '0')} (${entry && entry.name ? entry.name : 'unknown'})`;

    if (entry.day !== idx + 1) {
      errors.push(`${dayLabel}: expected day=${idx + 1}, got ${entry.day}`);
    }
    if (!entry.name || seenNames.has(entry.name)) {
      errors.push(`${dayLabel}: missing or duplicate planet name "${entry.name}"`);
    }
    seenNames.add(entry.name);

    if (typeof entry.seed !== 'number' || seenSeeds.has(entry.seed)) {
      errors.push(`${dayLabel}: missing or duplicate seed ${entry.seed}`);
    }
    seenSeeds.add(entry.seed);

    if (tierCounts[entry.tier] == null) {
      errors.push(`${dayLabel}: unknown tier "${entry.tier}"`);
    } else {
      tierCounts[entry.tier]++;
    }

    const params = Object.assign({}, lp, { archetype: entry.arch });
    const planet = Sim.generatePlanet(entry.seed, params);

    // Structural geography invariants
    if (planet.activeIndices.length < 130) {
      errors.push(`${dayLabel}: crustCount=${planet.activeIndices.length} < 130`);
    }
    if (planet.glacierTiles.length !== 3) {
      errors.push(`${dayLabel}: expected 3 glaciers, got ${planet.glacierTiles.length}`);
    } else {
      for (const g of planet.glacierTiles) {
        if (planet.elev[g] !== 3) {
          errors.push(`${dayLabel}: glacier tile ${g} is not on a Mountain (elev=${planet.elev[g]})`);
        }
      }
    }
    if (planet.calderaTiles.length !== 4) {
      errors.push(`${dayLabel}: expected 4 super-calderas, got ${planet.calderaTiles.length}`);
    }

    // Live exact optimum computation
    const sol = Sim.computeHeatmapAndOptimum(planet, params);
    const liveOptTile = sol.optimalStrikes[0];
    const liveOptScore = sol.optimalScore;

    if (planet.isCaldera[liveOptTile]) {
      errors.push(`${dayLabel}: optimal tile ${liveOptTile} is a Super-Caldera (forbidden)`);
    }

    const scoreDelta = Math.abs(liveOptScore - entry.optScore);
    if (scoreDelta > maxScoreDelta) maxScoreDelta = scoreDelta;

    if (liveOptTile !== entry.optTile) {
      errors.push(`${dayLabel}: optTile mismatch (manifest=${entry.optTile}, live=${liveOptTile}; manifestScore=${entry.optScore}, liveScore=${liveOptScore.toFixed(4)})`);
    }
    if (scoreDelta > SCORE_EPS) {
      errors.push(`${dayLabel}: optScore mismatch (manifest=${entry.optScore}, live=${liveOptScore.toFixed(4)}, delta=${scoreDelta.toFixed(5)})`);
    }

    // Verify single-run replay matches cached optimum
    const replay = Sim.runFullSim(planet, [entry.optTile], params);
    if (Math.abs(replay.score - liveOptScore) > 1e-5) {
      errors.push(`${dayLabel}: runFullSim(${entry.optTile})=${replay.score.toFixed(4)} != liveOptScore=${liveOptScore.toFixed(4)}`);
    }

    // Verify cached summary analytics match live calculation
    if (entry.stats) {
      const a = sol.analytics;
      if (Math.abs(a.medianPct - entry.stats.med) > STAT_EPS) {
        errors.push(`${dayLabel}: medianPct drift (manifest=${entry.stats.med}, live=${a.medianPct.toFixed(1)})`);
      }
      if (Math.abs(a.top10AreaPct - entry.stats.top10) > STAT_EPS) {
        errors.push(`${dayLabel}: top10AreaPct drift (manifest=${entry.stats.top10}, live=${a.top10AreaPct.toFixed(1)})`);
      }
      if (Math.abs(a.neighborSmoothness - entry.stats.sm) > SMOOTH_EPS) {
        errors.push(`${dayLabel}: neighborSmoothness drift (manifest=${entry.stats.sm}, live=${a.neighborSmoothness.toFixed(3)})`);
      }
      if (Math.abs(a.optOfCrustPct - entry.stats.optCr) > STAT_EPS) {
        errors.push(`${dayLabel}: optOfCrustPct drift (manifest=${entry.stats.optCr}, live=${a.optOfCrustPct.toFixed(1)})`);
      }
    }
  }

  for (const tier of Object.keys(EXPECTED_TIERS)) {
    if (tierCounts[tier] !== EXPECTED_TIERS[tier]) {
      errors.push(`Tier "${tier}" count mismatch: expected ${EXPECTED_TIERS[tier]}, got ${tierCounts[tier]}`);
    }
  }

  if (errors.length > 0) fail(errors);

  // Measure manifest gzipped size
  const manifestPath = path.join(__dirname, 'daily_manifest.js');
  const rawBytes = fs.readFileSync(manifestPath);
  const gzBytes = zlib.gzipSync(rawBytes, { level: 9 }).length;
  const elapsedSec = ((Date.now() - t0) / 1000).toFixed(2);

  console.log(
    `[MANIFEST OK] Verified ${Manifest.PLANETS.length}/${EXPECTED_TOTAL} daily planets against live sim.js in ${elapsedSec}s`
  );
  console.log(
    `  Tiers: Approachable=${tierCounts.approachable} (20%) · Medium-High=${tierCounts.medium} (40%) · Devious=${tierCounts.devious} (40%)`
  );
  console.log(
    `  Max score delta: ${maxScoreDelta.toFixed(6)} · daily_manifest.js: ${(rawBytes.length / 1024).toFixed(1)} KB raw / ${(gzBytes / 1024).toFixed(1)} KB gzip`
  );
}

main();
