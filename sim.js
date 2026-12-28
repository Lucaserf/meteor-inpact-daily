/* Tectonic Impact — 3D Geodesic GP(5,0) Voronoi Tectonic Planet Engine
 * Features:
 *   - Real Spherical Voronoi Tectonic Plates (subduction mountain chains, divergent magma rifts, transform faults)
 *   - 3-Way Elevation Physics (Plains = fast waveguides, Hills = ramps, Mountains = downhill surge)
 *   - Directional Tectonic Faults aligned naturally with plate rift/transform seams
 *   - Perched Glacier Lakes (cracking them unleashes downhill meltwater floods that quench magma!)
 *   - Deep Super-Calderas (toggleable 4x high-value visual landmarks)
 *   - Full parent-tile fracture tracking for diagnostic post-run storytelling
 * Plain script (no ES modules) for file:// compatibility and Node.js testing.
 */
(function (root) {
  'use strict';

  const GOLD_FREQ = 5; // GP(5,0): 252 tiles (12 pentagons + 240 hexagons)
  const MAX_PRECOMP_UNITS = 4.2;

  const PRESETS = {
    faultline: {
      label: 'Faultline Tectonic',
      strikes: 1,
      blastRadius: 1.78,
      blastPower: 0.505,
      chainDecay: 0.92,
      relaxRate: 0.100,
      dampStrength: 0.76,
      oceanDamp: 0.86,
      partialCredit: 0.04,
    },
    steep: {
      label: 'Steep Avalanches',
      strikes: 1,
      blastRadius: 1.82,
      blastPower: 0.475,
      chainDecay: 0.91,
      relaxRate: 0.105,
      dampStrength: 0.74,
      oceanDamp: 0.84,
      partialCredit: 0.04,
    },
    basin: {
      label: 'Basin Resonance',
      strikes: 1,
      blastRadius: 2.05,
      blastPower: 0.445,
      chainDecay: 0.89,
      relaxRate: 0.088,
      dampStrength: 0.70,
      oceanDamp: 0.78,
      partialCredit: 0.06,
    },
    binary: {
      label: 'Pure Binary',
      strikes: 1,
      blastRadius: 1.80,
      blastPower: 0.500,
      chainDecay: 0.91,
      relaxRate: 0.100,
      dampStrength: 0.76,
      oceanDamp: 0.85,
      partialCredit: 0.00,
    },
    twin: {
      label: 'Twin Strike (2)',
      strikes: 2,
      blastRadius: 1.72,
      blastPower: 0.435,
      chainDecay: 0.90,
      relaxRate: 0.108,
      dampStrength: 0.76,
      oceanDamp: 0.86,
      partialCredit: 0.04,
    },
  };

  const DEFAULT_PARAMS = {
    strikes: 1,
    blastRadius: 1.78,
    blastPower: 0.505,
    strikeBoost: 1.88,
    chainDecay: 0.92,
    relaxRate: 0.100,
    dampStrength: 0.76,
    oceanDamp: 0.86,
    partialCredit: 0.04,
    archetype: 'supercontinent',
    directionalFaults: true,
    elevationPhysics: true,
    glacierQuench: true,
    superCalderas: true,
  };

  // Calibrated 3-Way Elevation Physics (balanced across Voronoi Plains / Hills / Mountains)
  const ELEV_CFG = {
    plainReach: 1.36,     // Flat sedimentary plains carry seismic waves 36% farther
    plainPower: 1.24,
    hillReach: 1.18,      // Hills act as balanced stepping-stone ramps
    hillPower: 1.16,
    mtnReach: 1.00,       // Mountains deliver punchy downhill avalanches
    mtnPower: 1.16,
    slopeDown: 0.44,      // +44% per elevation step downhill
    slopeUp: 0.82,        // Quadratic uphill cliff resistance
    plainFlatBoost: 1.32, // +32% basin resonance Plain -> Plain
  };

  function mulberry32(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function normalize3(x, y, z) {
    const l = Math.hypot(x, y, z) || 1;
    return [x / l, y / l, z / l];
  }

  function randomUnitVec(rng) {
    const z = rng() * 2 - 1;
    const phi = rng() * Math.PI * 2;
    const r = Math.sqrt(Math.max(0, 1 - z * z));
    return [r * Math.cos(phi), z, r * Math.sin(phi)];
  }

  function dot3(ax, ay, az, bx, by, bz) {
    return ax * bx + ay * by + az * bz;
  }

  function buildGoldberg(freq) {
    const phi = (1 + Math.sqrt(5)) / 2;
    const rawV = [
      [-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0],
      [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi],
      [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1],
    ].map(([x, y, z]) => normalize3(x, y, z));

    const rawF = [
      [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
      [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
      [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
      [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
    ];

    const vMap = new Map();
    const verts = [];
    function addV(x, y, z) {
      const n = normalize3(x, y, z);
      const k = `${Math.round(n[0] * 1e5)},${Math.round(n[1] * 1e5)},${Math.round(n[2] * 1e5)}`;
      if (vMap.has(k)) return vMap.get(k);
      const id = verts.length;
      verts.push(n);
      vMap.set(k, id);
      return id;
    }

    const tris = [];
    for (let f = 0; f < rawF.length; f++) {
      const [ia, ib, ic] = rawF[f];
      const A = rawV[ia], B = rawV[ib], C = rawV[ic];
      const grid = [];
      for (let i = 0; i <= freq; i++) {
        const row = [];
        for (let j = 0; j <= freq - i; j++) {
          const k = freq - i - j;
          const x = (A[0] * i + B[0] * j + C[0] * k) / freq;
          const y = (A[1] * i + B[1] * j + C[1] * k) / freq;
          const z = (A[2] * i + B[2] * j + C[2] * k) / freq;
          row.push(addV(x, y, z));
        }
        grid.push(row);
      }
      for (let i = 0; i < freq; i++) {
        for (let j = 0; j < freq - i; j++) {
          const v0 = grid[i][j], v1 = grid[i + 1][j], v2 = grid[i][j + 1];
          tris.push([v0, v1, v2]);
          if (j < freq - i - 1) {
            tris.push([v1, grid[i + 1][j + 1], v2]);
          }
        }
      }
    }

    const count = verts.length;
    const incTris = Array.from({ length: count }, () => []);
    const adjSet = Array.from({ length: count }, () => new Set());
    const triCenters = new Array(tris.length);

    for (let ti = 0; ti < tris.length; ti++) {
      const [a, b, c] = tris[ti];
      triCenters[ti] = normalize3(
        verts[a][0] + verts[b][0] + verts[c][0],
        verts[a][1] + verts[b][1] + verts[c][1],
        verts[a][2] + verts[b][2] + verts[c][2]
      );
      incTris[a].push(ti); incTris[b].push(ti); incTris[c].push(ti);
      adjSet[a].add(b); adjSet[a].add(c);
      adjSet[b].add(a); adjSet[b].add(c);
      adjSet[c].add(a); adjSet[c].add(b);
    }

    const nx = new Float32Array(count);
    const ny = new Float32Array(count);
    const nz = new Float32Array(count);
    const corners = new Array(count);
    const adj = new Array(count);
    const isPentagon = new Uint8Array(count);

    let sumAng = 0;
    let angCnt = 0;
    let pentCount = 0;
    let hexCount = 0;

    for (let vi = 0; vi < count; vi++) {
      const n = verts[vi];
      nx[vi] = n[0];
      ny[vi] = n[1];
      nz[vi] = n[2];

      const ref = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      let ux = ref[1] * n[2] - ref[2] * n[1];
      let uy = ref[2] * n[0] - ref[0] * n[2];
      let uz = ref[0] * n[1] - ref[1] * n[0];
      const ul = Math.hypot(ux, uy, uz) || 1;
      ux /= ul; uy /= ul; uz /= ul;
      const vx = n[1] * uz - n[2] * uy;
      const vy = n[2] * ux - n[0] * uz;
      const vz = n[0] * uy - n[1] * ux;

      const sorted = incTris[vi].map((ti) => {
        const c = triCenters[ti];
        const dx = c[0] - n[0], dy = c[1] - n[1], dz = c[2] - n[2];
        return { c, ang: Math.atan2(dx * vx + dy * vy + dz * vz, dx * ux + dy * uy + dz * uz) };
      }).sort((a, b) => a.ang - b.ang).map((o) => o.c);

      corners[vi] = sorted;
      if (sorted.length === 5) { isPentagon[vi] = 1; pentCount++; }
      else if (sorted.length === 6) hexCount++;

      const nbrs = Array.from(adjSet[vi]);
      adj[vi] = nbrs;
      for (let k = 0; k < nbrs.length; k++) {
        const j = nbrs[k];
        const d = clamp(dot3(n[0], n[1], n[2], verts[j][0], verts[j][1], verts[j][2]), -1, 1);
        sumAng += Math.acos(d);
        angCnt++;
      }
    }

    const avgAngleRad = sumAng / Math.max(1, angCnt);

    const pairDistUnits = new Array(count);
    for (let i = 0; i < count; i++) {
      const list = [];
      for (let j = 0; j < count; j++) {
        if (i === j) continue;
        const d = clamp(dot3(nx[i], ny[i], nz[i], nx[j], ny[j], nz[j]), -1, 1);
        const units = Math.acos(d) / avgAngleRad;
        if (units <= MAX_PRECOMP_UNITS) {
          const dirIJ = normalize3(
            nx[j] - d * nx[i],
            ny[j] - d * ny[i],
            nz[j] - d * nz[i]
          );
          const samples = [];
          for (let s = 1; s <= 3; s++) {
            const t = s / 4;
            const sv = normalize3(
              nx[i] + (nx[j] - nx[i]) * t,
              ny[i] + (ny[j] - ny[i]) * t,
              nz[i] + (nz[j] - nz[i]) * t
            );
            let best = i;
            let bestDot = -2;
            for (let m = 0; m < count; m++) {
              const md = sv[0] * nx[m] + sv[1] * ny[m] + sv[2] * nz[m];
              if (md > bestDot) {
                bestDot = md;
                best = m;
              }
            }
            samples.push(best);
          }
          list.push({
            j,
            units,
            s0: samples[0],
            s1: samples[1],
            s2: samples[2],
            dirX: dirIJ[0], dirY: dirIJ[1], dirZ: dirIJ[2],
          });
        }
      }
      pairDistUnits[i] = list;
    }

    return {
      freq,
      count,
      pentCount,
      hexCount,
      avgAngleRad,
      nx,
      ny,
      nz,
      corners,
      adj,
      isPentagon,
      pairDistUnits,
    };
  }

  const MESH = buildGoldberg(GOLD_FREQ);

  function makeSphereNoise(rng, octaves) {
    const terms = [];
    for (let o = 0; o < octaves; o++) {
      const freq = 1.65 * Math.pow(1.78, o);
      const amp = Math.pow(0.55, o);
      terms.push({
        ax: randomUnitVec(rng),
        ay: randomUnitVec(rng),
        freq,
        amp,
        ph1: rng() * Math.PI * 2,
        ph2: rng() * Math.PI * 2,
      });
    }
    return function sample(x, y, z) {
      let sum = 0;
      let norm = 0;
      for (let t = 0; t < terms.length; t++) {
        const tm = terms[t];
        const u = dot3(x, y, z, tm.ax[0], tm.ax[1], tm.ax[2]) * tm.freq + tm.ph1;
        const v = dot3(x, y, z, tm.ay[0], tm.ay[1], tm.ay[2]) * tm.freq + tm.ph2;
        sum += tm.amp * (0.5 + 0.5 * Math.sin(u) * Math.cos(v));
        norm += tm.amp;
      }
      return sum / (norm || 1);
    };
  }

  function tileScoreWeight(planet, i, useCalderas) {
    const e = planet.elev[i];
    const base = e === 1 ? 1.0 : e === 2 ? 1.35 : 1.75;
    if (useCalderas && planet.isCaldera[i]) return base * 4.0;
    return base;
  }

  // Generate authentic Voronoi Tectonic Plates on the 3D Sphere!
  function generatePlanet(seed, userParams) {
    const params = Object.assign({}, DEFAULT_PARAMS, userParams || {});
    const rng = mulberry32((seed * 2246822519) >>> 0);
    const archetype = params.archetype || 'supercontinent';

    const nDetail = makeSphereNoise(rng, 3);
    const nWarpX = makeSphereNoise(rng, 2);
    const nWarpY = makeSphereNoise(rng, 2);
    const nWarpZ = makeSphereNoise(rng, 2);
    const nAsh = makeSphereNoise(rng, 3);

    // 1. Place well-spaced Voronoi Plate Centers on S^2
    const plateCount = archetype === 'archipelago' ? 9 : archetype === 'ring_of_fire' ? 7 : 7;
    const plates = [];
    for (let p = 0; p < plateCount; p++) {
      let bestV = randomUnitVec(rng);
      if (plates.length > 0) {
        let bestMinAng = -1;
        for (let tries = 0; tries < 28; tries++) {
          const cand = randomUnitVec(rng);
          let minAng = 10;
          for (let q = 0; q < plates.length; q++) {
            const ang = Math.acos(clamp(dot3(cand[0], cand[1], cand[2], plates[q].v[0], plates[q].v[1], plates[q].v[2]), -1, 1));
            if (ang < minAng) minAng = ang;
          }
          if (minAng > bestMinAng) {
            bestMinAng = minAng;
            bestV = cand;
          }
        }
      }
      // Random plate drift spin vector (Euler pole omega) -> tangent velocity at x is omega x x!
      const omega = randomUnitVec(rng);
      const speed = 0.65 + rng() * 0.7;
      plates.push({
        id: p,
        v: bestV,
        ox: omega[0] * speed,
        oy: omega[1] * speed,
        oz: omega[2] * speed,
        isOcean: false,
      });
    }

    // Assign oceanic vs continental plates according to archetype
    const axis1 = randomUnitVec(rng);
    if (archetype === 'supercontinent') {
      // 2 oceanic plates on one hemisphere, 5 continental plates clustered together
      plates.sort((a, b) => dot3(a.v[0], a.v[1], a.v[2], axis1[0], axis1[1], axis1[2]) - dot3(b.v[0], b.v[1], b.v[2], axis1[0], axis1[1], axis1[2]));
      plates[0].isOcean = true;
      plates[1].isOcean = true;
    } else if (archetype === 'continents') {
      // Oceanic belt splitting continental hemispheres
      plates.sort((a, b) => Math.abs(dot3(a.v[0], a.v[1], a.v[2], axis1[0], axis1[1], axis1[2])) - Math.abs(dot3(b.v[0], b.v[1], b.v[2], axis1[0], axis1[1], axis1[2])));
      plates[0].isOcean = true;
      plates[1].isOcean = true;
    } else if (archetype === 'ring_of_fire') {
      // Polar oceans surrounded by an equatorial ring of colliding/rifting plates
      plates.sort((a, b) => Math.abs(dot3(b.v[0], b.v[1], b.v[2], axis1[0], axis1[1], axis1[2])) - Math.abs(dot3(a.v[0], a.v[1], a.v[2], axis1[0], axis1[1], axis1[2])));
      plates[0].isOcean = true;
      plates[1].isOcean = true;
    } else if (archetype === 'archipelago') {
      // 3 oceanic plates + jagged islands along boundaries
      plates[0].isOcean = true;
      plates[1].isOcean = true;
      plates[2].isOcean = true;
    } else {
      // ash_basins: 2 small oceanic plates, broad interior basins
      plates[0].isOcean = true;
      plates[1].isOcean = true;
    }

    // 2. Assign every tile to its Voronoi plate (with subtle organic noise warping so borders look real, not rigid!)
    const plateId = new Uint8Array(MESH.count);
    const secondPlateId = new Uint8Array(MESH.count);
    const borderMargin = new Float32Array(MESH.count); // small = right on a tectonic seam!

    for (let i = 0; i < MESH.count; i++) {
      const x = MESH.nx[i], y = MESH.ny[i], z = MESH.nz[i];
      // Subtle domain warp on S^2 for jagged realistic plate boundaries
      const wx = x + (nWarpX(x, y, z) - 0.5) * 0.28;
      const wy = y + (nWarpY(x, y, z) - 0.5) * 0.28;
      const wz = z + (nWarpZ(x, y, z) - 0.5) * 0.28;
      const wn = normalize3(wx, wy, wz);

      let b1 = 0, b2 = 1;
      let d1 = 10, d2 = 10;
      for (let p = 0; p < plates.length; p++) {
        const pv = plates[p].v;
        const ang = Math.acos(clamp(dot3(wn[0], wn[1], wn[2], pv[0], pv[1], pv[2]), -1, 1));
        if (ang < d1) {
          d2 = d1; b2 = b1;
          d1 = ang; b1 = p;
        } else if (ang < d2) {
          d2 = ang; b2 = p;
        }
      }
      plateId[i] = b1;
      secondPlateId[i] = b2;
      borderMargin[i] = d2 - d1;
    }

    // Helper: tangent drift velocity of plate p at point (x,y,z) = omega x pos
    function plateVel(p, x, y, z) {
      return [
        p.oy * z - p.oz * y,
        p.oz * x - p.ox * z,
        p.ox * y - p.oy * x,
      ];
    }

    // 3. Classify plate boundaries into Convergent (Mountain Ranges), Divergent (Magma Rifts), Transform (Shear Faults)
    const active = new Uint8Array(MESH.count);
    const elev = new Uint8Array(MESH.count);       // 1=Plain, 2=Hill, 3=Mountain
    const mass = new Uint8Array(MESH.count);
    const stress0 = new Float32Array(MESH.count);
    const damp = new Float32Array(MESH.count);
    const faultX = new Float32Array(MESH.count);
    const faultY = new Float32Array(MESH.count);
    const faultZ = new Float32Array(MESH.count);
    const boundaryType = new Uint8Array(MESH.count); // 0=interior, 1=convergent(mtn), 2=divergent(rift), 3=transform(shear)
    const isGlacier = new Uint8Array(MESH.count);
    const isCaldera = new Uint8Array(MESH.count);

    // Ash basin centers in sheltered plate interiors
    const ashCraters = [];
    const ashCount = archetype === 'ash_basins' ? 4 : 2 + Math.floor(rng() * 2);
    for (let a = 0; a < ashCount; a++) {
      ashCraters.push({
        v: randomUnitVec(rng),
        radius: (archetype === 'ash_basins' ? 0.50 : 0.34) + rng() * 0.18,
      });
    }

    const activeIndices = [];

    for (let i = 0; i < MESH.count; i++) {
      const x = MESH.nx[i], y = MESH.ny[i], z = MESH.nz[i];
      const p1 = plates[plateId[i]];
      const p2 = plates[secondPlateId[i]];
      const margin = borderMargin[i];
      const nd = nDetail(x, y, z);

      // Compute relative convergence along boundary normal (p1 -> p2)
      const v1 = plateVel(p1, x, y, z);
      const v2 = plateVel(p2, x, y, z);
      const rvX = v1[0] - v2[0], rvY = v1[1] - v2[1], rvZ = v1[2] - v2[2];
      // Vector from plate 1 center toward plate 2 center projected into tangent plane at i
      const bdx = p2.v[0] - p1.v[0], bdy = p2.v[1] - p1.v[1], bdz = p2.v[2] - p1.v[2];
      const bDotN = dot3(bdx, bdy, bdz, x, y, z);
      const bn = normalize3(bdx - bDotN * x, bdy - bDotN * y, bdz - bDotN * z);
      // Seam tangent vector running PARALLEL to the plate boundary: n x bn
      const seamT = normalize3(
        y * bn[2] - z * bn[1],
        z * bn[0] - x * bn[2],
        x * bn[1] - y * bn[0]
      );

      // Positive conv = plates colliding head-on; negative = plates pulling apart (rift!)
      const conv = dot3(rvX, rvY, rvZ, bn[0], bn[1], bn[2]);
      const nearBoundary = margin < 0.25;
      const veryNearBoundary = margin < 0.155;

      // Fault grain aligns NATURALLY with plate boundary seams near borders, and gently along drift inside plates!
      if (margin < 0.32) {
        faultX[i] = seamT[0];
        faultY[i] = seamT[1];
        faultZ[i] = seamT[2];
      } else {
        const vn = normalize3(v1[0] + seamT[0] * 0.25, v1[1] + seamT[1] * 0.25, v1[2] + seamT[2] * 0.25);
        faultX[i] = vn[0];
        faultY[i] = vn[1];
        faultZ[i] = vn[2];
      }

      // Ocean vs Land crust decision (with volcanic island arcs emerging on convergent ocean-ocean edges!)
      let isLand = !p1.isOcean;
      if (p1.isOcean) {
        // Volcanic island arcs emerge along colliding or rifting ocean plate seams
        if (archetype === 'archipelago' && veryNearBoundary && nd > 0.36) isLand = true;
        else if (veryNearBoundary && conv > 0.30 && nd > 0.45) isLand = true;
        else if (margin < 0.10 && !p2.isOcean && nd > 0.42) isLand = true;
      } else {
        // Inland rift seas in archipelago or very low spots
        if (archetype === 'archipelago' && margin > 0.36 && nd < 0.42) isLand = false;
        else if (nd < 0.18 && !nearBoundary) isLand = false;
      }

      if (!isLand) continue;

      active[i] = 1;
      activeIndices.push(i);

      // Classify tectonic boundary & derive real Elevation (Mountain / Hill / Plain) + Stress!
      let bType = 0;
      let eTier = 1;
      let sVal = 0.34 + 0.32 * nd + (rng() - 0.5) * 0.12;

      if (nearBoundary) {
        if (conv > 0.16) {
          // CONVERGENT SUBDUCTION: Towering Mountain Spine on seam, Hills flanking it!
          bType = 1;
          eTier = veryNearBoundary ? 3 : 2;
          sVal = veryNearBoundary
            ? 0.28 + 0.28 * nd + (rng() - 0.5) * 0.10
            : 0.42 + 0.28 * nd + (rng() - 0.5) * 0.10;
        } else if (conv < -0.18) {
          // DIVERGENT RIFT: Glowing fragile Magma Rift Valley!
          bType = 2;
          eTier = veryNearBoundary ? 1 : (nd > 0.58 ? 2 : 1);
          sVal = veryNearBoundary
            ? 0.70 + 0.20 * nd + (rng() - 0.5) * 0.08
            : 0.56 + 0.22 * nd + (rng() - 0.5) * 0.10;
        } else {
          // TRANSFORM SHEAR: Active strike-slip Hills & Plains fault corridor
          bType = 3;
          eTier = nd > 0.62 ? 2 : 1;
          sVal = 0.54 + 0.26 * nd + (rng() - 0.5) * 0.10;
        }
      } else {
        // Plate interior: mostly Flat Sedimentary Plains + gentle rolling Hills + occasional volcanic mountain
        if (nd > 0.74) {
          eTier = 3;
          sVal = 0.34 + 0.26 * nd;
        } else if (nd > 0.50) {
          eTier = 2;
          sVal = 0.38 + 0.28 * nd;
        } else {
          eTier = 1;
          sVal = 0.42 + 0.32 * nd;
        }
      }

      if (archetype === 'ring_of_fire' && nearBoundary) {
        sVal += 0.10;
      }

      // Ash Basins in lowlands & sheltered craters
      let ash = 0;
      const na = nAsh(x, y, z);
      for (let a = 0; a < ashCraters.length; a++) {
        const ac = ashCraters[a];
        const ang = Math.acos(clamp(dot3(x, y, z, ac.v[0], ac.v[1], ac.v[2]), -1, 1));
        if (ang < ac.radius) {
          ash = Math.max(ash, clamp(1.0 - (ang / ac.radius) * 0.72, 0, 0.92));
        }
      }
      if (archetype === 'ash_basins' && na > 0.60) {
        ash = Math.max(ash, clamp((na - 0.56) * 2.3, 0, 0.92));
      }
      if (eTier === 3) ash *= 0.2; // ash settles in valleys, not high mountain summits
      if (ash > 0.45) sVal -= 0.08;

      boundaryType[i] = bType;
      elev[i] = eTier;
      mass[i] = eTier;
      stress0[i] = clamp(sVal, 0.18, 0.90);
      damp[i] = ash;
    }

    // Build crust-only adjacency first (needed for glacier & caldera placement)
    const adjCrust = new Array(MESH.count);
    for (let i = 0; i < MESH.count; i++) {
      adjCrust[i] = active[i] ? MESH.adj[i].filter((j) => active[j]) : [];
    }

    // 4. Place 3 Perched Glacier Lakes strictly on Mountain ridges (elev === 3) overlooking lower valleys!
    // (Falls back to elev === 2 only if a planet has fewer than 3 eligible mountain ridge sites.)
    const glacierTiles = [];
    const mountainGlacierCandidates = activeIndices.filter((i) => {
      if (elev[i] !== 3) return false;
      let lowerCount = 0;
      for (const j of adjCrust[i]) {
        if (elev[j] < elev[i]) lowerCount++;
      }
      return lowerCount >= 2;
    });
    const hillFallbackCandidates = activeIndices.filter((i) => {
      if (elev[i] !== 2) return false;
      let lowerCount = 0;
      for (const j of adjCrust[i]) {
        if (elev[j] < elev[i]) lowerCount++;
      }
      return lowerCount >= 2;
    });
    const scoreGlacierSite = (a) => {
      let sc = nDetail(MESH.nx[a], MESH.ny[a], MESH.nz[a]) * 0.35;
      for (const j of adjCrust[a]) if (elev[j] < elev[a]) sc += stress0[j] * 0.75;
      return sc;
    };
    mountainGlacierCandidates.sort((a, b) => scoreGlacierSite(b) - scoreGlacierSite(a));
    hillFallbackCandidates.sort((a, b) => scoreGlacierSite(b) - scoreGlacierSite(a));
    const glacierCandidates = mountainGlacierCandidates.concat(hillFallbackCandidates);
    const targetGlaciers = 3;
    for (let k = 0; k < glacierCandidates.length && glacierTiles.length < targetGlaciers; k++) {
      const cand = glacierCandidates[k];
      let spaced = true;
      for (const g of glacierTiles) {
        const ang = Math.acos(clamp(dot3(MESH.nx[cand], MESH.ny[cand], MESH.nz[cand], MESH.nx[g], MESH.ny[g], MESH.nz[g]), -1, 1));
        if (ang < MESH.avgAngleRad * 4.5) { spaced = false; break; }
      }
      if (spaced) {
        isGlacier[cand] = 1;
        glacierTiles.push(cand);
        // Glaciers sit moderately crackable so reckless nearby hits break them and trigger the quench flood!
        stress0[cand] = clamp(0.56 + (rng() - 0.5) * 0.14, 0.48, 0.66);
        damp[cand] = 0;
      }
    }

    // 5. Place 4 Deep Super-Calderas across distinct plates/regions with thicker volcanic caps
    // (must route real seismic momentum into them; grazing tremors will not pop all 4 automatically!)
    const calderaTiles = [];
    const calderaCandidates = activeIndices.filter((i) => !isGlacier[i] && damp[i] < 0.35 && adjCrust[i].length >= 4);
    calderaCandidates.sort((a, b) => {
      // Spread across varied continental positions (slightly favoring flanking plate interiors & seams)
      const sa = (nAsh(MESH.nx[a], MESH.ny[a], MESH.nz[a]) * 0.65)
        + (boundaryType[a] === 2 ? 0.18 : boundaryType[a] === 3 ? 0.15 : 0.10)
        + (elev[a] === 2 ? 0.12 : 0.05)
        + adjCrust[a].length * 0.04;
      const sb = (nAsh(MESH.nx[b], MESH.ny[b], MESH.nz[b]) * 0.65)
        + (boundaryType[b] === 2 ? 0.18 : boundaryType[b] === 3 ? 0.15 : 0.10)
        + (elev[b] === 2 ? 0.12 : 0.05)
        + adjCrust[b].length * 0.04;
      return sb - sa;
    });
    const targetCalderas = 4;
    const usedCalderaPlates = new Set();
    for (let pass = 0; pass < 2 && calderaTiles.length < targetCalderas; pass++) {
      for (let k = 0; k < calderaCandidates.length && calderaTiles.length < targetCalderas; k++) {
        const cand = calderaCandidates[k];
        if (isCaldera[cand]) continue;
        if (pass === 0 && usedCalderaPlates.has(plateId[cand])) continue;
        let spaced = true;
        for (const c of calderaTiles) {
          const ang = Math.acos(clamp(dot3(MESH.nx[cand], MESH.ny[cand], MESH.nz[cand], MESH.nx[c], MESH.ny[c], MESH.nz[c]), -1, 1));
          if (ang < MESH.avgAngleRad * 4.8) { spaced = false; break; }
        }
        if (spaced) {
          isCaldera[cand] = 1;
          usedCalderaPlates.add(plateId[cand]);
          calderaTiles.push(cand);
          // Thicker volcanic plug so weak stray ripples cannot pop a Super-Caldera cheaply
          stress0[cand] = clamp(stress0[cand] * 0.78, 0.34, 0.60);
        }
      }
    }

    // 6. Build wave target lookup with directional fault alignment, ash damping & ocean crossings
    const waveTargets = new Array(MESH.count);
    for (let i = 0; i < MESH.count; i++) {
      if (!active[i]) {
        waveTargets[i] = null;
        continue;
      }
      const rawList = MESH.pairDistUnits[i];
      const list = [];
      const fxi = faultX[i], fyi = faultY[i], fzi = faultZ[i];
      for (let k = 0; k < rawList.length; k++) {
        const pd = rawList[k];
        if (!active[pd.j]) continue;
        let oceanHits = 0;
        let ashDamp = Math.max(damp[i], damp[pd.j]) * 0.65;
        if (!active[pd.s0]) oceanHits++;
        else if (damp[pd.s0] > ashDamp) ashDamp = damp[pd.s0];
        if (!active[pd.s1]) oceanHits++;
        else if (damp[pd.s1] > ashDamp) ashDamp = damp[pd.s1];
        if (!active[pd.s2]) oceanHits++;
        else if (damp[pd.s2] > ashDamp) ashDamp = damp[pd.s2];

        const faultAlign = Math.abs(dot3(pd.dirX, pd.dirY, pd.dirZ, fxi, fyi, fzi));
        list.push({
          j: pd.j,
          units: pd.units,
          ashDamp,
          oceanCross: oceanHits / 3,
          faultAlign,
        });
      }
      waveTargets[i] = list;
    }

    return {
      seed,
      archetype,
      mesh: MESH,
      count: MESH.count,
      plates,
      plateId,
      boundaryType,
      active,
      activeIndices,
      elev,
      mass,
      stress0,
      damp,
      faultX,
      faultY,
      faultZ,
      isGlacier,
      glacierTiles,
      isCaldera,
      calderaTiles,
      adjCrust,
      waveTargets,
    };
  }

  function createSimState(planet, strikeIndices, userParams) {
    const params = Object.assign({}, DEFAULT_PARAMS, userParams || {});
    const stress = new Float32Array(planet.stress0);
    const stressPeak = new Float32Array(planet.stress0);
    const toppled = new Uint8Array(planet.count);
    const toppleTick = new Int16Array(planet.count);
    toppleTick.fill(-1);
    const parentTile = new Int16Array(planet.count); // diagnostic fracture tree!
    parentTile.fill(-1);
    const lastHitBy = new Int16Array(planet.count);
    lastHitBy.fill(-1);
    const hitFlash = new Float32Array(planet.count);

    // Glacier meltwater quench state
    const glacierRuptured = new Uint8Array(planet.count);
    const quenched = new Uint8Array(planet.count);
    const quenchFlash = new Float32Array(planet.count);
    const floodParent = new Int16Array(planet.count);
    floodParent.fill(-1);
    const floodQueue = []; // [{ tile, depth, delay }]

    const waves = [];
    const useElev = !!params.elevationPhysics;
    const useGlaciers = !!params.glacierQuench;

    let glaciersTriggered = 0;

    for (const s of (strikeIndices || [])) {
      if (s == null || !planet.active[s] || toppled[s]) continue;

      if (useGlaciers && planet.isGlacier[s]) {
        // Directly striking a Glacier Lake ruptures it into a massive downhill meltwater flood!
        glacierRuptured[s] = 1;
        quenched[s] = 1;
        quenchFlash[s] = 1.0;
        glaciersTriggered++;
        floodQueue.push({ tile: s, depth: 0, delay: 0 });
        // Still sends a muted soggy impact wave outward
        waves.push({
          src: s,
          radius: 0,
          prevRadius: -0.01,
          maxR: params.blastRadius * 0.85,
          power: params.blastPower * params.strikeBoost * 0.55,
        });
        continue;
      }

      stress[s] = 1.05;
      stressPeak[s] = 1.05;
      toppled[s] = 1;
      toppleTick[s] = 0;
      hitFlash[s] = 1.0;

      const e = planet.elev[s];
      const reachMult = useElev
        ? (e === 1 ? ELEV_CFG.plainReach : e === 2 ? ELEV_CFG.hillReach : ELEV_CFG.mtnReach)
        : 1.12;
      const pwrBase = useElev
        ? (e === 1 ? ELEV_CFG.plainPower : e === 2 ? ELEV_CFG.hillPower : ELEV_CFG.mtnPower)
        : (0.75 + 0.35 * e);

      waves.push({
        src: s,
        radius: 0,
        prevRadius: -0.01,
        maxR: params.blastRadius * reachMult,
        power: params.blastPower * params.strikeBoost * pwrBase,
      });
    }

    return {
      planet,
      params,
      stress,
      stressPeak,
      toppled,
      toppleTick,
      parentTile,
      lastHitBy,
      hitFlash,
      glacierRuptured,
      quenched,
      quenchFlash,
      floodParent,
      floodQueue,
      quenchedCount: 0,
      glaciersTriggered,
      waves,
      tick: 0,
      maxTicks: 185,
      done: waves.length === 0 && floodQueue.length === 0,
    };
  }

  function stepSim(state) {
    if (state.done) return false;
    const {
      planet, params, stress, stressPeak, toppled, toppleTick,
      parentTile, lastHitBy, hitFlash,
      glacierRuptured, quenched, quenchFlash, floodParent, floodQueue
    } = state;
    const acts = planet.activeIndices;

    for (let k = 0; k < acts.length; k++) {
      const i = acts[k];
      if (hitFlash[i] > 0.01) hitFlash[i] *= 0.87;
      else hitFlash[i] = 0;
      if (quenchFlash[i] > 0.01) quenchFlash[i] *= 0.88;
      else quenchFlash[i] = 0;
    }

    state.tick++;

    // 1. Advance Downhill Meltwater Quench Floods from ruptured Glacier Lakes!
    const nextFlood = [];
    for (let f = 0; f < floodQueue.length; f++) {
      const item = floodQueue[f];
      if (item.delay > 0) {
        item.delay--;
        nextFlood.push(item);
        continue;
      }
      if (item.depth >= 4) continue; // meltwater spreads up to 4 hops downhill across valleys
      const src = item.tile;
      const srcE = planet.elev[src];
      const nbrs = planet.adjCrust[src];
      for (let m = 0; m < nbrs.length; m++) {
        const j = nbrs[m];
        if (quenched[j]) continue;
        // Meltwater rushes strictly downhill or across flat plains once below the ridge!
        const dstE = planet.elev[j];
        if (dstE > srcE) continue;
        if (item.depth === 0 && dstE === srcE && srcE >= 2) continue; // spills off ridge first
        quenched[j] = 1;
        quenchFlash[j] = 1.0;
        floodParent[j] = src;
        if (!toppled[j]) {
          // Cold meltwater cools magma faults drastically, protecting them from eruption!
          stress[j] = Math.min(stress[j], 0.08);
          state.quenchedCount++;
        }
        nextFlood.push({ tile: j, depth: item.depth + 1, delay: 2 });
      }
    }
    state.floodQueue = nextFlood;

    // 2. Advance Seismic Shockwaves
    const waveSpeed = 0.26;
    const dampStr = params.dampStrength;
    const oceanDamp = params.oceanDamp;
    const blastR = params.blastRadius;
    const relax = params.relaxRate;
    const useDir = !!params.directionalFaults;
    const useElev = !!params.elevationPhysics;
    const useGlaciers = !!params.glacierQuench;

    const activeWaves = state.waves;
    const nextWaves = [];

    for (let w = 0; w < activeWaves.length; w++) {
      const wv = activeWaves[w];
      wv.prevRadius = wv.radius;
      wv.radius += waveSpeed;

      const targets = planet.waveTargets[wv.src];
      const srcElev = planet.elev[wv.src];
      if (targets) {
        for (let t = 0; t < targets.length; t++) {
          const tg = targets[t];
          if (tg.units > wv.maxR) continue;
          if (tg.units > wv.prevRadius && tg.units <= wv.radius) {
            const j = tg.j;
            if (toppled[j] || glacierRuptured[j]) continue;

            const u = tg.units / wv.maxR;
            const falloff = Math.max(0.15, 1.0 - 0.78 * u * u);
            const ashFactor = 1.0 - dampStr * tg.ashDamp * 0.78;
            const oceanFactor = 1.0 - oceanDamp * tg.oceanCross;
            const dirMult = useDir ? (0.32 + 1.18 * (tg.faultAlign * tg.faultAlign)) : 1.0;

            let topoMult = 1.0;
            if (useElev) {
              const deltaE = srcElev - planet.elev[j];
              if (deltaE > 0) topoMult = 1.0 + ELEV_CFG.slopeDown * deltaE;
              else if (deltaE < 0) topoMult = 1.0 / (1.0 + ELEV_CFG.slopeUp * (-deltaE) * (-deltaE));
              else if (srcElev === 1 && planet.elev[j] === 1) topoMult = ELEV_CFG.plainFlatBoost;
            }

            // Wet quenched plates heavily resist cracking
            const quenchResist = quenched[j] ? 0.35 : 1.0;
            const energy = wv.power * falloff * ashFactor * oceanFactor * dirMult * topoMult * quenchResist * 0.56;
            if (energy <= 0.001) continue;

            stress[j] += energy;
            lastHitBy[j] = wv.src;
            if (stress[j] > stressPeak[j]) stressPeak[j] = stress[j];
            hitFlash[j] = Math.min(1, hitFlash[j] + 0.52 + energy * 0.65);
          }
        }
      }

      if (wv.radius < wv.maxR) {
        nextWaves.push(wv);
      }
    }

    // 3. Erupt shattered plates & trigger ruptured Glacier Lakes!
    for (let k = 0; k < acts.length; k++) {
      const i = acts[k];
      if (toppled[i] || glacierRuptured[i]) continue;

      if (stress[i] >= 1.0) {
        if (useGlaciers && planet.isGlacier[i]) {
          // Glacier ruptures into downhill cold meltwater flood instead of fiery blast!
          glacierRuptured[i] = 1;
          quenched[i] = 1;
          quenchFlash[i] = 1.0;
          state.glaciersTriggered++;
          state.floodQueue.push({ tile: i, depth: 0, delay: 0 });
          continue;
        }

        toppled[i] = 1;
        toppleTick[i] = state.tick;
        parentTile[i] = lastHitBy[i];
        hitFlash[i] = 1.0;

        const atten = Math.pow(params.chainDecay, state.tick / 8.0);
        const e = planet.elev[i];
        const pwrBase = useElev
          ? (e === 1 ? ELEV_CFG.plainPower : e === 2 ? ELEV_CFG.hillPower : ELEV_CFG.mtnPower)
          : (0.65 + 0.42 * e);
        const reachMult = useElev
          ? (e === 1 ? ELEV_CFG.plainReach : e === 2 ? ELEV_CFG.hillReach : ELEV_CFG.mtnReach)
          : 1.0;
        const calderaBoost = (params.superCalderas && planet.isCaldera[i]) ? 1.16 : 1.0;
        const pwr = params.blastPower * atten * pwrBase * calderaBoost;
        if (pwr > 0.08) {
          nextWaves.push({
            src: i,
            radius: 0,
            prevRadius: -0.01,
            maxR: blastR * reachMult,
            power: pwr,
          });
        }
      } else if (relax > 0) {
        const base = quenched[i] ? 0.08 : planet.stress0[i];
        if (stress[i] > base) {
          stress[i] = base + (stress[i] - base) * (1.0 - relax);
        }
      }
    }

    state.waves = nextWaves;
    if ((nextWaves.length === 0 && state.floodQueue.length === 0) || state.tick >= state.maxTicks) {
      state.done = true;
      return false;
    }
    return true;
  }

  function scoreState(planet, state) {
    const partial = state.params.partialCredit;
    const useCalderas = !!state.params.superCalderas;
    const useGlaciers = !!state.params.glacierQuench;
    const acts = planet.activeIndices;
    let total = 0;
    let eruptedWeight = 0;
    let eruptedCount = 0;
    let calderasHit = 0;

    for (let k = 0; k < acts.length; k++) {
      const i = acts[k];
      if (useGlaciers && planet.isGlacier[i]) continue; // glaciers are hazards, not score targets
      const w = tileScoreWeight(planet, i, useCalderas);
      if (state.toppled[i]) {
        total += w;
        eruptedWeight += w;
        eruptedCount++;
        if (planet.isCaldera[i]) calderasHit++;
      } else if (partial > 0 && !state.quenched[i]) {
        const base = planet.stress0[i];
        const span = Math.max(0.05, 1.0 - base);
        const ratio = clamp((state.stressPeak[i] - base) / span, 0, 1);
        total += partial * w * ratio;
      }
    }
    return { total, eruptedWeight, eruptedCount, calderasHit };
  }

  function runFullSim(planet, strikeIndices, userParams) {
    const st = createSimState(planet, strikeIndices, userParams);
    while (!st.done) {
      stepSim(st);
    }
    const sc = scoreState(planet, st);
    return {
      score: sc.total,
      eruptedWeight: sc.eruptedWeight,
      eruptedCount: sc.eruptedCount,
      calderasHit: sc.calderasHit,
      quenchedCount: st.quenchedCount,
      glaciersTriggered: st.glaciersTriggered,
      state: st,
    };
  }

  function computeHeatmapAndOptimum(planet, userParams) {
    const t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    const params = Object.assign({}, DEFAULT_PARAMS, userParams || {});
    const acts = planet.activeIndices;
    const n = acts.length;

    const scoresByTile = new Float32Array(planet.count);
    scoresByTile.fill(-1);
    const singleScores = new Float32Array(n);

    let bestSingleIdx = 0;
    let bestSingleScore = -1;
    let evalCount = 0;

    for (let k = 0; k < n; k++) {
      const tile = acts[k];
      const res = runFullSim(planet, [tile], params);
      singleScores[k] = res.score;
      scoresByTile[tile] = res.score;
      evalCount++;
      if (res.score > bestSingleScore) {
        bestSingleScore = res.score;
        bestSingleIdx = k;
      }
    }

    let optimalStrikes = n > 0 ? [acts[bestSingleIdx]] : [];
    let optimalScore = bestSingleScore;

    if (params.strikes >= 2 && n >= 2) {
      const order = Array.from({ length: n }, (_, k) => k).sort((a, b) => singleScores[b] - singleScores[a]);
      const chosen = new Set();
      const anchors = [];
      for (let i = 0; i < order.length && anchors.length < 20; i++) {
        anchors.push(order[i]);
        chosen.add(order[i]);
      }
      while (anchors.length < Math.min(32, n)) {
        let pick = -1;
        let maxMinAng = -1;
        for (let i = 0; i < n; i++) {
          if (chosen.has(i)) continue;
          const ti = acts[i];
          let minAng = 10;
          for (let m = 0; m < anchors.length; m++) {
            const tm = acts[anchors[m]];
            const d = clamp(dot3(MESH.nx[ti], MESH.ny[ti], MESH.nz[ti], MESH.nx[tm], MESH.ny[tm], MESH.nz[tm]), -1, 1);
            const ang = Math.acos(d);
            if (ang < minAng) minAng = ang;
          }
          if (minAng > maxMinAng) {
            maxMinAng = minAng;
            pick = i;
          }
        }
        if (pick < 0) break;
        chosen.add(pick);
        anchors.push(pick);
      }

      let bestA = bestSingleIdx;
      let bestB = order[1];
      let bestPair = -1;

      for (let i = 0; i < anchors.length; i++) {
        for (let j = i + 1; j < anchors.length; j++) {
          const a = anchors[i];
          const b = anchors[j];
          const s = runFullSim(planet, [acts[a], acts[b]], params).score;
          evalCount++;
          if (s > bestPair) {
            bestPair = s;
            bestA = a;
            bestB = b;
          }
        }
      }

      for (let pass = 0; pass < 2; pass++) {
        let improved = false;
        for (let i = 0; i < n; i++) {
          if (i === bestB) continue;
          const s = runFullSim(planet, [acts[i], acts[bestB]], params).score;
          evalCount++;
          if (s > bestPair + 1e-5) {
            bestPair = s;
            bestA = i;
            improved = true;
          }
        }
        for (let j = 0; j < n; j++) {
          if (j === bestA) continue;
          const s = runFullSim(planet, [acts[bestA], acts[j]], params).score;
          evalCount++;
          if (s > bestPair + 1e-5) {
            bestPair = s;
            bestB = j;
            improved = true;
          }
        }
        if (!improved) break;
      }

      optimalStrikes = [acts[bestA], acts[bestB]];
      optimalScore = bestPair;
    }

    const useCalderas = !!params.superCalderas;
    const useGlaciers = !!params.glacierQuench;
    let totalCrustWeight = 0;
    for (let k = 0; k < n; k++) {
      const i = acts[k];
      if (useGlaciers && planet.isGlacier[i]) continue;
      totalCrustWeight += tileScoreWeight(planet, i, useCalderas);
    }

    const refBest = Math.max(1e-6, bestSingleScore);
    const pcts = Array.from(singleScores, (s) => (s / refBest) * 100);
    const sorted = pcts.slice().sort((a, b) => a - b);
    const medianPct = n > 0 ? sorted[n >> 1] : 0;
    const top10AreaPct = n > 0 ? (pcts.filter((p) => p >= 90).length / n) * 100 : 0;

    let smoothSum = 0;
    let pairCount = 0;
    let cliffCount = 0;
    for (let k = 0; k < n; k++) {
      const i = acts[k];
      const nbrs = planet.adjCrust[i];
      for (let m = 0; m < nbrs.length; m++) {
        const j = nbrs[m];
        if (j <= i) continue;
        const diffRatio = Math.abs(scoresByTile[i] - scoresByTile[j]) / refBest;
        smoothSum += 1.0 - diffRatio;
        pairCount++;
        if (diffRatio >= 0.35) cliffCount++;
      }
    }
    const neighborSmoothness = pairCount > 0 ? smoothSum / pairCount : 1.0;

    const t1 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();

    return {
      optimalStrikes,
      optimalScore,
      bestSingleScore,
      scoresByTile,
      analytics: {
        medianPct,
        top10AreaPct,
        neighborSmoothness,
        cliffCount,
        optOfCrustPct: totalCrustWeight > 0 ? (optimalScore / totalCrustWeight) * 100 : 0,
        evalCount,
        elapsedMs: t1 - t0,
        crustCount: n,
      },
    };
  }

  const api = {
    MESH,
    PRESETS,
    DEFAULT_PARAMS,
    ELEV_CFG,
    mulberry32,
    generatePlanet,
    createSimState,
    stepSim,
    scoreState,
    runFullSim,
    computeHeatmapAndOptimum,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root && typeof window !== 'undefined') {
    root.TectonicSim = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
