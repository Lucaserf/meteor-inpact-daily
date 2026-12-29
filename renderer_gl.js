/* Tectonic Impact — Pure WebGL2 HDR GPU Planetary Renderer (Part 3)
 * Zero external dependencies · file://-safe · Automatic Canvas 2D fallback in main.js.
 * Features:
 *   - Sculpted 3D extruded mesh: Plains, terraced Hills, faceted granite Mountains,
 *     perched icy Mountain Glacier Lakes (with recessed frozen summit tarn),
 *     raised obsidian Super-Caldera rims cradling churning molten gold magma pools.
 *   - Live RGBA32F GPU state texture (256x3, texelFetch) for instant zero-allocation updates.
 *   - Directional magma fissure shader aligned along Voronoi plate grain (faultX/Y/Z).
 *   - Downhill glacier quench shader (glossy wet cooled basalt + cyan flood flash).
 *   - Procedural ocean ripples, bathymetry coast glow, Fresnel atmosphere & far-side eruption aurora.
 *   - Volumetric 3D ribbons (stretched shockwaves, fracture veins, flood streams, optimal golden beacon).
 *   - Camera-facing billboard GPU particles (lava sparks, caldera geysers, steam clouds) + blazing meteor.
 *   - Multi-pass MSAA + 2-tier HDR Selective Bloom + ACES Filmic tone mapping.
 *   - Exact 3D Möller-Trumbore ray-triangle picking & WebGL2 context-loss recovery.
 */
(function (root) {
  'use strict';

  const VISUAL_PRESETS = {
    obsidian: {
      label: 'Obsidian Night',
      exposure: 0.78,
      ambient: 0.065,
      bloomAmt: 0.70,
      faultIntensity: 0.85,
      darkPalette: 0.85,
      veinStyle: 4, // 0=ember_cracks, 1=flow_chevrons, 2=fissure_net, 3=soft_glow_flow, 4=twin_edge_arcs
      bloomOn: true,
      rockDetail: false,
      hexBevels: true,
      atmoOn: true,
      snowCaps: true,
      coastGlow: true,
    },
    eclipse: {
      label: 'Deep Eclipse',
      exposure: 0.64,
      ambient: 0.035,
      bloomAmt: 0.75,
      faultIntensity: 0.95,
      darkPalette: 1.0,
      veinStyle: 0,
      bloomOn: true,
      rockDetail: false,
      hexBevels: true,
      atmoOn: true,
      snowCaps: false,
      coastGlow: false,
    },
    twilight: {
      label: 'Twilight Diorama',
      exposure: 1.00,
      ambient: 0.15,
      bloomAmt: 0.62,
      faultIntensity: 0.80,
      darkPalette: 0.0,
      veinStyle: 0,
      bloomOn: true,
      rockDetail: false,
      hexBevels: true,
      atmoOn: true,
      snowCaps: true,
      coastGlow: true,
    },
    basalt: {
      label: 'Tactile Basalt',
      exposure: 0.80,
      ambient: 0.060,
      bloomAmt: 0.65,
      faultIntensity: 0.80,
      darkPalette: 0.90,
      veinStyle: 2,
      bloomOn: true,
      rockDetail: true,
      hexBevels: true,
      atmoOn: true,
      snowCaps: true,
      coastGlow: true,
    },
  };

  const DEFAULT_VISUAL = Object.assign({}, VISUAL_PRESETS.obsidian);

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function norm3(x, y, z) {
    const l = Math.hypot(x, y, z) || 1;
    return [x / l, y / l, z / l];
  }

  function cross3(ax, ay, az, bx, by, bz) {
    return [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
  }

  function dot3(ax, ay, az, bx, by, bz) {
    return ax * bx + ay * by + az * bz;
  }

  function qToMat4(q, out) {
    const w = q[0], x = q[1], y = q[2], z = q[3];
    const xx = x * x, yy = y * y, zz = z * z;
    const xy = x * y, xz = x * z, yz = y * z;
    const wx = w * x, wy = w * y, wz = w * z;
    // Column-major 4x4 matching qRotateVec(q, v)
    out[0] = 1 - 2 * (yy + zz); out[1] = 2 * (xy + wz);     out[2] = 2 * (xz - wy);     out[3] = 0;
    out[4] = 2 * (xy - wz);     out[5] = 1 - 2 * (xx + zz); out[6] = 2 * (yz + wx);     out[7] = 0;
    out[8] = 2 * (xz + wy);     out[9] = 2 * (yz - wx);     out[10] = 1 - 2 * (xx + yy); out[11] = 0;
    out[12] = 0;                out[13] = 0;                out[14] = 0;                out[15] = 1;
    return out;
  }

  function qRotateVec(q, vx, vy, vz) {
    const w = q[0], x = q[1], y = q[2], z = q[3];
    const tx = 2 * (y * vz - z * vy);
    const ty = 2 * (z * vx - x * vz);
    const tz = 2 * (x * vy - y * vx);
    return [
      vx + w * tx + (y * tz - z * ty),
      vy + w * ty + (z * tx - x * tz),
      vz + w * tz + (x * ty - y * tx),
    ];
  }

  function qRotateInv(q, vx, vy, vz) {
    const w = q[0], x = -q[1], y = -q[2], z = -q[3];
    const tx = 2 * (y * vz - z * vy);
    const ty = 2 * (z * vx - x * vz);
    const tz = 2 * (x * vy - y * vx);
    return [
      vx + w * tx + (y * tz - z * ty),
      vy + w * ty + (z * tx - x * tz),
      vz + w * tz + (x * ty - y * tx),
    ];
  }

  function makePerspective(fovRad, aspect, near, far, out) {
    const f = 1.0 / Math.tan(fovRad * 0.5);
    const nf = 1.0 / (near - far);
    out.fill(0);
    out[0] = f / aspect;
    out[5] = f;
    out[10] = (far + near) * nf;
    out[11] = -1;
    out[14] = 2 * far * near * nf;
    return out;
  }

  function mulMat4(a, b, out) {
    for (let c = 0; c < 4; c++) {
      const b0 = b[c * 4 + 0], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
      out[c * 4 + 0] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
      out[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
      out[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
      out[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
    return out;
  }

  function makeViewTranslate(tx, ty, tz, out) {
    out.fill(0);
    out[0] = 1; out[5] = 1; out[10] = 1; out[15] = 1;
    out[12] = tx; out[13] = ty; out[14] = tz;
    return out;
  }

  function makeUnitSphereMesh(latSegs, lonSegs) {
    const pos = [];
    const idx = [];
    for (let y = 0; y <= latSegs; y++) {
      const v = y / latSegs;
      const phi = v * Math.PI;
      const sp = Math.sin(phi), cp = Math.cos(phi);
      for (let x = 0; x <= lonSegs; x++) {
        const u = x / lonSegs;
        const th = u * Math.PI * 2;
        pos.push(sp * Math.cos(th), cp, sp * Math.sin(th));
      }
    }
    const stride = lonSegs + 1;
    for (let y = 0; y < latSegs; y++) {
      for (let x = 0; x < lonSegs; x++) {
        const a = y * stride + x;
        const b = a + stride;
        const c = a + 1;
        const d = b + 1;
        idx.push(a, b, c, c, b, d);
      }
    }
    return { positions: new Float32Array(pos), indices: new Uint16Array(idx) };
  }

  // Deterministic tiny hash for organic micro-jitter on mountain peaks
  function hash01(n) {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
  }

  // --- GLSL Shaders (all #version 300 es starting at byte 0) ---

  const FS_QUAD_VS = `#version 300 es
precision highp float;
out vec2 vUV;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUV = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

  const SKY_FS = `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 outColor;

uniform mat3 uInvRot;
uniform vec2 uAspectTan;
uniform float uTime;
uniform vec3 uSunDir;
uniform float uSkyDim;

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

vec3 hash33(vec3 p3) {
  p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yxx) * p3.zyx);
}

float starLayer(vec3 dir, float scale, float thresh, float twinkleSpd) {
  vec3 p = dir * scale;
  vec3 cell = floor(p);
  vec3 f = fract(p) - 0.5;
  vec3 rnd = hash33(cell);
  float h = hash31(cell + 17.3);
  if (h < thresh) return 0.0;
  vec3 offset = (rnd - 0.5) * 0.55;
  float d = length(f - offset);
  float size = 0.045 + 0.055 * fract(h * 91.7);
  float s = 1.0 - smoothstep(0.0, size, d);
  s = s * s;
  float tw = 0.78 + 0.22 * sin(uTime * twinkleSpd + h * 62.83);
  return s * tw * (0.45 + 0.75 * fract(h * 37.3));
}

void main() {
  vec2 ndc = vUV * 2.0 - 1.0;
  vec3 viewDir = normalize(vec3(ndc.x * uAspectTan.x, ndc.y * uAspectTan.y, -1.0));
  vec3 worldDir = normalize(uInvRot * viewDir);

  // Calm velvety midnight-indigo twilight backdrop dimmed harmoniously with visual preset
  float radial = length(ndc * vec2(0.86, 1.0));
  vec3 centerCol = vec3(0.032, 0.056, 0.115) * uSkyDim;
  vec3 outerCol  = vec3(0.008, 0.013, 0.028) * uSkyDim;
  vec3 col = mix(centerCol, outerCol, smoothstep(0.0, 1.32, radial));

  // Soft dreamy twilight horizon haze behind the globe
  col += vec3(0.075, 0.145, 0.265) * exp(-radial * 2.3) * 0.34 * uSkyDim;
  float sunAmt = max(0.0, dot(viewDir, normalize(vec3(uSunDir.x * 0.7, uSunDir.y * 0.7, -1.0))));
  col += vec3(0.24, 0.16, 0.14) * pow(max(sunAmt, 1e-4), 12.0) * 0.14 * uSkyDim;

  // Delicate minimalist pinpoint stars
  float s1 = starLayer(worldDir, 54.0, 0.955, 1.0);
  float s2 = starLayer(worldDir * 1.15 + vec3(3.1, 1.7, 5.2), 92.0, 0.968, 1.6);
  col += vec3(0.82, 0.90, 1.0) * s1 * 0.95 + vec3(1.0, 0.92, 0.80) * s2 * 0.55;

  outColor = vec4(col, 1.0);
}`;

  const PLANET_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aCollapsedPos;
layout(location = 2) in vec3 aNormal;
layout(location = 3) in vec4 aLocalUV;   // x: radial 0..1, y: faultAlong, z: faultPerp, w: partId
layout(location = 4) in vec4 aTileMeta;  // x: tileId, y: elevTier, z: baseStress, w: ashDamp
layout(location = 5) in vec4 aTileExtra; // x: boundaryType, y: isGlacier, z: isCaldera, w: edgeFactor

uniform mat4 uModel;
uniform mat4 uView;
uniform mat4 uProj;
uniform sampler2D uStateTex;
uniform float uTime;

out vec3 vObjPos;
out vec3 vViewPos;
out vec3 vObjNormal;
out vec3 vViewNormal;
out vec4 vLocalUV;
out vec4 vTileMeta;
out vec4 vTileExtra;
out vec4 vState0; // curStress, peakStress, hitFlash, quenchFlash
out vec4 vState1; // isToppled (2.0 = epicenter), isQuenched, isGlacierRuptured, nearMissRatio
out vec4 vState2; // heatmapNorm, bestGhost, isHover, eruptAge
out float vCollapseT;

void main() {
  int tid = int(aTileMeta.x + 0.5);
  vec4 s0 = texelFetch(uStateTex, ivec2(tid, 0), 0);
  vec4 s1 = texelFetch(uStateTex, ivec2(tid, 1), 0);
  vec4 s2 = texelFetch(uStateTex, ivec2(tid, 2), 0);

  float isOcean = aLocalUV.w < 0.5 ? 1.0 : 0.0;
  float collapsedFlag = max(step(0.5, s1.x), step(0.5, s1.z));
  float isEpicenter = step(1.5, s1.x);
  float age = s2.w;
  float radial = aLocalUV.x;

  // 3-Phase physical eruption deformation:
  //   Phase 1 (0.00..0.17s): Pressure heave upward as cracks split the rock
  //   Phase 2 (0.09..0.50s): Cave-in into a seamless sunken volcanic crust basin
  float heavePhase = clamp(age / 0.17, 0.0, 1.0);
  float heave = (1.0 - isOcean) * collapsedFlag * sin(heavePhase * 3.14159265) * (1.0 - radial * 0.45) * (0.022 + isEpicenter * 0.014);
  float collapseT = (1.0 - isOcean) * collapsedFlag * smoothstep(0.09, 0.50, age + 0.001);

  vec3 cPos = aCollapsedPos;
  if (collapsedFlag > 0.5 && isOcean < 0.5 && s1.z < 0.5 && aLocalUV.w < 2.5) {
    // Seamless borderless volcanic crust floor so adjacent exploded tiles merge cleanly!
    vec3 upDir = normalize(cPos);
    float edgeDrop = smoothstep(0.96, 1.00, radial) * 0.005;
    float epiDip = isEpicenter * (1.0 - smoothstep(0.0, 0.72, radial)) * 0.007;
    cPos = upDir * (1.012 - edgeDrop - epiDip);
  }

  vec3 pos = mix(aPos, cPos, collapseT);
  if (heave > 0.0001) {
    pos += normalize(aPos) * heave;
  }

  // Subtle living ocean swell
  if (isOcean > 0.5) {
    float swell = sin(aPos.x * 16.0 + uTime * 1.45) * cos(aPos.z * 14.0 - uTime * 1.1) * 0.0018;
    pos += normalize(aPos) * swell;
  }

  // Seismic tremor jitter when hit (intensifies as stress climbs near breaking!)
  float flash = s0.z;
  float preStress = clamp((s0.x - 0.65) / 0.35, 0.0, 1.0);
  if (isOcean < 0.5 && collapsedFlag < 0.5 && (flash > 0.10 || preStress > 0.25)) {
    vec3 dir = normalize(aPos);
    float amp = flash * 0.0085 + preStress * flash * 0.0055;
    float j = sin(uTime * 72.0 + aTileMeta.x * 4.7) * amp;
    pos += dir * j;
  }

  // Awakened Super-Caldera molten dome swell
  if (aLocalUV.w > 3.5 && aLocalUV.w < 4.5 && s1.x > 0.5 && s1.y < 0.5) {
    float pulse = 0.5 + 0.5 * sin(uTime * 4.2 + aTileMeta.x);
    pos += normalize(aPos) * (0.008 + pulse * 0.006);
  }

  vec4 worldPos = uModel * vec4(pos, 1.0);
  vec4 viewPos = uView * worldPos;
  mat3 nMat = mat3(uView) * mat3(uModel);

  vObjPos = pos;
  vViewPos = viewPos.xyz;
  vObjNormal = normalize(aNormal);
  vViewNormal = normalize(nMat * aNormal);
  vLocalUV = aLocalUV;
  vTileMeta = aTileMeta;
  vTileExtra = aTileExtra;
  vState0 = s0;
  vState1 = s1;
  vState2 = s2;
  vCollapseT = collapseT;

  gl_Position = uProj * viewPos;
}`;

  const PLANET_FS = `#version 300 es
precision highp float;
precision mediump sampler3D;

in vec3 vObjPos;
in vec3 vViewPos;
in vec3 vObjNormal;
in vec3 vViewNormal;
in vec4 vLocalUV;
in vec4 vTileMeta;
in vec4 vTileExtra;
in vec4 vState0;
in vec4 vState1;
in vec4 vState2;
in float vCollapseT;

uniform mat3 uViewModelRot;
uniform sampler3D uNoiseTex;
uniform float uTime;
uniform vec3 uSunDir;
uniform float uDirectionalFaults;
uniform float uHeatmapActive;
uniform float uShowBestGhost;
uniform float uPostRunDone;
uniform vec4 uVisA; // x: ambient, y: faultIntensity, z: veinStyle (0..4), w: darkPalette
uniform vec4 uVisB; // x: rockDetail, y: hexBevels, z: snowCaps, w: coastGlow
uniform vec4 uVisC; // x: atmoOn, y: 0, z: 0, w: 0

out vec4 outColor;

// Hardware-trilinear C1-smooth 3D value noise via 32^3 R8 texture (100x faster D3D11/ANGLE compile & mobile GPU perf)
float noise3(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return texture(uNoiseTex, (i + f + 0.5) * 0.03125).r;
}

// Smooth painterly 2-octave silk noise
float silkFbm(vec3 p) {
  return noise3(p) * 0.68 + noise3(p * 2.15 + vec3(4.1, 2.3, 7.7)) * 0.32;
}

float ridged2(vec3 p) {
  float r1 = 1.0 - abs(noise3(p) * 2.0 - 1.0);
  float r2 = 1.0 - abs(noise3(p * 2.2 + vec3(3.1, 5.7, 1.9)) * 2.0 - 1.0);
  return r1 * r1 * 0.65 + r2 * r2 * 0.35;
}

// Optional live-toggleable 3D rock micro-bump normal
vec3 perturbRockN(vec3 p, vec3 baseN, float strength) {
  float eps = 0.005;
  vec3 k0 = vec3( 1.0, -1.0, -1.0);
  vec3 k1 = vec3(-1.0, -1.0,  1.0);
  vec3 k2 = vec3(-1.0,  1.0, -1.0);
  vec3 k3 = vec3( 1.0,  1.0,  1.0);
  float h0 = ridged2(p * 17.0 + k0 * eps * 17.0) * 0.72 + noise3(p * 44.0 + k0 * eps * 44.0) * 0.28;
  float h1 = ridged2(p * 17.0 + k1 * eps * 17.0) * 0.72 + noise3(p * 44.0 + k1 * eps * 44.0) * 0.28;
  float h2 = ridged2(p * 17.0 + k2 * eps * 17.0) * 0.72 + noise3(p * 44.0 + k2 * eps * 44.0) * 0.28;
  float h3 = ridged2(p * 17.0 + k3 * eps * 17.0) * 0.72 + noise3(p * 44.0 + k3 * eps * 44.0) * 0.28;
  vec3 grad = (k0 * h0 + k1 * h1 + k2 * h2 + k3 * h3) / (4.0 * eps);
  vec3 tangGrad = grad - baseN * dot(grad, baseN);
  return normalize(baseN - tangGrad * strength);
}

vec3 heatmapPalette(float t) {
  float u = clamp(t, 0.0, 1.0);
  vec3 c0 = vec3(0.09, 0.12, 0.32);
  vec3 c1 = vec3(0.15, 0.38, 0.72);
  vec3 c2 = vec3(0.12, 0.72, 0.68);
  vec3 c3 = vec3(0.88, 0.90, 0.28);
  vec3 c4 = vec3(1.40, 0.92, 0.22);
  if (u < 0.25) return mix(c0, c1, u / 0.25);
  if (u < 0.50) return mix(c1, c2, (u - 0.25) / 0.25);
  if (u < 0.75) return mix(c2, c3, (u - 0.50) / 0.25);
  return mix(c3, c4, (u - 0.75) / 0.25);
}

// Live-switchable fault representation styles:
//   veinStyle 0 = Ember Cracks (jagged dark basalt crack with traveling directional magma pulse)
//   veinStyle 1 = Shear Chevrons (clean minimalist directional tectonic chevron marks)
//   veinStyle 2 = Magma Fissure Web (branching molten crack network along fault grain)
//   veinStyle 3 = Directional Glow Flow (pure soft magma glow + animated outward pulse along fault axis!)
//   veinStyle 4 = Fault Edge Vents (clean hex center; ONLY the 2 fault-aligned edges glow!)
vec2 computeFaultVein(vec2 fuv, vec3 objPos, float radialDist, float organicWave, float heat, float directional, float veinStyle) {
  float edgeTaper = 1.0 - smoothstep(0.60, 0.95, radialDist);
  float ax = abs(fuv.x);
  float ay = abs(fuv.y);

  // Style 4: Twin Edge Arcs (clean dark hex center; crisp glowing crescent vents along the 2 fault-axis sides!)
  if (veinStyle > 3.5) {
    float rLen = max(length(fuv), 0.08);
    float dirCos = clamp(ax / rLen, 0.0, 1.0);
    // Broad, unmistakable crescent arcs on the two opposing fault-exit sides (clean dark center!)
    float dirFocus = pow(dirCos, 2.15) * smoothstep(0.36, 0.76, dirCos);
    float innerWash = smoothstep(0.42, 0.90, radialDist) * (1.0 - smoothstep(0.92, 0.99, radialDist));
    float crispLip  = smoothstep(0.74, 0.94, radialDist) * (1.0 - smoothstep(0.95, 1.00, radialDist));
    float pulseOut  = 0.72 + 0.28 * sin(ax * 9.5 - uTime * 3.2 + vTileMeta.x * 1.4);
    float arcGlow   = (innerWash * 0.52 + crispLip * 0.95) * dirFocus * pulseOut * (0.88 + 0.12 * organicWave);
    float coolCue   = (innerWash * 0.35 + crispLip * 0.65) * dirFocus;
    return vec2(clamp(arcGlow * 1.12, 0.0, 1.0), clamp(coolCue, 0.0, 1.0));
  }

  // Style 3: Soft Directional Glow (slender, restrained subterranean ribbon pulsing outward along fault axis)
  if (veinStyle > 2.5) {
    if (directional > 0.5) {
      float across = exp(-ay * ay * mix(32.0, 20.0, heat));
      float along  = 1.0 - smoothstep(0.76, 1.00, ax);
      float flowWave = 0.5 + 0.5 * sin(ax * 8.0 - uTime * 3.2 + vTileMeta.x * 1.3);
      float flowBoost = 0.64 + 0.46 * pow(max(flowWave, 1e-4), 1.8);
      float exitHot = smoothstep(0.60, 0.94, ax) * exp(-ay * ay * 16.0) * 0.45;
      float glow = clamp((across * along * flowBoost * 0.48 + exitHot) * (0.88 + 0.12 * organicWave), 0.0, 1.0);
      float coolCue = across * along * 0.28;
      return vec2(glow, coolCue);
    } else {
      float soft = (1.0 - smoothstep(0.20, 0.92, radialDist)) * 0.45;
      return vec2(soft, 0.0);
    }
  }

  // Style 1: Clean Minimalist Shear Chevrons (tactical, ultra-legible directional design!)
  if (veinStyle > 0.5 && veinStyle < 1.5) {
    if (directional > 0.5) {
      float chev1 = abs((ax - 0.16) + ay * 0.85);
      float chev2 = abs((ax - 0.44) + ay * 0.85);
      float mask1 = (1.0 - smoothstep(0.0, mix(0.030, 0.048, heat), chev1)) * (1.0 - smoothstep(0.24, 0.42, ay));
      float mask2 = (1.0 - smoothstep(0.0, mix(0.024, 0.040, heat), chev2)) * (1.0 - smoothstep(0.16, 0.32, ay)) * smoothstep(0.32, 0.75, heat);
      float spine = (1.0 - smoothstep(0.0, 0.018, ay)) * (1.0 - smoothstep(0.18, 0.62, ax)) * 0.45;
      float m = clamp(max(max(mask1, mask2), spine) * edgeTaper, 0.0, 1.0);
      return vec2(m, clamp(max(mask1 * 0.85, spine) * edgeTaper, 0.0, 1.0));
    } else {
      float ring = (1.0 - smoothstep(0.0, 0.06, abs(radialDist - 0.42))) * edgeTaper;
      return vec2(ring, ring * 0.6);
    }
  }

  // Style 2: Magma Fissure Web (branching molten volcanic cracks biased along fault vector!)
  if (veinStyle > 1.5 && veinStyle < 2.5) {
    vec3 p = objPos * 19.0;
    float rA = ridged2(p + vec3(fuv.y * 2.2, 0.0, 0.0));
    float rB = ridged2(p * 1.45 + vec3(4.2, 1.9, 6.1));
    float dirEnvelope = directional > 0.5
      ? (0.42 + 0.58 * (1.0 - smoothstep(0.12, 0.78, ay)))
      : 1.0;
    float flowPulse = 0.78 + 0.22 * sin(ax * 8.0 - uTime * 3.0 + vTileMeta.x);
    float web = pow(max(max(rA, rB * 0.88), 1e-4), mix(6.5, 3.4, heat)) * dirEnvelope * edgeTaper * flowPulse;
    float darkGroove = pow(max(rA, 1e-4), 4.0) * dirEnvelope * edgeTaper;
    return vec2(clamp(web * 1.45, 0.0, 1.0), clamp(darkGroove, 0.0, 1.0));
  }

  // Style 0 (Default): Ember Cracks (jagged zigzag fracture + traveling directional magma pulse!)
  float jag1 = (noise3(objPos * 22.0) - 0.5) * 0.46;
  float jag2 = (noise3(objPos * 52.0) - 0.5) * 0.18;
  if (directional > 0.5) {
    float p = fuv.y + jag1 + jag2;
    float alongFade = 1.0 - smoothstep(0.24, 0.90, ax);
    float wMain = mix(0.022, 0.062, heat);
    float mainC = (1.0 - smoothstep(0.0, wMain, abs(p))) * alongFade;
    float forkP = abs(p - (fuv.x * 0.55) + 0.14);
    float forkMask = (1.0 - smoothstep(0.0, mix(0.016, 0.040, heat), forkP))
                   * smoothstep(0.02, 0.35, fuv.x) * (1.0 - smoothstep(0.35, 0.78, fuv.x))
                   * smoothstep(0.38, 0.82, heat);
    float flowPulse = 0.76 + 0.24 * sin(ax * 8.5 - uTime * 3.2 + vTileMeta.x);
    float crack = clamp(max(mainC, forkMask * 0.82) * edgeTaper * flowPulse, 0.0, 1.0);
    float trough = (1.0 - smoothstep(0.0, wMain * 2.1, abs(p))) * alongFade * edgeTaper;
    return vec2(crack, clamp(max(trough, forkMask * 0.7), 0.0, 1.0));
  } else {
    float r = ridged2(objPos * 18.0);
    float crack = pow(max(r, 1e-4), mix(6.0, 3.2, heat)) * edgeTaper;
    return vec2(crack, crack * 0.8);
  }
}

void main() {
  vec3 baseObjN = normalize(vObjNormal);
  vec3 V = normalize(-vViewPos);
  vec3 L = normalize(uSunDir);

  float ambientAmt = uVisA.x;
  float faultInt   = uVisA.y;
  float veinStyle  = uVisA.z;
  float darkPal    = uVisA.w;
  float rockDetail = uVisB.x;
  float hexBevels  = uVisB.y;
  float snowCaps   = uVisB.z;
  float coastGlow  = uVisB.w;
  float atmoOn     = uVisC.x;

  float partId = vLocalUV.w;
  float radial = vLocalUV.x;
  vec2 fuv = vLocalUV.yz;

  float elev = vTileMeta.y;
  float ash = vTileMeta.w;
  float bType = vTileExtra.x;
  float isGlacier = vTileExtra.y;
  float isCaldera = vTileExtra.z;
  float edgeFactor = vTileExtra.w;

  float curStress = vState0.x;
  float hitFlash = vState0.z;
  float quenchFlash = vState0.w;
  float isToppled = vState1.x > 0.5 ? 1.0 : 0.0;
  float isEpicenter = vState1.x > 1.5 ? 1.0 : 0.0;
  float isQuenched = vState1.y;
  float isGlacRuptured = vState1.z;
  float nearMiss = vState1.w;
  float heatMapNorm = vState2.x;
  float bestGhost = vState2.y;
  float isHover = vState2.z;
  float eruptAge = vState2.w;

  float silk = silkFbm(vObjPos * 5.5);
  float fineSilk = noise3(vObjPos * 16.0);
  float rMicro = rockDetail > 0.5 ? ridged2(vObjPos * 17.0) : silk;
  float pulse = 0.5 + 0.5 * sin(uTime * 3.2 + vTileMeta.x * 1.13);

  // --- PART 0: STYLIZED OCEAN (Darker abyssal base + toggleable coastal lagoon) ---
  if (partId < 0.5) {
    float wA = sin(vObjPos.x * 18.0 + vObjPos.y * 12.0 + uTime * 1.15);
    float wB = cos(vObjPos.z * 16.0 - vObjPos.x * 10.0 - uTime * 0.92);
    vec3 oObjN = normalize(baseObjN + vec3(wA, wB, -wA * 0.5) * 0.016);
    vec3 oN = normalize(uViewModelRot * oObjN);
    vec3 H = normalize(L + V);

    float oNdl = max(0.0, dot(oN, L));
    float oNdv = max(0.0, dot(oN, V));
    float oFres = pow(max(1.0 - oNdv, 1e-4), 3.4);
    float oSpec = pow(max(1e-4, dot(oN, H)), 96.0);

    vec3 deepSea  = mix(vec3(0.032, 0.098, 0.225), vec3(0.014, 0.044, 0.112), darkPal);
    vec3 midSea   = mix(vec3(0.052, 0.175, 0.340), vec3(0.025, 0.088, 0.185), darkPal);
    vec3 lagoon   = mix(vec3(0.095, 0.435, 0.545), vec3(0.052, 0.265, 0.355), darkPal);
    float coast = smoothstep(0.28, 0.94, edgeFactor) * coastGlow;
    vec3 water = mix(deepSea, midSea, silk * 0.65);
    water = mix(water, lagoon, coast * 0.80);

    float shoreGlow = smoothstep(0.82, 0.98, edgeFactor) * coastGlow * (0.65 + 0.35 * sin(uTime * 1.8 + silk * 8.0));
    water = mix(water, vec3(0.54, 0.80, 0.90), shoreGlow * 0.30);

    vec3 col = water * (ambientAmt * 1.55 + 0.92 * oNdl);
    col += vec3(0.75, 0.92, 1.0) * oSpec * 0.52;
    col += vec3(0.07, 0.24, 0.48) * oFres * (0.28 + 0.24 * atmoOn);

    // Interactive Legend spotlight for Oceans
    if (isHover < -0.5) {
      float legPulse = 0.70 + 0.30 * sin(uTime * 5.2);
      col = mix(col, vec3(0.18, 0.56, 0.92), 0.32 * legPulse);
      col += vec3(0.22, 0.62, 1.05) * smoothstep(0.74, 0.98, radial) * 0.42 * legPulse;
    } else if (isHover < -0.1) {
      col *= 0.48;
    }
    outColor = vec4(col, 1.0);
    return;
  }

  // --- OPTIONAL LIVE 3D ROCK BUMP NORMAL + REAL COLLAPSED CRATER BOWL NORMAL ---
  bool isCliff = partId > 1.5 && partId < 2.5;
  vec3 N = normalize(vViewNormal);
  if (rockDetail > 0.5 && partId < 2.5) {
    float bStr = (elev > 2.5) ? 0.050 : (elev > 1.5 ? 0.036 : 0.024);
    N = normalize(uViewModelRot * perturbRockN(vObjPos, baseObjN, bStr));
  }
  // Smoothly transition into true geometric crater-bowl face normals as the tile caves in!
  if (vCollapseT > 0.01 && partId < 3.5) {
    vec3 geomN = cross(dFdx(vViewPos), dFdy(vViewPos));
    float gLen = length(geomN);
    if (gLen > 1e-6) {
      geomN /= gLen;
      if (!gl_FrontFacing) geomN = -geomN;
      N = normalize(mix(N, geomN, vCollapseT));
    }
  }
  vec3 H = normalize(L + V);
  float ndl = max(0.0, dot(N, L));
  float ndv = max(0.0, dot(N, V));
  float fresnel = pow(max(1.0 - ndv, 1e-4), 3.2);

  // Sculptural lighting controlled live by ambientAmt (Shadow Depth!) + cool lunar rim for shadow-side readability
  float wrapSun = clamp((dot(N, L) + mix(0.18, 0.06, darkPal)) / (1.0 + mix(0.18, 0.06, darkPal)), 0.0, 1.0);
  vec3 fillDir = normalize(vec3(0.68, -0.30, 0.45));
  float coolFill = max(0.0, dot(N, fillDir));
  vec3 moonDir = normalize(vec3(0.74, -0.46, 0.14));
  float moonCatch = max(0.0, dot(N, moonDir));
  float darkSide = 1.0 - smoothstep(0.0, 0.48, wrapSun);
  float rimAmt = pow(max(1.0 - ndv, 1e-4), 2.8) * max(0.0, dot(N, normalize(vec3(-0.35, 0.72, -0.20))));
  float shadowSilhouette = pow(max(1.0 - ndv, 1e-4), 2.2) * darkSide;
  vec3 ambCol = vec3(ambientAmt * 0.90, ambientAmt * 1.06, ambientAmt * 1.56);
  vec3 litEnv = ambCol
              + vec3(1.06, 0.98, 0.90) * wrapSun
              + vec3(0.20, 0.34, 0.58) * coolFill * (0.16 + ambientAmt * 1.15)
              + vec3(0.22, 0.36, 0.62) * moonCatch * darkSide * (0.28 + 0.18 * darkPal)
              + vec3(0.28, 0.48, 0.80) * shadowSilhouette * (0.24 + 0.14 * darkPal)
              + vec3(0.50, 0.74, 1.00) * rimAmt * (0.14 + 0.22 * atmoOn);

  vec3 albedo = vec3(0.12);
  vec3 emission = vec3(0.0);
  float specPow = 46.0;
  float specStr = 0.11;

  // --- PART 3: MOUNTAIN GLACIER CRYSTAL SUMMIT MIRROR ---
  if (partId > 2.5 && partId < 3.5) {
    if (isGlacRuptured > 0.5) {
      float shatterT = smoothstep(0.0, 0.35, eruptAge);
      float waterWave = 0.5 + 0.5 * sin(vObjPos.x * 36.0 + vObjPos.z * 32.0 - uTime * 3.2);
      vec3 iceIntact = mix(vec3(0.32, 0.82, 0.96), vec3(0.80, 0.95, 1.00), smoothstep(0.18, 0.48, radial) * 0.85);
      vec3 meltPool  = mix(vec3(0.04, 0.24, 0.40), vec3(0.12, 0.46, 0.62), waterWave * 0.55 + silk * 0.45);
      albedo = mix(iceIntact, meltPool, shatterT);
      float iceCrack = pow(max(ridged2(vObjPos * 26.0), 1e-4), 3.0);
      emission = vec3(0.22, 0.88, 1.18) * (0.26 + waterWave * 0.16 + iceCrack * 0.35 * (1.0 - shatterT * 0.5) + quenchFlash * 1.55);
      specPow = 128.0; specStr = 0.88;
    } else {
      vec3 centerMirror = vec3(0.32, 0.82, 0.96);
      vec3 rimFrost     = vec3(0.80, 0.95, 1.00);
      albedo = mix(centerMirror, rimFrost, smoothstep(0.18, 0.48, radial) * 0.85);
      emission = mix(vec3(0.14, 0.54, 0.76), vec3(0.40, 0.86, 1.04), 0.55 + 0.45 * pulse) * 0.58;
      specPow = 110.0; specStr = 0.82;
    }
  }
  // --- PART 4: SUPER-CALDERA REAL MOLTEN VOLCANIC LAVA LAKE ---
  else if (partId > 3.5 && partId < 4.5) {
    if (isQuenched > 0.5) {
      albedo = vec3(0.08, 0.18, 0.28);
      emission = vec3(0.12, 0.52, 0.72) * (0.25 + quenchFlash * 1.15);
      specPow = 90.0; specStr = 0.65;
    } else {
      // Authentic churning magma lake filling the ENTIRE hexagon (zero border collar!):
      // dark cooling basalt crust islands drifting atop fiery crimson-orange-gold lava!
      float awake = isToppled > 0.5 ? 1.0 : 0.0;
      float rNorm = clamp(radial / 0.96, 0.0, 1.0);
      vec3 drift = vec3(uTime * 0.16, -uTime * 0.11, uTime * 0.09);
      vec3 warp = vec3(
        silkFbm(vObjPos * 18.0 + drift),
        silkFbm(vObjPos * 18.0 - drift * 0.8 + vec3(4.3, 1.7, 2.9)),
        silkFbm(vObjPos * 18.0 + drift * 0.6 + vec3(8.1, 6.2, 1.4))
      ) - 0.5;
      float lavaCells = ridged2(vObjPos * 22.0 + warp * 1.45 + drift * 0.5);
      float crustBreak = smoothstep(mix(0.32, 0.12, awake), mix(0.76, 0.50, awake), lavaCells);
      float edgeGlow = smoothstep(0.78, 0.98, rNorm) * 0.55;
      float heatField = clamp(max(crustBreak, edgeGlow) + (1.0 - rNorm) * 0.16, 0.0, 1.0);

      // Dark charred basalt skin floating on magma
      albedo = mix(vec3(0.035, 0.024, 0.025), vec3(0.09, 0.04, 0.028), heatField * 0.6);

      // Real blackbody lava palette: deep volcanic crimson -> vivid magma orange -> incandescent molten yellow-orange!
      vec3 darkCrust  = vec3(0.12, 0.012, 0.004);
      vec3 crimson    = vec3(1.15, 0.14, 0.02);
      vec3 magmaOrg   = vec3(2.35, 0.68, 0.06);
      vec3 whiteMagma = vec3(3.35, 1.95, 0.48);

      vec3 lavaEm = mix(darkCrust, crimson, smoothstep(0.12, 0.44, heatField));
      lavaEm = mix(lavaEm, magmaOrg, smoothstep(0.42, 0.76, heatField));
      lavaEm = mix(lavaEm, whiteMagma, smoothstep(0.76, 0.98, heatField) * mix(0.65, 1.0, awake));

      emission = lavaEm * mix(0.92, 1.45, awake) * (0.90 + 0.10 * pulse);
      emission += vec3(1.6, 0.85, 0.22) * hitFlash * 0.85;
      specPow = 42.0; specStr = 0.20;
    }
  }
  // --- PART 1 & 2: SCULPTURAL CRUST ---
  else {
    bool isGlacSlope = isGlacier > 0.5;
    float heatT = (isQuenched > 0.5 || isGlacSlope) ? 0.0 : clamp((curStress - 0.24) / 0.66, 0.0, 1.0);

    if (isGlacSlope) {
      if (isGlacRuptured > 0.5) {
        // Shattered glacial rim shards surrounding deep flooded turquoise meltwater basin!
        float shatterT = smoothstep(0.0, 0.38, eruptAge);
        float rimShard = smoothstep(0.55, 0.92, radial);
        vec3 baseIce = mix(vec3(0.32, 0.72, 0.88), vec3(0.82, 0.95, 1.00), (1.0 - smoothstep(0.45, 0.96, radial)) * 0.7);
        vec3 shatteredIce = mix(vec3(0.06, 0.24, 0.38), vec3(0.58, 0.86, 0.98), rimShard * (0.45 + 0.45 * silk));
        albedo = mix(baseIce, shatteredIce, shatterT);
        if (isCliff) albedo *= 0.65;
        float frostCrack = pow(max(ridged2(vObjPos * 24.0), 1e-4), 3.6);
        emission = vec3(0.24, 0.84, 1.15) * (0.18 + (1.0 - rimShard) * 0.30 + frostCrack * 0.45 + quenchFlash * 1.45);
        specPow = 112.0; specStr = 0.80;
      } else {
        vec3 baseIce = mix(vec3(0.32, 0.72, 0.88), vec3(0.20, 0.56, 0.76), darkPal * 0.5);
        vec3 topFrost = vec3(0.84, 0.95, 1.00);
        float ridgeT = 1.0 - smoothstep(0.45, 0.96, radial);
        albedo = mix(baseIce, topFrost, ridgeT * 0.72 + silk * 0.18);
        if (isCliff) albedo *= 0.68;
        emission = vec3(0.12, 0.44, 0.66) * (0.20 + 0.18 * fresnel);
        specPow = 96.0; specStr = 0.68;
        if (hitFlash > 0.12) emission += vec3(0.65, 1.45, 1.95) * hitFlash * 0.55;
      }
    } else {
      // Compute intact terrain albedo first so erupting tiles smoothly shatter FROM their true terrain!
      float texMix = rockDetail > 0.5 ? (rMicro * 0.65 + silk * 0.35) : (silk * 0.75);
      if (elev < 1.5) {
        vec3 pLo = mix(vec3(0.145, 0.175, 0.235), vec3(0.082, 0.100, 0.138), darkPal);
        vec3 pHi = mix(vec3(0.205, 0.238, 0.305), vec3(0.135, 0.158, 0.202), darkPal);
        albedo = mix(pLo, pHi, texMix);
        specPow = 48.0; specStr = 0.14;
      } else if (elev < 2.5) {
        vec3 hLo = mix(vec3(0.34, 0.29, 0.27), vec3(0.21, 0.175, 0.165), darkPal);
        vec3 hHi = mix(vec3(0.46, 0.39, 0.34), vec3(0.32, 0.265, 0.235), darkPal);
        vec3 baseHill = mix(hLo, hHi, texMix);
        float stepLift = 1.0 - smoothstep(0.60, 0.72, radial);
        albedo = baseHill * (0.92 + 0.14 * stepLift);
        specPow = 36.0; specStr = 0.10;
      } else {
        vec3 mLo = mix(vec3(0.36, 0.39, 0.46), vec3(0.22, 0.245, 0.295), darkPal);
        vec3 mHi = mix(vec3(0.50, 0.53, 0.60), vec3(0.36, 0.385, 0.445), darkPal);
        albedo = mix(mLo, mHi, texMix);
        if (snowCaps > 0.5 && heatT < 0.58 && isQuenched < 0.5 && !isCliff) {
          float snowCap = 1.0 - smoothstep(0.18, 0.54, radial + (silk - 0.5) * 0.10);
          vec3 snowCol = mix(vec3(0.90, 0.93, 0.97), vec3(0.76, 0.81, 0.88), darkPal * 0.6);
          albedo = mix(albedo, snowCol, snowCap * 0.80);
        }
        specPow = 52.0; specStr = 0.16;
      }

      // Velvety warm ochre-bronze Ash Basin silk coating
      if (ash > 0.14 && isQuenched < 0.5) {
        float ab = clamp((ash - 0.12) * 0.98, 0.0, 0.86);
        vec3 aLo = mix(vec3(0.64, 0.54, 0.42), vec3(0.44, 0.36, 0.27), darkPal);
        vec3 aHi = mix(vec3(0.76, 0.66, 0.52), vec3(0.58, 0.48, 0.36), darkPal);
        albedo = mix(albedo, mix(aLo, aHi, silk * 0.65), ab);
        specStr *= (1.0 - ab * 0.7);
      }

      if (isCliff) {
        albedo *= 0.58;
      }

      if (isToppled > 0.5) {
        // --- 3-PHASE ERUPTION TRANSITION -> SEAMLESS CRACKED CRUST AFTERMATH ---
        // Phase 1 (0..0.28s): Fracture flash tearing outward across intact rock
        // Phase 2 (0.14..0.68s): Collapse into recessed borderless volcanic obsidian floor
        // Phase 3 (0.68..2.35s+): Crisp low-bloom glowing magma fissures across seamless dark crust
        float scorchT = smoothstep(0.06, 0.40, eruptAge);
        float flashBurst = (1.0 - smoothstep(0.0, 0.28, eruptAge));
        float coolT = smoothstep(0.30, 2.35, eruptAge);
        float radialFront = 1.0 - smoothstep(eruptAge * 5.2 - 0.35, eruptAge * 5.2 + 0.10, radial);

        // Continuous world-space 3D drifting magma noise (seamless across neighboring exploded hexes — zero tile border!)
        vec3 lDrift = vec3(uTime * 0.09, -uTime * 0.065, uTime * 0.055);
        vec3 lWarp = vec3(
          silkFbm(vObjPos * 14.0 + lDrift),
          silkFbm(vObjPos * 14.0 - lDrift * 0.8 + vec3(4.3, 1.7, 2.9)),
          silkFbm(vObjPos * 14.0 + lDrift * 0.6 + vec3(8.1, 6.2, 1.4))
        ) - 0.5;
        float crackWeb = pow(max(ridged2(vObjPos * 22.0 + lWarp * 0.5), 1e-4), 3.0);

        // Controlled low-bloom blackbody volcanic palette (vivid fissures without hazy HDR bloom washout)
        vec3 deepRed    = vec3(0.58, 0.065, 0.012);
        vec3 richOrange = vec3(0.98, 0.32, 0.035);
        vec3 warmGold   = vec3(1.28, 0.72, 0.16);

        float webA = ridged2(vObjPos * 15.0 + lWarp * 0.9);
        float webB = ridged2(vObjPos * 27.0 + vec3(3.1, 1.7, 5.2) - lDrift * 0.3);
        float fissures = smoothstep(mix(0.48, 0.62, coolT), 0.90, max(webA, webB * 0.84));
        float epiCore = isEpicenter * (1.0 - smoothstep(0.20, 0.85, radial)) * 0.45;
        float seamHeat = clamp(max(fissures, epiCore), 0.0, 1.0);

        vec3 craterRock = mix(vec3(0.034, 0.030, 0.036), vec3(0.088, 0.076, 0.082), silk * 0.8);
        vec3 lavaEm = mix(deepRed, richOrange * 1.12, smoothstep(0.18, 0.65, seamHeat));
        lavaEm = mix(lavaEm, warmGold * 1.15, smoothstep(0.68, 0.96, seamHeat) * mix(0.90, 0.48 + isEpicenter * 0.32, coolT));
        lavaEm *= seamHeat * mix(1.22, 0.88, coolT) * (0.92 + 0.08 * pulse);

        // Phase 1 crisp radial fracture flash tearing through the intact terrain (controlled bloom)
        float burstCrack = clamp(crackWeb * 1.25 + (1.0 - radial) * 0.55, 0.0, 1.0) * radialFront * flashBurst;
        vec3 burstEm = mix(richOrange * 1.1, warmGold * 1.35, burstCrack) * burstCrack * (1.15 + isEpicenter * 0.55);

        albedo = mix(albedo, craterRock, scorchT);
        emission = lavaEm * smoothstep(0.02, 0.24, eruptAge) + burstEm;
        if (hitFlash > 0.05) {
          emission += vec3(1.15, 0.55, 0.14) * hitFlash * 0.42;
        }
        if (isCaldera > 0.5) {
          emission += vec3(0.95, 0.62, 0.16) * (0.28 + 0.18 * (1.0 - coolT));
        }
        specPow = mix(specPow, 34.0, scorchT);
        specStr = mix(specStr, 0.14, scorchT);
      } else if (isQuenched > 0.5) {
        // Unmistakable flooded glacial quench zone: bright wet teal-aqua sheen + crisp cyan shoreline rim!
        vec3 floodedCol = mix(vec3(0.08, 0.34, 0.50), vec3(0.16, 0.52, 0.68), silk * 0.7);
        albedo = mix(albedo * 0.25, floodedCol, 0.86);
        float shoreRim = smoothstep(0.70, 0.96, radial);
        float waterShimmer = 0.5 + 0.5 * sin(vObjPos.x * 32.0 + vObjPos.z * 28.0 - uTime * 2.6);
        emission = vec3(0.18, 0.88, 1.18) * (0.22 + shoreRim * 0.52 + waterShimmer * 0.14 + quenchFlash * 1.55);
        specPow = 128.0; specStr = 0.86;
      } else if (!isCliff) {
        float activeHeat = clamp(max(heatT, nearMiss * 0.80), 0.0, 1.0);
        vec2 kv = computeFaultVein(fuv, vObjPos, radial, fineSilk, activeHeat, uDirectionalFaults, veinStyle);

        // Dark etched fracture trough / directional chevron groove in cool & warm stone
        if (uDirectionalFaults > 0.5) {
          albedo = mix(albedo, albedo * 0.52, kv.y * 0.62);
        }

        // Subtle cool-plate directional cue for Styles 3 & 4 so low-stress plates cleanly show their fault axis
        if (uDirectionalFaults > 0.5 && veinStyle > 2.5 && activeHeat <= 0.36 && faultInt > 0.01) {
          float coolStr = veinStyle > 3.5 ? 0.58 : 0.36;
          emission += vec3(0.28, 0.44, 0.68) * kv.x * coolStr * faultInt;
        }

        // Real fiery volcanic ember -> magma-orange -> white-amber fissure glow
        if (activeHeat > 0.36 && faultInt > 0.01) {
          float warmT = smoothstep(0.36, 0.70, activeHeat);
          float hotT  = smoothstep(0.66, 0.96, activeHeat);
          vec3 deepCrimson = vec3(1.15, 0.15, 0.02);
          vec3 magmaOrange = vec3(2.35, 0.78, 0.10);
          vec3 hotGold     = vec3(3.15, 2.05, 0.60);
          vec3 veinCol     = mix(deepCrimson, magmaOrange, hotT);
          veinCol          = mix(veinCol, hotGold, pow(max(kv.x, 1e-4), 2.4) * hotT * 0.75);
          float glowAmt    = (0.36 * warmT + 1.02 * hotT) * (0.86 + 0.14 * pulse) * faultInt;
          emission += veinCol * kv.x * glowAmt;
        }

        if (heatT > 0.55) {
          albedo = mix(albedo, albedo + vec3(0.09, 0.02, -0.015), smoothstep(0.55, 0.92, heatT) * 0.48);
        }

        // Pre-break incandescent stress cracks right before a plate gives way!
        if (hitFlash > 0.05) {
          float stressCrit = smoothstep(0.62, 0.98, curStress);
          float preCrack = pow(max(ridged2(vObjPos * 22.0), 1e-4), 3.4);
          emission += vec3(1.85, 0.85, 0.22) * hitFlash * 0.48;
          emission += vec3(2.9, 1.55, 0.42) * preCrack * hitFlash * stressCrit * 1.15;
        }
      }
    }
  }

  // Toggleable precision-milled hex bevel catchlight & seam shadow (fades out completely on exploded tiles so craters/lava have zero hex borders!)
  float outerSeam = smoothstep(0.88, 0.99, radial);
  float bevelCatch = smoothstep(0.78, 0.87, radial) * (1.0 - smoothstep(0.87, 0.94, radial));
  float bevelKeep = 1.0 - vCollapseT;
  if (partId < 2.5 && !isCliff && hexBevels > 0.5 && bevelKeep > 0.01) {
    albedo += vec3(0.065, 0.075, 0.095) * bevelCatch * (0.30 + 0.70 * ndl) * bevelKeep;
    float seamDark = (bType > 0.5) ? 0.54 : 0.76;
    albedo *= mix(1.0, seamDark, outerSeam * 0.68 * bevelKeep);
  }

  // Zero-Number Post-Run Critical Near-Miss Bridge Highlight (>= 72% stress closed!)
  if (uPostRunDone > 0.5 && isToppled < 0.5 && isQuenched < 0.5 && isGlacier < 0.5 && nearMiss >= 0.72) {
    float nmPulse = 0.55 + 0.45 * sin(uTime * 5.8 + vTileMeta.x);
    float nmRim = smoothstep(0.78, 0.96, radial);
    emission += vec3(2.15, 1.68, 0.62) * nmRim * nmPulse * 1.05;
  } else if (nearMiss > 0.24 && isToppled < 0.5 && isQuenched < 0.5 && isGlacier < 0.5) {
    float nmRim = smoothstep(0.84, 0.98, radial);
    emission += vec3(1.25, 0.50, 0.12) * nmRim * nearMiss * 0.46;
  }

  // Prior-Best Footprint Ghost (clean, readable outline strictly below bloom threshold)
  if (uShowBestGhost > 0.5 && bestGhost > 0.5 && partId < 4.5) {
    float gRim = smoothstep(0.76, 0.96, radial);
    albedo = mix(albedo, vec3(0.42, 0.33, 0.14), 0.22);
    emission += vec3(0.56, 0.44, 0.15) * (gRim * 0.72 + 0.08);
  }

  // Hover/Aim targeting rim & interactive legend spotlight:
  //   hv > 0.90 = active aimed/hovered target | 0.68..0.90 = secondary hover cursor
  //   0.42..0.68 = Glacier flood warning      | 0.22..0.42 = Caldera direct blast target
  //   0.10..0.22 = Caldera pressurized/warm   | 0.03..0.10 = Immediate first-hit break preview
  //   hv < -0.50 = Interactive legend match   | -0.50..-0.10 = Dimmed non-matching tile
  if (isHover < -0.50 && partId < 4.5) {
    float legPulse = 0.68 + 0.32 * sin(uTime * 5.6 + vTileMeta.x * 0.5);
    float lRim = smoothstep(0.70, 0.96, radial);
    vec3 lCol = isGlacier > 0.5 ? vec3(0.42, 1.95, 2.55)
              : isCaldera > 0.5 ? vec3(2.85, 1.85, 0.45)
              : vec3(1.85, 2.15, 2.55);
    albedo = mix(albedo, albedo * 1.38 + vec3(0.08, 0.09, 0.11), 0.38);
    emission += lCol * (lRim * 0.95 + 0.12) * legPulse;
  } else if (isHover < -0.10 && partId < 4.5) {
    albedo *= 0.38;
    emission *= 0.24;
  } else if (isHover > 0.90 && partId < 4.5) {
    float hRim = smoothstep(0.76, 0.96, radial);
    vec3 hCol = isGlacier > 0.5 ? vec3(0.48, 1.72, 2.25) : isCaldera > 0.5 ? vec3(2.55, 1.45, 0.35) : vec3(2.0, 1.82, 1.28);
    emission += hCol * (hRim * 1.05 + 0.10);
  } else if (isHover > 0.68 && partId < 4.5) {
    float hRim = smoothstep(0.82, 0.96, radial);
    emission += vec3(0.85, 0.92, 1.05) * (hRim * 0.65);
  } else if (isHover > 0.42 && partId < 4.5) {
    // Live pre-strike Glacier warning: these downhill valley tiles will be flooded & suppressed!
    float warnPulse = 0.55 + 0.45 * sin(uTime * 6.5 - radial * 4.0);
    float wRim = smoothstep(0.68, 0.96, radial);
    albedo = mix(albedo, vec3(0.10, 0.40, 0.58), 0.45 * warnPulse);
    emission += vec3(0.24, 1.15, 1.55) * (wRim * 0.72 + 0.14) * warnPulse;
  } else if (isHover > 0.22 && partId < 4.5) {
    // Live pre-strike Super-Caldera direct eruption preview: plates blasted by this caldera's boosted eruption!
    float calPulse = 0.55 + 0.45 * sin(uTime * 5.8 - radial * 3.5);
    float cRim = smoothstep(0.70, 0.96, radial);
    albedo = mix(albedo, vec3(0.32, 0.14, 0.05), 0.35 * calPulse);
    emission += vec3(2.15, 1.05, 0.22) * (cRim * 0.62 + 0.10) * calPulse;
  } else if (isHover > 0.10 && partId < 4.5) {
    // Subtler pressurized/warm caldera preview (cap rattled, may need chain assist to erupt)
    float calPulse = 0.55 + 0.45 * sin(uTime * 4.6 - radial * 3.0);
    float cRim = smoothstep(0.76, 0.96, radial);
    emission += vec3(1.15, 0.58, 0.14) * (cRim * 0.38 + 0.04) * calPulse;
  } else if (isHover > 0.03 && partId < 4.5) {
    // Immediate first-hit break preview: plates cracked directly by the meteor impact wave!
    float dPulse = 0.68 + 0.32 * sin(uTime * 5.2 - radial * 2.5);
    float dRim = smoothstep(0.74, 0.96, radial);
    albedo = mix(albedo, vec3(0.36, 0.20, 0.08), 0.24 * dPulse);
    emission += vec3(1.55, 0.86, 0.24) * (dRim * 0.56 + 0.06) * dPulse;
  }

  // 3D Planetary Thermal Heatmap Overlay
  if (uHeatmapActive > 0.5 && heatMapNorm >= 0.0 && partId < 4.5) {
    vec3 hCol = heatmapPalette(heatMapNorm);
    float scan = 0.94 + 0.06 * sin(vObjPos.y * 44.0 - uTime * 3.2);
    float hMix = isToppled > 0.5 ? 0.52 : 0.76;
    albedo = mix(albedo, hCol * scan * 0.74, hMix);
    emission = mix(emission * 0.20, hCol * smoothstep(0.68, 1.0, heatMapNorm) * 0.72 * scan, hMix);
    if (heatMapNorm > 0.90 && outerSeam > 0.15) {
      emission += vec3(1.9, 1.7, 0.85) * outerSeam * 0.85;
    }
  }

  float spec = pow(max(1e-4, dot(N, H)), specPow) * specStr;
  vec3 col = albedo * litEnv + vec3(0.96, 0.97, 1.0) * spec + emission;
  if (atmoOn > 0.5) {
    col += vec3(0.14, 0.40, 0.82) * fresnel * (0.16 + 0.10 * (1.0 - darkPal));
  }

  outColor = vec4(col, 1.0);
}`;

  const ATMO_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
uniform mat4 uView;
uniform mat4 uProj;
uniform float uRadius;
out vec3 vViewPos;
out vec3 vViewNormal;
void main() {
  vec4 vp = uView * vec4(aPos * uRadius, 1.0);
  vViewPos = vp.xyz;
  vViewNormal = normalize(mat3(uView) * aPos);
  gl_Position = uProj * vp;
}`;

  const ATMO_FS = `#version 300 es
precision highp float;
in vec3 vViewPos;
in vec3 vViewNormal;
uniform vec3 uSunDir;
uniform vec4 uFarWaves[12]; // xyz = view-space direction, w = intensity
uniform int uFarCount;
uniform float uTime;
uniform float uAtmoStrength;
out vec4 outColor;

void main() {
  vec3 V = normalize(-vViewPos);
  vec3 N = normalize(vViewNormal);
  // Rendered with FRONT culling (inside of outer atmosphere shell)
  float rim = clamp(1.0 - max(0.0, dot(-N, V)), 1e-4, 1.0);
  float glow = pow(rim, 3.2) * smoothstep(0.0, 0.45, 1.0 - rim);
  float sunBias = 0.62 + 0.38 * max(0.0, dot(normalize(vViewPos.xy + vec2(1e-5)), uSunDir.xy));
  vec3 col = mix(vec3(0.08, 0.32, 0.78), vec3(0.28, 0.72, 1.15), pow(rim, 2.0)) * glow * sunBias * 1.05 * uAtmoStrength;

  // Far-side eruption horizon aurora glow!
  if (uFarCount > 0) {
    vec2 dirXY = normalize(vViewPos.xy + vec2(1e-5));
    float pulse = 0.78 + 0.22 * sin(uTime * 9.5);
    for (int i = 0; i < 12; i++) {
      if (i >= uFarCount) break;
      vec4 fw = uFarWaves[i];
      float a = max(1e-4, dot(dirXY, normalize(fw.xy + vec2(1e-5))));
      float arc = pow(a, 7.0) * pow(rim, 2.2) * fw.w * pulse;
      col += vec3(1.85, 0.68, 0.16) * arc;
    }
  }

  outColor = vec4(col, 1.0);
}`;

  const RIBBON_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec4 aColor;
layout(location = 2) in vec2 aUV; // x: along 0..1, y: across -1..1
uniform mat4 uModel;
uniform mat4 uView;
uniform mat4 uProj;
out vec4 vColor;
out vec2 vUV;
void main() {
  vColor = aColor;
  vUV = aUV;
  gl_Position = uProj * uView * uModel * vec4(aPos, 1.0);
}`;

  const RIBBON_FS = `#version 300 es
precision highp float;
in vec4 vColor;
in vec2 vUV;
uniform float uTime;
out vec4 outColor;
void main() {
  // Soft Gaussian cross-section glow
  float d = abs(vUV.y);
  float core = exp(-d * d * 8.5);
  float halo = exp(-d * d * 2.1) * 0.45;
  // Subtle traveling pulse encoded when alpha >= 0.99 (marker) or smooth continuous line
  float alpha = vColor.a * (core + halo);
  outColor = vec4(vColor.rgb * (core * 1.35 + halo * 0.65), alpha);
}`;

  const PARTICLE_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aCenter;
layout(location = 1) in vec2 aCorner; // -1..1 quad
layout(location = 2) in float aSize;
layout(location = 3) in vec4 aColor;
uniform mat4 uModel;
uniform mat4 uView;
uniform mat4 uProj;
out vec2 vQuad;
out vec4 vColor;
void main() {
  vec4 viewCenter = uView * uModel * vec4(aCenter, 1.0);
  viewCenter.xy += aCorner * aSize;
  vQuad = aCorner;
  vColor = aColor;
  gl_Position = uProj * viewCenter;
}`;

  const PARTICLE_FS = `#version 300 es
precision highp float;
in vec2 vQuad;
in vec4 vColor;
out vec4 outColor;
void main() {
  float r = length(vQuad);
  if (r > 1.0) discard;
  float falloff = pow(max(1.0 - r, 1e-4), 2.1);
  float hotCore = exp(-r * r * 6.5);
  vec3 col = vColor.rgb * (falloff + hotCore * 0.8);
  outColor = vec4(col, vColor.a * falloff);
}`;

  const BRIGHT_FS = `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uTex;
uniform float uThreshold;
uniform float uGain;
out vec4 outColor;
void main() {
  vec3 c = texture(uTex, vUV).rgb;
  // Use max-channel + luma blend so saturated red/orange magma & cyan glaciers bloom vividly!
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float peak = max(c.r, max(c.g, c.b));
  float energy = mix(luma, peak, 0.58);
  float knee = uThreshold * 0.45;
  float soft = clamp((energy - uThreshold + knee) / (2.0 * knee + 1e-5), 0.0, 1.0);
  soft = soft * soft;
  float contrib = max(soft * knee, energy - uThreshold) / max(energy, 1e-4);
  outColor = vec4(c * clamp(contrib * uGain, 0.0, 2.2), 1.0);
}`;

  const BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uTex;
uniform vec2 uStep; // (1/w, 0) or (0, 1/h)
out vec4 outColor;
void main() {
  vec3 sum = texture(uTex, vUV).rgb * 0.227027;
  sum += texture(uTex, vUV + uStep * 1.384615).rgb * 0.316216;
  sum += texture(uTex, vUV - uStep * 1.384615).rgb * 0.316216;
  sum += texture(uTex, vUV + uStep * 3.230769).rgb * 0.070270;
  sum += texture(uTex, vUV - uStep * 3.230769).rgb * 0.070270;
  outColor = vec4(sum, 1.0);
}`;

  const COMPOSITE_FS = `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uScene;
uniform sampler2D uBloomHalf;
uniform sampler2D uBloomQuarter;
uniform float uExposure;
uniform float uBloomStrength;
out vec4 outColor;

vec3 acesFilm(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  vec3 hdr = texture(uScene, vUV).rgb;
  if (uBloomStrength > 0.001) {
    vec3 b1 = texture(uBloomHalf, vUV).rgb;
    vec3 b2 = texture(uBloomQuarter, vUV).rgb;
    hdr += (b1 * 0.65 + b2 * 0.95) * uBloomStrength;
  }

  // Subtle cinematic vignette
  vec2 centered = vUV * 2.0 - 1.0;
  float vig = 1.0 - smoothstep(0.66, 1.46, length(centered)) * 0.30;
  vec3 mapped = acesFilm(hdr * vig * uExposure);
  // Crisp sRGB output
  vec3 srgb = pow(mapped, vec3(1.0 / 2.2));
  outColor = vec4(srgb, 1.0);
}`;

  function startProgram(gl, vsSrc, fsSrc) {
    const vs = gl.createShader(gl.VERTEX_SHADER);
    gl.shaderSource(vs, vsSrc);
    gl.compileShader(vs);
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(fs, fsSrc);
    gl.compileShader(fs);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    return { prog, vs, fs };
  }

  function finishProgram(gl, job) {
    const { prog, vs, fs } = job;
    const ok = gl.getProgramParameter(prog, gl.LINK_STATUS);
    if (!ok) {
      const vsLog = gl.getShaderInfoLog(vs) || '';
      const fsLog = gl.getShaderInfoLog(fs) || '';
      const pLog = gl.getProgramInfoLog(prog) || 'unknown link error';
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.deleteProgram(prog);
      throw new Error(`${pLog} ${vsLog} ${fsLog}`.trim());
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return prog;
  }

  // Deterministic 32x32x32 value-noise volume (uploaded once to GL_TEXTURE_3D)
  const NOISE3D_DATA = (() => {
    const N = 32;
    const arr = new Uint8Array(N * N * N);
    let idx = 0;
    for (let z = 0; z < N; z++) {
      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
          let px = (x * 0.1031) % 1;
          let py = (y * 0.1031) % 1;
          let pz = (z * 0.1031) % 1;
          const d = px * (py + 33.33) + py * (pz + 33.33) + pz * (px + 33.33);
          px += d; py += d; pz += d;
          const h = ((px + py) * pz) % 1;
          const v = h < 0 ? h + 1 : h;
          arr[idx++] = Math.max(0, Math.min(255, Math.round(v * 255)));
        }
      }
    }
    return arr;
  })();

  // Build sculpted 3D planet geometry + CPU ray-triangle pick array + real per-tile peak heights
  function buildPlanetGeometry(planet, params) {
    const MESH = planet.mesh;
    const useGlaciers = !!params.glacierQuench;
    const useCalderas = !!params.superCalderas;

    const verts = [];
    const pickTris = new Array(MESH.count);
    const peakR = new Float32Array(MESH.count);
    peakR.fill(1.0);
    for (let i = 0; i < MESH.count; i++) pickTris[i] = null;

    function pushVert(pos, colPos, norm, uv4, meta4, extra4) {
      verts.push(
        pos[0], pos[1], pos[2],
        colPos[0], colPos[1], colPos[2],
        norm[0], norm[1], norm[2],
        uv4[0], uv4[1], uv4[2], uv4[3],
        meta4[0], meta4[1], meta4[2], meta4[3],
        extra4[0], extra4[1], extra4[2], extra4[3]
      );
    }

    function pushTri(pA, pB, pC, cA, cB, cC, outRef, uvA, uvB, uvC, meta4, extra4, pickList) {
      const e1x = pB[0] - pA[0], e1y = pB[1] - pA[1], e1z = pB[2] - pA[2];
      const e2x = pC[0] - pA[0], e2y = pC[1] - pA[1], e2z = pC[2] - pA[2];
      let nx = e1y * e2z - e1z * e2y;
      let ny = e1z * e2x - e1x * e2z;
      let nz = e1x * e2y - e1y * e2x;
      let flip = false;
      if (nx * outRef[0] + ny * outRef[1] + nz * outRef[2] < 0) {
        nx = -nx; ny = -ny; nz = -nz;
        flip = true;
      }
      const nl = Math.hypot(nx, ny, nz) || 1;
      const n = [nx / nl, ny / nl, nz / nl];
      if (!flip) {
        pushVert(pA, cA, n, uvA, meta4, extra4);
        pushVert(pB, cB, n, uvB, meta4, extra4);
        pushVert(pC, cC, n, uvC, meta4, extra4);
        if (pickList) pickList.push(pA[0], pA[1], pA[2], pB[0], pB[1], pB[2], pC[0], pC[1], pC[2]);
      } else {
        pushVert(pA, cA, n, uvA, meta4, extra4);
        pushVert(pC, cC, n, uvC, meta4, extra4);
        pushVert(pB, cB, n, uvB, meta4, extra4);
        if (pickList) pickList.push(pA[0], pA[1], pA[2], pC[0], pC[1], pC[2], pB[0], pB[1], pB[2]);
      }
    }

    function scaleVec(v, r) {
      return [v[0] * r, v[1] * r, v[2] * r];
    }

    function insetCorner(center, corner, frac, r) {
      const ix = center[0] + (corner[0] - center[0]) * frac;
      const iy = center[1] + (corner[1] - center[1]) * frac;
      const iz = center[2] + (corner[2] - center[2]) * frac;
      const l = Math.hypot(ix, iy, iz) || 1;
      return [(ix / l) * r, (iy / l) * r, (iz / l) * r];
    }

    // Check which ocean corners border land for coastal turquoise bathymetry & foam!
    for (let i = 0; i < MESH.count; i++) {
      const cn = [MESH.nx[i], MESH.ny[i], MESH.nz[i]];
      const corners = MESH.corners[i];
      const nc = corners.length;
      const isCrust = planet.active[i] === 1;
      const eTier = planet.elev[i];
      const isGlac = isCrust && useGlaciers && planet.isGlacier[i] === 1;
      const isCald = isCrust && useCalderas && planet.isCaldera[i] === 1;

      // Per-tile fault basis (tangent frame aligned with faultX/Y/Z)
      const fx = planet.faultX[i], fy = planet.faultY[i], fz = planet.faultZ[i];
      const fl = Math.hypot(fx, fy, fz) || 1;
      const fu = [fx / fl, fy / fl, fz / fl];
      const fv = norm3(
        cn[1] * fu[2] - cn[2] * fu[1],
        cn[2] * fu[0] - cn[0] * fu[2],
        cn[0] * fu[1] - cn[1] * fu[0]
      );

      let maxProj = 0.001;
      const cAlong = new Array(nc);
      const cPerp = new Array(nc);
      for (let c = 0; c < nc; c++) {
        const dx = corners[c][0] - cn[0];
        const dy = corners[c][1] - cn[1];
        const dz = corners[c][2] - cn[2];
        const a = dx * fu[0] + dy * fu[1] + dz * fu[2];
        const p = dx * fv[0] + dy * fv[1] + dz * fv[2];
        cAlong[c] = a; cPerp[c] = p;
        maxProj = Math.max(maxProj, Math.abs(a), Math.abs(p));
      }
      for (let c = 0; c < nc; c++) {
        cAlong[c] /= maxProj;
        cPerp[c] /= maxProj;
      }

      const meta4 = [i, isCrust ? eTier : 0, planet.stress0[i], planet.damp[i]];
      const extra4 = [planet.boundaryType[i], isGlac ? 1 : 0, isCald ? 1 : 0, 0];

      if (!isCrust) {
        // Check if bordering any land tile for bathymetry glow
        const nbrs = MESH.adj[i];
        let touchesLand = 0;
        for (let m = 0; m < nbrs.length; m++) {
          if (planet.active[nbrs[m]]) { touchesLand = 1; break; }
        }
        const oceanExtra = [0, 0, 0, touchesLand ? 0.55 : 0.0];
        const centerP = scaleVec(cn, 1.0);
        for (let c = 0; c < nc; c++) {
          const n = (c + 1) % nc;
          const pA = scaleVec(corners[c], 1.0);
          const pB = scaleVec(corners[n], 1.0);
          // Mark corners facing land slightly stronger
          let eA = 0.0, eB = 0.0;
          if (touchesLand) {
            for (let m = 0; m < nbrs.length; m++) {
              const j = nbrs[m];
              if (!planet.active[j]) continue;
              const dA = dot3(corners[c][0], corners[c][1], corners[c][2], MESH.nx[j], MESH.ny[j], MESH.nz[j]);
              const dB = dot3(corners[n][0], corners[n][1], corners[n][2], MESH.nx[j], MESH.ny[j], MESH.nz[j]);
              if (dA > 0.968) eA = 0.95;
              if (dB > 0.968) eB = 0.95;
            }
          }
          pushTri(
            centerP, pA, pB,
            centerP, pA, pB,
            cn,
            [0.0, 0.0, 0.0, 0.0],
            [1.0, cAlong[c], cPerp[c], 0.0],
            [1.0, cAlong[n], cPerp[n], 0.0],
            meta4,
            [0, 0, 0, touchesLand ? (eA + eB) * 0.5 : 0.0],
            null
          );
        }
        continue;
      }

      const pickList = [];
      const baseR = 0.996;

      // Compute geological mountain-range prominence (visual-only height variety: isolated peaks -> range shoulders -> towering Himalayan spines!)
      const crustNbrs = planet.adjCrust[i] || [];
      let mtnNbrs = 0, hillNbrs = 0;
      for (let m = 0; m < crustNbrs.length; m++) {
        const ne = planet.elev[crustNbrs[m]];
        if (ne === 3) mtnNbrs++;
        else if (ne === 2) hillNbrs++;
      }
      // Mountain tier prominence: 0 (standalone peak) .. 1 (core spine of a mountain chain!)
      const mtnProm = clamp((mtnNbrs * 0.34 + hillNbrs * 0.09) + hash01(i * 17.3 + planet.seed * 0.013) * 0.35, 0, 1);
      const hillProm = clamp((mtnNbrs * 0.26 + hillNbrs * 0.10) + hash01(i * 11.9 + planet.seed * 0.017) * 0.35, 0, 1);

      const rimR = isGlac
        ? (1.066 + mtnProm * 0.016)
        : (eTier === 3 ? (1.058 + mtnProm * 0.024) : eTier === 2 ? (1.040 + hillProm * 0.016) : 1.021);
      // Raised jagged volcanic crater rims when collapsed!
      const colRimR = isGlac ? 1.044 : (eTier === 3 ? 1.046 : eTier === 2 ? 1.034 : 1.024);

      // 1. Beveled cliff skirt connecting ocean base -> tile outer rim
      for (let c = 0; c < nc; c++) {
        const n = (c + 1) % nc;
        const bA = scaleVec(corners[c], baseR);
        const bB = scaleVec(corners[n], baseR);
        const tA = insetCorner(cn, corners[c], 0.965, rimR);
        const tB = insetCorner(cn, corners[n], 0.965, rimR);
        const jagA = (hash01(i * 31.7 + c * 13.1) - 0.5) * 0.008;
        const jagB = (hash01(i * 31.7 + n * 13.1) - 0.5) * 0.008;
        const ctA = insetCorner(cn, corners[c], 0.965, colRimR + jagA);
        const ctB = insetCorner(cn, corners[n], 0.965, colRimR + jagB);
        const outDir = norm3(
          (corners[c][0] + corners[n][0]) * 0.5 - cn[0],
          (corners[c][1] + corners[n][1]) * 0.5 - cn[1],
          (corners[c][2] + corners[n][2]) * 0.5 - cn[2]
        );
        pushTri(bA, bB, tB, bA, bB, ctB, outDir,
          [1.0, cAlong[c], cPerp[c], 2.0],
          [1.0, cAlong[n], cPerp[n], 2.0],
          [0.97, cAlong[n] * 0.97, cPerp[n] * 0.97, 2.0],
          meta4, extra4, pickList);
        pushTri(bA, tB, tA, bA, ctB, ctA, outDir,
          [1.0, cAlong[c], cPerp[c], 2.0],
          [0.97, cAlong[n] * 0.97, cPerp[n] * 0.97, 2.0],
          [0.97, cAlong[c] * 0.97, cPerp[c] * 0.97, 2.0],
          meta4, extra4, pickList);
      }

      // 2. Clean sculptural geometric silhouettes (with sculpted concave 3D crater bowls when collapsed!)
      if (isGlac) {
        // Crisp crystalline faceted ice peak cradling a luminous sunken mirror summit tarn; shatters into jagged ice-rimmed basin!
        const lakeFrac = 0.52;
        const rimIceR = 1.106 + mtnProm * 0.036;
        peakR[i] = rimIceR;
        const lakeR = rimIceR - 0.014;
        const colIceRim = 1.048;
        const colLakeR = 1.006;
        const lakeCenter = scaleVec(cn, lakeR);
        const colLakeCenter = scaleVec(cn, colLakeR);

        for (let c = 0; c < nc; c++) {
          const n = (c + 1) % nc;
          const jagA = (hash01(i * 31.7 + c * 13.1) - 0.5) * 0.008;
          const jagB = (hash01(i * 31.7 + n * 13.1) - 0.5) * 0.008;
          const oA = insetCorner(cn, corners[c], 0.965, rimR);
          const oB = insetCorner(cn, corners[n], 0.965, rimR);
          const rA = insetCorner(cn, corners[c], lakeFrac, rimIceR);
          const rB = insetCorner(cn, corners[n], lakeFrac, rimIceR);
          const coA = insetCorner(cn, corners[c], 0.965, colRimR + jagA);
          const coB = insetCorner(cn, corners[n], 0.965, colRimR + jagB);
          const crA = insetCorner(cn, corners[c], lakeFrac, colIceRim + jagA * 1.4);
          const crB = insetCorner(cn, corners[n], lakeFrac, colIceRim + jagB * 1.4);

          // Clean faceted glacial crystal slopes
          pushTri(oA, oB, rB, coA, coB, crB, cn,
            [0.97, cAlong[c] * 0.97, cPerp[c] * 0.97, 1.0],
            [0.97, cAlong[n] * 0.97, cPerp[n] * 0.97, 1.0],
            [lakeFrac, cAlong[n] * lakeFrac, cPerp[n] * lakeFrac, 1.0],
            meta4, extra4, pickList);
          pushTri(oA, rB, rA, coA, crB, crA, cn,
            [0.97, cAlong[c] * 0.97, cPerp[c] * 0.97, 1.0],
            [lakeFrac, cAlong[n] * lakeFrac, cPerp[n] * lakeFrac, 1.0],
            [lakeFrac, cAlong[c] * lakeFrac, cPerp[c] * lakeFrac, 1.0],
            meta4, extra4, pickList);

          // Recessed bright mirror summit lake (partId = 3)
          pushTri(lakeCenter, rA, rB, colLakeCenter, crA, crB, cn,
            [0.0, 0.0, 0.0, 3.0],
            [lakeFrac, cAlong[c] * lakeFrac, cPerp[c] * lakeFrac, 3.0],
            [lakeFrac, cAlong[n] * lakeFrac, cPerp[n] * lakeFrac, 3.0],
            meta4, extra4, pickList);
        }
      } else if (isCald) {
        // Full-hexagon borderless churning molten lava lake (gently concave inside the hex!)
        peakR[i] = rimR;
        const lavaCenter = scaleVec(cn, rimR - 0.012);
        const colCenter = scaleVec(cn, colRimR - 0.008);
        for (let c = 0; c < nc; c++) {
          const n = (c + 1) % nc;
          const jagA = (hash01(i * 31.7 + c * 13.1) - 0.5) * 0.008;
          const jagB = (hash01(i * 31.7 + n * 13.1) - 0.5) * 0.008;
          const oA = insetCorner(cn, corners[c], 0.965, rimR);
          const oB = insetCorner(cn, corners[n], 0.965, rimR);
          const coA = insetCorner(cn, corners[c], 0.965, colRimR + jagA);
          const coB = insetCorner(cn, corners[n], 0.965, colRimR + jagB);
          pushTri(lavaCenter, oA, oB, colCenter, coA, coB, cn,
            [0.0, 0.0, 0.0, 4.0],
            [0.97, cAlong[c] * 0.97, cPerp[c] * 0.97, 4.0],
            [0.97, cAlong[n] * 0.97, cPerp[n] * 0.97, 4.0],
            meta4, extra4, pickList);
        }
      } else if (eTier === 3) {
        // Multi-height alpine peaks that shatter into deep concave volcanic caldera pits with raised jagged rims!
        const apexR = 1.102 + mtnProm * 0.084;
        peakR[i] = apexR;
        const jA = (hash01(i * 19.3 + 2.1) - 0.5) * 0.014;
        const jB = (hash01(i * 29.7 + 4.3) - 0.5) * 0.014;
        const apexDir = norm3(cn[0] + fu[0] * jA + fv[0] * jB,
                              cn[1] + fu[1] * jA + fv[1] * jB,
                              cn[2] + fu[2] * jA + fv[2] * jB);
        const apexP = scaleVec(apexDir, apexR);
        const midFrac = 0.54;
        const colPitWallR = 1.008;
        const colCenter = scaleVec(cn, 1.001);

        for (let c = 0; c < nc; c++) {
          const n = (c + 1) % nc;
          const jagA = (hash01(i * 31.7 + c * 13.1) - 0.5) * 0.008;
          const jagB = (hash01(i * 31.7 + n * 13.1) - 0.5) * 0.008;
          const oA = insetCorner(cn, corners[c], 0.965, rimR);
          const oB = insetCorner(cn, corners[n], 0.965, rimR);
          // Intact mid-slope vertices lie cleanly on the mountain cone so intact mountains look identical!
          const mA = [oA[0] + (apexP[0] - oA[0]) * (1.0 - midFrac), oA[1] + (apexP[1] - oA[1]) * (1.0 - midFrac), oA[2] + (apexP[2] - oA[2]) * (1.0 - midFrac)];
          const mB = [oB[0] + (apexP[0] - oB[0]) * (1.0 - midFrac), oB[1] + (apexP[1] - oB[1]) * (1.0 - midFrac), oB[2] + (apexP[2] - oB[2]) * (1.0 - midFrac)];
          // Collapsed vertices form a dramatic raised crater lip -> steep concave pit wall -> deep sunken floor!
          const coA = insetCorner(cn, corners[c], 0.965, colRimR + jagA);
          const coB = insetCorner(cn, corners[n], 0.965, colRimR + jagB);
          const cmA = insetCorner(cn, corners[c], midFrac, colPitWallR);
          const cmB = insetCorner(cn, corners[n], midFrac, colPitWallR);

          pushTri(oA, oB, mB, coA, coB, cmB, cn,
            [0.97, cAlong[c] * 0.97, cPerp[c] * 0.97, 1.0],
            [0.97, cAlong[n] * 0.97, cPerp[n] * 0.97, 1.0],
            [midFrac, cAlong[n] * midFrac, cPerp[n] * midFrac, 1.0],
            meta4, extra4, pickList);
          pushTri(oA, mB, mA, coA, cmB, cmA, cn,
            [0.97, cAlong[c] * 0.97, cPerp[c] * 0.97, 1.0],
            [midFrac, cAlong[n] * midFrac, cPerp[n] * midFrac, 1.0],
            [midFrac, cAlong[c] * midFrac, cPerp[c] * midFrac, 1.0],
            meta4, extra4, pickList);
          pushTri(apexP, mA, mB, colCenter, cmA, cmB, cn,
            [0.0, 0.0, 0.0, 1.0],
            [midFrac, cAlong[c] * midFrac, cPerp[c] * midFrac, 1.0],
            [midFrac, cAlong[n] * midFrac, cPerp[n] * midFrac, 1.0],
            meta4, extra4, pickList);
        }
      } else {
        // Stepped Hill terrace or sleek Plain -> caves into a real concave hexagonal blast crater!
        const outerFrac = eTier === 2 ? 0.64 : 0.72;
        const platR = eTier === 2 ? (1.056 + hillProm * 0.022) : 1.026;
        const colPlatR = eTier === 2 ? 1.011 : 1.008;
        const centerR = eTier === 2 ? platR + 0.005 : 1.027;
        peakR[i] = centerR;
        const colCenter = scaleVec(cn, eTier === 2 ? 1.002 : 1.003);

        for (let c = 0; c < nc; c++) {
          const n = (c + 1) % nc;
          const jagA = (hash01(i * 31.7 + c * 13.1) - 0.5) * 0.006;
          const jagB = (hash01(i * 31.7 + n * 13.1) - 0.5) * 0.006;
          const oA = insetCorner(cn, corners[c], 0.965, rimR);
          const oB = insetCorner(cn, corners[n], 0.965, rimR);
          const iA = insetCorner(cn, corners[c], outerFrac, platR);
          const iB = insetCorner(cn, corners[n], outerFrac, platR);
          const coA = insetCorner(cn, corners[c], 0.965, colRimR + jagA);
          const coB = insetCorner(cn, corners[n], 0.965, colRimR + jagB);
          const ciA = insetCorner(cn, corners[c], outerFrac, colPlatR);
          const ciB = insetCorner(cn, corners[n], outerFrac, colPlatR);

          pushTri(oA, oB, iB, coA, coB, ciB, cn,
            [0.97, cAlong[c] * 0.97, cPerp[c] * 0.97, 1.0],
            [0.97, cAlong[n] * 0.97, cPerp[n] * 0.97, 1.0],
            [outerFrac, cAlong[n] * outerFrac, cPerp[n] * outerFrac, 1.0],
            meta4, extra4, pickList);
          pushTri(oA, iB, iA, coA, ciB, ciA, cn,
            [0.97, cAlong[c] * 0.97, cPerp[c] * 0.97, 1.0],
            [outerFrac, cAlong[n] * outerFrac, cPerp[n] * outerFrac, 1.0],
            [outerFrac, cAlong[c] * outerFrac, cPerp[c] * outerFrac, 1.0],
            meta4, extra4, pickList);

          const pC = scaleVec(cn, centerR);
          pushTri(pC, iA, iB, colCenter, ciA, ciB, cn,
            [0.0, 0.0, 0.0, 1.0],
            [outerFrac, cAlong[c] * outerFrac, cPerp[c] * outerFrac, 1.0],
            [outerFrac, cAlong[n] * outerFrac, cPerp[n] * outerFrac, 1.0],
            meta4, extra4, pickList);
        }
      }

      pickTris[i] = new Float32Array(pickList);
    }

    return { data: new Float32Array(verts), vertCount: verts.length / 21, pickTris, peakR };
  }

  function create(canvas, MESH, options) {
    const opts = options || {};
    let gl = null;
    try {
      gl = canvas.getContext('webgl2', {
        alpha: false,
        antialias: false, // MSAA handled cleanly in HDR offscreen FBO
        depth: true,
        powerPreference: 'high-performance',
      });
    } catch (_) {
      return null;
    }
    if (!gl) return null;

    let extColorFloat = gl.getExtension('EXT_color_buffer_float');
    let extParallel = gl.getExtension('KHR_parallel_shader_compile');
    let hasHDR = !!extColorFloat;
    let usePostFX = true;
    let contextLost = false;
    let ready = false;
    let initFailed = false;
    let pendingJobs = null;
    const asyncCompile = !!opts.asyncCompile;

    const isSmallOrTouch = (typeof window !== 'undefined') &&
      ((window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || window.innerWidth < 800);
    let adaptiveScale = 1.0;
    let frameTimes = [];
    let maxParticleCap = isSmallOrTouch ? 240 : 600;

    // Reusable matrices & buffers (zero GC churn!)
    const matModel = new Float32Array(16);
    const matView = new Float32Array(16);
    const matProj = new Float32Array(16);
    const viewModelRot3 = new Float32Array(9);
    const invRot3 = new Float32Array(9);
    const stateData = new Float32Array(256 * 3 * 4); // 256 x 3 RGBA32F
    const farWavesData = new Float32Array(12 * 4);
    const SUN_VIEW = norm3(-0.55, 0.52, 0.72);

    // Dynamic ribbon & particle buffers
    const MAX_RIBBON_VERTS = 18000;
    const ribbonBuf = new Float32Array(MAX_RIBBON_VERTS * 9); // pos3 + col4 + uv2
    let ribbonVertCount = 0;

    const MAX_PART_VERTS = 680 * 6;
    const partBuf = new Float32Array(MAX_PART_VERTS * 10); // center3 + corner2 + size1 + col4
    let partVertCount = 0;

    let programs = {};
    let planetVAO = null, planetVBO = null, planetVertCount = 0;
    let pickTris = new Array(MESH.count);
    let tilePeakR = new Float32Array(MESH.count);
    tilePeakR.fill(1.025);
    let atmoVAO = null, atmoVBO = null, atmoIBO = null, atmoIdxCount = 0;
    let ribbonVAO = null, ribbonVBO = null;
    let partVAO = null, partVBO = null;
    let emptyVAO = null;
    let stateTex = null;
    let noiseTex = null;

    // Offscreen HDR / Bloom FBOs
    let fbW = 1, fbH = 1, b1W = 1, b1H = 1, b2W = 1, b2H = 1;
    let fboMSAA = null, rbMSAAColor = null, rbMSAADepth = null;
    let fboScene = null, texScene = null, rbSceneDepth = null;
    let fboBloomA = null, texBloomA = null, fboBloomB = null, texBloomB = null;
    let fboBloomC = null, texBloomC = null, fboBloomD = null, texBloomD = null;
    let usingMSAA = false;

    let cssW = 800, cssH = 500, baseCamDist = 4.35, camDist = 4.35, lastZoomFactor = 1.0;
    const fovRad = (32 * Math.PI) / 180;
    let lastPlanetRef = null;
    let lastMeshKey = '';
    let lastPreviewKey = '';
    let glacierPreviews = new Map(); // glacierTile -> { edges, tiles }
    let calderaPreviews = new Map(); // calderaTile -> { targets, reach }
    const floodWarnMask = new Uint8Array(MESH.count);
    const calderaWarnMask = new Uint8Array(MESH.count); // 0=none, 1=warm, 2=direct crack
    const directBreakMask = new Uint8Array(MESH.count); // immediate generation-0 cracked plates

    function matchesLegendFilter(planet, params, i, filter) {
      if (!filter) return false;
      const isCrust = planet.active[i] === 1;
      if (filter === 'ocean') return !isCrust;
      if (!isCrust) return false;
      const isGlac = !!params.glacierQuench && planet.isGlacier[i] === 1;
      const isCald = !!params.superCalderas && planet.isCaldera[i] === 1;
      if (filter === 'caldera') return isCald;
      if (filter === 'glacier') return isGlac;
      if (filter === 'mountain') return planet.elev[i] === 3 && !isGlac;
      if (filter === 'hill') return planet.elev[i] === 2 && !isCald;
      if (filter === 'plain') return planet.elev[i] === 1 && !isCald && planet.damp[i] < 0.35;
      if (filter === 'magma') return !isGlac && (planet.boundaryType[i] === 2 || planet.stress0[i] >= 0.64);
      if (filter === 'ash') return planet.damp[i] >= 0.28;
      return false;
    }

    // Exact direct-strike energy estimate matching sim.js generation-0 physics for truthful previews!
    function estimateDirectStrikeEnergy(planet, params, src, tg) {
      const eCfg = (root.TectonicSim && root.TectonicSim.ELEV_CFG)
        ? root.TectonicSim.ELEV_CFG
        : { plainReach: 1.36, plainPower: 1.24, hillReach: 1.18, hillPower: 1.16, mtnReach: 1.0, mtnPower: 1.16, slopeDown: 0.44, slopeUp: 0.82, plainFlatBoost: 1.32 };
      const useElev = !!params.elevationPhysics;
      const useDir = !!params.directionalFaults;
      const useGlac = !!params.glacierQuench;
      const srcElev = planet.elev[src];

      let maxR, power;
      if (useGlac && planet.isGlacier[src]) {
        maxR = params.blastRadius * 0.85;
        power = params.blastPower * params.strikeBoost * 0.55;
      } else {
        const reachMult = useElev
          ? (srcElev === 1 ? eCfg.plainReach : srcElev === 2 ? eCfg.hillReach : eCfg.mtnReach)
          : 1.12;
        const pwrBase = useElev
          ? (srcElev === 1 ? eCfg.plainPower : srcElev === 2 ? eCfg.hillPower : eCfg.mtnPower)
          : (0.75 + 0.35 * srcElev);
        maxR = params.blastRadius * reachMult;
        power = params.blastPower * params.strikeBoost * pwrBase;
      }

      if (tg.units > maxR) return 0;
      const u = tg.units / maxR;
      const falloff = Math.max(0.15, 1.0 - 0.78 * u * u);
      const ashFactor = 1.0 - params.dampStrength * tg.ashDamp * 0.78;
      const oceanFactor = 1.0 - params.oceanDamp * tg.oceanCross;
      const dirMult = useDir ? (0.32 + 1.18 * tg.faultAlign * tg.faultAlign) : 1.0;

      let topoMult = 1.0;
      if (useElev) {
        const deltaE = srcElev - planet.elev[tg.j];
        if (deltaE > 0) topoMult = 1.0 + eCfg.slopeDown * deltaE;
        else if (deltaE < 0) topoMult = 1.0 / (1.0 + eCfg.slopeUp * (-deltaE) * (-deltaE));
        else if (srcElev === 1 && planet.elev[tg.j] === 1) topoMult = eCfg.plainFlatBoost;
      }

      return power * falloff * ashFactor * oceanFactor * dirMult * topoMult * 0.56;
    }

    function curTileSurfaceR(idx, simState) {
      if (simState && (simState.toppled[idx] || simState.glacierRuptured[idx])) {
        return 1.052;
      }
      return tilePeakR[idx] || 1.025;
    }

    // Smoothly drape ribbons & rings over local terrain peaks (zero tall-mountain clipping!)
    function sampleTerrainR(ux, uy, uz, candidates, clearance, simState) {
      let maxElev = 1.024;
      if (candidates) {
        for (let k = 0; k < candidates.length; k++) {
          const t = candidates[k];
          const tr = curTileSurfaceR(t, simState);
          if (tr <= maxElev) continue;
          const d = ux * MESH.nx[t] + uy * MESH.ny[t] + uz * MESH.nz[t];
          if (d <= 0.952) continue;
          const w = clamp((d - 0.952) / (0.992 - 0.952), 0, 1);
          const s = w * w * (3 - 2 * w);
          const eff = 1.024 + (tr - 1.024) * s;
          if (eff > maxElev) maxElev = eff;
        }
      }
      return maxElev + clearance;
    }

    function gatherLocalCandidates(planet, centerIdx, maxUnits) {
      const list = [centerIdx];
      const tgs = planet.waveTargets[centerIdx];
      if (tgs) {
        const lim = maxUnits + 1.25;
        for (let k = 0; k < tgs.length; k++) {
          if (tgs[k].units <= lim) list.push(tgs[k].j);
        }
      }
      return list;
    }

    function buildFeaturePreviews(planet, params) {
      glacierPreviews = new Map();
      const glacs = planet.glacierTiles || [];
      for (let g = 0; g < glacs.length; g++) {
        const start = glacs[g];
        const visited = new Uint8Array(planet.count);
        const edges = [];
        const tiles = [];
        visited[start] = 1;
        const q = [{ tile: start, depth: 0 }];
        while (q.length > 0) {
          const item = q.shift();
          if (item.depth >= 4) continue;
          const src = item.tile;
          const srcE = planet.elev[src];
          const nbrs = planet.adjCrust[src] || [];
          for (let m = 0; m < nbrs.length; m++) {
            const j = nbrs[m];
            if (visited[j]) continue;
            const dstE = planet.elev[j];
            if (dstE > srcE) continue;
            if (item.depth === 0 && dstE === srcE && srcE >= 2) continue;
            visited[j] = 1;
            edges.push({ from: src, to: j, depth: item.depth + 1 });
            tiles.push(j);
            q.push({ tile: j, depth: item.depth + 1 });
          }
        }
        glacierPreviews.set(start, { edges, tiles });
      }

      // Super-Caldera eruption blast previews (strongest directional blast targets within caldera reach)
      calderaPreviews = new Map();
      const calds = planet.calderaTiles || [];
      const eCfg = (root.TectonicSim && root.TectonicSim.ELEV_CFG)
        ? root.TectonicSim.ELEV_CFG
        : { plainReach: 1.36, hillReach: 1.18, mtnReach: 1.0 };
      for (let c = 0; c < calds.length; c++) {
        const cTile = calds[c];
        const e = planet.elev[cTile];
        const reachMult = params.elevationPhysics
          ? (e === 1 ? eCfg.plainReach : e === 2 ? eCfg.hillReach : eCfg.mtnReach)
          : 1.0;
        const maxR = params.blastRadius * reachMult;
        const raw = planet.waveTargets[cTile] || [];
        const targets = [];
        for (let k = 0; k < raw.length; k++) {
          const tg = raw[k];
          if (tg.units > maxR) continue;
          const dirFactor = params.directionalFaults ? (0.32 + 1.18 * tg.faultAlign * tg.faultAlign) : 1.0;
          const weight = dirFactor * (1.0 - 0.55 * (tg.units / maxR)) * (1.0 - 0.7 * tg.oceanCross);
          if (weight > 0.38) targets.push({ tile: tg.j, units: tg.units, weight });
        }
        targets.sort((a, b) => b.weight - a.weight);
        calderaPreviews.set(cTile, { targets: targets.slice(0, 14), reach: maxR });
      }
    }

    function destroyFBOs() {
      [fboMSAA, fboScene, fboBloomA, fboBloomB, fboBloomC, fboBloomD].forEach((f) => f && gl.deleteFramebuffer(f));
      [rbMSAAColor, rbMSAADepth, rbSceneDepth].forEach((r) => r && gl.deleteRenderbuffer(r));
      [texScene, texBloomA, texBloomB, texBloomC, texBloomD].forEach((t) => t && gl.deleteTexture(t));
      fboMSAA = fboScene = fboBloomA = fboBloomB = fboBloomC = fboBloomD = null;
      rbMSAAColor = rbMSAADepth = rbSceneDepth = null;
      texScene = texBloomA = texBloomB = texBloomC = texBloomD = null;
      usingMSAA = false;
    }

    function makeColorTex(w, h, internalFmt, filter) {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, internalFmt, w, h, 0, gl.RGBA, internalFmt === gl.RGBA16F ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return tex;
    }

    function buildFBOs(w, h) {
      destroyFBOs();
      fbW = Math.max(2, w | 0);
      fbH = Math.max(2, h | 0);
      b1W = Math.max(2, (fbW >> 1));
      b1H = Math.max(2, (fbH >> 1));
      b2W = Math.max(2, (fbW >> 2));
      b2H = Math.max(2, (fbH >> 2));

      const fmt = hasHDR ? gl.RGBA16F : gl.RGBA8;
      usePostFX = true;

      try {
        // Resolve scene FBO
        texScene = makeColorTex(fbW, fbH, fmt, gl.LINEAR);
        fboScene = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fboScene);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texScene, 0);

        const maxSamples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) || 0);
        if (maxSamples >= 2) {
          rbMSAAColor = gl.createRenderbuffer();
          gl.bindRenderbuffer(gl.RENDERBUFFER, rbMSAAColor);
          gl.renderbufferStorageMultisample(gl.RENDERBUFFER, maxSamples, fmt, fbW, fbH);

          rbMSAADepth = gl.createRenderbuffer();
          gl.bindRenderbuffer(gl.RENDERBUFFER, rbMSAADepth);
          gl.renderbufferStorageMultisample(gl.RENDERBUFFER, maxSamples, gl.DEPTH_COMPONENT24, fbW, fbH);

          fboMSAA = gl.createFramebuffer();
          gl.bindFramebuffer(gl.FRAMEBUFFER, fboMSAA);
          gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rbMSAAColor);
          gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rbMSAADepth);
          if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) {
            usingMSAA = true;
          } else {
            gl.deleteFramebuffer(fboMSAA); fboMSAA = null;
            gl.deleteRenderbuffer(rbMSAAColor); rbMSAAColor = null;
            gl.deleteRenderbuffer(rbMSAADepth); rbMSAADepth = null;
          }
        }

        if (!usingMSAA) {
          rbSceneDepth = gl.createRenderbuffer();
          gl.bindRenderbuffer(gl.RENDERBUFFER, rbSceneDepth);
          gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, fbW, fbH);
          gl.bindFramebuffer(gl.FRAMEBUFFER, fboScene);
          gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rbSceneDepth);
        }

        gl.bindFramebuffer(gl.FRAMEBUFFER, fboScene);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('scene FBO incomplete');

        // Bloom ping-pong half & quarter res
        function mkBloom(bw, bh) {
          const tex = makeColorTex(bw, bh, fmt, gl.LINEAR);
          const fbo = gl.createFramebuffer();
          gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
          if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('bloom FBO incomplete');
          gl.viewport(0, 0, bw, bh);
          gl.clearColor(0, 0, 0, 1);
          gl.clear(gl.COLOR_BUFFER_BIT);
          return { tex, fbo };
        }
        const a = mkBloom(b1W, b1H); texBloomA = a.tex; fboBloomA = a.fbo;
        const b = mkBloom(b1W, b1H); texBloomB = b.tex; fboBloomB = b.fbo;
        const c = mkBloom(b2W, b2H); texBloomC = c.tex; fboBloomC = c.fbo;
        const d = mkBloom(b2W, b2H); texBloomD = d.tex; fboBloomD = d.fbo;
      } catch (_) {
        destroyFBOs();
        usePostFX = false;
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    function beginShaderCompile() {
      // Kick off all 8 shader compiles & links in parallel (non-blocking when KHR_parallel_shader_compile is available!)
      pendingJobs = {
        sky: startProgram(gl, FS_QUAD_VS, SKY_FS),
        planet: startProgram(gl, PLANET_VS, PLANET_FS),
        atmo: startProgram(gl, ATMO_VS, ATMO_FS),
        ribbon: startProgram(gl, RIBBON_VS, RIBBON_FS),
        particle: startProgram(gl, PARTICLE_VS, PARTICLE_FS),
        bright: startProgram(gl, FS_QUAD_VS, BRIGHT_FS),
        blur: startProgram(gl, FS_QUAD_VS, BLUR_FS),
        composite: startProgram(gl, FS_QUAD_VS, COMPOSITE_FS),
      };
    }

    function finalizeGLResources() {
      const jobs = pendingJobs;
      pendingJobs = null;
      if (!jobs) return;
      programs = {
        sky: finishProgram(gl, jobs.sky),
        planet: finishProgram(gl, jobs.planet),
        atmo: finishProgram(gl, jobs.atmo),
        ribbon: finishProgram(gl, jobs.ribbon),
        particle: finishProgram(gl, jobs.particle),
        bright: finishProgram(gl, jobs.bright),
        blur: finishProgram(gl, jobs.blur),
        composite: finishProgram(gl, jobs.composite),
      };

      // Cache uniform locations
      const cache = (p, names) => {
        const u = {};
        names.forEach((n) => { u[n] = gl.getUniformLocation(p, n); });
        return u;
      };
      programs.skyU = cache(programs.sky, ['uInvRot', 'uAspectTan', 'uTime', 'uSunDir', 'uSkyDim']);
      programs.planetU = cache(programs.planet, [
        'uModel', 'uView', 'uProj', 'uViewModelRot', 'uStateTex', 'uNoiseTex', 'uTime', 'uSunDir',
        'uDirectionalFaults', 'uHeatmapActive', 'uShowBestGhost', 'uPostRunDone',
        'uVisA', 'uVisB', 'uVisC',
      ]);
      programs.atmoU = cache(programs.atmo, ['uView', 'uProj', 'uRadius', 'uSunDir', 'uFarWaves', 'uFarCount', 'uTime', 'uAtmoStrength']);
      programs.ribbonU = cache(programs.ribbon, ['uModel', 'uView', 'uProj', 'uTime']);
      programs.partU = cache(programs.particle, ['uModel', 'uView', 'uProj']);
      programs.brightU = cache(programs.bright, ['uTex', 'uThreshold', 'uGain']);
      programs.blurU = cache(programs.blur, ['uTex', 'uStep']);
      programs.compU = cache(programs.composite, ['uScene', 'uBloomHalf', 'uBloomQuarter', 'uExposure', 'uBloomStrength']);

      emptyVAO = gl.createVertexArray();

      // Dynamic state texture (256 x 3 RGBA32F, NEAREST)
      stateTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, stateTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 256, 3, 0, gl.RGBA, gl.FLOAT, stateData);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      // Static 32x32x32 hardware-trilinear value noise texture
      noiseTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_3D, noiseTex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, 32, 32, 32, 0, gl.RED, gl.UNSIGNED_BYTE, NOISE3D_DATA);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.REPEAT);
      gl.bindTexture(gl.TEXTURE_3D, null);

      // Atmosphere sphere
      const sp = makeUnitSphereMesh(24, 42);
      atmoVAO = gl.createVertexArray();
      gl.bindVertexArray(atmoVAO);
      atmoVBO = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, atmoVBO);
      gl.bufferData(gl.ARRAY_BUFFER, sp.positions, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      atmoIBO = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, atmoIBO);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, sp.indices, gl.STATIC_DRAW);
      atmoIdxCount = sp.indices.length;

      // Ribbon dynamic VAO
      ribbonVAO = gl.createVertexArray();
      gl.bindVertexArray(ribbonVAO);
      ribbonVBO = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, ribbonVBO);
      gl.bufferData(gl.ARRAY_BUFFER, ribbonBuf.byteLength, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 36, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 36, 12);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 36, 28);

      // Particle dynamic VAO
      partVAO = gl.createVertexArray();
      gl.bindVertexArray(partVAO);
      partVBO = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, partVBO);
      gl.bufferData(gl.ARRAY_BUFFER, partBuf.byteLength, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 40, 12);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 40, 20);
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 40, 24);

      gl.bindVertexArray(null);
      buildFBOs(canvas.width || 800, canvas.height || 500);
      ready = true;
      if (rendererApi) {
        rendererApi.isHDR = hasHDR;
        rendererApi.label = usePostFX ? (hasHDR ? 'WebGL2 HDR' : 'WebGL2 Bloom') : 'WebGL2 Direct';
      }
    }

    function initGLResources() {
      beginShaderCompile();
      finalizeGLResources();
    }

    function pollReady() {
      if (ready) return true;
      if (initFailed || contextLost || !pendingJobs) return false;
      if (extParallel) {
        for (const k of Object.keys(pendingJobs)) {
          if (!gl.getProgramParameter(pendingJobs[k].prog, extParallel.COMPLETION_STATUS_KHR)) {
            return false;
          }
        }
      }
      try {
        finalizeGLResources();
        if (typeof opts.onReady === 'function') opts.onReady();
        return true;
      } catch (err) {
        console.warn('[TectonicGLRenderer] Async shader init failed, staying on Canvas 2D:', err);
        initFailed = true;
        ready = false;
        pendingJobs = null;
        return false;
      }
    }

    function uploadPlanetMesh(planet, params) {
      const built = buildPlanetGeometry(planet, params);
      pickTris = built.pickTris;
      tilePeakR = built.peakR;
      planetVertCount = built.vertCount;

      if (!planetVAO) {
        planetVAO = gl.createVertexArray();
        planetVBO = gl.createBuffer();
      }
      gl.bindVertexArray(planetVAO);
      gl.bindBuffer(gl.ARRAY_BUFFER, planetVBO);
      gl.bufferData(gl.ARRAY_BUFFER, built.data, gl.STATIC_DRAW);
      const stride = 21 * 4;
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 24);
      gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, stride, 36);
      gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.FLOAT, false, stride, 52);
      gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 4, gl.FLOAT, false, stride, 68);
      gl.bindVertexArray(null);
    }

    let rendererApi = null;

    try {
      if (asyncCompile) {
        beginShaderCompile();
      } else {
        initGLResources();
      }
    } catch (err) {
      console.warn('[TectonicGLRenderer] Init failed, falling back to Canvas 2D:', err);
      return null;
    }

    function resetHandlesOnLoss() {
      ready = false;
      pendingJobs = null;
      programs = {};
      planetVAO = null; planetVBO = null; planetVertCount = 0;
      atmoVAO = null; atmoVBO = null; atmoIBO = null; atmoIdxCount = 0;
      ribbonVAO = null; ribbonVBO = null;
      partVAO = null; partVBO = null;
      emptyVAO = null;
      stateTex = null;
      noiseTex = null;
      fboMSAA = fboScene = fboBloomA = fboBloomB = fboBloomC = fboBloomD = null;
      rbMSAAColor = rbMSAADepth = rbSceneDepth = null;
      texScene = texBloomA = texBloomB = texBloomC = texBloomD = null;
      usingMSAA = false;
      lastMeshKey = '';
      lastPreviewKey = '';
    }

    // Context-loss recovery & live Canvas 2D fallback hooks
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      contextLost = true;
      resetHandlesOnLoss();
      if (typeof opts.onContextLost === 'function') opts.onContextLost();
    });
    canvas.addEventListener('webglcontextrestored', () => {
      try {
        resetHandlesOnLoss();
        extColorFloat = gl.getExtension('EXT_color_buffer_float');
        extParallel = gl.getExtension('KHR_parallel_shader_compile');
        hasHDR = !!extColorFloat;
        usePostFX = true;
        initFailed = false;
        initGLResources();
        contextLost = false;
        if (typeof opts.onContextRestored === 'function') opts.onContextRestored();
      } catch (err) {
        console.warn('[TectonicGLRenderer] Restore failed, staying on Canvas 2D fallback:', err);
        contextLost = true;
      }
    });

    function resize(w, h) {
      cssW = Math.max(1, w);
      cssH = Math.max(1, h);
      const baseDpr = isSmallOrTouch ? Math.min(window.devicePixelRatio || 1, 1.5) : Math.min(window.devicePixelRatio || 1, 2.0);
      const effDpr = baseDpr * adaptiveScale;
      const pw = Math.max(2, Math.round(cssW * effDpr));
      const ph = Math.max(2, Math.round(cssH * effDpr));
      canvas.width = pw;
      canvas.height = ph;
      const aspect = cssW / cssH;
      baseCamDist = aspect >= 1.0 ? 4.35 : 4.35 / Math.max(0.68, aspect);
      camDist = baseCamDist * lastZoomFactor;
      if (ready && !contextLost) buildFBOs(pw, ph);
    }

    // --- Volumetric Ribbon Builder Helpers ---
    function pushRibbonVert(x, y, z, r, g, b, a, u, v) {
      if (ribbonVertCount >= MAX_RIBBON_VERTS) return;
      const o = ribbonVertCount * 9;
      ribbonBuf[o] = x; ribbonBuf[o + 1] = y; ribbonBuf[o + 2] = z;
      ribbonBuf[o + 3] = r; ribbonBuf[o + 4] = g; ribbonBuf[o + 5] = b; ribbonBuf[o + 6] = a;
      ribbonBuf[o + 7] = u; ribbonBuf[o + 8] = v;
      ribbonVertCount++;
    }

    function addRibbonQuad(p0, p1, halfW0, halfW1, col0, col1, u0, u1) {
      if (ribbonVertCount + 6 > MAX_RIBBON_VERTS) return;
      const dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2];
      const rad = norm3(p0[0] + p1[0], p0[1] + p1[1], p0[2] + p1[2]);
      let sx = dy * rad[2] - dz * rad[1];
      let sy = dz * rad[0] - dx * rad[2];
      let sz = dx * rad[1] - dy * rad[0];
      const sl = Math.hypot(sx, sy, sz);
      if (sl < 1e-5) return;
      sx /= sl; sy /= sl; sz /= sl;

      const a0x = p0[0] + sx * halfW0, a0y = p0[1] + sy * halfW0, a0z = p0[2] + sz * halfW0;
      const b0x = p0[0] - sx * halfW0, b0y = p0[1] - sy * halfW0, b0z = p0[2] - sz * halfW0;
      const a1x = p1[0] + sx * halfW1, a1y = p1[1] + sy * halfW1, a1z = p1[2] + sz * halfW1;
      const b1x = p1[0] - sx * halfW1, b1y = p1[1] - sy * halfW1, b1z = p1[2] - sz * halfW1;

      pushRibbonVert(a0x, a0y, a0z, col0[0], col0[1], col0[2], col0[3], u0, 1);
      pushRibbonVert(b0x, b0y, b0z, col0[0], col0[1], col0[2], col0[3], u0, -1);
      pushRibbonVert(a1x, a1y, a1z, col1[0], col1[1], col1[2], col1[3], u1, 1);

      pushRibbonVert(a1x, a1y, a1z, col1[0], col1[1], col1[2], col1[3], u1, 1);
      pushRibbonVert(b0x, b0y, b0z, col0[0], col0[1], col0[2], col0[3], u0, -1);
      pushRibbonVert(b1x, b1y, b1z, col1[0], col1[1], col1[2], col1[3], u1, -1);
    }

    function addGeodesicRing(centerIdx, angleRad, radiusOrClearance, halfW, col, faultDir, dashed, terrainOpts) {
      const cx = MESH.nx[centerIdx], cy = MESH.ny[centerIdx], cz = MESH.nz[centerIdx];
      let u, v;
      if (faultDir) {
        u = norm3(faultDir[0], faultDir[1], faultDir[2]);
        v = norm3(cy * u[2] - cz * u[1], cz * u[0] - cx * u[2], cx * u[1] - cy * u[0]);
      } else {
        const ref = Math.abs(cy) < 0.9 ? [0, 1, 0] : [1, 0, 0];
        u = norm3(ref[1] * cz - ref[2] * cy, ref[2] * cx - ref[0] * cz, ref[0] * cy - ref[1] * cx);
        v = norm3(cy * u[2] - cz * u[1], cz * u[0] - cx * u[2], cx * u[1] - cy * u[0]);
      }
      const segs = 48;
      const stretchU = faultDir ? 1.24 : 1.0;
      const stretchV = faultDir ? 0.74 : 1.0;
      const pts = new Array(segs + 1);
      const useTerrain = !!(terrainOpts && terrainOpts.candidates);
      const simState = terrainOpts ? terrainOpts.simState : null;
      const candidates = useTerrain ? terrainOpts.candidates : null;
      for (let i = 0; i <= segs; i++) {
        const th = (i / segs) * Math.PI * 2;
        const ct = Math.cos(th), st = Math.sin(th);
        const lr = faultDir ? angleRad * Math.hypot(ct * stretchU, st * stretchV) : angleRad;
        const ca = Math.cos(lr), sa = Math.sin(lr);
        const ux = ca * cx + sa * (ct * u[0] + st * v[0]);
        const uy = ca * cy + sa * (ct * u[1] + st * v[1]);
        const uz = ca * cz + sa * (ct * u[2] + st * v[2]);
        const r = useTerrain
          ? sampleTerrainR(ux, uy, uz, candidates, radiusOrClearance, simState)
          : radiusOrClearance;
        pts[i] = [ux * r, uy * r, uz * r];
      }
      for (let i = 0; i < segs; i++) {
        if (dashed && (i % 2 === 1)) continue;
        addRibbonQuad(pts[i], pts[i + 1], halfW, halfW, col, col, i / segs, (i + 1) / segs);
      }
    }

    function addGeodesicArc(iA, iB, clearance, rApex, halfW, colStart, colEnd, animTime, pulseSpeed, simState, candidates) {
      const a = [MESH.nx[iA], MESH.ny[iA], MESH.nz[iA]];
      const b = [MESH.nx[iB], MESH.ny[iB], MESH.nz[iB]];
      const rA = curTileSurfaceR(iA, simState) + clearance;
      const rB = curTileSurfaceR(iB, simState) + clearance;
      const segs = 8;
      let prev = null;
      let prevC = null;
      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        const px = a[0] + (b[0] - a[0]) * t;
        const py = a[1] + (b[1] - a[1]) * t;
        const pz = a[2] + (b[2] - a[2]) * t;
        const l = Math.hypot(px, py, pz) || 1;
        const ux = px / l, uy = py / l, uz = pz / l;
        let r = (rA + (rB - rA) * t) + Math.sin(t * Math.PI) * rApex;
        if (candidates) {
          const terrR = sampleTerrainR(ux, uy, uz, candidates, clearance * 0.9, simState);
          if (terrR > r) r = terrR;
        }
        const cur = [ux * r, uy * r, uz * r];
        const wave = pulseSpeed > 0 ? (0.72 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(t * 6.28 - animTime * pulseSpeed), 3.0)) : 1.0;
        const curC = [
          (colStart[0] + (colEnd[0] - colStart[0]) * t) * wave,
          (colStart[1] + (colEnd[1] - colStart[1]) * t) * wave,
          (colStart[2] + (colEnd[2] - colStart[2]) * t) * wave,
          colStart[3] + (colEnd[3] - colStart[3]) * t,
        ];
        if (prev) addRibbonQuad(prev, cur, halfW, halfW, prevC, curC, (s - 1) / segs, t);
        prev = cur; prevC = curC;
      }
    }

    function addBeamSegment(p0, p1, halfW0, halfW1, col0, col1, camRightObj) {
      if (ribbonVertCount + 6 > MAX_RIBBON_VERTS) return;
      const sx = camRightObj[0], sy = camRightObj[1], sz = camRightObj[2];
      pushRibbonVert(p0[0] + sx * halfW0, p0[1] + sy * halfW0, p0[2] + sz * halfW0, col0[0], col0[1], col0[2], col0[3], 0, 1);
      pushRibbonVert(p0[0] - sx * halfW0, p0[1] - sy * halfW0, p0[2] - sz * halfW0, col0[0], col0[1], col0[2], col0[3], 0, -1);
      pushRibbonVert(p1[0] + sx * halfW1, p1[1] + sy * halfW1, p1[2] + sz * halfW1, col1[0], col1[1], col1[2], col1[3], 1, 1);
      pushRibbonVert(p1[0] + sx * halfW1, p1[1] + sy * halfW1, p1[2] + sz * halfW1, col1[0], col1[1], col1[2], col1[3], 1, 1);
      pushRibbonVert(p0[0] - sx * halfW0, p0[1] - sy * halfW0, p0[2] - sz * halfW0, col0[0], col0[1], col0[2], col0[3], 0, -1);
      pushRibbonVert(p1[0] - sx * halfW1, p1[1] - sy * halfW1, p1[2] - sz * halfW1, col1[0], col1[1], col1[2], col1[3], 1, -1);
    }

    function pushParticle(x, y, z, size, r, g, b, a) {
      if (partVertCount + 6 > MAX_PART_VERTS) return;
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
      for (let k = 0; k < 6; k++) {
        const o = partVertCount * 10;
        partBuf[o] = x; partBuf[o + 1] = y; partBuf[o + 2] = z;
        partBuf[o + 3] = corners[k][0]; partBuf[o + 4] = corners[k][1];
        partBuf[o + 5] = size;
        partBuf[o + 6] = r; partBuf[o + 7] = g; partBuf[o + 8] = b; partBuf[o + 9] = a;
        partVertCount++;
      }
    }

    function render(scene) {
      if (!ready || contextLost || !scene.planet) return;
      const tFrame0 = performance.now();

      const {
        planet, simState, solution, params, quat, zoomFactor, shakeMag, animTime,
        hoverTile, aimedTile, selectedStrikes, history, bestToppledMask, showBestGhost,
        showHeatmap, isOptimalPreview, meteorQueue, sparks, eruptAge, quenchAge, visual,
        legendFilter,
      } = scene;
      const vis = visual || DEFAULT_VISUAL;
      lastZoomFactor = zoomFactor != null ? zoomFactor : 1.0;
      camDist = baseCamDist * lastZoomFactor;

      // Rebuild sculpted planet mesh only when geometry flags change; refresh previews when physics sliders change!
      const meshKey = `${planet.seed}|${planet.archetype}|${params.glacierQuench ? 1 : 0}|${params.superCalderas ? 1 : 0}`;
      const previewKey = `${meshKey}|${params.blastRadius}|${params.blastPower}|${params.strikeBoost}|${params.directionalFaults ? 1 : 0}|${params.elevationPhysics ? 1 : 0}|${params.dampStrength}|${params.oceanDamp}`;
      if (planet !== lastPlanetRef || meshKey !== lastMeshKey) {
        uploadPlanetMesh(planet, params);
        lastMeshKey = meshKey;
      }
      if (planet !== lastPlanetRef || previewKey !== lastPreviewKey) {
        buildFeaturePreviews(planet, params);
        lastPreviewKey = previewKey;
      }
      lastPlanetRef = planet;

      // Active preview anchor: locked aimedTile takes priority over transient cursor hoverTile!
      const activePreviewTile = (aimedTile != null && aimedTile >= 0) ? aimedTile : hoverTile;
      const secondaryHoverTile = (aimedTile != null && aimedTile >= 0 && hoverTile >= 0 && hoverTile !== aimedTile) ? hoverTile : -1;

      // Compute which Glaciers, Super-Calderas & immediate first-hit plates are impacted by activePreviewTile (physics-accurate!)
      const useGlaciers = !!params.glacierQuench;
      const useCalderas = !!params.superCalderas;
      const threatenedGlaciers = []; // { tile, strong }
      const triggeredCalderas = [];  // { tile, strong }
      const directBreakTargets = []; // { tile, energy }
      floodWarnMask.fill(0);
      calderaWarnMask.fill(0);
      directBreakMask.fill(0);
      const showAimPreview = activePreviewTile >= 0 && !showHeatmap && !legendFilter && !simState;
      if (showAimPreview) {
        const targets = planet.waveTargets[activePreviewTile] || [];

        if (useGlaciers) {
          if (planet.isGlacier[activePreviewTile]) {
            threatenedGlaciers.push({ tile: activePreviewTile, strong: true });
          } else {
            for (let t = 0; t < targets.length; t++) {
              const tg = targets[t];
              if (!planet.isGlacier[tg.j]) continue;
              const energy = estimateDirectStrikeEnergy(planet, params, activePreviewTile, tg);
              const postS = planet.stress0[tg.j] + energy;
              if (energy >= 0.14 && postS >= 0.72) {
                threatenedGlaciers.push({ tile: tg.j, strong: postS >= 0.96 });
              }
            }
          }
          for (let g = 0; g < threatenedGlaciers.length; g++) {
            const prev = glacierPreviews.get(threatenedGlaciers[g].tile);
            if (prev) {
              for (let k = 0; k < prev.tiles.length; k++) floodWarnMask[prev.tiles[k]] = 1;
            }
          }
        }

        if (useCalderas) {
          if (planet.isCaldera[activePreviewTile]) {
            triggeredCalderas.push({ tile: activePreviewTile, strong: true });
          } else {
            for (let t = 0; t < targets.length; t++) {
              const tg = targets[t];
              if (!planet.isCaldera[tg.j]) continue;
              const energy = estimateDirectStrikeEnergy(planet, params, activePreviewTile, tg);
              const postS = planet.stress0[tg.j] + energy;
              if (energy >= 0.16 && postS >= 0.76) {
                triggeredCalderas.push({ tile: tg.j, strong: postS >= 0.98 });
              }
            }
          }
          for (let c = 0; c < triggeredCalderas.length; c++) {
            const item = triggeredCalderas[c];
            const prev = calderaPreviews.get(item.tile);
            if (prev) {
              const level = item.strong ? 2 : 1;
              const lim = item.strong ? prev.targets.length : Math.min(6, prev.targets.length);
              for (let k = 0; k < lim; k++) {
                const tj = prev.targets[k].tile;
                if (level > calderaWarnMask[tj]) calderaWarnMask[tj] = level;
              }
            }
          }
        }

        // Immediate first-hit cracked plates (teaches directional faults, downhill surges, and ash damping visually!)
        if (!(useGlaciers && planet.isGlacier[activePreviewTile])) {
          for (let t = 0; t < targets.length; t++) {
            const tg = targets[t];
            const j = tg.j;
            if (useGlaciers && planet.isGlacier[j]) continue;
            const energy = estimateDirectStrikeEnergy(planet, params, activePreviewTile, tg);
            if (planet.stress0[j] + energy >= 1.0) {
              directBreakMask[j] = 1;
              directBreakTargets.push({ tile: j, energy, units: tg.units });
            }
          }
          directBreakTargets.sort((a, b) => b.energy - a.energy);
        }
      }

      // 1. Update live RGBA32F GPU state texture
      const refBest = Math.max(1e-6, (solution && solution.bestSingleScore) || 1);
      const hasScores = !!(solution && solution.scoresByTile);
      const showGhost = !!(showBestGhost && bestToppledMask && !showHeatmap);
      const hasLegendFilter = !!legendFilter && !showHeatmap;
      const epicenterTile = (simState && selectedStrikes && selectedStrikes.length > 0) ? selectedStrikes[0] : -1;

      for (let i = 0; i < MESH.count; i++) {
        const active = planet.active[i] === 1;
        const baseS = planet.stress0[i];
        const curS = (active && simState) ? simState.stress[i] : baseS;
        const pkS = (active && simState) ? simState.stressPeak[i] : baseS;
        const flash = (active && simState) ? simState.hitFlash[i] : 0;
        const qFlash = (active && simState) ? simState.quenchFlash[i] : 0;
        const toppled = (active && simState && simState.toppled[i]) ? (i === epicenterTile ? 2 : 1) : 0;
        const quenched = (active && simState && simState.quenched[i]) ? 1 : 0;
        const glacRup = (active && simState && simState.glacierRuptured[i]) ? 1 : 0;
        const nm = (active && simState && !quenched)
          ? clamp((pkS - baseS) / Math.max(0.05, 1.0 - baseS), 0, 1)
          : 0;
        const hm = (active && showHeatmap && hasScores && solution.scoresByTile[i] >= 0)
          ? Math.pow(clamp(solution.scoresByTile[i] / refBest, 0, 1), 1.15)
          : -1.0;
        const gh = (active && showGhost && bestToppledMask[i]) ? 1 : 0;
        let hv = 0.0;
        if (hasLegendFilter) {
          hv = matchesLegendFilter(planet, params, i, legendFilter) ? -1.0 : -0.35;
        } else {
          hv = (active && i === activePreviewTile) ? 1.0
             : (active && i === secondaryHoverTile) ? 0.78
             : (active && floodWarnMask[i]) ? 0.55
             : (active && calderaWarnMask[i] === 2) ? 0.30
             : (active && calderaWarnMask[i] === 1) ? 0.16
             : (active && directBreakMask[i]) ? 0.06
             : 0.0;
        }
        const ea = (active && eruptAge) ? eruptAge[i] : 0;

        const r0 = i * 4;
        stateData[r0] = curS; stateData[r0 + 1] = pkS; stateData[r0 + 2] = flash; stateData[r0 + 3] = qFlash;
        const r1 = (256 + i) * 4;
        stateData[r1] = toppled; stateData[r1 + 1] = quenched; stateData[r1 + 2] = glacRup; stateData[r1 + 3] = nm;
        const r2 = (512 + i) * 4;
        stateData[r2] = hm; stateData[r2 + 1] = gh; stateData[r2 + 2] = hv; stateData[r2 + 3] = ea;
      }
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, stateTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 3, gl.RGBA, gl.FLOAT, stateData);

      // 2. Setup Camera & Matrices (smooth multi-harmonic damped micro-shake, zero harsh jitter!)
      const aspect = cssW / cssH;
      const shakeAmp = shakeMag > 0 ? Math.min(1.0, shakeMag / 10.0) * shakeMag * 0.0046 : 0;
      const sx = shakeAmp * (Math.sin(animTime * 47.0) * 0.65 + Math.cos(animTime * 79.3) * 0.35);
      const sy = shakeAmp * (Math.cos(animTime * 53.7) * 0.65 + Math.sin(animTime * 89.1) * 0.35);
      qToMat4(quat, matModel);
      makeViewTranslate(sx, sy, -camDist, matView);
      makePerspective(fovRad, aspect, 0.2, 24.0, matProj);

      // Forward & inverse 3x3 rotation matrices for bump-normal view transform & starfield skybox
      viewModelRot3[0] = matModel[0]; viewModelRot3[1] = matModel[1]; viewModelRot3[2] = matModel[2];
      viewModelRot3[3] = matModel[4]; viewModelRot3[4] = matModel[5]; viewModelRot3[5] = matModel[6];
      viewModelRot3[6] = matModel[8]; viewModelRot3[7] = matModel[9]; viewModelRot3[8] = matModel[10];

      invRot3[0] = matModel[0]; invRot3[1] = matModel[4]; invRot3[2] = matModel[8];
      invRot3[3] = matModel[1]; invRot3[4] = matModel[5]; invRot3[5] = matModel[9];
      invRot3[6] = matModel[2]; invRot3[7] = matModel[6]; invRot3[8] = matModel[10];

      const camRightObj = qRotateInv(quat, 1, 0, 0);
      const tanHalfY = Math.tan(fovRad * 0.5);

      // 3. Collect volumetric ribbons (shockwaves, diagnostic arcs, hover ring, pins, beacon, meteor tail)
      ribbonVertCount = 0;
      const showFault = !!params.directionalFaults;

      // Far-side eruption horizon waves & decluttered shockwave rings (prevent additive whiteout!)
      let farCount = 0;
      if (simState && simState.waves.length > 0) {
        const wCount = simState.waves.length;
        // Scale alpha smoothly when many waves coexist, and cap to the 10 strongest wavefronts!
        const densityFade = Math.min(1.0, 2.4 / Math.sqrt(Math.max(1, wCount)));
        const rankedWaves = wCount <= 10
          ? simState.waves
          : simState.waves.slice().sort((a, b) => {
            const sa = a.power * (1.0 - a.radius / a.maxR);
            const sb = b.power * (1.0 - b.radius / b.maxR);
            return sb - sa;
          }).slice(0, 10);

        for (let w = 0; w < wCount; w++) {
          const wv = simState.waves[w];
          const alpha = Math.max(0, 1.0 - wv.radius / wv.maxR);
          const rn = qRotateVec(quat, MESH.nx[wv.src], MESH.ny[wv.src], MESH.nz[wv.src]);
          if (rn[2] < -0.04 && farCount < 12) {
            const strength = clamp(-rn[2] + 0.25, 0, 1) * alpha;
            if (strength > 0.05) {
              farWavesData[farCount * 4] = rn[0];
              farWavesData[farCount * 4 + 1] = rn[1];
              farWavesData[farCount * 4 + 2] = rn[2];
              farWavesData[farCount * 4 + 3] = strength * 1.15;
              farCount++;
            }
          }
        }
        for (let w = 0; w < rankedWaves.length; w++) {
          const wv = rankedWaves[w];
          const alpha = Math.max(0, 1.0 - wv.radius / wv.maxR);
          const effAlpha = alpha * 0.68 * densityFade;
          if (effAlpha < 0.04) continue;
          const wCands = gatherLocalCandidates(planet, wv.src, wv.maxR);
          addGeodesicRing(
            wv.src,
            wv.radius * MESH.avgAngleRad,
            0.022,
            0.011 + alpha * 0.013,
            [1.75, 0.78 + alpha * 0.42, 0.18, effAlpha],
            showFault ? [planet.faultX[wv.src], planet.faultY[wv.src], planet.faultZ[wv.src]] : null,
            false,
            { candidates: wCands, simState }
          );
        }
      }

      // Live & post-run fracture propagation veins (fresh links flash bright gold-white so cause -> effect is unmistakable!)
      if (simState && !showHeatmap) {
        const acts = planet.activeIndices;
        for (let k = 0; k < acts.length; k++) {
          const i = acts[k];
          const par = simState.parentTile[i];
          if (simState.toppled[i] && par >= 0) {
            const fresh = (eruptAge && eruptAge[i] < 0.60) ? (1.0 - eruptAge[i] / 0.60) : 0.0;
            const wArc = 0.0082 + fresh * 0.0075;
            const startCol = [1.85 + fresh * 1.4, 1.02 + fresh * 1.15, 0.24 + fresh * 0.62, 0.72 + fresh * 0.26];
            const endCol = [1.45 + fresh * 1.0, 0.56 + fresh * 0.85, 0.14 + fresh * 0.35, 0.58 + fresh * 0.34];
            addGeodesicArc(par, i, 0.022, 0.028 + fresh * 0.010, wArc,
              startCol, endCol, animTime, fresh > 0.05 ? 8.5 : 3.2, simState, null);
          }
          const fPar = simState.floodParent[i];
          if (simState.quenched[i] && fPar >= 0) {
            const qFresh = (quenchAge && quenchAge[i] < 0.65) ? (1.0 - quenchAge[i] / 0.65) : 0.0;
            addGeodesicArc(fPar, i, 0.026, 0.036 + qFresh * 0.008, 0.0155 + qFresh * 0.007,
              [0.42 + qFresh * 0.65, 2.15 + qFresh * 0.65, 2.65 + qFresh * 0.55, 0.96],
              [0.22 + qFresh * 0.35, 1.38 + qFresh * 0.55, 2.05 + qFresh * 0.50, 0.86],
              animTime, 6.2, simState, null);
          }
          // Signature Glacier Lake Rupture: double expanding frosty white-cyan burst rings!
          if (simState.glacierRuptured[i] && simState.quenchFlash[i] > 0.04) {
            const qf = simState.quenchFlash[i];
            const gCands = gatherLocalCandidates(planet, i, 3.2);
            const rad = (1.0 - qf) * 3.2 * MESH.avgAngleRad;
            addGeodesicRing(i, Math.max(0.05, rad), 0.026, 0.024 + qf * 0.018,
              [0.38, 2.10, 2.60, qf * 0.95], null, false, { candidates: gCands, simState });
            addGeodesicRing(i, Math.max(0.04, rad * 0.64), 0.032, 0.016 + qf * 0.014,
              [1.85, 2.65, 3.00, qf * 0.80], null, false, { candidates: gCands, simState });
          }
          // Signature Super-Caldera Awakening: dramatic molten gold-white double shockwave + momentary plume column!
          if (useCalderas && planet.isCaldera[i] && simState.toppled[i] && eruptAge && eruptAge[i] > 0.001 && eruptAge[i] < 0.92) {
            const u = eruptAge[i] / 0.92;
            const fade = Math.pow(1.0 - u, 1.35);
            const cCands = gatherLocalCandidates(planet, i, 2.8);
            const outerAng = (0.10 + u * 2.55) * MESH.avgAngleRad;
            const innerAng = (0.06 + u * 1.65) * MESH.avgAngleRad;
            addGeodesicRing(i, outerAng, 0.028, 0.024 + fade * 0.026,
              [2.85, 1.68, 0.34, fade * 0.95], null, false, { candidates: cCands, simState });
            addGeodesicRing(i, innerAng, 0.034, 0.018 + fade * 0.018,
              [3.40, 2.75, 1.15, fade * 0.85], null, false, { candidates: cCands, simState });
            if (eruptAge[i] < 0.42) {
              const pFade = 1.0 - eruptAge[i] / 0.42;
              const n = [MESH.nx[i], MESH.ny[i], MESH.nz[i]];
              const r0 = curTileSurfaceR(i, simState);
              const r1 = r0 + 0.14 + (1.0 - pFade) * 0.22;
              addBeamSegment(
                [n[0] * r0, n[1] * r0, n[2] * r0],
                [n[0] * r1, n[1] * r1, n[2] * r1],
                0.055 * pFade, 0.012 * pFade,
                [3.4, 2.3, 0.72, pFade * 0.92], [2.4, 0.78, 0.12, 0.0],
                camRightObj
              );
            }
          }
        }
        // Impact epicenter white-hot flash ring right after touchdown
        for (const s of selectedStrikes) {
          if (simState.toppled[s] && eruptAge && eruptAge[s] > 0.001 && eruptAge[s] < 0.44) {
            const u = eruptAge[s] / 0.44;
            const fade = (1.0 - u) * (1.0 - u);
            const sCands = gatherLocalCandidates(planet, s, 1.6);
            addGeodesicRing(s, (0.06 + u * 1.35) * MESH.avgAngleRad, 0.030, 0.024 * fade + 0.010,
              [3.2, 2.45, 1.15, fade * 0.95], null, false, { candidates: sCands, simState });
          }
        }
      }

      // Aim/Hover-ONLY Glacier Flood Warning (clean globe when idle — zero idle lines!)
      if (useGlaciers && !showHeatmap && threatenedGlaciers.length > 0) {
        for (let g = 0; g < threatenedGlaciers.length; g++) {
          const item = threatenedGlaciers[g];
          const gTile = item.tile;
          const alreadyRuptured = !!(simState && simState.glacierRuptured[gTile]);
          const prev = glacierPreviews.get(gTile);
          if (!prev || alreadyRuptured) continue;
          const str = item.strong ? 1.0 : 0.62;
          addGeodesicRing(gTile, 0.088 + 0.014 * Math.sin(animTime * 7.0), curTileSurfaceR(gTile, simState) + 0.018, 0.014,
            [0.55 * str, 2.25 * str, 2.65 * str, 0.95 * str], null, !item.strong);
          for (let eIdx = 0; eIdx < prev.edges.length; eIdx++) {
            const ed = prev.edges[eIdx];
            const fade = (1.0 - (ed.depth - 1) * 0.16) * str;
            addGeodesicArc(ed.from, ed.to, 0.024, 0.032, 0.014 * fade,
              [0.45, 2.05, 2.55, 0.90 * fade], [0.20, 1.25, 1.95, 0.72 * fade], animTime, 5.5, simState, null);
          }
        }
      }

      // Aim/Hover-ONLY Super-Caldera Boosted Eruption Preview (distinguishes direct crack vs. pressurized hit!)
      if (useCalderas && !showHeatmap && triggeredCalderas.length > 0) {
        for (let c = 0; c < triggeredCalderas.length; c++) {
          const item = triggeredCalderas[c];
          const cTile = item.tile;
          const alreadyToppled = !!(simState && simState.toppled[cTile]);
          const prev = calderaPreviews.get(cTile);
          if (!prev || alreadyToppled) continue;
          const cCands = gatherLocalCandidates(planet, cTile, prev.reach);
          if (item.strong) {
            // Direct eruption: vivid molten gold halo, terrain-hugging reach ring, and fiery eruption arcs!
            addGeodesicRing(cTile, 0.090 + 0.015 * Math.sin(animTime * 6.5), curTileSurfaceR(cTile, simState) + 0.020, 0.015,
              [2.65, 1.65, 0.35, 0.95], null, false);
            addGeodesicRing(
              cTile, prev.reach * MESH.avgAngleRad, 0.024, 0.011,
              [2.35, 1.15, 0.22, 0.62],
              showFault ? [planet.faultX[cTile], planet.faultY[cTile], planet.faultZ[cTile]] : null,
              true,
              { candidates: cCands, simState }
            );
            const maxArcs = Math.min(8, prev.targets.length);
            for (let k = 0; k < maxArcs; k++) {
              const tg = prev.targets[k];
              const fade = clamp(tg.weight / 1.15, 0.4, 1.0);
              addGeodesicArc(cTile, tg.tile, 0.024, 0.036, 0.013 * fade,
                [2.65, 1.55, 0.32, 0.90 * fade], [1.95, 0.65, 0.14, 0.70 * fade], animTime, 5.2, simState, cCands);
            }
          } else {
            // Pressurized / rattled (thick cap holds on hit 1, may crack with chain assist): softer amber dashed cue
            addGeodesicRing(cTile, 0.086 + 0.010 * Math.sin(animTime * 4.5), curTileSurfaceR(cTile, simState) + 0.018, 0.011,
              [1.65, 0.92, 0.22, 0.72], null, true);
            const maxArcs = Math.min(4, prev.targets.length);
            for (let k = 0; k < maxArcs; k++) {
              const tg = prev.targets[k];
              addGeodesicArc(cTile, tg.tile, 0.022, 0.024, 0.008,
                [1.55, 0.80, 0.18, 0.44], [1.15, 0.42, 0.10, 0.28], animTime, 3.6, simState, cCands);
            }
          }
        }
      }

      // Active Aim / Hover targeting ring, directional fault pointers & immediate first-hit crack arcs
      if (activePreviewTile >= 0 && !legendFilter) {
        const e = planet.elev[activePreviewTile];
        const eCfg = (root.TectonicSim && root.TectonicSim.ELEV_CFG)
          ? root.TectonicSim.ELEV_CFG
          : { plainReach: 1.36, hillReach: 1.18, mtnReach: 1.0 };
        const reachMult = params.elevationPhysics
          ? (e === 1 ? eCfg.plainReach : e === 2 ? eCfg.hillReach : eCfg.mtnReach)
          : 1.12;
        const isLockedAim = (aimedTile != null && aimedTile === activePreviewTile);
        const isHG = useGlaciers && planet.isGlacier[activePreviewTile];
        const fDir = showFault ? [planet.faultX[activePreviewTile], planet.faultY[activePreviewTile], planet.faultZ[activePreviewTile]] : null;
        const maxU = params.blastRadius * (isHG ? 0.85 : reachMult);
        const pCands = gatherLocalCandidates(planet, activePreviewTile, maxU);
        if (!simState) {
          addGeodesicRing(
            activePreviewTile,
            maxU * MESH.avgAngleRad,
            0.024,
            isLockedAim ? 0.012 : 0.010,
            isHG ? [0.42, 1.75, 2.25, isLockedAim ? 0.88 : 0.75] : [1.95, 1.54, 0.74, isLockedAim ? 0.82 : 0.65],
            fDir,
            true,
            { candidates: pCands, simState }
          );
          // Subtle directional first-hit arcs showing which plates crack immediately along the fault/slope!
          if (!isHG && directBreakTargets.length > 0 && !showHeatmap) {
            const lim = Math.min(7, directBreakTargets.length);
            for (let k = 0; k < lim; k++) {
              const dtg = directBreakTargets[k];
              if (useCalderas && planet.isCaldera[dtg.tile]) continue; // Calderas have their own bold gold preview
              addGeodesicArc(
                activePreviewTile, dtg.tile, 0.022, 0.024, isLockedAim ? 0.0095 : 0.0075,
                [2.05, 1.35, 0.42, isLockedAim ? 0.72 : 0.50],
                [1.55, 0.72, 0.16, isLockedAim ? 0.48 : 0.32],
                animTime, 4.4, null, pCands
              );
            }
          }
        }
        // Inner reticle ring floating cleanly above the tile's true peak!
        const retPulse = isLockedAim ? (0.068 + 0.014 * Math.sin(animTime * 6.5)) : 0.068;
        addGeodesicRing(
          activePreviewTile,
          retPulse,
          curTileSurfaceR(activePreviewTile, simState) + 0.018,
          isLockedAim ? 0.011 : 0.008,
          isHG ? [0.65, 2.05, 2.45, 0.96] : isLockedAim ? [2.65, 2.15, 1.15, 0.98] : [2.2, 2.0, 1.6, 0.90],
          null,
          false
        );
      }

      // Secondary cursor ring when aiming another locked tile
      if (secondaryHoverTile >= 0) {
        addGeodesicRing(
          secondaryHoverTile,
          0.064,
          curTileSurfaceR(secondaryHoverTile, simState) + 0.016,
          0.006,
          [1.2, 1.35, 1.55, 0.55],
          null,
          true
        );
      }

      // Prior daily run strike pins (lifted cleanly above real local peak!)
      const playerRuns = history.filter((h) => !h.isOptimal);
      let bestPct = -1;
      for (const h of playerRuns) if (h.pct > bestPct) bestPct = h.pct;
      for (const h of playerRuns) {
        const isBest = h.pct === bestPct;
        for (const s of h.strikes) {
          addGeodesicRing(
            s, isBest ? 0.064 : 0.044, curTileSurfaceR(s, simState) + 0.016, isBest ? 0.011 : 0.007,
            isBest ? [2.15, 1.68, 0.36, 0.95] : [1.1, 1.25, 1.45, 0.65],
            null, false
          );
        }
      }

      // Active selected strike pulsing ring (during run / aftermath / optimal preview)
      const pulse = 0.5 + 0.5 * Math.sin(animTime * 5.0);
      for (const s of selectedStrikes) {
        if (s === aimedTile) continue; // already drawn with locked reticle above
        addGeodesicRing(
          s, 0.072 + pulse * 0.02, curTileSurfaceR(s, simState) + 0.022, 0.010,
          isOptimalPreview ? [2.4, 2.0, 0.45, 0.95] : [1.9, 1.9, 1.9, 0.9],
          null, false
        );
      }

      // 100.0% Optimal Golden Vertical Beacon Beam & rotating crystal crown!
      if (showHeatmap && solution && solution.optimalStrikes) {
        for (const s of solution.optimalStrikes) {
          const n = [MESH.nx[s], MESH.ny[s], MESH.nz[s]];
          const baseH = curTileSurfaceR(s, simState);
          const pBase = [n[0] * (baseH + 0.01), n[1] * (baseH + 0.01), n[2] * (baseH + 0.01)];
          const pMid = [n[0] * (baseH + 0.22), n[1] * (baseH + 0.22), n[2] * (baseH + 0.22)];
          const pTop = [n[0] * (baseH + 0.42), n[1] * (baseH + 0.42), n[2] * (baseH + 0.42)];
          addBeamSegment(pBase, pMid, 0.036, 0.022, [2.6, 2.05, 0.48, 0.92], [2.4, 1.85, 0.42, 0.62], camRightObj);
          addBeamSegment(pMid, pTop, 0.022, 0.006, [2.4, 1.85, 0.42, 0.62], [2.2, 1.65, 0.38, 0.08], camRightObj);
          // Halo crown flare around beacon tip
          addGeodesicRing(s, 0.088 + pulse * 0.015, baseH + 0.38, 0.014, [2.6, 2.1, 0.6, 0.85], null, false);
        }
      }

      // Incoming blazing meteor plasma tail ribbon
      partVertCount = 0;
      if (meteorQueue && meteorQueue.length > 0) {
        for (let i = 0; i < meteorQueue.length; i++) {
          const m = meteorQueue[i];
          if (m.t < 0) continue;
          const u = clamp(m.t / m.dur, 0, 1);
          const targetAlt = curTileSurfaceR(m.tile, null) + 0.012;
          const alt = 2.30 - (2.30 - targetAlt) * (u * u);
          const tailAlt = Math.min(2.65, alt + 0.46);
          const n = [MESH.nx[m.tile], MESH.ny[m.tile], MESH.nz[m.tile]];
          const pHead = [n[0] * alt, n[1] * alt, n[2] * alt];
          const pTail = [n[0] * tailAlt, n[1] * tailAlt, n[2] * tailAlt];
          addBeamSegment(pTail, pHead, 0.012, 0.056, [2.2, 0.55, 0.08, 0.0], [3.6, 2.55, 1.15, 1.0], camRightObj);
          pushParticle(pHead[0], pHead[1], pHead[2], 0.145, 3.8, 2.8, 1.25, 1.0);
          pushParticle(pHead[0], pHead[1], pHead[2], 0.28, 2.2, 0.85, 0.18, 0.65);
        }
      }

      // Optimal beacon tip glowing crystal star sprite
      if (showHeatmap && solution && solution.optimalStrikes) {
        for (const s of solution.optimalStrikes) {
          const n = [MESH.nx[s], MESH.ny[s], MESH.nz[s]];
          const tipH = curTileSurfaceR(s, simState) + 0.38;
          pushParticle(n[0] * tipH, n[1] * tipH, n[2] * tipH, 0.13 + pulse * 0.03, 3.2, 2.4, 0.72, 0.95);
          pushParticle(n[0] * tipH, n[1] * tipH, n[2] * tipH, 0.065, 3.6, 3.2, 2.1, 1.0);
        }
      }

      // Subtle Idle Life on Landmarks: lazy rising lava embers over Super-Calderas & shimmering frost mist over Glacier Lakes!
      if (!showHeatmap) {
        if (useCalderas && planet.calderaTiles) {
          const cList = planet.calderaTiles;
          for (let ci = 0; ci < cList.length; ci++) {
            const idx = cList[ci];
            if (simState && simState.quenched[idx]) continue;
            const nx = MESH.nx[idx], ny = MESH.ny[idx], nz = MESH.nz[idx];
            const ref = Math.abs(ny) < 0.9 ? [0, 1, 0] : [1, 0, 0];
            const tu = norm3(ref[1] * nz - ref[2] * ny, ref[2] * nx - ref[0] * nz, ref[0] * ny - ref[1] * nx);
            const tv = cross3(nx, ny, nz, tu[0], tu[1], tu[2]);
            const baseH = curTileSurfaceR(idx, simState) - 0.004;
            const awake = !!(simState && simState.toppled[idx]);
            const nMotes = awake ? 6 : 5;
            for (let m = 0; m < nMotes; m++) {
              const seed = idx * 19.7 + m * 7.31;
              const spd = (awake ? 0.42 : 0.24) + hash01(seed) * 0.14;
              const phase = (animTime * spd + hash01(seed + 4.1)) % 1.0;
              const ang = hash01(seed + 9.2) * Math.PI * 2 + animTime * (0.45 + 0.25 * (m % 2));
              const radOff = (0.015 + hash01(seed + 13.7) * 0.052) * (0.7 + 0.45 * phase);
              const alt = baseH + phase * (awake ? 0.14 : 0.095);
              const px = nx * alt + (tu[0] * Math.cos(ang) + tv[0] * Math.sin(ang)) * radOff;
              const py = ny * alt + (tu[1] * Math.cos(ang) + tv[1] * Math.sin(ang)) * radOff;
              const pz = nz * alt + (tu[2] * Math.cos(ang) + tv[2] * Math.sin(ang)) * radOff;
              const a = Math.sin(phase * Math.PI) * (awake ? 0.85 : 0.66);
              const sz = (0.014 + hash01(seed + 18.3) * 0.012) * (1.15 - 0.55 * phase);
              const hot = 1.0 - phase * 0.45;
              pushParticle(px, py, pz, sz, 2.75 * hot, 1.35 * hot, 0.24 * hot, a);
            }
          }
        }
        if (useGlaciers && planet.glacierTiles) {
          const gList = planet.glacierTiles;
          for (let gi = 0; gi < gList.length; gi++) {
            const idx = gList[gi];
            if (simState && simState.glacierRuptured[idx]) continue;
            const nx = MESH.nx[idx], ny = MESH.ny[idx], nz = MESH.nz[idx];
            const ref = Math.abs(ny) < 0.9 ? [0, 1, 0] : [1, 0, 0];
            const tu = norm3(ref[1] * nz - ref[2] * ny, ref[2] * nx - ref[0] * nz, ref[0] * ny - ref[1] * nx);
            const tv = cross3(nx, ny, nz, tu[0], tu[1], tu[2]);
            const baseH = curTileSurfaceR(idx, simState) + 0.004;
            for (let m = 0; m < 4; m++) {
              const seed = idx * 23.1 + m * 11.7;
              const spd = 0.16 + hash01(seed) * 0.10;
              const phase = (animTime * spd + hash01(seed + 2.9)) % 1.0;
              const ang = hash01(seed + 6.4) * Math.PI * 2 - animTime * 0.32;
              const radOff = (0.018 + hash01(seed + 15.1) * 0.044) * (0.85 + 0.35 * phase);
              const alt = baseH + phase * 0.070;
              const px = nx * alt + (tu[0] * Math.cos(ang) + tv[0] * Math.sin(ang)) * radOff;
              const py = ny * alt + (tu[1] * Math.cos(ang) + tv[1] * Math.sin(ang)) * radOff;
              const pz = nz * alt + (tu[2] * Math.cos(ang) + tv[2] * Math.sin(ang)) * radOff;
              const a = Math.sin(phase * Math.PI) * 0.46;
              const sz = 0.014 + hash01(seed + 21.3) * 0.012;
              pushParticle(px, py, pz, sz, 0.95, 2.05, 2.45, a);
            }
          }
        }
      }

      // GPU ballistic particles (lava sparks, caldera gold geysers, steam puffs)
      const cap = Math.min(sparks.length, maxParticleCap);
      for (let i = 0; i < cap; i++) {
        const sp = sparks[i];
        const alpha = Math.max(0, 1.0 - sp.life / sp.maxLife);
        const hdr = sp.hdr || 1.9;
        const size = (sp.size3d || (0.022 + sp.r * 0.008)) * (0.65 + 0.55 * alpha);
        pushParticle(
          sp.x, sp.y, sp.z, size,
          (sp.col[0] / 255) * hdr,
          (sp.col[1] / 255) * hdr,
          (sp.col[2] / 255) * hdr,
          alpha * (sp.alphaMult || 0.95)
        );
      }

      // Unbind post-FX textures before drawing into FBOs (prevents WebGL2 feedback loops!)
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, null);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, null);

      // --- PASS 1: Render Scene into MSAA/HDR FBO (or directly to screen if FBOs degraded) ---
      if (usePostFX) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, usingMSAA ? fboMSAA : fboScene);
        gl.viewport(0, 0, fbW, fbH);
      } else {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, canvas.width, canvas.height);
      }
      gl.clearColor(0.01, 0.015, 0.03, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      // 1a. Skybox & Parallax Starfield
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE);
      gl.useProgram(programs.sky);
      gl.uniformMatrix3fv(programs.skyU.uInvRot, false, invRot3);
      gl.uniform2f(programs.skyU.uAspectTan, tanHalfY * aspect, tanHalfY);
      gl.uniform1f(programs.skyU.uTime, animTime);
      gl.uniform3f(programs.skyU.uSunDir, SUN_VIEW[0], SUN_VIEW[1], SUN_VIEW[2]);
      gl.uniform1f(programs.skyU.uSkyDim, clamp(vis.exposure * (1.0 - vis.darkPalette * 0.32), 0.32, 1.15));
      gl.bindVertexArray(emptyVAO);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // 1b. Sculpted 3D Planet Mesh
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.useProgram(programs.planet);
      gl.uniformMatrix4fv(programs.planetU.uModel, false, matModel);
      gl.uniformMatrix4fv(programs.planetU.uView, false, matView);
      gl.uniformMatrix4fv(programs.planetU.uProj, false, matProj);
      gl.uniformMatrix3fv(programs.planetU.uViewModelRot, false, viewModelRot3);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, stateTex);
      gl.uniform1i(programs.planetU.uStateTex, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_3D, noiseTex);
      gl.uniform1i(programs.planetU.uNoiseTex, 1);
      gl.uniform1f(programs.planetU.uTime, animTime);
      gl.uniform3f(programs.planetU.uSunDir, SUN_VIEW[0], SUN_VIEW[1], SUN_VIEW[2]);
      gl.uniform1f(programs.planetU.uDirectionalFaults, showFault ? 1.0 : 0.0);
      gl.uniform1f(programs.planetU.uHeatmapActive, showHeatmap && hasScores ? 1.0 : 0.0);
      gl.uniform1f(programs.planetU.uShowBestGhost, showGhost ? 1.0 : 0.0);
      gl.uniform1f(programs.planetU.uPostRunDone, (simState && simState.done) ? 1.0 : 0.0);
      gl.uniform4f(programs.planetU.uVisA, vis.ambient, vis.faultIntensity, vis.veinStyle, vis.darkPalette);
      gl.uniform4f(programs.planetU.uVisB, vis.rockDetail ? 1.0 : 0.0, vis.hexBevels ? 1.0 : 0.0, vis.snowCaps ? 1.0 : 0.0, vis.coastGlow ? 1.0 : 0.0);
      gl.uniform4f(programs.planetU.uVisC, vis.atmoOn ? 1.0 : 0.0, 0.0, 0.0, 0.0);
      gl.bindVertexArray(planetVAO);
      gl.drawArrays(gl.TRIANGLES, 0, planetVertCount);

      // 1c. Atmospheric Fresnel Halo + Far-Side Eruption Aurora
      if (vis.atmoOn || farCount > 0) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.depthMask(false);
        gl.cullFace(gl.FRONT);
        gl.useProgram(programs.atmo);
        gl.uniformMatrix4fv(programs.atmoU.uView, false, matView);
        gl.uniformMatrix4fv(programs.atmoU.uProj, false, matProj);
        gl.uniform1f(programs.atmoU.uRadius, 1.24);
        gl.uniform3f(programs.atmoU.uSunDir, SUN_VIEW[0], SUN_VIEW[1], SUN_VIEW[2]);
        gl.uniform4fv(programs.atmoU.uFarWaves, farWavesData);
        gl.uniform1i(programs.atmoU.uFarCount, farCount);
        gl.uniform1f(programs.atmoU.uTime, animTime);
        gl.uniform1f(programs.atmoU.uAtmoStrength, vis.atmoOn ? (0.58 + 0.42 * (1.0 - vis.darkPalette)) : 0.0);
        gl.bindVertexArray(atmoVAO);
        gl.drawElements(gl.TRIANGLES, atmoIdxCount, gl.UNSIGNED_SHORT, 0);
      } else {
        gl.enable(gl.BLEND);
        gl.depthMask(false);
      }

      // 1d. Volumetric Ribbons (waves, fracture veins, flood streams, hover ring, beacon)
      gl.disable(gl.CULL_FACE);
      if (ribbonVertCount > 0) {
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.useProgram(programs.ribbon);
        gl.uniformMatrix4fv(programs.ribbonU.uModel, false, matModel);
        gl.uniformMatrix4fv(programs.ribbonU.uView, false, matView);
        gl.uniformMatrix4fv(programs.ribbonU.uProj, false, matProj);
        gl.uniform1f(programs.ribbonU.uTime, animTime);
        gl.bindVertexArray(ribbonVAO);
        gl.bindBuffer(gl.ARRAY_BUFFER, ribbonVBO);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, ribbonBuf.subarray(0, ribbonVertCount * 9));
        gl.drawArrays(gl.TRIANGLES, 0, ribbonVertCount);
      }

      // 1e. GPU Billboard Particles (meteor core, lava sparks, caldera geysers, steam clouds)
      if (partVertCount > 0) {
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.useProgram(programs.particle);
        gl.uniformMatrix4fv(programs.partU.uModel, false, matModel);
        gl.uniformMatrix4fv(programs.partU.uView, false, matView);
        gl.uniformMatrix4fv(programs.partU.uProj, false, matProj);
        gl.bindVertexArray(partVAO);
        gl.bindBuffer(gl.ARRAY_BUFFER, partVBO);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, partBuf.subarray(0, partVertCount * 10));
        gl.drawArrays(gl.TRIANGLES, 0, partVertCount);
      }

      gl.depthMask(true);
      gl.disable(gl.BLEND);

      // --- PASS 2-4: Resolve MSAA -> 2-Tier HDR Selective Bloom -> ACES Composite ---
      if (usePostFX) {
        // Ensure texScene & bloom textures are unbound before blitting/writing FBOs
        gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, null);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, null);

        if (usingMSAA) {
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fboMSAA);
          gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fboScene);
          gl.blitFramebuffer(0, 0, fbW, fbH, 0, 0, fbW, fbH, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        }

        gl.disable(gl.DEPTH_TEST);
        gl.bindVertexArray(emptyVAO);

        const bloomStr = vis.bloomOn ? vis.bloomAmt : 0.0;
        if (bloomStr > 0.001) {
          // Bright-extract -> BloomA (half-res)
          gl.bindFramebuffer(gl.FRAMEBUFFER, fboBloomA);
          gl.viewport(0, 0, b1W, b1H);
          gl.useProgram(programs.bright);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, texScene);
          gl.uniform1i(programs.brightU.uTex, 0);
          gl.uniform1f(programs.brightU.uThreshold, hasHDR ? 0.78 : 0.56);
          gl.uniform1f(programs.brightU.uGain, hasHDR ? 1.15 : 2.35);
          gl.drawArrays(gl.TRIANGLES, 0, 3);

          // Half-res separable blur H & V (A -> B -> A)
          gl.useProgram(programs.blur);
          gl.uniform1i(programs.blurU.uTex, 0);
          gl.bindTexture(gl.TEXTURE_2D, null);
          gl.bindFramebuffer(gl.FRAMEBUFFER, fboBloomB);
          gl.bindTexture(gl.TEXTURE_2D, texBloomA);
          gl.uniform2f(programs.blurU.uStep, 1.0 / b1W, 0.0);
          gl.drawArrays(gl.TRIANGLES, 0, 3);

          gl.bindTexture(gl.TEXTURE_2D, null);
          gl.bindFramebuffer(gl.FRAMEBUFFER, fboBloomA);
          gl.bindTexture(gl.TEXTURE_2D, texBloomB);
          gl.uniform2f(programs.blurU.uStep, 0.0, 1.0 / b1H);
          gl.drawArrays(gl.TRIANGLES, 0, 3);

          // Quarter-res separable blur H & V (A -> C(H) -> D(V) -> C(H) -> D(V))
          gl.viewport(0, 0, b2W, b2H);
          gl.bindTexture(gl.TEXTURE_2D, null);
          gl.bindFramebuffer(gl.FRAMEBUFFER, fboBloomC);
          gl.bindTexture(gl.TEXTURE_2D, texBloomA);
          gl.uniform2f(programs.blurU.uStep, 1.35 / b2W, 0.0);
          gl.drawArrays(gl.TRIANGLES, 0, 3);

          gl.bindTexture(gl.TEXTURE_2D, null);
          gl.bindFramebuffer(gl.FRAMEBUFFER, fboBloomD);
          gl.bindTexture(gl.TEXTURE_2D, texBloomC);
          gl.uniform2f(programs.blurU.uStep, 0.0, 1.35 / b2H);
          gl.drawArrays(gl.TRIANGLES, 0, 3);

          gl.bindTexture(gl.TEXTURE_2D, null);
          gl.bindFramebuffer(gl.FRAMEBUFFER, fboBloomC);
          gl.bindTexture(gl.TEXTURE_2D, texBloomD);
          gl.uniform2f(programs.blurU.uStep, 1.75 / b2W, 0.0);
          gl.drawArrays(gl.TRIANGLES, 0, 3);

          gl.bindTexture(gl.TEXTURE_2D, null);
          gl.bindFramebuffer(gl.FRAMEBUFFER, fboBloomD);
          gl.bindTexture(gl.TEXTURE_2D, texBloomC);
          gl.uniform2f(programs.blurU.uStep, 0.0, 1.75 / b2H);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        }

        // Final Composite + ACES Tone Map -> Screen
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.useProgram(programs.composite);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texScene);
        gl.uniform1i(programs.compU.uScene, 0);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texBloomA);
        gl.uniform1i(programs.compU.uBloomHalf, 1);
        gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, texBloomD);
        gl.uniform1i(programs.compU.uBloomQuarter, 2);
        gl.uniform1f(programs.compU.uExposure, vis.exposure);
        gl.uniform1f(programs.compU.uBloomStrength, bloomStr);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        // Cleanly unbind all sampler units after composite
        gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, null);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, null);
      }

      gl.bindVertexArray(null);

      // Gentle adaptive mobile resolution scaling if GPU struggles
      if (isSmallOrTouch && adaptiveScale > 0.78) {
        frameTimes.push(performance.now() - tFrame0);
        if (frameTimes.length >= 60) {
          const avg = frameTimes.reduce((s, v) => s + v, 0) / frameTimes.length;
          frameTimes = [];
          if (avg > 22) {
            adaptiveScale = 0.80;
            maxParticleCap = 180;
            resize(cssW, cssH);
          }
        }
      }
    }

    // Exact 3D Möller-Trumbore ray-triangle picking in planet object space!
    function pickTile(cssX, cssY, quat, planet, zoomFactor) {
      if (!ready || contextLost || !planet) return -1;
      const effCamDist = baseCamDist * (zoomFactor != null ? zoomFactor : lastZoomFactor);
      const nx = (cssX / cssW) * 2.0 - 1.0;
      const ny = 1.0 - (cssY / cssH) * 2.0;
      const aspect = cssW / cssH;
      const tanHalfY = Math.tan(fovRad * 0.5);
      const dirView = norm3(nx * aspect * tanHalfY, ny * tanHalfY, -1.0);
      const origView = [0, 0, effCamDist];

      const rayOrig = qRotateInv(quat, origView[0], origView[1], origView[2]);
      const rayDir = qRotateInv(quat, dirView[0], dirView[1], dirView[2]);

      // Bounding sphere quick-reject (r = 1.24 covers tallest towering mountain spires!)
      const b = dot3(rayOrig[0], rayOrig[1], rayOrig[2], rayDir[0], rayDir[1], rayDir[2]);
      const c = dot3(rayOrig[0], rayOrig[1], rayOrig[2], rayOrig[0], rayOrig[1], rayOrig[2]) - 1.24 * 1.24;
      if (b * b - c < 0) return -1;

      const ox = rayOrig[0], oy = rayOrig[1], oz = rayOrig[2];
      const dx = rayDir[0], dy = rayDir[1], dz = rayDir[2];

      let bestTile = -1;
      let bestT = 1e9;
      const acts = planet.activeIndices;
      for (let k = 0; k < acts.length; k++) {
        const i = acts[k];
        const tris = pickTris[i];
        if (!tris) continue;
        // Rough facing cull (still allow grazing horizon mountains)
        const nDot = MESH.nx[i] * ox + MESH.ny[i] * oy + MESH.nz[i] * oz;
        if (nDot < -0.35) continue;

        for (let t = 0; t < tris.length; t += 9) {
          const ax = tris[t], ay = tris[t + 1], az = tris[t + 2];
          const e1x = tris[t + 3] - ax, e1y = tris[t + 4] - ay, e1z = tris[t + 5] - az;
          const e2x = tris[t + 6] - ax, e2y = tris[t + 7] - ay, e2z = tris[t + 8] - az;

          const hx = dy * e2z - dz * e2y;
          const hy = dz * e2x - dx * e2z;
          const hz = dx * e2y - dy * e2x;
          const a = e1x * hx + e1y * hy + e1z * hz;
          if (a > -1e-6 && a < 1e-6) continue;
          const f = 1.0 / a;
          const sx = ox - ax, sy = oy - ay, sz = oz - az;
          const u = f * (sx * hx + sy * hy + sz * hz);
          if (u < 0.0 || u > 1.0) continue;
          const qx = sy * e1z - sz * e1y;
          const qy = sz * e1x - sx * e1z;
          const qz = sx * e1y - sy * e1x;
          const v = f * (dx * qx + dy * qy + dz * qz);
          if (v < 0.0 || u + v > 1.0) continue;
          const dist = f * (e2x * qx + e2y * qy + e2z * qz);
          if (dist > 0.05 && dist < bestT) {
            bestT = dist;
            bestTile = i;
          }
        }
      }
      return bestTile;
    }

    rendererApi = {
      isHDR: hasHDR,
      usesPostFX: () => usePostFX,
      isReady: () => ready && !contextLost && !initFailed,
      isContextLost: () => contextLost,
      pollReady,
      label: usePostFX ? (hasHDR ? 'WebGL2 HDR' : 'WebGL2 Bloom') : 'WebGL2 Direct',
      resize,
      render,
      pickTile,
      getTilePeakRadius: (idx, isErupted) => (isErupted ? 1.036 : (tilePeakR[idx] || 1.025)),
      getMaxParticles: () => maxParticleCap,
    };
    return rendererApi;
  }

  const api = { create, VISUAL_PRESETS, DEFAULT_VISUAL };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root && typeof window !== 'undefined') {
    root.TectonicGLRenderer = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
