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
  float size = 0.055 + 0.065 * fract(h * 91.7);
  float s = 1.0 - smoothstep(0.0, size, d);
  s = s * s;
  float tw = 0.72 + 0.28 * sin(uTime * twinkleSpd + h * 62.83);
  return s * tw * (0.45 + 0.9 * fract(h * 37.3));
}

float vnoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash31(i + vec3(0,0,0));
  float n100 = hash31(i + vec3(1,0,0));
  float n010 = hash31(i + vec3(0,1,0));
  float n110 = hash31(i + vec3(1,1,0));
  float n001 = hash31(i + vec3(0,0,1));
  float n101 = hash31(i + vec3(1,0,1));
  float n011 = hash31(i + vec3(0,1,1));
  float n111 = hash31(i + vec3(1,1,1));
  return mix(
    mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
    mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
    f.z
  );
}

void main() {
  vec2 ndc = vUV * 2.0 - 1.0;
  vec3 viewDir = normalize(vec3(ndc.x * uAspectTan.x, ndc.y * uAspectTan.y, -1.0));
  vec3 worldDir = normalize(uInvRot * viewDir);

  // Deep cosmic slate-indigo backdrop
  float radial = length(ndc * vec2(0.88, 1.0));
  vec3 col = mix(vec3(0.022, 0.042, 0.088), vec3(0.005, 0.009, 0.019), smoothstep(0.0, 1.35, radial));

  // Subtle distant galactic nebula dust band
  float band = exp(-pow(worldDir.y * 2.3 + worldDir.x * 0.85, 2.0));
  float neb = vnoise(worldDir * 3.8) * 0.6 + vnoise(worldDir * 8.2) * 0.4;
  col += vec3(0.026, 0.042, 0.082) * band * neb * 0.85;
  col += vec3(0.045, 0.020, 0.014) * band * smoothstep(0.45, 0.92, neb) * 0.45;

  // Distant warm solar corona glow
  float sunAmt = max(0.0, dot(viewDir, normalize(vec3(uSunDir.x * 0.72, uSunDir.y * 0.72, -1.0))));
  col += vec3(0.28, 0.19, 0.12) * pow(max(sunAmt, 1e-4), 16.0) * 0.14;
  col += vec3(0.14, 0.24, 0.45) * exp(-radial * 2.2) * 0.16;

  // 3 parallax star layers (warm/cool star tints)
  float s1 = starLayer(worldDir, 58.0, 0.945, 1.15);
  float s2 = starLayer(worldDir * 1.17 + vec3(3.1, 1.7, 5.2), 96.0, 0.955, 1.75);
  float s3 = starLayer(worldDir + vec3(8.4, 2.3, 1.9), 152.0, 0.972, 2.35);
  float tint = vnoise(worldDir * 11.0);
  vec3 starColA = mix(vec3(0.75, 0.88, 1.0), vec3(1.0, 0.88, 0.72), tint);
  col += starColA * s1 * 1.18 + vec3(0.78, 0.86, 1.0) * s2 * 0.68 + vec3(0.88, 0.92, 1.0) * s3 * 0.45;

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
out vec4 vState1; // isToppled, isQuenched, isGlacierRuptured, nearMissRatio
out vec4 vState2; // heatmapNorm, bestGhost, isHover, eruptAge

void main() {
  int tid = int(aTileMeta.x + 0.5);
  vec4 s0 = texelFetch(uStateTex, ivec2(tid, 0), 0);
  vec4 s1 = texelFetch(uStateTex, ivec2(tid, 1), 0);
  vec4 s2 = texelFetch(uStateTex, ivec2(tid, 2), 0);

  float isOcean = aLocalUV.w < 0.5 ? 1.0 : 0.0;
  float collapsedFlag = max(s1.x, s1.z);
  float collapseT = (1.0 - isOcean) * collapsedFlag * smoothstep(0.0, 0.34, s2.w + 0.001);

  vec3 pos = mix(aPos, aCollapsedPos, collapseT);

  // Subtle living ocean swell
  if (isOcean > 0.5) {
    float swell = sin(aPos.x * 16.0 + uTime * 1.45) * cos(aPos.z * 14.0 - uTime * 1.1) * 0.0018;
    pos += normalize(aPos) * swell;
  }

  // Seismic tremor jitter when hit!
  float flash = s0.z;
  if (isOcean < 0.5 && collapsedFlag < 0.5 && flash > 0.12) {
    vec3 dir = normalize(aPos);
    float j = sin(uTime * 68.0 + aTileMeta.x * 4.7) * flash * 0.0075;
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

  gl_Position = uProj * viewPos;
}`;

  const PLANET_FS = `#version 300 es
precision highp float;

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

uniform float uTime;
uniform vec3 uSunDir;
uniform float uDirectionalFaults;
uniform float uHeatmapActive;
uniform float uShowBestGhost;
uniform float uPostRunDone;

out vec4 outColor;

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float noise3(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash31(i + vec3(0,0,0));
  float n100 = hash31(i + vec3(1,0,0));
  float n010 = hash31(i + vec3(0,1,0));
  float n110 = hash31(i + vec3(1,1,0));
  float n001 = hash31(i + vec3(0,0,1));
  float n101 = hash31(i + vec3(1,0,1));
  float n011 = hash31(i + vec3(0,1,1));
  float n111 = hash31(i + vec3(1,1,1));
  return mix(
    mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
    mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
    f.z
  );
}

float fbm3(vec3 p) {
  float v = 0.0;
  float a = 0.52;
  for (int i = 0; i < 3; i++) {
    v += a * noise3(p);
    p = p * 2.13 + vec3(1.7, 9.2, 4.1);
    a *= 0.48;
  }
  return v;
}

vec3 heatmapPalette(float t) {
  float u = clamp(t, 0.0, 1.0);
  vec3 c0 = vec3(0.08, 0.11, 0.30);
  vec3 c1 = vec3(0.14, 0.34, 0.68);
  vec3 c2 = vec3(0.10, 0.68, 0.64);
  vec3 c3 = vec3(0.84, 0.88, 0.24);
  vec3 c4 = vec3(1.35, 0.88, 0.18);
  if (u < 0.25) return mix(c0, c1, u / 0.25);
  if (u < 0.50) return mix(c1, c2, (u - 0.25) / 0.25);
  if (u < 0.75) return mix(c2, c3, (u - 0.50) / 0.25);
  return mix(c3, c4, (u - 0.75) / 0.25);
}

float fissurePattern(vec2 fuv, float radialDist, float baseNoise, float strength, float directional) {
  if (directional > 0.5) {
    // Sweeping parallel tectonic shear cracks along plate fault vector (fuv.x = along, fuv.y = perp)
    float warp = (baseNoise - 0.5) * 0.26;
    float p = fuv.y + warp;
    float laneCount = mix(2.2, 3.6, strength);
    float d = abs(fract(p * laneCount + 0.5) - 0.5);
    float width = mix(0.048, 0.135, strength);
    float alongFade = (1.0 - smoothstep(0.45, 1.06, abs(fuv.x))) * (1.0 - smoothstep(0.62, 0.98, radialDist));
    float line = (1.0 - smoothstep(0.0, width, d)) * alongFade;
    // Secondary crisp center rift line
    float centerRift = (1.0 - smoothstep(0.0, mix(0.045, 0.11, strength), abs(p))) * (1.0 - smoothstep(0.20, 1.00, abs(fuv.x)));
    return clamp(max(line * 0.85, centerRift), 0.0, 1.0);
  } else {
    float ang = atan(fuv.y, fuv.x);
    float spokes = abs(sin(ang * 2.5 + baseNoise * 2.4));
    float width = mix(0.08, 0.22, strength);
    return (1.0 - smoothstep(0.0, width, spokes)) * (1.0 - smoothstep(0.18, 0.96, radialDist));
  }
}

void main() {
  vec3 N = normalize(vViewNormal);
  vec3 V = normalize(-vViewPos);
  vec3 L = normalize(uSunDir);
  vec3 H = normalize(L + V);

  float partId = vLocalUV.w;
  float radial = vLocalUV.x;
  vec2 fuv = vLocalUV.yz;

  float elev = vTileMeta.y;
  float baseStress = vTileMeta.z;
  float ash = vTileMeta.w;
  float bType = vTileExtra.x;
  float isGlacier = vTileExtra.y;
  float isCaldera = vTileExtra.z;
  float edgeFactor = vTileExtra.w;

  float curStress = vState0.x;
  float hitFlash = vState0.z;
  float quenchFlash = vState0.w;
  float isToppled = vState1.x;
  float isQuenched = vState1.y;
  float isGlacRuptured = vState1.z;
  float nearMiss = vState1.w;
  float heatMapNorm = vState2.x;
  float bestGhost = vState2.y;
  float isHover = vState2.z;
  float eruptAge = vState2.w;

  float n1 = fbm3(vObjPos * 14.0);
  float n2 = noise3(vObjPos * 38.0);
  float pulse = 0.5 + 0.5 * sin(uTime * 4.2 + vTileMeta.x * 1.13);

  float ndl = max(0.0, dot(N, L));
  float ndv = max(0.0, dot(N, V));
  float fresnel = pow(max(1.0 - ndv, 1e-4), 3.6);

  // Fill & subtle rim lighting for lush 3D sculptural clarity
  vec3 fillDir = normalize(vec3(0.62, -0.34, 0.52));
  float fill = max(0.0, dot(N, fillDir)) * 0.24;
  float rimLight = pow(max(1.0 - ndv, 1e-4), 2.8) * max(0.0, dot(N, normalize(vec3(-0.35, 0.65, -0.3))));
  vec3 litEnv = vec3(0.14, 0.19, 0.28) + vec3(1.05, 0.99, 0.92) * ndl + vec3(0.32, 0.52, 0.85) * fill + vec3(0.45, 0.72, 1.0) * rimLight * 0.42;

  vec3 albedo = vec3(0.1);
  vec3 emission = vec3(0.0);
  float specPow = 28.0;
  float specStr = 0.08;

  // --- PART 0: DEEP OCEAN ---
  if (partId < 0.5) {
    float w1 = sin(vObjPos.x * 46.0 + uTime * 1.9 + n1 * 5.2);
    float w2 = cos(vObjPos.z * 52.0 - uTime * 1.45 + n2 * 4.0);
    float waveAmt = (w1 + w2) * 0.04;
    vec3 oN = normalize(N + vec3(waveAmt, -waveAmt * 0.8, 0.0));
    float oNdl = max(0.0, dot(oN, L));
    float oSpec = pow(max(1e-4, dot(oN, H)), 64.0);

    vec3 deepWater = vec3(0.028, 0.105, 0.24);
    vec3 midWater = vec3(0.055, 0.22, 0.38);
    vec3 coastal = vec3(0.09, 0.46, 0.58);
    float coastMix = smoothstep(0.32, 0.92, edgeFactor);
    albedo = mix(deepWater, midWater, n1 * 0.65);
    albedo = mix(albedo, coastal, coastMix * 0.78);

    // Subtle animated coastal foam line hugging continents
    float foam = smoothstep(0.76, 0.98, edgeFactor) * (0.45 + 0.55 * sin(uTime * 2.2 + n1 * 12.0));
    albedo = mix(albedo, vec3(0.68, 0.88, 0.98), foam * 0.36);

    vec3 col = albedo * (0.28 + 0.88 * oNdl + fill * 0.65);
    col += vec3(0.65, 0.88, 1.0) * oSpec * 0.58;
    col += vec3(0.06, 0.24, 0.46) * fresnel * 0.55;
    outColor = vec4(col, 1.0);
    return;
  }

  // --- PART 3: MOUNTAIN GLACIER FROZEN SUMMIT LAKE ---
  if (partId > 2.5 && partId < 3.5) {
    if (isGlacRuptured > 0.5) {
      vec3 wetIce = vec3(0.06, 0.26, 0.38);
      albedo = wetIce;
      emission = vec3(0.16, 0.78, 1.05) * (0.35 + quenchFlash * 1.6 + 0.15 * pulse);
      specPow = 96.0; specStr = 0.65;
    } else {
      float iceSwirl = fbm3(vObjPos * 24.0 + vec3(0.0, uTime * 0.12, 0.0));
      albedo = mix(vec3(0.38, 0.82, 0.98), vec3(0.86, 0.98, 1.0), iceSwirl);
      emission = mix(vec3(0.18, 0.65, 0.92), vec3(0.65, 1.15, 1.38), iceSwirl * (0.65 + 0.35 * pulse));
      specPow = 90.0; specStr = 0.75;
    }
  }
  // --- PART 4: SUPER-CALDERA MOLTEN MAGMA BOWL ---
  else if (partId > 3.5 && partId < 4.5) {
    if (isQuenched > 0.5) {
      albedo = vec3(0.12, 0.25, 0.34);
      emission = vec3(0.10, 0.48, 0.65) * (0.25 + quenchFlash * 1.2);
      specPow = 72.0; specStr = 0.55;
    } else {
      float conv = fbm3(vObjPos * 28.0 + vec3(uTime * 0.35, -uTime * 0.22, uTime * 0.18));
      float crust = smoothstep(0.36, 0.72, conv);
      float awake = isToppled > 0.5 ? 1.0 : 0.0;
      vec3 magmaDark = vec3(0.45, 0.12, 0.02);
      vec3 magmaGold = mix(vec3(1.55, 0.65, 0.08), vec3(2.85, 2.25, 0.68), crust);
      if (awake > 0.5) {
        magmaGold = mix(vec3(2.4, 1.25, 0.22), vec3(3.8, 3.1, 1.15), crust);
      }
      albedo = vec3(0.08, 0.04, 0.03);
      emission = mix(magmaDark, magmaGold, 0.35 + 0.65 * (0.7 + 0.3 * pulse)) * mix(0.95, 1.42, awake);
      emission += vec3(1.4, 1.0, 0.4) * hitFlash * 0.9;
    }
  }
  // --- PART 5: SUPER-CALDERA OBSIDIAN RIM COLLAR ---
  else if (partId > 4.5) {
    albedo = vec3(0.09, 0.075, 0.085) * (0.85 + 0.3 * n1);
    float innerRim = 1.0 - smoothstep(0.42, 0.56, radial);
    if (isQuenched > 0.5) {
      emission = vec3(0.18, 0.72, 0.92) * innerRim * 0.55;
    } else {
      float goldTrim = innerRim * (0.72 + 0.28 * pulse);
      emission = vec3(1.9, 1.22, 0.22) * goldTrim * mix(0.8, 1.45, isToppled);
    }
    specPow = 54.0; specStr = 0.35;
  }
  // --- PART 1 & 2: TECTONIC CRUST (Plain / Hill / Mountain / Glacier Slope / Cliff) ---
  else {
    bool isCliff = partId > 1.5 && partId < 2.5;
    bool isGlacSlope = isGlacier > 0.5;
    float heatT = (isQuenched > 0.5 || isGlacSlope) ? 0.0 : clamp((curStress - 0.20) / 0.68, 0.0, 1.0);

    if (isGlacSlope) {
      if (isGlacRuptured > 0.5) {
        albedo = mix(vec3(0.11, 0.28, 0.38), vec3(0.18, 0.44, 0.56), n1);
        emission = vec3(0.16, 0.72, 0.96) * (0.28 + quenchFlash * 1.4);
        specPow = 82.0; specStr = 0.62;
      } else {
        vec3 iceBase = mix(vec3(0.30, 0.62, 0.80), vec3(0.76, 0.93, 0.99), n1 * 0.65 + (1.0 - smoothstep(0.20, 0.75, radial)) * 0.35);
        albedo = isCliff ? iceBase * 0.68 : iceBase;
        emission = vec3(0.14, 0.50, 0.72) * (0.18 + 0.14 * fresnel + 0.08 * pulse);
        specPow = 72.0; specStr = 0.62;
        if (hitFlash > 0.12) emission += vec3(0.8, 1.6, 2.1) * hitFlash * 0.6;
      }
    } else if (isToppled > 0.5) {
      // Erupted volcanic crater cooling over eruptAge (0 -> 1)
      float cool = smoothstep(0.0, 1.25, eruptAge);
      vec3 scorched = vec3(0.10, 0.075, 0.075) * (0.78 + 0.44 * n1);
      albedo = isCaldera > 0.5 ? scorched * 1.15 : scorched;
      float crack = fissurePattern(fuv, radial, n1, 0.88, uDirectionalFaults);
      vec3 hotLava = mix(vec3(2.8, 1.45, 0.35), vec3(1.15, 0.28, 0.05), cool);
      emission = hotLava * (crack * mix(1.0, 0.34, cool) + hitFlash * 0.9 + (1.0 - cool) * 0.32);
      if (isCaldera > 0.5) {
        emission += vec3(1.3, 0.85, 0.15) * (0.35 + 0.25 * (1.0 - cool));
      }
      specPow = 36.0; specStr = 0.16;
    } else {
      // Intact Plain / Hill / Mountain rock palette
      vec3 plainCol = mix(vec3(0.12, 0.15, 0.20), vec3(0.19, 0.22, 0.27), n1);
      vec3 hillCol  = mix(vec3(0.28, 0.24, 0.21), vec3(0.41, 0.36, 0.30), n1);
      vec3 mtnCol   = mix(vec3(0.38, 0.40, 0.45), vec3(0.62, 0.65, 0.70), n1 * 0.65 + (1.0 - radial) * 0.35);

      albedo = elev < 1.5 ? plainCol : elev < 2.5 ? hillCol : mtnCol;

      // Subtle alpine frost on unheated tall mountain ridges
      if (elev > 2.5 && heatT < 0.58 && isQuenched < 0.5 && !isCliff) {
        float snow = (1.0 - smoothstep(0.08, 0.46, radial)) * (0.55 + 0.45 * n2);
        albedo = mix(albedo, vec3(0.78, 0.85, 0.92), snow * 0.58);
      }

      // Dusty ochre Ash Basin silt overlay
      if (ash > 0.12 && isQuenched < 0.5) {
        float ab = clamp(ash * 0.88, 0.0, 0.86);
        vec3 ashCol = mix(vec3(0.56, 0.47, 0.34), vec3(0.72, 0.61, 0.46), n2);
        albedo = mix(albedo, ashCol, ab);
      }

      // Cliff walls darker with subtle horizontal geological strata
      if (isCliff) {
        float strata = 0.72 + 0.28 * sin(length(vObjPos) * 260.0 + n1 * 3.0);
        albedo *= 0.58 * strata;
      }

      // Subtle Voronoi plate boundary darkening near tectonic seams
      float seamDark = (bType > 0.5 && radial > 0.72) ? 0.64 : 1.0;
      albedo *= mix(1.0, seamDark, smoothstep(0.72, 0.96, radial));

      // Wet quenched basalt overrides heat & gleams glossy blue-slate!
      if (isQuenched > 0.5) {
        albedo = mix(albedo * 0.35, vec3(0.08, 0.22, 0.34), 0.72);
        emission = vec3(0.18, 0.85, 1.15) * (quenchFlash * 1.45 + 0.10 * smoothstep(0.75, 0.98, radial));
        specPow = 96.0; specStr = 0.68;
      } else {
        // Warm sub-surface thermal tint on fragile magma zones
        albedo = mix(albedo, albedo + vec3(0.18, 0.05, -0.04), heatT * 0.65);

        // Directional or radial glowing magma fissures!
        float crackStrength = clamp(max(heatT, nearMiss * 0.85), 0.0, 1.0);
        float crack = fissurePattern(fuv, radial, n1, crackStrength, uDirectionalFaults);
        if (crackStrength > 0.20) {
          float glowIntensity = smoothstep(0.20, 0.92, crackStrength) * (0.78 + 0.22 * pulse);
          vec3 coolCrack = vec3(0.55, 0.64, 0.76) * 0.28;
          vec3 magmaCrack = mix(vec3(1.15, 0.30, 0.04), vec3(2.45, 1.55, 0.36), glowIntensity);
          emission += mix(coolCrack, magmaCrack, smoothstep(0.24, 0.55, crackStrength)) * crack * (0.55 + glowIntensity * 0.85);
        } else if (uDirectionalFaults > 0.5 && !isCliff) {
          // Subtle cool fault grain lines even on sturdy crust so players can read wave direction!
          float subtleLine = fissurePattern(fuv, radial, n1, 0.10, 1.0);
          emission += vec3(0.12, 0.17, 0.24) * subtleLine * 0.42;
        }

        // Hit flash pulse
        if (hitFlash > 0.05) {
          emission += vec3(1.9, 1.05, 0.28) * hitFlash * 0.62;
        }
      }
    }
  }

  // Subtle tile edge rim definition for crisp geodesic readability
  float borderRim = smoothstep(0.84, 0.99, radial);
  if (partId < 2.5) {
    float edgeDark = (bType > 0.5) ? 0.52 : 0.72;
    albedo *= mix(1.0, edgeDark, borderRim * 0.65);
  }

  // Zero-Number Post-Run Critical Near-Miss Bridge Highlight (>= 72% stress closed!)
  if (uPostRunDone > 0.5 && isToppled < 0.5 && isQuenched < 0.5 && isGlacier < 0.5 && nearMiss >= 0.72) {
    float nmPulse = 0.55 + 0.45 * sin(uTime * 6.5 + vTileMeta.x);
    float nmRim = smoothstep(0.72, 0.96, radial);
    emission += vec3(2.2, 1.72, 0.68) * nmRim * nmPulse * 1.15;
    emission += vec3(1.2, 0.72, 0.18) * nmPulse * 0.24;
  } else if (nearMiss > 0.18 && isToppled < 0.5 && isQuenched < 0.5 && isGlacier < 0.5) {
    float nmRim = smoothstep(0.80, 0.98, radial);
    emission += vec3(1.3, 0.52, 0.10) * nmRim * nearMiss * 0.65;
  }

  // Prior-Best Footprint Ghost (while aiming next run)
  if (uShowBestGhost > 0.5 && bestGhost > 0.5 && partId < 2.5) {
    float gRim = smoothstep(0.74, 0.96, radial);
    emission += vec3(1.45, 1.10, 0.30) * (gRim * 0.82 + 0.10);
  }

  // Hover targeting rim (cyan warning on Glacier Lakes, crisp gold-white on crust)
  if (isHover > 0.5 && partId < 2.5) {
    float hRim = smoothstep(0.70, 0.96, radial);
    vec3 hCol = isGlacier > 0.5 ? vec3(0.55, 1.65, 2.2) : vec3(1.9, 1.68, 1.12);
    emission += hCol * (hRim * 1.05 + 0.14);
  }

  // 3D Planetary Thermal Heatmap Overlay (retains sculpted 3D relief underneath!)
  if (uHeatmapActive > 0.5 && heatMapNorm >= 0.0 && partId < 3.5) {
    vec3 hCol = heatmapPalette(heatMapNorm);
    float scan = 0.90 + 0.10 * sin(vObjPos.y * 52.0 - uTime * 3.8);
    float hMix = isToppled > 0.5 ? 0.52 : 0.76;
    albedo = mix(albedo, hCol * scan * 0.72, hMix);
    emission = mix(emission * 0.35, hCol * smoothstep(0.65, 1.0, heatMapNorm) * 0.78 * scan, hMix);
    if (heatMapNorm > 0.90 && borderRim > 0.2) {
      emission += vec3(1.8, 1.65, 0.85) * borderRim * 0.9;
    }
  }

  // Combine PBR lighting + specular + Fresnel + HDR emission
  float spec = pow(max(1e-4, dot(N, H)), specPow) * specStr;
  vec3 col = albedo * litEnv + vec3(0.95, 0.96, 1.0) * spec + emission;

  // Subtle atmospheric rim scattering hugging the planet silhouette
  col += vec3(0.18, 0.48, 0.92) * fresnel * 0.28;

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
out vec4 outColor;

void main() {
  vec3 V = normalize(-vViewPos);
  vec3 N = normalize(vViewNormal);
  // Rendered with FRONT culling (inside of outer atmosphere shell)
  float rim = clamp(1.0 - max(0.0, dot(-N, V)), 1e-4, 1.0);
  float glow = pow(rim, 3.2) * smoothstep(0.0, 0.45, 1.0 - rim);
  float sunBias = 0.62 + 0.38 * max(0.0, dot(normalize(vViewPos.xy + vec2(1e-5)), uSunDir.xy));
  vec3 col = mix(vec3(0.08, 0.32, 0.78), vec3(0.28, 0.72, 1.15), pow(rim, 2.0)) * glow * sunBias * 1.15;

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
out vec4 outColor;
void main() {
  vec3 c = texture(uTex, vUV).rgb;
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float knee = uThreshold * 0.45;
  float soft = clamp((luma - uThreshold + knee) / (2.0 * knee + 1e-5), 0.0, 1.0);
  soft = soft * soft;
  float contrib = max(soft * knee, luma - uThreshold) / max(luma, 1e-4);
  outColor = vec4(c * clamp(contrib, 0.0, 1.25), 1.0);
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
out vec4 outColor;

vec3 acesFilm(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  vec3 hdr = texture(uScene, vUV).rgb;
  vec3 b1 = texture(uBloomHalf, vUV).rgb;
  vec3 b2 = texture(uBloomQuarter, vUV).rgb;
  hdr += b1 * 0.40 + b2 * 0.52;

  // Subtle cinematic vignette
  vec2 centered = vUV * 2.0 - 1.0;
  float vig = 1.0 - smoothstep(0.68, 1.48, length(centered)) * 0.26;
  vec3 mapped = acesFilm(hdr * vig * 1.04);
  // Crisp sRGB output
  vec3 srgb = pow(mapped, vec3(1.0 / 2.2));
  outColor = vec4(srgb, 1.0);
}`;

  function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh) || 'unknown shader error';
      gl.deleteShader(sh);
      throw new Error(log);
    }
    return sh;
  }

  function linkProgram(gl, vsSrc, fsSrc) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(prog) || 'unknown link error';
      gl.deleteProgram(prog);
      throw new Error(log);
    }
    return prog;
  }

  // Build sculpted 3D planet geometry + CPU ray-triangle pick array
  function buildPlanetGeometry(planet, params) {
    const MESH = planet.mesh;
    const useGlaciers = !!params.glacierQuench;
    const useCalderas = !!params.superCalderas;

    const verts = [];
    const pickTris = new Array(MESH.count);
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
      const rimR = isGlac ? 1.072 : (eTier === 3 ? 1.070 : eTier === 2 ? 1.048 : 1.022);
      const colRimR = isGlac ? 1.032 : (eTier === 3 ? 1.026 : eTier === 2 ? 1.016 : 1.010);

      // 1. Beveled cliff skirt connecting ocean base -> tile outer rim
      for (let c = 0; c < nc; c++) {
        const n = (c + 1) % nc;
        const bA = scaleVec(corners[c], baseR);
        const bB = scaleVec(corners[n], baseR);
        const tA = insetCorner(cn, corners[c], 0.965, rimR);
        const tB = insetCorner(cn, corners[n], 0.965, rimR);
        const ctA = insetCorner(cn, corners[c], 0.965, colRimR);
        const ctB = insetCorner(cn, corners[n], 0.965, colRimR);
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

      // 2. Sculpted top/peak geometry per geological feature!
      if (isGlac) {
        // Faceted crystalline ice peak cradling a recessed glowing frozen summit lake!
        const lakeFrac = 0.50;
        const rimIceR = 1.124;
        const lakeR = 1.100;
        const colIceRim = 1.038;
        const colLakeR = 1.022;
        const lakeCenter = scaleVec(cn, lakeR);
        const colLakeCenter = scaleVec(cn, colLakeR);

        for (let c = 0; c < nc; c++) {
          const n = (c + 1) % nc;
          const oA = insetCorner(cn, corners[c], 0.965, rimR);
          const oB = insetCorner(cn, corners[n], 0.965, rimR);
          const rA = insetCorner(cn, corners[c], lakeFrac, rimIceR);
          const rB = insetCorner(cn, corners[n], lakeFrac, rimIceR);
          const coA = insetCorner(cn, corners[c], 0.965, colRimR);
          const coB = insetCorner(cn, corners[n], 0.965, colRimR);
          const crA = insetCorner(cn, corners[c], lakeFrac, colIceRim);
          const crB = insetCorner(cn, corners[n], lakeFrac, colIceRim);

          // Ice slope facets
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

          // Recessed bright frozen lake pool (partId = 3)
          pushTri(lakeCenter, rA, rB, colLakeCenter, crA, crB, cn,
            [0.0, 0.0, 0.0, 3.0],
            [lakeFrac, cAlong[c] * lakeFrac, cPerp[c] * lakeFrac, 3.0],
            [lakeFrac, cAlong[n] * lakeFrac, cPerp[n] * lakeFrac, 3.0],
            meta4, extra4, pickList);
        }
      } else if (eTier === 3 && !isCald) {
        // Dramatic faceted 3D pyramidal granite mountain peak!
        const jitterA = (hash01(i * 19.3 + 1.1) - 0.5) * 0.020;
        const jitterB = (hash01(i * 31.7 + 4.9) - 0.5) * 0.020;
        const apexDir = norm3(cn[0] + fu[0] * jitterA + fv[0] * jitterB,
                              cn[1] + fu[1] * jitterA + fv[1] * jitterB,
                              cn[2] + fu[2] * jitterA + fv[2] * jitterB);
        const apexR = 1.132 + hash01(i * 7.7) * 0.014;
        const apexP = scaleVec(apexDir, apexR);
        const colCenter = scaleVec(cn, 1.012);

        for (let c = 0; c < nc; c++) {
          const n = (c + 1) % nc;
          const oA = insetCorner(cn, corners[c], 0.965, rimR);
          const oB = insetCorner(cn, corners[n], 0.965, rimR);
          const coA = insetCorner(cn, corners[c], 0.965, colRimR);
          const coB = insetCorner(cn, corners[n], 0.965, colRimR);
          pushTri(apexP, oA, oB, colCenter, coA, coB, cn,
            [0.0, 0.0, 0.0, 1.0],
            [0.97, cAlong[c] * 0.97, cPerp[c] * 0.97, 1.0],
            [0.97, cAlong[n] * 0.97, cPerp[n] * 0.97, 1.0],
            meta4, extra4, pickList);
        }
      } else {
        // Plain, Terraced Hill, or Super-Caldera base platform
        const outerFrac = isCald ? 0.58 : (eTier === 2 ? 0.68 : 0.86);
        const platR = isCald
          ? (eTier === 3 ? 1.088 : eTier === 2 ? 1.064 : 1.032)
          : (eTier === 2 ? 1.068 : 1.028);
        const colPlatR = isCald ? 1.018 : (eTier === 2 ? 1.012 : 1.006);
        const centerR = isCald ? platR : (eTier === 2 ? 1.072 : 1.029);
        const colCenter = scaleVec(cn, isCald ? 1.012 : 1.004);

        for (let c = 0; c < nc; c++) {
          const n = (c + 1) % nc;
          const oA = insetCorner(cn, corners[c], 0.965, rimR);
          const oB = insetCorner(cn, corners[n], 0.965, rimR);
          const iA = insetCorner(cn, corners[c], outerFrac, platR);
          const iB = insetCorner(cn, corners[n], outerFrac, platR);
          const coA = insetCorner(cn, corners[c], 0.965, colRimR);
          const coB = insetCorner(cn, corners[n], 0.965, colRimR);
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

          if (isCald) {
            // Raised obsidian Super-Caldera collar (partId = 5) + recessed molten gold magma bowl (partId = 4)!
            const innerFrac = 0.41;
            const collarR = platR + 0.024;
            const bowlR = platR + 0.004;
            const colCollarR = 1.036;
            const colBowlR = 1.028;

            const rOutA = insetCorner(cn, corners[c], outerFrac, collarR);
            const rOutB = insetCorner(cn, corners[n], outerFrac, collarR);
            const rInA = insetCorner(cn, corners[c], innerFrac, collarR);
            const rInB = insetCorner(cn, corners[n], innerFrac, collarR);
            const bA = insetCorner(cn, corners[c], innerFrac * 0.92, bowlR);
            const bB = insetCorner(cn, corners[n], innerFrac * 0.92, bowlR);

            const crOutA = insetCorner(cn, corners[c], outerFrac, colCollarR);
            const crOutB = insetCorner(cn, corners[n], outerFrac, colCollarR);
            const crInA = insetCorner(cn, corners[c], innerFrac, colCollarR);
            const crInB = insetCorner(cn, corners[n], innerFrac, colCollarR);
            const cbA = insetCorner(cn, corners[c], innerFrac * 0.92, colBowlR);
            const cbB = insetCorner(cn, corners[n], innerFrac * 0.92, colBowlR);

            const outCollar = norm3(
              (corners[c][0] + corners[n][0]) * 0.5 - cn[0],
              (corners[c][1] + corners[n][1]) * 0.5 - cn[1],
              (corners[c][2] + corners[n][2]) * 0.5 - cn[2]
            );
            // Outer obsidian wall
            pushTri(iA, iB, rOutB, ciA, ciB, crOutB, outCollar,
              [outerFrac, 0, 0, 5.0], [outerFrac, 0, 0, 5.0], [outerFrac, 0, 0, 5.0],
              meta4, extra4, pickList);
            pushTri(iA, rOutB, rOutA, ciA, crOutB, crOutA, outCollar,
              [outerFrac, 0, 0, 5.0], [outerFrac, 0, 0, 5.0], [outerFrac, 0, 0, 5.0],
              meta4, extra4, pickList);
            // Collar crest ring
            pushTri(rOutA, rOutB, rInB, crOutA, crOutB, crInB, cn,
              [outerFrac, 0, 0, 5.0], [outerFrac, 0, 0, 5.0], [innerFrac, 0, 0, 5.0],
              meta4, extra4, pickList);
            pushTri(rOutA, rInB, rInA, crOutA, crInB, crInA, cn,
              [outerFrac, 0, 0, 5.0], [innerFrac, 0, 0, 5.0], [innerFrac, 0, 0, 5.0],
              meta4, extra4, pickList);
            // Recessed molten magma bowl (partId = 4)
            const bowlC = scaleVec(cn, bowlR - 0.004);
            const colBowlC = scaleVec(cn, colBowlR + 0.004);
            pushTri(bowlC, bA, bB, colBowlC, cbA, cbB, cn,
              [0.0, 0.0, 0.0, 4.0],
              [innerFrac, cAlong[c] * innerFrac, cPerp[c] * innerFrac, 4.0],
              [innerFrac, cAlong[n] * innerFrac, cPerp[n] * innerFrac, 4.0],
              meta4, extra4, pickList);
          } else {
            const pC = scaleVec(cn, centerR);
            pushTri(pC, iA, iB, colCenter, ciA, ciB, cn,
              [0.0, 0.0, 0.0, 1.0],
              [outerFrac, cAlong[c] * outerFrac, cPerp[c] * outerFrac, 1.0],
              [outerFrac, cAlong[n] * outerFrac, cPerp[n] * outerFrac, 1.0],
              meta4, extra4, pickList);
          }
        }
      }

      pickTris[i] = new Float32Array(pickList);
    }

    return { data: new Float32Array(verts), vertCount: verts.length / 21, pickTris };
  }

  function create(canvas, MESH) {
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
    let hasHDR = !!extColorFloat;
    let usePostFX = true;
    let contextLost = false;

    const isSmallOrTouch = (typeof window !== 'undefined') &&
      ((window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || window.innerWidth < 800);
    let adaptiveScale = 1.0;
    let frameTimes = [];
    let maxParticleCap = isSmallOrTouch ? 240 : 600;

    // Reusable matrices & buffers (zero GC churn!)
    const matModel = new Float32Array(16);
    const matView = new Float32Array(16);
    const matProj = new Float32Array(16);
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
    let atmoVAO = null, atmoVBO = null, atmoIBO = null, atmoIdxCount = 0;
    let ribbonVAO = null, ribbonVBO = null;
    let partVAO = null, partVBO = null;
    let emptyVAO = null;
    let stateTex = null;

    // Offscreen HDR / Bloom FBOs
    let fbW = 1, fbH = 1, b1W = 1, b1H = 1, b2W = 1, b2H = 1;
    let fboMSAA = null, rbMSAAColor = null, rbMSAADepth = null;
    let fboScene = null, texScene = null, rbSceneDepth = null;
    let fboBloomA = null, texBloomA = null, fboBloomB = null, texBloomB = null;
    let fboBloomC = null, texBloomC = null, fboBloomD = null, texBloomD = null;
    let usingMSAA = false;

    let cssW = 800, cssH = 500, camDist = 4.35;
    const fovRad = (32 * Math.PI) / 180;
    let lastPlanetRef = null;
    let lastParamsKey = '';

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

    function initGLResources() {
      programs = {
        sky: linkProgram(gl, FS_QUAD_VS, SKY_FS),
        planet: linkProgram(gl, PLANET_VS, PLANET_FS),
        atmo: linkProgram(gl, ATMO_VS, ATMO_FS),
        ribbon: linkProgram(gl, RIBBON_VS, RIBBON_FS),
        particle: linkProgram(gl, PARTICLE_VS, PARTICLE_FS),
        bright: linkProgram(gl, FS_QUAD_VS, BRIGHT_FS),
        blur: linkProgram(gl, FS_QUAD_VS, BLUR_FS),
        composite: linkProgram(gl, FS_QUAD_VS, COMPOSITE_FS),
      };

      // Cache uniform locations
      const cache = (p, names) => {
        const u = {};
        names.forEach((n) => { u[n] = gl.getUniformLocation(p, n); });
        return u;
      };
      programs.skyU = cache(programs.sky, ['uInvRot', 'uAspectTan', 'uTime', 'uSunDir']);
      programs.planetU = cache(programs.planet, [
        'uModel', 'uView', 'uProj', 'uStateTex', 'uTime', 'uSunDir',
        'uDirectionalFaults', 'uHeatmapActive', 'uShowBestGhost', 'uPostRunDone',
      ]);
      programs.atmoU = cache(programs.atmo, ['uView', 'uProj', 'uRadius', 'uSunDir', 'uFarWaves', 'uFarCount', 'uTime']);
      programs.ribbonU = cache(programs.ribbon, ['uModel', 'uView', 'uProj', 'uTime']);
      programs.partU = cache(programs.particle, ['uModel', 'uView', 'uProj']);
      programs.brightU = cache(programs.bright, ['uTex', 'uThreshold']);
      programs.blurU = cache(programs.blur, ['uTex', 'uStep']);
      programs.compU = cache(programs.composite, ['uScene', 'uBloomHalf', 'uBloomQuarter']);

      emptyVAO = gl.createVertexArray();

      // Dynamic state texture (256 x 3 RGBA32F, NEAREST)
      stateTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, stateTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 256, 3, 0, gl.RGBA, gl.FLOAT, stateData);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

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
    }

    function uploadPlanetMesh(planet, params) {
      const built = buildPlanetGeometry(planet, params);
      pickTris = built.pickTris;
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

    try {
      initGLResources();
    } catch (err) {
      console.warn('[TectonicGLRenderer] Init failed, falling back to Canvas 2D:', err);
      return null;
    }

    // Context-loss recovery
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      contextLost = true;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      try {
        extColorFloat = gl.getExtension('EXT_color_buffer_float');
        hasHDR = !!extColorFloat;
        initGLResources();
        if (lastPlanetRef) lastParamsKey = '';
        contextLost = false;
      } catch (err) {
        console.warn('[TectonicGLRenderer] Restore failed:', err);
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
      camDist = aspect >= 1.0 ? 4.35 : 4.35 / Math.max(0.68, aspect);
      if (!contextLost) buildFBOs(pw, ph);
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

    function addGeodesicRing(centerIdx, angleRad, radiusScale, halfW, col, faultDir, dashed) {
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
      for (let i = 0; i <= segs; i++) {
        const th = (i / segs) * Math.PI * 2;
        const ct = Math.cos(th), st = Math.sin(th);
        const lr = faultDir ? angleRad * Math.hypot(ct * stretchU, st * stretchV) : angleRad;
        const ca = Math.cos(lr), sa = Math.sin(lr);
        pts[i] = [
          (ca * cx + sa * (ct * u[0] + st * v[0])) * radiusScale,
          (ca * cy + sa * (ct * u[1] + st * v[1])) * radiusScale,
          (ca * cz + sa * (ct * u[2] + st * v[2])) * radiusScale,
        ];
      }
      for (let i = 0; i < segs; i++) {
        if (dashed && (i % 2 === 1)) continue;
        addRibbonQuad(pts[i], pts[i + 1], halfW, halfW, col, col, i / segs, (i + 1) / segs);
      }
    }

    function addGeodesicArc(iA, iB, rBase, rApex, halfW, colStart, colEnd, animTime, pulseSpeed) {
      const a = [MESH.nx[iA], MESH.ny[iA], MESH.nz[iA]];
      const b = [MESH.nx[iB], MESH.ny[iB], MESH.nz[iB]];
      const segs = 8;
      let prev = null;
      let prevC = null;
      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        const px = a[0] + (b[0] - a[0]) * t;
        const py = a[1] + (b[1] - a[1]) * t;
        const pz = a[2] + (b[2] - a[2]) * t;
        const l = Math.hypot(px, py, pz) || 1;
        const r = rBase + Math.sin(t * Math.PI) * rApex;
        const cur = [(px / l) * r, (py / l) * r, (pz / l) * r];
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
      if (contextLost || !scene.planet) return;
      const tFrame0 = performance.now();

      const {
        planet, simState, solution, params, quat, shakeMag, animTime,
        hoverTile, selectedStrikes, history, bestToppledMask, showHeatmap,
        isOptimalPreview, meteorQueue, sparks, eruptAge, quenchAge,
      } = scene;

      // Rebuild sculpted planet mesh only when planet or visual feature flags change
      const pKey = `${planet.seed}|${planet.archetype}|${params.glacierQuench ? 1 : 0}|${params.superCalderas ? 1 : 0}`;
      if (planet !== lastPlanetRef || pKey !== lastParamsKey) {
        uploadPlanetMesh(planet, params);
        lastPlanetRef = planet;
        lastParamsKey = pKey;
      }

      // 1. Update live RGBA32F GPU state texture
      const refBest = Math.max(1e-6, (solution && solution.bestSingleScore) || 1);
      const hasScores = !!(solution && solution.scoresByTile);
      const showGhost = !simState && !!bestToppledMask && !showHeatmap;

      for (let i = 0; i < MESH.count; i++) {
        const active = planet.active[i] === 1;
        const baseS = planet.stress0[i];
        const curS = (active && simState) ? simState.stress[i] : baseS;
        const pkS = (active && simState) ? simState.stressPeak[i] : baseS;
        const flash = (active && simState) ? simState.hitFlash[i] : 0;
        const qFlash = (active && simState) ? simState.quenchFlash[i] : 0;
        const toppled = (active && simState && simState.toppled[i]) ? 1 : 0;
        const quenched = (active && simState && simState.quenched[i]) ? 1 : 0;
        const glacRup = (active && simState && simState.glacierRuptured[i]) ? 1 : 0;
        const nm = (active && simState && !quenched)
          ? clamp((pkS - baseS) / Math.max(0.05, 1.0 - baseS), 0, 1)
          : 0;
        const hm = (active && showHeatmap && hasScores && solution.scoresByTile[i] >= 0)
          ? Math.pow(clamp(solution.scoresByTile[i] / refBest, 0, 1), 1.15)
          : -1.0;
        const gh = (active && showGhost && bestToppledMask[i]) ? 1 : 0;
        const hv = (active && i === hoverTile) ? 1 : 0;
        const ea = (active && eruptAge) ? eruptAge[i] : 0;

        const r0 = i * 4;
        stateData[r0] = curS; stateData[r0 + 1] = pkS; stateData[r0 + 2] = flash; stateData[r0 + 3] = qFlash;
        const r1 = (256 + i) * 4;
        stateData[r1] = toppled; stateData[r1 + 1] = quenched; stateData[r1 + 2] = glacRup; stateData[r1 + 3] = nm;
        const r2 = (512 + i) * 4;
        stateData[r2] = hm; stateData[r2 + 1] = gh; stateData[r2 + 2] = hv; stateData[r2 + 3] = ea;
      }
      gl.bindTexture(gl.TEXTURE_2D, stateTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 3, gl.RGBA, gl.FLOAT, stateData);

      // 2. Setup Camera & Matrices
      const aspect = cssW / cssH;
      const sx = shakeMag > 0 ? (Math.random() - 0.5) * shakeMag * 0.0085 : 0;
      const sy = shakeMag > 0 ? (Math.random() - 0.5) * shakeMag * 0.0085 : 0;
      qToMat4(quat, matModel);
      makeViewTranslate(sx, sy, -camDist, matView);
      makePerspective(fovRad, aspect, 0.2, 24.0, matProj);

      // Inverse rotation 3x3 for starfield skybox
      invRot3[0] = matModel[0]; invRot3[1] = matModel[4]; invRot3[2] = matModel[8];
      invRot3[3] = matModel[1]; invRot3[4] = matModel[5]; invRot3[5] = matModel[9];
      invRot3[6] = matModel[2]; invRot3[7] = matModel[6]; invRot3[8] = matModel[10];

      const camRightObj = qRotateInv(quat, 1, 0, 0);
      const tanHalfY = Math.tan(fovRad * 0.5);

      // 3. Collect volumetric ribbons (shockwaves, diagnostic arcs, hover ring, pins, beacon, meteor tail)
      ribbonVertCount = 0;
      const showFault = !!params.directionalFaults;
      const useGlaciers = !!params.glacierQuench;

      // Far-side eruption horizon waves
      let farCount = 0;
      if (simState && simState.waves.length > 0) {
        for (let w = 0; w < simState.waves.length; w++) {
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
          // Glowing HDR geodesic shockwave ring hugging the globe!
          addGeodesicRing(
            wv.src,
            wv.radius * MESH.avgAngleRad,
            1.084,
            0.018 + alpha * 0.022,
            [2.15, 0.96 + alpha * 0.55, 0.22, alpha * 0.92],
            showFault ? [planet.faultX[wv.src], planet.faultY[wv.src], planet.faultZ[wv.src]] : null,
            false
          );
        }
      }

      // Post-run fracture propagation veins (amber-gold) & glacier meltwater flood paths (icy cyan)
      if (simState && !showHeatmap) {
        const acts = planet.activeIndices;
        for (let k = 0; k < acts.length; k++) {
          const i = acts[k];
          const par = simState.parentTile[i];
          if (simState.toppled[i] && par >= 0) {
            addGeodesicArc(par, i, 1.072, 0.028, 0.0085,
              [1.95, 1.08, 0.24, 0.72], [1.45, 0.56, 0.14, 0.58], animTime, 3.2);
          }
          const fPar = simState.floodParent[i];
          if (simState.quenched[i] && fPar >= 0) {
            addGeodesicArc(fPar, i, 1.078, 0.032, 0.0125,
              [0.35, 1.85, 2.35, 0.90], [0.18, 1.08, 1.65, 0.72], animTime, 4.8);
          }
        }
      }

      // Hover targeting ring & directional blast preview
      if (hoverTile >= 0) {
        const e = planet.elev[hoverTile];
        const eCfg = (root.TectonicSim && root.TectonicSim.ELEV_CFG)
          ? root.TectonicSim.ELEV_CFG
          : { plainReach: 1.36, hillReach: 1.18, mtnReach: 1.0 };
        const reachMult = params.elevationPhysics
          ? (e === 1 ? eCfg.plainReach : e === 2 ? eCfg.hillReach : eCfg.mtnReach)
          : 1.12;
        const isHG = useGlaciers && planet.isGlacier[hoverTile];
        const fDir = showFault ? [planet.faultX[hoverTile], planet.faultY[hoverTile], planet.faultZ[hoverTile]] : null;
        addGeodesicRing(
          hoverTile,
          params.blastRadius * reachMult * MESH.avgAngleRad,
          1.095,
          0.010,
          isHG ? [0.42, 1.75, 2.25, 0.78] : [1.85, 1.48, 0.72, 0.68],
          fDir,
          true
        );
        // Inner reticle ring
        addGeodesicRing(
          hoverTile,
          0.068,
          1.118,
          0.008,
          isHG ? [0.65, 2.0, 2.4, 0.95] : [2.2, 2.0, 1.6, 0.92],
          null,
          false
        );
      }

      // Prior daily run strike pins
      const playerRuns = history.filter((h) => !h.isOptimal);
      let bestPct = -1;
      for (const h of playerRuns) if (h.pct > bestPct) bestPct = h.pct;
      for (const h of playerRuns) {
        const isBest = h.pct === bestPct;
        for (const s of h.strikes) {
          addGeodesicRing(
            s, isBest ? 0.064 : 0.044, 1.115, isBest ? 0.011 : 0.007,
            isBest ? [2.15, 1.68, 0.36, 0.95] : [1.1, 1.25, 1.45, 0.65],
            null, false
          );
        }
      }

      // Active selected strike pulsing ring
      const pulse = 0.5 + 0.5 * Math.sin(animTime * 5.0);
      for (const s of selectedStrikes) {
        addGeodesicRing(
          s, 0.072 + pulse * 0.02, 1.125, 0.010,
          isOptimalPreview ? [2.4, 2.0, 0.45, 0.95] : [1.9, 1.9, 1.9, 0.9],
          null, false
        );
      }

      // 100.0% Optimal Golden Vertical Beacon Beam & rotating crystal crown!
      if (showHeatmap && solution && solution.optimalStrikes) {
        for (const s of solution.optimalStrikes) {
          const n = [MESH.nx[s], MESH.ny[s], MESH.nz[s]];
          const pBase = [n[0] * 1.06, n[1] * 1.06, n[2] * 1.06];
          const pMid = [n[0] * 1.26, n[1] * 1.26, n[2] * 1.26];
          const pTop = [n[0] * 1.44, n[1] * 1.44, n[2] * 1.44];
          addBeamSegment(pBase, pMid, 0.036, 0.022, [2.6, 2.05, 0.48, 0.92], [2.4, 1.85, 0.42, 0.62], camRightObj);
          addBeamSegment(pMid, pTop, 0.022, 0.006, [2.4, 1.85, 0.42, 0.62], [2.2, 1.65, 0.38, 0.08], camRightObj);
          // Halo crown flare around beacon tip
          addGeodesicRing(s, 0.088 + pulse * 0.015, 1.40, 0.014, [2.6, 2.1, 0.6, 0.85], null, false);
        }
      }

      // Incoming blazing meteor plasma tail ribbon
      partVertCount = 0;
      if (meteorQueue && meteorQueue.length > 0) {
        for (let i = 0; i < meteorQueue.length; i++) {
          const m = meteorQueue[i];
          if (m.t < 0) continue;
          const u = clamp(m.t / m.dur, 0, 1);
          const targetAlt = 1.08;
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
          pushParticle(n[0] * 1.40, n[1] * 1.40, n[2] * 1.40, 0.13 + pulse * 0.03, 3.2, 2.4, 0.72, 0.95);
          pushParticle(n[0] * 1.40, n[1] * 1.40, n[2] * 1.40, 0.065, 3.6, 3.2, 2.1, 1.0);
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
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, stateTex);
      gl.uniform1i(programs.planetU.uStateTex, 0);
      gl.uniform1f(programs.planetU.uTime, animTime);
      gl.uniform3f(programs.planetU.uSunDir, SUN_VIEW[0], SUN_VIEW[1], SUN_VIEW[2]);
      gl.uniform1f(programs.planetU.uDirectionalFaults, showFault ? 1.0 : 0.0);
      gl.uniform1f(programs.planetU.uHeatmapActive, showHeatmap && hasScores ? 1.0 : 0.0);
      gl.uniform1f(programs.planetU.uShowBestGhost, showGhost ? 1.0 : 0.0);
      gl.uniform1f(programs.planetU.uPostRunDone, (simState && simState.done) ? 1.0 : 0.0);
      gl.bindVertexArray(planetVAO);
      gl.drawArrays(gl.TRIANGLES, 0, planetVertCount);

      // 1c. Atmospheric Fresnel Halo + Far-Side Eruption Aurora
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
      gl.bindVertexArray(atmoVAO);
      gl.drawElements(gl.TRIANGLES, atmoIdxCount, gl.UNSIGNED_SHORT, 0);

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
        if (usingMSAA) {
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fboMSAA);
          gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fboScene);
          gl.blitFramebuffer(0, 0, fbW, fbH, 0, 0, fbW, fbH, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        }

        gl.disable(gl.DEPTH_TEST);
        gl.bindVertexArray(emptyVAO);

        // Bright-extract -> BloomA (half-res)
        gl.bindFramebuffer(gl.FRAMEBUFFER, fboBloomA);
        gl.viewport(0, 0, b1W, b1H);
        gl.useProgram(programs.bright);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texScene);
        gl.uniform1i(programs.brightU.uTex, 0);
        gl.uniform1f(programs.brightU.uThreshold, hasHDR ? 0.98 : 0.78);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        // Half-res separable blur H & V (A -> B -> A)
        gl.useProgram(programs.blur);
        gl.uniform1i(programs.blurU.uTex, 0);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fboBloomB);
        gl.bindTexture(gl.TEXTURE_2D, texBloomA);
        gl.uniform2f(programs.blurU.uStep, 1.0 / b1W, 0.0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fboBloomA);
        gl.bindTexture(gl.TEXTURE_2D, texBloomB);
        gl.uniform2f(programs.blurU.uStep, 0.0, 1.0 / b1H);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        // Quarter-res separable blur H & V (A -> C(H) -> D(V) -> C(H) -> D(V))
        gl.viewport(0, 0, b2W, b2H);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fboBloomC);
        gl.bindTexture(gl.TEXTURE_2D, texBloomA);
        gl.uniform2f(programs.blurU.uStep, 1.35 / b2W, 0.0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fboBloomD);
        gl.bindTexture(gl.TEXTURE_2D, texBloomC);
        gl.uniform2f(programs.blurU.uStep, 0.0, 1.35 / b2H);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fboBloomC);
        gl.bindTexture(gl.TEXTURE_2D, texBloomD);
        gl.uniform2f(programs.blurU.uStep, 1.75 / b2W, 0.0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fboBloomD);
        gl.bindTexture(gl.TEXTURE_2D, texBloomC);
        gl.uniform2f(programs.blurU.uStep, 0.0, 1.75 / b2H);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        // Final Composite + ACES Tone Map -> Screen
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.useProgram(programs.composite);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texScene);
        gl.uniform1i(programs.compU.uScene, 0);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texBloomA);
        gl.uniform1i(programs.compU.uBloomHalf, 1);
        gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, texBloomD);
        gl.uniform1i(programs.compU.uBloomQuarter, 2);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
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
    function pickTile(cssX, cssY, quat, planet) {
      if (contextLost || !planet) return -1;
      const nx = (cssX / cssW) * 2.0 - 1.0;
      const ny = 1.0 - (cssY / cssH) * 2.0;
      const aspect = cssW / cssH;
      const tanHalfY = Math.tan(fovRad * 0.5);
      const dirView = norm3(nx * aspect * tanHalfY, ny * tanHalfY, -1.0);
      const origView = [0, 0, camDist];

      const rayOrig = qRotateInv(quat, origView[0], origView[1], origView[2]);
      const rayDir = qRotateInv(quat, dirView[0], dirView[1], dirView[2]);

      // Bounding sphere quick-reject (r = 1.18 covers tallest peaks)
      const b = dot3(rayOrig[0], rayOrig[1], rayOrig[2], rayDir[0], rayDir[1], rayDir[2]);
      const c = dot3(rayOrig[0], rayOrig[1], rayOrig[2], rayOrig[0], rayOrig[1], rayOrig[2]) - 1.18 * 1.18;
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

    return {
      isHDR: hasHDR,
      usesPostFX: () => usePostFX,
      label: hasHDR ? 'WebGL2 HDR' : 'WebGL2',
      resize,
      render,
      pickTile,
      getMaxParticles: () => maxParticleCap,
    };
  }

  const api = { create };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.TectonicGLRenderer = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
