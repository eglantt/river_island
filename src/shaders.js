import * as THREE from 'three';

// Shared uniforms updated once per frame
export const U = {
  // wind v2 (wind demo): parameter block and per-species flexibility / lean (see wind-demo.js for the meaning)
  uWP: { value: [0, 1, 2, 3, 4, 5].map(() => new THREE.Vector4()) }, uSpF: { value: [1, 0.85, 0.5, 0.2, 0.55, 0.8, 1, 0.6] }, uSpL: { value: [1, 1, 1, 1, 1, 1, 1, 1] },
  uFireGust: { value: 0 }, // gust at the campfire (CPU copy of the gust field)
  uTime: { value: 0 }, uWind: { value: 0.3 },
  // (0.0.67) the wind's running phases, added up a frame at a time (main.js): moving the wind slider changes only how fast
  // they run from now on. (time x speed made every swing and the water re-run the whole game at the new speed: the
  // trees shook wildly and the water ran backwards for the few seconds the wind took to settle.)
  // uPhA: x boughs, y trunks (1/period), z grass and reeds, w bushes; uPhB: x leaf flutter, y water, z, w the tent;
  // uPhG: xy the gust field's drift, zw the simple (low quality) gust drift; uPhC: xy the water's wind ripple drift
  uPhA: { value: new THREE.Vector4() }, uPhB: { value: new THREE.Vector4() }, uPhG: { value: new THREE.Vector4() }, uPhC: { value: new THREE.Vector4() }, uWindDir: { value: new THREE.Vector2(0.85, 0.53) },
  tNoise: { value: null }, tHzn: { value: null }, tWaterN: { value: null }, tDepth: { value: null },
  uCloudOff: { value: new THREE.Vector2() }, uCover: { value: 0.1 }, uDark: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uMoonDir: { value: new THREE.Vector3(0, -1, 0) },
  uSunVis: { value: 1 }, uNight: { value: 0 }, uMoonPhase: { value: 0.4 }, uMoonVis: { value: 0 },
  uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() },
  uSunCol: { value: new THREE.Color() }, uCloudLit: { value: new THREE.Color() }, uCloudDark: { value: new THREE.Color() },
  uAmb: { value: new THREE.Color() }, uWet: { value: 0 }, uRain: { value: 0 }, uFlash: { value: 0 },
  uDuck: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 0, 0)) },
  // swimming birds for the clearer water over their feet: x, z, heading, size (0: none); 0-5 ducks, 6-8 gulls
  uBirdW: { value: Array.from({ length: 9 }, () => new THREE.Vector4(0, 0, 0, 0)) },
  uSnk: { value: Array.from({ length: 72 }, () => new THREE.Vector4(0, 0, -100, 0)) }, uSnB: { value: Array.from({ length: 3 }, () => new THREE.Vector4(0, 0, 0, 0)) },
  uRip: { value: [new THREE.Vector4(0, 0, -99, 0), new THREE.Vector4(0, 0, -99, 0), new THREE.Vector4(0, 0, -99, 0), new THREE.Vector4(0, 0, -99, 0)] },
  uCam: { value: new THREE.Vector3() }, uMist: { value: 0 }, uFogCol: { value: new THREE.Color() },
  uFF: { value: 0 }, uBolt: { value: new THREE.Vector4(0, 0, 0, 0) }, uCampOn: { value: 0 }, uFireL: { value: new THREE.Vector4(0, 0, 0, 0) }, uFireC: { value: new THREE.Vector3(1, 0.6, 0.29) }, uTentA: { value: new THREE.Vector4(0, 0, 0, 0) }, uTentB: { value: new THREE.Vector2(1, 0) }, uFirePh: { value: 0 }, uFireW: { value: new THREE.Vector4(0, 0, 0, 0) }, uFlashP: { value: new THREE.Vector4(0, 0, 0, 0) }, uFlashD: { value: new THREE.Vector4(0, -1, 0, 0.9) }, uFlashC: { value: new THREE.Vector4(1, 1, 1, 0.95) }, uFlashK: { value: new THREE.Vector2(2, 1) }, uCampA: { value: new THREE.Vector4(0, 0, 999, 999) }, uCampB: { value: new THREE.Vector4(1, 0, 1, 1) }, uOpen: { value: 1 }, uRainbow: { value: 0 }, uHaze: { value: new THREE.Color() }, uMtnK: { value: new THREE.Vector3(1, 1, 1) }, uLee: { value: new THREE.Vector4(0, 0, 1, 0) }, uLeeS: { value: new THREE.Vector3(1, 1, 0) }, uSunOccM: { value: 1 }, uSunOcc: { value: 1 }, uMoonOcc: { value: 1 }, uFogNear: { value: 100 }, uFogFar: { value: 6000 }, uFogSky: { value: 0 }, uSkyFog: { value: new THREE.Color() }, uDust: { value: 0 }, uPx: { value: 1 }, uDepthBox: { value: new THREE.Vector4(-480, -240, 960, 480) },
  uRiver: { value: new THREE.Vector4(0, 0, 0, 40) }, // meander a1,f1(phase),.., halfwidth
  // (0.0.85) ground fog (see HFOG): x density at the water (1/m), y height scale (m), z water level, w clumps (0 on low);
  // uHFS: sun direction, forward glow; uHFW: xy clumps' drift (noise units)
  uTentY: { value: 0 }, // (0.0.91) the tent's ground height: fireflies keep out of it
  uPit: { value: new THREE.Vector2(0.95, 0.95) }, // (0.0.87) grass round the fire pit: hidden inside x, trodden down (lower, drier) out to y
  uRockB: { value: 0.04 }, // (0.0.86) stone relief depth (m)
  // (0.0.92) night fog: x the extra exponential density (1/m), y its share 0..1 (night x the 'fog' weather; the sky's cover);
  // uHFL: the campfire lighting the fog (position, strength)
  uNFog: { value: new THREE.Vector4(0, 0, 0, 0) }, uNFogC: { value: new THREE.Vector3() }, uHFL: { value: new THREE.Vector4(0, -100, 0, 0) },
  uHF: { value: new THREE.Vector4(0, 0.9, 0, 1) }, uHFS: { value: new THREE.Vector4(0, 1, 0, 0) }, uHFW: { value: new THREE.Vector2() },
};

// ---------- (0.0.85) ground fog ----------
// The mist of 0.0.84 was three flat sheets: they cut the reeds and the bank along straight lines and, looked at along
// the river, their noise squeezed into streaks like a liquid surface. Now every material takes a fog whose density is
// greatest at the water and drops off with height, summed along the line of sight (closed form): stems sink into it
// from below, far over the water it is a solid pale band, from above there is little of it. A slow noise drifting with
// the wind thins and thickens it (clumps, gaps); towards the sun it glows warm. Two pale sheets (mistMaterial) are left
// for the air between things.
export const HFOG = /* glsl */`
#ifndef HF_DEF
#define HF_DEF
uniform vec4 uHF, uHFS, uNFog, uHFL; uniform vec3 uNFogC; uniform vec2 uHFW;
float hfH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float hfN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0 - 2.0*f);
  return mix(mix(hfH(i), hfH(i + vec2(1.0, 0.0)), f.x), mix(hfH(i + vec2(0.0, 1.0)), hfH(i + vec2(1.0, 1.0)), f.x), f.y); }
// clumps: stretched along the wind
float hfClump(vec2 q){
  vec2 w = normalize(vec2(0.85, 0.53)); vec2 r = vec2(dot(q, w), dot(q, vec2(-w.y, w.x)));
  return hfN(r * vec2(0.045, 0.11) + uHFW) * 0.6 + hfN(r * vec2(0.12, 0.27) + uHFW * 1.7 + 5.3) * 0.4;
}
// x: share of fog between the eye (c) and the point (p); rgb-free, the colour is the caller's
float hfAmt(vec3 p, vec3 c){
  if (uHF.x <= 0.0) return 0.0;
  vec3 r = p - c; float L = length(r);
  // below the water the fog is as at the surface (under the clear shallows the bed took far more than the water over it: a hard edge)
  float H = uHF.y, ec = min((uHF.z - c.y) / H, 0.0), ep = min((uHF.z - p.y) / H, 0.0), dy = (max(p.y, uHF.z) - max(c.y, uHF.z)) / H;
  float od = uHF.x * L * (abs(dy) > 1e-3 ? (exp(ec) - exp(ep)) / dy : exp(ec));
  if (uHF.w > 0.0) od *= mix(1.0, 0.2 + 1.6 * (hfClump(p.xz) * 0.55 + hfClump(mix(c.xz, p.xz, 0.6)) * 0.45), uHF.w);
  return (1.0 - exp(-od)) * 0.94;
}
// (0.0.92) the fog colour as the sky shows it: the fog is mixed in after the tone mapping and the sRGB step, so the raw
// (linear) colour comes out far darker than the same colour on the sky. By day that is the look the day fog was tuned
// to and stays; at night in fog (uNFog.y) the colour goes through the same steps: the woods turn grey like the sky
// around them instead of black silhouettes
// (with the bloom pass all of it is drawn linear and tone-mapped once at the end: nothing to do; without it, on the
// medium and low settings, the fog is mixed in on screen colours: uNFogC is the sky's fog colour as the screen shows it,
// worked out on the CPU, main.js)
vec3 nfCol(vec3 c){
  #ifdef TONE_MAPPING
    if (uNFog.y > 0.0) return mix(c, uNFogC, uNFog.y);
  #endif
  return c;
}
vec3 hfCol(vec3 base, vec3 vd){
  float g = pow(max(dot(vd, uHFS.xyz), 0.0), 6.0) * uHFS.w;
  return base * (1.04 + g * vec3(0.85, 0.55, 0.25));
}
#endif
`;
THREE.ShaderChunk.fog_pars_vertex = `#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vFogWP;
#endif
`;
THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogWP = cameraPosition + transpose(mat3(viewMatrix)) * mvPosition.xyz;
#endif
`;
THREE.ShaderChunk.fog_pars_fragment = THREE.ShaderChunk.fog_pars_fragment.replace('varying float vFogDepth;', 'varying float vFogDepth;\n\tvarying vec3 vFogWP;\n' + HFOG);
THREE.ShaderChunk.fog_fragment = THREE.ShaderChunk.fog_fragment.replace(/#endif\s*$/, `\t{ vec3 d_ = vFogWP - cameraPosition; float a_ = hfAmt(vFogWP, cameraPosition); if (a_ > 0.0) gl_FragColor.rgb = mix(gl_FragColor.rgb, hfCol(fogColor, normalize(d_)), a_); }\n#endif\n`);
// (0.0.92) at night in the "fog" weather: an extra exponential fog over the linear one (0 by day: the day fog is as it
// was), and the campfire lighting the fog round it: the light scattered towards the eye along the line of sight up to
// the surface (closed form for a point light, a soft fall-off with the distance from the ray), so whatever stands
// between the eye and the fire hides its glow
THREE.ShaderChunk.fog_fragment = THREE.ShaderChunk.fog_fragment.replace('\t{ vec3 d_ = vFogWP', `\tif (uNFog.x > 0.0) gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, 1.0 - exp(-uNFog.x * vFogDepth));
\tif (uHFL.w > 0.0) { vec3 r_ = vFogWP - cameraPosition; float L_ = length(r_); vec3 v_ = r_ / max(L_, 1e-3), pc_ = uHFL.xyz - cameraPosition; float b_ = dot(pc_, v_), h_ = sqrt(max(dot(pc_, pc_) - b_ * b_, 0.04));
\t  gl_FragColor.rgb += vec3(1.0, 0.5, 0.2) * uHFL.w * (atan((L_ - b_) / h_) - atan(-b_ / h_)) / h_ * exp(-h_ * 0.6); }
\t{ vec3 d_ = vFogWP`);
THREE.ShaderChunk.fog_fragment = THREE.ShaderChunk.fog_fragment.replace(/fogColor/g, 'fogC_').replace('#ifdef USE_FOG', '#ifdef USE_FOG\n\tvec3 fogC_ = nfCol(fogColor);');
if (!THREE.ShaderChunk.fog_fragment.includes('uHFL.w') || !THREE.ShaderChunk.fog_fragment.includes('hfAmt') || !THREE.ShaderChunk.fog_pars_fragment.includes('vFogWP')) console.error('HFOG: fog chunks not patched');

// ---------- (0.0.86) stone surface (ROCK) ----------
// all from a 3D value noise at the world position, no pictures: grain of the granite (dark mica and light quartz
// specks), slow mottling, a few thin cracks, lichen and rust spots, moss on the tops and the north (-z) faces; a fine
// relief (bump) that catches the light. Finer layers fade out with distance (no shimmer)
const RNOISE = /* glsl */`
uniform float uRockB;
uniform vec4 uFlashP, uFlashD, uFlashC, uFireW; uniform vec2 uFlashK;
float rH3(vec3 p){ p = fract(p*0.3183099 + 0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x + p.y + p.z)); }
float rSpeck(vec3 p, float th){ vec3 i = floor(p), f = fract(p); float h = rH3(i);
  vec3 o = vec3(rH3(i + 11.1), rH3(i + 23.7), rH3(i + 5.3)) * 0.4 + 0.3; float r = 0.2 + 0.18 * rH3(i + 41.0);
  return step(th, h) * (1.0 - smoothstep(r * 0.6, r, length(f - o))); }
float rN3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0 - 2.0*f);
  return mix(mix(mix(rH3(i), rH3(i + vec3(1,0,0)), f.x), mix(rH3(i + vec3(0,1,0)), rH3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(rH3(i + vec3(0,0,1)), rH3(i + vec3(1,0,1)), f.x), mix(rH3(i + vec3(0,1,1)), rH3(i + vec3(1,1,1)), f.x), f.y), f.z); }
`;
const ROCKCOL = /* glsl */`
  #ifdef ROCK
  float rockWet = 0.0;
  {
    float px = length(fwidth(vWp));
    float fG = 1.0 - smoothstep(0.004, 0.012, px);
    float mot = rN3(vWp * 2.2) * 0.6 + rN3(vWp * 7.0 + 2.0) * 0.4;
    vec3 c = diffuseColor.rgb * (0.8 + 0.4 * mot);
    #ifndef ROCKLO
      // grains: round specks, one per small cell (~1 cm), each cell dark (mica), light (quartz) or neither; far off the
      // average shade instead (no shimmer)
      float fD = 1.0 - smoothstep(0.003, 0.009, px), fL = 1.0 - smoothstep(0.004, 0.012, px);
      float sd = max(rSpeck(vWp * 48.0, 0.45), rSpeck(vWp * 80.0 + 9.2, 0.5)), sl = rSpeck(vWp * 38.0 + 3.7, 0.4);
      c *= mix(1.0 - 0.22, 1.0 - 0.55 * sd, fD);
      c = mix(c, min(c * 1.45 + 0.03, vec3(1.0)), mix(0.25, sl, fL) * 0.5);
      c *= mix(1.0, 0.86 + 0.28 * rN3(vWp * 160.0), fD);
      c *= mix(1.0, 0.94 + 0.12 * rN3(vWp * 22.0), fG);
    #endif
    // (0.0.90) the dark 'cracks' of 0.0.86 are gone: long smooth winding lines, like worm tracks
    // (0.0.87) lichen: separate round colonies 2-10 cm, one per cell (two sizes of cell), lobed edge, a paler rim, thin
    // (the grain shows through); in clusters, more on the tops and the south (+z) faces, little on the sides, none
    // underneath; grey-green and pale yellow-green, now and then a small orange one. Far off: a faint average tint
    {
      vec3 wn0 = normalize(vWN);
      float where = smoothstep(-0.15, 0.5, wn0.y + max(wn0.z, 0.0) * 0.35) * smoothstep(0.32, 0.55, rN3(vWp * 1.4 + 21.0));
      if (where > 0.0) {
        float fC = 1.0 - smoothstep(0.004, 0.012, px);
        vec3 lc = vec3(0.0); float la = 0.0;
        for (int k = 0; k < 2; k++) {
          vec3 q = vWp * (k == 0 ? 10.0 : 6.0) + float(k) * 17.3, i = floor(q), f = fract(q);
          float h = rH3(i + 3.0);
          if (h < 0.4) continue;
          vec3 o = vec3(rH3(i + 11.1), rH3(i + 23.7), rH3(i + 5.3)) * 0.36 + 0.32;
          float r = 0.14 + 0.18 * rH3(i + 41.0), d = length(f - o) + (rN3(q * 5.0) - 0.5) * 0.09;
          float a = 1.0 - smoothstep(r * 0.82, r, d);
          if (a <= 0.0) continue;
          float t = rH3(i + 63.0);
          vec3 col = t < 0.08 ? vec3(0.55, 0.2, 0.03) : (t < 0.45 ? vec3(0.5, 0.52, 0.24) : vec3(0.47, 0.5, 0.38));
          col *= (0.85 + 0.25 * rN3(q * 9.0)) * (1.0 + 0.18 * smoothstep(r * 0.55, r * 0.85, d)); // paler rim
          float aa = a * (0.55 + 0.25 * rH3(i + 77.0)) * (t < 0.08 ? smoothstep(0.24, 0.16, r) : 1.0);
          if (aa > la) { la = aa; lc = col; }
        }
        c = mix(c, lc, la * where * fC);
        c = mix(c, vec3(0.4, 0.43, 0.29), 0.08 * where * (1.0 - fC)); // far off
      }
    }
    // (0.0.87) rust: faint streaks running down the sides (was: big brown rings)
    {
      float st = rN3(vec3(vWp.x * 26.0, vWp.y * 1.6, vWp.z * 26.0) + 40.0) * smoothstep(0.55, 0.75, rN3(vWp * 1.1 + 33.0));
      c = mix(c, c * vec3(1.05, 0.82, 0.62), smoothstep(0.6, 0.85, st) * 0.35 * (1.0 - smoothstep(0.4, 0.8, abs(normalize(vWN).y))));
    }
    // moss on the tops and the north faces
    vec3 wn = normalize(vWN);
    float mo = smoothstep(0.62, 0.95, wn.y + max(-wn.z, 0.0) * 0.45 + (rN3(vWp * 2.5 + 5.0) - 0.5) * 0.7) * smoothstep(0.6, 0.76, rN3(vWp * 1.2 + 9.0) * 0.75 + rN3(vWp * 6.0) * 0.25);
    c = mix(c, vec3(0.12, 0.19, 0.05) * (0.75 + 0.5 * rN3(vWp * 24.0)), mo * 0.8);
    // (0.0.91) wet in the rain (uWet: up in ~35 s of rain, down in ~3.5 min after it): darker (~38%) and a little richer;
    // drying unevenly: the tops and the sunny sides first, the foot, the hollows and the mossy places last, by a patchy
    // edge. rockWet feeds the sheen (below)
    {
      float dp = rN3(vWp * 1.7 + 51.0) * 0.6 + rN3(vWp * 5.0 + 3.0) * 0.4;
      float up = clamp(wn.y * 0.5 + 0.5, 0.0, 1.0) * 0.6 + max(dot(wn, uSunDir), 0.0) * 0.4;
      float th = max(0.03, 0.65 * (dp * 0.5 + up * 0.5) - 0.05 - mo * 0.15);
      rockWet = clamp((uWet - th) / 0.15, 0.0, 1.0);
      c = mix(c, c * vec3(0.64, 0.62, 0.58), rockWet * (1.0 - 0.4 * mo));
    }
    diffuseColor.rgb = c;
  }
  #endif
`;
const ROCKNRM = /* glsl */`
  #include <normal_fragment_maps>
  #if defined(ROCK) && !defined(ROCKLO)
  { // fine relief: a height field from the noise, turned into a tilt of the normal (as three's bump map does)
    float px = length(fwidth(vWp)); float fF = 1.0 - smoothstep(0.005, 0.015, px);
    float h = rN3(vWp * 4.0) * 0.5 + rN3(vWp * 13.0) * 0.3 + rN3(vWp * 40.0) * 0.2 * fF;
    vec2 dH = vec2(dFdx(h), dFdy(h)) * uRockB;
    vec3 sp = -vViewPosition, sx = dFdx(sp), sy = dFdy(sp);
    vec3 R1 = cross(sy, normal), R2 = cross(normal, sx); float det = dot(sx, R1) * faceDirection;
    normal = normalize(abs(det) * normal - sign(det) * (dH.x * R1 + dH.y * R2));
  }
  #endif
`;
const CLOUD = /* glsl */`
float cloudDensity(vec2 uv){
  float a = texture2D(tNoise, uv + uCloudOff).r;
  float b = texture2D(tNoise, uv*2.31 + uCloudOff*1.6 + vec2(.37,.71)).g;
  return a*.68 + b*.32;
}
float cloudCov(float d){ return smoothstep(1.0-uCover-0.10, 1.0-uCover+0.20, d); }
`;

const SKYFN = /* glsl */`
vec3 skyBase(vec3 d){
  float y = max(d.y, 0.0);
  vec3 c = mix(uHor, uZen, pow(y, 0.42));
  float sd = max(dot(d, uSunDir), 0.0);
  float clear = 1.0 - uDark*0.85;
  c += uGlow * (pow(sd, 5.0)*0.28 + pow(sd, 40.0)*0.5) * clear;
  c += uGlow * 0.45 * exp(-y*9.0) * pow(sd, 2.5) * clear;
  if (d.y < 0.0) c = mix(uHor, uHor*0.55, clamp(-d.y*4.0, 0.0, 1.0));
  return c;
}
`;

// ---------- generic material patch: wind sway, cloud shadows, ground detail ----------
export const WOPT = { v2: false };
const W2HEAD = /* glsl */`
uniform vec4 uWP[6]; uniform float uSpF[8]; uniform float uSpL[8];
varying float vFl;
#ifdef TWA
attribute vec4 wndA; attribute vec4 wndB; attribute vec2 wndC; attribute vec3 wndD;
#endif
#ifdef LEAFI
attribute vec4 iWA; attribute vec4 iWB; attribute vec2 iWC; attribute vec3 iWD;
#endif
float w2hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
// the gust field: two octaves of noise drifting downwind, so a gust is a patch that runs over the trees and the grass
float w2gust(vec2 p) {
  vec2 q = (p - uPhG.xy) / max(uWP[2].z, 2.0);
  float g = texture2D(tNoise, q).b * 0.65 + texture2D(tNoise, q * 2.3 + 0.37).b * 0.35;
  float c = 0.5 - 0.5 * clamp(uWP[4].w, 0.05, 1.0) * 0.6;
  return smoothstep(c - 0.05, 1.0 - c + 0.05, g);
}
// bend a point given relative to the root: cantilever shape (offset ~ height^2), the length from the root is kept
vec3 w2bend(vec3 rel, float H, float A, vec2 dir) {
  float t = clamp(rel.y / max(H, 0.1), 0.0, 1.3), L = length(rel);
  rel.xz += dir * (A * H * t * t);
  return L > 1e-4 ? normalize(rel) * L : rel;
}
vec3 w2rot(vec3 v, vec3 k, float a) { float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c); }
`;
const PROJ = /* glsl */`
#if defined(WIND2) && defined(LEAFI)
{ // leaf flutter: the blade twists about its midrib (local y), fast and small
  vec2 lp = instanceMatrix[3].xz;
  float WLf = uWind * uWind, gl = w2gust(lp), fph = w2hash(lp * 7.3) * 6.283;
  float fs = sin(uPhB.x * 6.283 * (0.8 + 0.4 * w2hash(lp * 3.1)) + fph);
  float fa = uWP[1].w * (0.12 * uWind + WLf) * (0.4 + gl) * fs;
  float c = cos(fa), sn = sin(fa);
  transformed.xz = vec2(c * transformed.x - sn * transformed.z, sn * transformed.x + c * transformed.z);
  vFl = max(0.0, fs) * clamp(WLf * (0.4 + gl) * 1.6, 0.0, 1.0) * step(0.5, w2hash(lp * 11.7) + gl * 0.6);
}
#endif
#ifdef LILY
  transformed.xz *= mix(0.25, 1.0, uOpen * sway + (1.0 - sway));
  transformed.y += sway * (1.0 - uOpen) * 0.05;
#endif
vec4 mvPosition = vec4(transformed, 1.0);
#ifdef HIDECAMP
  vTrm = 0.0;
#endif
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
  #ifdef HIDECAMP
  if (uCampOn > 0.5) {
    vec2 o = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz;
    vec2 d = o - uCampA.xy;
    vec2 l = vec2(d.x * uCampB.x - d.y * uCampB.y, d.x * uCampB.y + d.y * uCampB.x); // tent-local (x across, y along)
    bool inTent = abs(l.x) < uCampB.z + 0.12 && abs(l.y) < uCampB.w + 0.35;
    // (0.0.88) by the tuft's edge, not its root: PITK is the half-width of the material's base shape, times the
    // instance's width, plus a little for the lean of its top; a tuft whose edge would reach over the ring (+5 cm)
    // is narrowed and lowered to keep it outside, and hidden if that would take more than half of it (0.0.87 went by
    // the root alone: the wide cards of "realism" lay over the stones)
    float dP = length(o - uCampA.zw);
    float ro = uPit.x - 0.06;
    float fp = length(instanceMatrix[0].xyz) * float(PITK) + length(instanceMatrix[1].xyz) * 0.12;
    float fk = clamp((dP - ro) / max(fp, 0.001), 0.0, 1.0);
    // (0.0.94) the tent the same way: a tuft whose edge would reach through a wall (+5 cm) is narrowed or hidden (the
    // wide cards rooted just outside came in through the side walls)
    { vec2 q = abs(l) - (uCampB.zw - 0.05); float dT = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
      float fkT = clamp(dT / max(fp, 0.001), 0.0, 1.0); if (dT < 0.0 || fkT < 0.5) inTent = true; fk = min(fk, fkT); }
    bool inPit = dP < ro || fk < 0.5;
    if (inTent || inPit) mvPosition.y -= 5.0;
    else { // (0.0.87) trodden round the pit: half height at the stones, full by uPit.y
      vTrm = 1.0 - smoothstep(uPit.x, uPit.y, dP);
      vec3 o3 = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
      mvPosition.xyz = o3 + (mvPosition.xyz - o3) * vec3(fk, fk * (1.0 - 0.5 * vTrm), fk);
    }
  }
  #endif
#endif
vec4 wpp = modelMatrix * mvPosition;
#ifdef WIND2
{
  float wind = uWind, WL = wind * wind;
  vec2 dir = uWindDir;
  vec3 kx = vec3(dir.y, 0.0, -dir.x); // rotating about kx by +a tilts "up" toward the wind
#if defined(TWA) || defined(LEAFI)
  #ifdef LEAFI
  vec4 WA = iWA, WB = iWB; vec2 WC = iWC; vec3 WD = iWD;
  #else
  vec4 WA = wndA, WB = wndB; vec2 WC = wndC; vec3 WD = wndD;
  #endif
  float H = WA.z;
  if (H > 0.05) {
    int sp = int(WA.w + 0.5);
    float flex = uSpF[sp], leanK = uSpL[sp];
    vec3 root = vec3(WA.x, WC.y, WA.y);
    float g = w2gust(root.xz), ph = w2hash(root.xz) * 6.283;
    vGust = g;
    // whole tree: steady lean + slow sway (its own period) + the gust; the trunk bends as a beam, its length kept
    float per = mix(0.8, 1.25, w2hash(root.xz + 3.1)) * (0.75 + 0.025 * H); // x the period slider (in uPhA.y)
    float osc = sin(uPhA.y * 6.283 / per + ph) + 0.35 * sin(uPhA.y * 6.283 / per * 2.3 + ph * 1.7);
    float A = flex * leanK * (uWP[0].x * WL * (1.0 + uWP[0].w * (g - 0.35)) + uWP[0].y * (0.06 * wind + WL) * osc * 0.5);
    // the branch (attached at att) and, on it, a strand that starts at WD (a hanging shoot); for the trunk all three coincide
    vec3 att = WB.xyz, sv = WD - att, dv = wpp.xyz - WD, b = sv + dv;
    vec3 attB = root + w2bend(att - root, H, A, dir);
    // the branch swings about where it leaves the trunk: streams out with the wind, swings in its own rhythm;
    // hanging shoots (willow, birch) are lifted and carried downwind like ribbons
    float bl = length(b), bw = clamp(bl / max(WB.w, 0.2), 0.0, 1.0);
    float bph = w2hash(att.xz + att.y) * 6.283;
    float bosc = sin(uPhA.x * 6.283 * (0.45 + 0.5 * w2hash(att.xz + 1.7)) + bph);
    float upd = clamp(b.y / max(bl, 1e-3) * 2.5, -1.0, 1.0);
    float phi = bw * flex * (uWP[1].x * WL * (0.5 + 0.9 * g) * upd + uWP[1].y * (0.08 * wind + WL) * bosc * 0.35);
    float dl = length(dv), hangW = WC.x * smoothstep(0.0, -0.3, dv.y);
    float psi = hangW * uWP[1].z * WL * (0.5 + 0.9 * g) * (1.0 + 0.2 * bosc) * min(1.0, dl / 0.6);
    vec3 b2 = w2rot(sv, kx, phi) + w2rot(dv, kx, phi - psi);
    float ta = clamp((att.y - root.y) / max(H, 0.1), 0.0, 1.3);
    b2 = w2rot(b2, kx, 2.0 * A * ta); // the branch follows the slope of the bent trunk
    wpp.xyz = attB + b2;
  }
#elif defined(USE_INSTANCING)
  // instanced plants (grass, reeds, flowers, bank bushes, the bank forest and its impostors): each instance bends
  // as a whole about its root, with the gust taken at the root, so a stem / a tree never distorts
  vec3 root = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float Hs = WH * length(instanceMatrix[1].xyz);
  float g = w2gust(root.xz), ph = w2hash(root.xz) * 6.283;
  vGust = g;
  float A = 0.0;
  #if defined(WKG) || defined(WKR)
    #ifdef WKR
    float lean = uWP[3].z, gr = uWP[3].w;
    #else
    float lean = uWP[3].x, gr = uWP[3].y;
    #endif
    A = lean * (0.1 * wind + WL) * (0.4 + gr * g) + uWP[4].y * (0.04 + 0.12 * WL) * sin(uPhA.z + ph);
  #elif defined(WKF)
    float per = mix(0.8, 1.25, w2hash(root.xz + 3.1));
    A = uWP[5].x * uSpF[4] * (uWP[0].x * WL * (1.0 + uWP[0].w * (g - 0.35)) + uWP[0].y * (0.06 * wind + WL) * sin(uPhA.y * 6.283 / per + ph) * 0.5);
  #else
    A = uWP[4].x * (0.1 * wind + WL) * (0.4 + 0.8 * g) + 0.05 * WL * sin(uPhA.w + ph);
  #endif
  wpp.xyz = root + w2bend(wpp.xyz - root, Hs, A, dir);
#endif
}
#else
float gst = texture2D(tNoise, wpp.xz*0.013 - uPhG.zw).b;
vGust = gst;
float sw = sway * uAmp;
#ifdef TENT
{ // canvas: flaps and billows in the gusts; pinned seams (sway 0) never move, so nothing opens up
  float WL = uWind*uWind, g2 = smoothstep(0.3, 0.85, gst);
  float fl = sin(uPhB.z + wpp.x*2.1 + wpp.z*1.7) * 0.6 + sin(uPhB.w + wpp.z*3.1) * 0.4;
  vec2 d = uWindDir*(WL*(0.25 + 0.6*g2)) + vec2(fl, -fl) * (0.01 + 0.1*WL*(0.4 + g2));
  wpp.xz += d * sw; wpp.y += fl * sw * (0.005 + 0.05*WL);
}
#else
vec2 wv = uWindDir * (uWind*(0.25 + 1.5*gst*gst)) + vec2(sin(uTime*1.9 + wpp.x*0.8 + wpp.z*0.35), cos(uTime*1.45 + wpp.z*0.7)) * 0.1 * (0.25 + uWind);
wpp.xz += wv * sw; wpp.y -= dot(wv,wv) * sw * 0.3;
#endif
#endif
vWp = wpp.xyz; vWN = normal;
#ifdef CLIFF
vCl = aCl;
#endif
mvPosition = viewMatrix * wpp;
gl_Position = projectionMatrix * mvPosition;
`;

// (0.0.75) the campfire's light, computed in every patched material (it replaced the point light and the painted
// ground glow: no edge, no stripes on the bumps, no blots in the tent). Five points of the flame (0.0.78; a soft
// penumbra), intensity / d^1.25 with a smooth cut-off at 14 m, Lambert; thin blades and
// leaves (FWRAP) are lit from both sides. The tent (uTentA: base centre, on; uTentB: cos, sin of its yaw) shadows it: a
// path through its dome is blocked, a softer chord softens the edge; from inside, light gets in only through the door
const FIRELIGHT = `
#ifndef NOFIRE
  if (uFireL.w > 0.001) {
    vec3 fd_ = uFireL.xyz - vWp; float d_ = length(fd_);
    if (d_ < 14.5) {
      // (0.0.76) the world normal from three's own (view-space, with the model's and the instance's rotation and the face
      // direction); vWN is the object-space normal and was wrong for anything turned (the tent at 90 deg lit only edge-on)
      vec3 Nf = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
      float lit = 0.0;
      // (0.0.78) five points of the flame (low, high, middle and left / right across the line to the tent) for a smooth
      // penumbra
      vec2 sideV = normalize(vec2(-(uTentA.z - uFireL.z), uTentA.x - uFireL.x) + 1e-5);
      for (int s_ = 0; s_ < 5; s_++) {
        vec3 off_ = s_ == 0 ? vec3(0.0, -0.3, 0.0) : s_ == 1 ? vec3(0.0, 0.35, 0.0) : s_ == 2 ? vec3(0.0) : s_ == 3 ? vec3(sideV.x, 0.0, sideV.y) * 0.22 : vec3(-sideV.x, 0.0, -sideV.y) * 0.22;
        vec3 Lp = uFireL.xyz + off_;
        vec3 L = Lp - vWp; float dl = max(length(L), 0.5); L /= dl;
        float ndl = dot(Nf, L);
        #ifdef FWRAP
          ndl = 0.35 + 0.65 * abs(ndl);
        #else
          ndl = max(ndl, 0.0);
        #endif
        float w_ = clamp(1.0 - pow(dl / 14.0, 4.0), 0.0, 1.0);
        float vis = 1.0;
        if (uTentA.w > 0.5) {
          vec3 a0 = vWp - uTentA.xyz, a1 = Lp - uTentA.xyz;
          vec3 P = vec3(a0.x * uTentB.x - a0.z * uTentB.y, a0.y, a0.x * uTentB.y + a0.z * uTentB.x);
          vec3 Q = vec3(a1.x * uTentB.x - a1.z * uTentB.y, a1.y, a1.x * uTentB.y + a1.z * uTentB.x);
          float u_ = clamp(P.y / 1.1, 0.0, 1.0), cs = pow(max(1.0 - pow(u_, 1.8), 0.0), 0.6);
          float kq = max(abs(P.x) / 1.0, abs(P.z) / 0.75);
          vec3 Nl = vec3(Nf.x * uTentB.x - Nf.z * uTentB.y, Nf.y, Nf.x * uTentB.y + Nf.z * uTentB.x);
          bool nearC = P.y > -0.05 && P.y < 1.12 && kq < cs + 0.015;
          bool inside_ = nearC && ((P.y < 0.06 && Nl.y > 0.6) || kq < cs - 0.1 || dot(Nl, P - vec3(0.0, 0.35, 0.0)) < 0.0);
          if (inside_) {
            float pass_ = 0.0;
            if (Q.z > 0.62 && P.z < 0.62) {
              vec3 E = P + (Q - P) * ((0.62 - P.z) / (Q.z - P.z));
              float e = (E.x / 0.6) * (E.x / 0.6) + ((E.y - 0.125) / 0.725) * ((E.y - 0.125) / 0.725);
              pass_ = (1.0 - smoothstep(0.75, 1.0, e)) * smoothstep(0.1, 0.15, E.y);
            }
            vis = pass_;
          } else {
            // outside: march along the path through the tent's box and test its true shape (rectangular sections
            // shrinking upward), so the shadow starts at the corners and ridges; a light margin softens the edge
            vec3 dr = Q - P;
            vec3 inv = 1.0 / (dr + vec3(1e-5));
            vec3 t1v = (vec3(-1.02, 0.0, -0.77) - P) * inv, t2v = (vec3(1.02, 1.12, 0.77) - P) * inv;
            vec3 tmn = min(t1v, t2v), tmx = max(t1v, t2v);
            float ta = max(max(tmn.x, tmn.y), max(tmn.z, 0.1 / dl)), tb = min(min(tmx.x, tmx.y), min(tmx.z, 1.0));
            if (ta < tb) {
              float occ = 0.0;
              for (int m_ = 0; m_ < 12; m_++) {
                vec3 X = P + dr * mix(ta, tb, (float(m_) + 0.5) / 12.0);
                float uu = clamp(X.y / 1.1, 0.0, 1.0), cc = pow(max(1.0 - pow(uu, 1.8), 0.0), 0.6);
                float kk = max(abs(X.x) / 1.0, abs(X.z) / 0.75);
                occ = max(occ, smoothstep(cc + 0.02, cc - 0.04, kk) * step(0.0, X.y));
              }
              vis = 1.0 - occ;
            }
          }
        }
        lit += ndl * w_ * w_ / pow(dl, 1.25) * vis * 0.2; // five points (0.2 each); a gentler falloff than the old point light (d^1.6): it had the painted glow on top
      }
      outgoingLight += diffuseColor.rgb * uFireC * uFireL.w * lit * 0.31831;
    }
  }
#endif
`;
// (0.0.78) the hand torch (a spot light) on thin things - leaves, branch cards, blades: lit from whichever side faces
// it (a thin leaf lets light through); 0.0.77's demo showed the cards turned away from it as black leaves in mid-air.
// Only inside the spot-light loop: the sun and the moon light them as before
const SPOT2 = (() => {
  const c = THREE.ShaderChunk.lights_fragment_begin, i = c.indexOf('#if ( NUM_SPOT_LIGHTS > 0 )'), j = c.indexOf('#pragma unroll_loop_end', i);
  const re = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  if (c.slice(i, j).indexOf(re) < 0) throw new Error('SPOT2: three.js lights chunk changed');
  // (0.0.79) tree leaves (LEAFI): their own colours are dark (~0.1, fine in the sun), so the torch barely showed on
  // them. In the beam only: x3.5 (a thin leaf glows under a torch), lit through from behind a little yellower; and the
  // torch's share is kept apart (tSpot_) and added after the leaves' night floor, which used to swallow it
  const part = c.slice(i, j).replace(re, `{ vec3 nS_ = dot(geometryNormal, directLight.direction) < 0.0 ? -geometryNormal : geometryNormal;
    #ifdef LEAFI
      bool thru_ = dot(geometryNormal, directLight.direction) < 0.0; // light from the far side of the leaf
      directLight.color *= 3.5 * (thru_ ? vec3(1.1, 1.2, 0.75) : vec3(1.0));
      ReflectedLight rS_ = ReflectedLight(vec3(0.0), vec3(0.0), vec3(0.0), vec3(0.0));
      RE_Direct( directLight, geometryPosition, nS_, geometryViewDir, geometryClearcoatNormal, material, rS_ );
      tSpot_ += rS_.directDiffuse;
    #else
      #ifdef HIDECAMP
        // (0.0.91) grass, cattail, flowers: the torch close by x0.82 (looking down it went nearly white), back to x1 by 12 m
        directLight.color *= mix(0.82, 1.0, smoothstep(6.0, 12.0, length(geometryPosition)));
      #endif
      #ifdef TBOOST
        // (0.0.84) only off at a distance (x1 within ~4 m, x3.5 from ~12 m): under the feet it blew the grass cards out
        directLight.color *= mix(1.0, 3.5, smoothstep(4.0, 12.0, length(geometryPosition)));
      #endif
      #ifdef TVERT
        // (0.0.83) cattail and the grass cards: their normals point up (even light by day), but the torch shines
        // nearly level from the hand: 30-40 m off they got a few percent. As standing leaves: at least 0.6
        // only far off (8-20 m and on): close by the same level beam blew the near leaves out
        directLight.color *= mix(1.0, max(1.0, 0.6 / max(dot(nS_, directLight.direction), 0.01)), smoothstep(8.0, 20.0, length(geometryPosition)));
      #endif
      #ifdef TGRASS
        // (0.0.80) far off the beam grazes the ground (~3 deg at 30 m) and flat ground gets ~5% of it; where the ground is
        // grass (greenish, above the water) the blades stand up and catch it: at least ~0.45 of it, as on a standing blade.
        // Bare earth, sand and stones keep the true incidence
        {
          float nl_ = dot(geometryNormal, directLight.direction);
          float gr_ = smoothstep(0.0, 0.04, diffuseColor.g - max(diffuseColor.r, diffuseColor.b)) * smoothstep(0.2, 0.6, vWp.y);
          if (nl_ > 0.0) directLight.color *= mix(1.0, max(1.0, 0.45 / max(nl_, 0.01)), gr_);
          directLight.color *= mix(1.0, mix(0.82, 1.0, smoothstep(6.0, 12.0, length(geometryPosition))), gr_); // (0.0.91) grassy ground close by x0.82, as the grass
        }
      #endif
      #ifdef BAT
        // (0.0.80) bats: the thin wing membrane, lit through from behind, glows a little warm
        if (dot(geometryNormal, directLight.direction) < 0.0) directLight.color *= vec3(1.25, 0.85, 0.6);
      #endif
      RE_Direct( directLight, geometryPosition, nS_, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
    #endif
    }`);
  return 'vec3 tSpot_ = vec3(0.0);\n' + c.slice(0, i) + part + c.slice(j);
})();
// (0.0.97) the bark textures. BIRCHB: the birch tile is 1.2 m tall (uv.y / 2), every other repeat mirrored left to
// right; below ~2 m over the tree's foot (aBH) the dark patches of the field grow and merge into the dark foot bark
// (uBDark: the tile with every pixel a patch; not mirrored, so the foot has no seams). SPRUCEB: every other repeat
// mirrored top to bottom (the same row meets itself: no seam); uv.x < -0.5 marks the untextured dry twigs.
const BARK_MAP = `
  #if defined(BIRCHB)
  {
    vec2 uv0 = vMapUv * vec2(1.0, 0.5), gm = vec2(mod(floor(uv0.y), 2.0) > 0.5 ? -1.0 : 1.0, 1.0), uvm = uv0 * gm;
    vec2 gx = dFdx(uv0), gy = dFdy(uv0);
    vec3 cw = textureGrad(map, uvm, gx * gm, gy * gm).rgb, cd = textureGrad(uBDark, uv0, gx, gy).rgb;
    float f = textureGrad(uBField, uvm, gx * gm, gy * gm).r;
    float thr = 0.56 - 0.4 * smoothstep(1.9, 0.1, vBH), e = f - thr, gr = step(0.002, 0.56 - thr);
    float k = smoothstep(-0.004, 0.012, e) * gr, z = smoothstep(-0.09, -0.02, e) * (1.0 - k) * gr;
    vec3 cc = mix(cw, cw * 0.62, z * 0.7); cc = mix(cc, cd, k);
    diffuseColor.rgb *= cc;
  }
  #elif defined(SPRUCEB)
  if (vMapUv.x > -0.5) {
    float sg = mod(floor(vMapUv.y), 2.0) > 0.5 ? -1.0 : 1.0; vec2 gm = vec2(1.0, sg);
    diffuseColor.rgb *= textureGrad(map, vMapUv * gm, dFdx(vMapUv) * gm, dFdy(vMapUv) * gm).rgb;
  }
  #else
  #include <map_fragment>
  #endif`;
export function barkHook(sh, defs, bark) {
  if (!defs || (defs.BIRCHB === undefined && defs.SPRUCEB === undefined)) return;
  if (defs.BIRCHB !== undefined) {
    sh.uniforms.uBDark = { value: bark.dark }; sh.uniforms.uBField = { value: bark.field };
    sh.vertexShader = 'attribute float aBH;\nvarying float vBH;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vBH = aBH;');
    sh.fragmentShader = 'uniform sampler2D uBDark, uBField;\nvarying float vBH;\n' + sh.fragmentShader;
  }
  sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', BARK_MAP);
}
export function patch(mat, key, amp = 0, defs = {}) {
  mat.defines = Object.assign({}, mat.defines || {}, key === 'tent' ? { TENT: '' } : {}, defs);
  if (['grass', 'reed', 'flower', 'bankbush', 'forest', 'forestfol', 'leaf', 'leafI', 'foliage', 'bushfol', 'algae'].includes(key) || key.startsWith('imp')) mat.defines.FWRAP = '';
  // (0.0.80) the torch: the bank forest, its distant cards and the bank bushes get the same x3.5 as the island's leaves
  // (TBOOST); grassy ground takes the torch as standing blades would (TGRASS: see SPOT2)
  if (['forest', 'forestfol', 'bankbush'].includes(key) || key.startsWith('imp')) mat.defines.TBOOST = '';
  if (key === 'terrain') mat.defines.TGRASS = '';
  if (WOPT.v2) {
    const inst = { grass: ['1.0', 'WKG'], reed: ['1.0', 'WKR'], flower: ['0.45', 'WKB'], bankbush: ['2.0', 'WKB'], forest: ['12.0', 'WKF'], forestfol: ['12.0', 'WKF'] }[key] || (key.startsWith('imp') ? ['14.4', 'WKF'] : null);
    if (['bark', 'barkT', 'leaf', 'foliage', 'bushfol'].includes(key)) Object.assign(mat.defines, { WIND2: '', TWA: '' });
    else if (key === 'leafI') Object.assign(mat.defines, { WIND2: '' });
    else if (inst) Object.assign(mat.defines, { WIND2: '', WH: inst[0], [inst[1]]: '' });
  }
  mat.onBeforeCompile = (sh) => {
    for (const k of ['uAmb', 'uSunCol', 'uCampOn', 'uCampA', 'uCampB', 'uOpen', 'uTime', 'uWind', 'uWindDir', 'uPhA', 'uPhB', 'uPhG', 'tNoise', 'uCloudOff', 'uCover', 'uSunDir', 'uSunVis', 'uWet', 'uSunOcc', 'uZen', 'uHor', 'uGlow', 'uDark', 'uSkyFog', 'uFogSky', 'uFogNear', 'uFogFar', 'uHaze', 'uMtnK', 'uFireL', 'uFireC', 'uTentA', 'uTentB', 'uHF', 'uHFS', 'uHFW', 'uPit', 'uNFog', 'uNFogC', 'uHFL']) sh.uniforms[k] = U[k];
    sh.uniforms.uAmp = { value: amp };
    if (mat.defines.WIND2 !== undefined) for (const k of ['uWP', 'uSpF', 'uSpL']) sh.uniforms[k] = U[k];
    if (defs.SAFE !== undefined) sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  { vec4 c_ = gl_FragColor; if (!(abs(c_.r) < 1e4 && abs(c_.g) < 1e4 && abs(c_.b) < 1e4 && abs(c_.a) < 1e4)) gl_FragColor = vec4(0.04, 0.07, 0.065, 1.0); }');
    if (mat.defines.ROCK !== undefined) { for (const k of ['uRockB', 'uFlashP', 'uFlashD', 'uFlashC', 'uFlashK', 'uFireW']) sh.uniforms[k] = U[k]; sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', ROCKNRM); }
    if (defs.NOFLIP !== undefined) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''));
    if (mat.defines.FWRAP !== undefined || mat.defines.FOLI !== undefined || mat.defines.LEAF !== undefined || mat.defines.BAT !== undefined || mat.defines.TGRASS !== undefined || mat.defines.TVERT !== undefined) sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_begin>', SPOT2);
    sh.vertexShader = `attribute float sway;\n#ifdef CLIFF\nattribute vec2 aCl;\nvarying vec2 vCl;\n#endif\n#ifdef HIDECAMP\nvarying float vTrm;\nuniform vec2 uPit;\n#ifndef PITK\n#define PITK 0.05\n#endif\n#endif\nuniform float uTime, uWind, uAmp, uOpen, uCampOn;\nuniform vec4 uCampA, uCampB, uPhA, uPhB, uPhG;\nuniform vec2 uWindDir;\nuniform sampler2D tNoise;\nvarying vec3 vWp;\nvarying vec3 vWN;\nvarying float vGust;\n` + (mat.defines.WIND2 !== undefined ? W2HEAD : '') +
      sh.vertexShader.replace('#include <project_vertex>', PROJ);
    sh.fragmentShader = `#ifdef HIDECAMP\nvarying float vTrm;\n#endif\nuniform vec4 uFireL, uTentA;\nuniform vec3 uFireC;\nuniform vec2 uTentB;\nuniform sampler2D tNoise;\nuniform vec2 uCloudOff;\nuniform float uCover, uSunVis, uWet, uSunOcc, uDark, uFogSky, uFogNear, uFogFar, uTime;\nuniform vec3 uSunDir, uZen, uHor, uGlow, uSkyFog, uSunCol, uAmb, uHaze, uMtnK;\nvarying vec3 vWp;\nvarying vec3 vWN;\nvarying float vGust;\n#ifdef CLIFF\nvarying vec2 vCl;\n#endif\n` + CLOUD + SKYFN + (mat.defines.MTN !== undefined ? HFOG : '') + (mat.defines.ROCK !== undefined ? RNOISE : '') +
      (mat.defines.WIND2 !== undefined ? 'uniform vec4 uWP[6];\nvarying float vFl;\n' : '') + sh.fragmentShader.replace('#include <alphatest_fragment>', `#ifdef CARD
        { vec3 fn = normalize(cross(dFdx(vWp), dFdy(vWp))); vec3 vd = normalize(cameraPosition - vWp); diffuseColor.a *= smoothstep(0.06, 0.32, abs(dot(fn, vd))); }
      #endif
      #include <alphatest_fragment>`).replace('#include <color_fragment>', `#include <color_fragment>
      #ifdef DETAIL
        {
          // exposed earth on steep banks: mostly one ochre-brown loam with big soft patches, vertical rain runnels and
          // lighter wash streaks; layering only faint and only here and there; dark topsoil with roots at the top edge
          // (cliff), sand-martin burrows in places, a wet dark band at the water
          float steep = 1.0 - smoothstep(0.58, 0.86, normalize(vWN).y);
          steep *= smoothstep(-0.4, 0.2, vWp.y) * (1.0 - smoothstep(9.0, 14.0, vWp.y));
          if (steep > 0.001) {
            float hc = vWp.x * 0.8 + vWp.z * 0.6;
            float n1 = texture2D(tNoise, vec2(hc * 0.035, vWp.y * 0.05 + 0.13)).r;
            float n2 = texture2D(tNoise, vec2(hc * 0.13, vWp.y * 0.17 + 0.71)).g;
            float st = texture2D(tNoise, vec2(hc * 0.85, vWp.y * 0.045 + 0.4)).b;
            float st2 = texture2D(tNoise, vec2(hc * 2.2, vWp.y * 0.1 + 0.9)).a;
            vec3 loam = vec3(0.42, 0.27, 0.16), ochre = vec3(0.60, 0.40, 0.22), sandC = vec3(0.70, 0.55, 0.36);
            vec3 sc = mix(loam, ochre, smoothstep(0.3, 0.7, n1));
            sc = mix(sc, sandC, smoothstep(0.6, 0.85, n2) * 0.45);
            float layerMask = smoothstep(0.62, 0.8, texture2D(tNoise, vec2(hc * 0.018, 0.37)).r);
            float ny = vWp.y + (n1 - 0.5) * 0.7 + (st2 - 0.5) * 0.2;
            sc *= 1.0 + layerMask * 0.08 * (smoothstep(0.7, 0.95, sin(ny * 3.3) * 0.5 + 0.5) - 0.4);
            sc *= 0.74 + 0.38 * smoothstep(0.2, 0.85, st);
            // fake relief: light and shade of vertical ribs and hollows (the face is lit as a whole otherwise)
            float rA = texture2D(tNoise, vec2(hc * 0.5, vWp.y * 0.018 + 0.21)).r, rB = texture2D(tNoise, vec2(hc * 0.5 + 0.025, vWp.y * 0.018 + 0.21)).r;
            sc *= 1.0 + clamp((rB - rA) * 5.0, -0.14, 0.14);
            // thin dark runnels down the face
            float rn = texture2D(tNoise, vec2(hc * 3.1, vWp.y * 0.07 + 0.55)).r;
            sc *= 1.0 - 0.28 * smoothstep(0.72, 0.9, rn);
            sc = mix(sc, sandC * 0.97, smoothstep(0.74, 0.93, st2) * 0.3);
            sc *= 0.9 + 0.2 * texture2D(tNoise, vWp.xz * 2.1 + vWp.y * 1.3).g;
            #ifdef CLIFF
            {
              float dTop = vCl.x;
              float soil = (1.0 - smoothstep(0.38 + 0.12 * st2, 0.72 + 0.25 * n2, dTop)) * step(0.5, vCl.y);
              sc = mix(sc, vec3(0.16, 0.11, 0.075) * (0.85 + 0.3 * n1), soil);
              float rt = smoothstep(0.86, 0.97, texture2D(tNoise, vec2(hc * 5.5, dTop * 0.35 + 0.2)).r) * (1.0 - smoothstep(0.5, 1.7, dTop)) * step(0.35, dTop);
              sc = mix(sc, vec3(0.13, 0.095, 0.065), rt * 0.75 * step(0.5, vCl.y));
              vec2 cp = vec2(hc * 4.0, dTop * 5.5), ci = floor(cp), cf = fract(cp) - 0.5;
              float rnd = texture2D(tNoise, ci * 0.0713 + 0.31).r;
              float hole = step(0.8, rnd) * (1.0 - smoothstep(0.16, 0.24, length(cf * vec2(1.0, 1.25))))
                         * smoothstep(0.45, 0.6, dTop) * (1.0 - smoothstep(1.3, 1.6, dTop)) * smoothstep(0.6, 0.7, texture2D(tNoise, vec2(hc * 0.04, 0.81)).g) * step(0.8, vCl.y);
              sc = mix(sc, vec3(0.05, 0.035, 0.025), hole);
            }
            #endif
            float wetB = 1.0 - smoothstep(0.12, 0.55 + 0.25 * n2, vWp.y);
            sc = mix(sc, sc * 0.55, wetB);
            sc = mix(sc, vec3(0.15, 0.12, 0.095), 1.0 - smoothstep(0.02, 0.25, vWp.y));
            diffuseColor.rgb = mix(diffuseColor.rgb, sc, steep);
          }
        }
      #endif
      #ifdef MTN
        float snl = vWp.y + (texture2D(tNoise, vWp.xz * 0.0011).r - 0.5) * 240.0 + (texture2D(tNoise, vWp.xz * 0.0067).a - 0.5) * 70.0;
        float snow = smoothstep(640.0, 700.0, snl) * smoothstep(0.52, 0.72, normalize(vWN).y);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.94, 0.98) * (0.5 + 0.5 * uSunVis) * (1.0 - 0.35 * uCover), snow); // snow greys at night and under clouds
      #endif
      #ifdef HIDECAMP
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.12, 1.0, 0.62), vTrm * 0.4); // (0.0.87) trodden: drier
      #endif` + ROCKCOL).replace('#include <opaque_fragment>', `
      {
        vec3 cp = vWp + uSunDir * ((1000.0 - vWp.y) / max(uSunDir.y, 0.06));
        float cs = cloudCov(cloudDensity(cp.xz * 0.00035));
        outgoingLight *= 1.0 - cs * 0.5 * uSunVis * uSunOcc;
        #ifdef ROCK
        { // (0.0.91) the wet sheen: the sky at grazing angles, the sun, the torch and the campfire; a rough surface, so
          // soft and grainy (the fine relief breaks it up); on dry stone only a trace of the torch's (10%)
          vec3 V_ = normalize(cameraPosition - vWp), N_ = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
          float gr_ = 0.55 + 0.9 * rN3(vWp * 60.0);
          vec3 R_ = reflect(-V_, N_), sh_ = vec3(0.0);
          float fr_ = pow(1.0 - max(dot(V_, N_), 0.0), 4.0);
          sh_ += uHor * fr_ * 0.22 * (1.0 - 0.5 * uDark);
          sh_ += uSunCol * pow(max(dot(R_, uSunDir), 0.0), 40.0) * 0.35 * uSunVis * uSunOcc * (1.0 - cs * 0.8);
          sh_ *= rockWet;
          if (uFlashP.w > 0.001) {
            vec3 Lh = uFlashP.xyz - vWp; float dh = length(Lh); Lh /= dh;
            float cone = smoothstep(uFlashD.w, uFlashC.w, dot(-Lh, uFlashD.xyz)), dK = uFlashK.y / (1.0 + pow(dh, uFlashK.x));
            sh_ += uFlashC.rgb * uFlashP.w * cone * dK * pow(max(dot(N_, normalize(Lh + V_)), 0.0), 60.0) * 1.0 * (0.3 + 1.4 * rN3(vWp * 25.0)) * (0.1 + 0.9 * rockWet);
          }
          if (uFireW.w > 0.001) {
            vec3 Lf = uFireW.xyz - vWp; float df = length(Lf); Lf /= df;
            sh_ += vec3(1.0, 0.45, 0.13) * pow(max(dot(N_, normalize(Lf + V_)), 0.0), 40.0) * uFireW.w * 6.0 / (6.0 + df * df) * rockWet;
          }
          outgoingLight += sh_ * gr_;
        }
        #endif
        #ifdef MTN
          vec3 vd = vWp - cameraPosition; float dist = length(vd); vd /= dist;
          float sd = max(dot(vd, uSunDir), 0.0);
          float sunLow = 1.0 - smoothstep(0.04, 0.4, uSunDir.y);
          float back = pow(sd, 3.0) * sunLow * (1.0 - uDark);
          outgoingLight *= 1.0 - 0.5 * back;
          float f = clamp((dist - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0);
          float fMax = mix(0.86, 0.5, pow(sd, 2.0) * sunLow);
          // uMtnK: x = haze brightness vs the sky (<1 at night / under clouds), y = max haze share, z = slope light
          float fogK = smoothstep(0.45, 0.95, uFogSky); // real fog: the plain fog colour wins
          f = min(f, mix(min(fMax, uMtnK.y), 1.0, uFogSky));
          outgoingLight *= mix(uMtnK.z, 1.0, fogK);
          vec3 haze = mix(uSkyFog, uHaze + uGlow * pow(sd, 4.0) * 0.22 * (1.0 - uDark) * (1.0 - uCover * 0.8), 0.55 * (1.0 - uFogSky));
          haze = mix(haze, haze * 0.62, back) * mix(uMtnK.x, 1.0, fogK);
          outgoingLight = mix(outgoingLight, haze, f);
          outgoingLight = mix(outgoingLight, hfCol(uSkyFog, vd), hfAmt(vWp, cameraPosition)); // (0.0.85) ground fog at their feet
        #endif
        #ifdef DETAIL
          if (vWp.y < -0.02) {
            float uw = (1.0 - smoothstep(-0.25, -0.02, vWp.y));
            float peb = texture2D(tNoise, vWp.xz * 2.7).a, peb2 = texture2D(tNoise, vWp.xz * 6.1 + 0.3).r;
            float stones = smoothstep(0.62, 0.7, peb) * 0.6 + smoothstep(0.66, 0.72, peb2) * 0.4;
            float ripple = 0.5 + 0.5 * sin(dot(vWp.xz, vec2(3.1, 1.3)) + texture2D(tNoise, vWp.xz * 0.2).r * 6.0);
            float weed = smoothstep(0.55, 0.75, texture2D(tNoise, vWp.xz * 0.11 + 0.5).g);
            vec3 bed = outgoingLight * (0.88 + 0.16 * ripple);
            bed = mix(bed, outgoingLight * vec3(0.42, 0.4, 0.36), stones * 0.75);
            bed = mix(bed, outgoingLight * vec3(0.45, 0.7, 0.32), weed * 0.6);
            float ca = texture2D(tNoise, vWp.xz * 0.45 + vec2(uTime * 0.03, uTime * 0.017)).r, cb = texture2D(tNoise, vWp.xz * 0.52 - vec2(uTime * 0.021, -uTime * 0.025)).g;
            float caus = pow(max(1.0 - abs(ca - cb) * 2.6, 0.0), 14.0);
            bed *= vec3(0.74, 0.78, 0.7);
            bed += uSunCol * vec3(1.0, 0.85, 0.55) * caus * 0.1 * uSunVis * uSunOcc * smoothstep(-1.6, -0.35, vWp.y) * (1.0 - smoothstep(-0.35, -0.12, vWp.y));
            outgoingLight = mix(outgoingLight, bed, uw);
          }
          float dn = texture2D(tNoise, vWp.xz*0.19).a*0.55 + texture2D(tNoise, vWp.xz*0.83).g*0.45;
          outgoingLight *= 0.74 + 0.5*dn;
          // (0.0.104) wet sand at the water, on every shore: ~30% darker at the waterline, drying over ~40 cm up the
          // beach (measured across the ground: the height over the slope from the normal), its edge ragged by the noise
          // (+-10 cm) and grainy; down to the shallow bed seen through the clear edge. With the rain: the larger of the two
          {
            vec3 Nw = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
            float slp = clamp(sqrt(max(1.0 - Nw.y * Nw.y, 0.0)) / max(Nw.y, 0.05), 0.03, 2.0);
            float hd = vWp.y / slp + (texture2D(tNoise, vWp.xz * 0.6).r - 0.5) * 0.2;
            float wetB = (1.0 - smoothstep(0.0, 0.42, hd)) * smoothstep(-0.15, -0.03, vWp.y);
            wetB = clamp(wetB * (1.0 + (texture2D(tNoise, vWp.xz * 7.0).a - 0.5) * 0.35), 0.0, 1.0);
            outgoingLight *= 1.0 - max(uWet*0.32*smoothstep(-0.5, 0.6, vWp.y + 1.0), wetB * 0.3);
          }
        #endif
        #ifdef LEAF
          float ln = texture2D(tNoise, vWp.xz*1.7 + vWp.y*0.9).a*0.6 + texture2D(tNoise, vWp.zy*2.3 + vWp.x*0.5).g*0.4;
          outgoingLight *= 0.72 + 0.56*ln;
          outgoingLight *= 1.0 - uWet*0.15;
        #endif
        #ifdef FOLI
          {
            vec3 vdir = normalize(vWp - cameraPosition);
            float back = pow(max(dot(vdir, uSunDir), 0.0), 3.0);
            outgoingLight += diffuseColor.rgb * uSunCol * back * 0.9 * uSunVis * uSunOcc * (1.0 - cs * 0.6);
            outgoingLight *= 1.0 - uWet * 0.15;
          }
        #endif
        #ifdef LEAFI
          outgoingLight = max(outgoingLight, diffuseColor.rgb * (uAmb * 1.15 + uSunCol * uSunVis * uSunOcc * 0.3)); // underside never goes black
          outgoingLight += tSpot_; // (0.0.79) the torch on top of the floor
        #endif
        #ifdef GUST
          #ifdef WIND2
          outgoingLight *= mix(1.0, 0.86 + 0.32*vGust, clamp(uWP[4].z, 0.0, 2.0));
          #else
          outgoingLight *= 0.86 + 0.32*vGust;
          #endif
          outgoingLight *= 1.0 - uWet*0.18;
        #endif
        #if defined(WIND2) && defined(LEAFI)
          outgoingLight *= 1.0 + uWP[2].y * vFl; // the pale underside flashes in the gusts
        #endif
      }
      #include <opaque_fragment>`).replace(/#include <opaque_fragment>(?![\s\S]*#include <opaque_fragment>)/, FIRELIGHT + '#include <opaque_fragment>');
    barkHook(sh, mat.defines, mat.userData.bark);
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

// ---------- sky ----------
export function skyMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: U, depthWrite: false, side: THREE.BackSide, fog: false,
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tNoise; uniform vec2 uCloudOff; uniform float uCover, uDark, uSunVis, uNight, uMoonPhase, uMoonVis, uTime, uFlash, uSunOccM, uRainbow;
      uniform vec3 uSunDir, uMoonDir, uZen, uHor, uGlow, uSunCol, uCloudLit, uCloudDark, uSkyFog; uniform float uFogSky;
      varying vec3 vDir;
      ${CLOUD}${SKYFN}${HFOG}
      float hash(vec3 p){ p = fract(p*0.3183099 + .1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      // stars: a hash with different weights per axis (the one above is symmetric in x, y, z, so the sky mirrored itself)
      float hashS(vec3 p){ p = fract(p * vec3(0.1031, 0.11369, 0.13787)); p += dot(p, p.yzx + 19.19); return fract((p.x + p.y) * p.z); }
      void main(){
        vec3 d = normalize(vDir);
        vec3 col = skyBase(d);
        float sd = dot(d, uSunDir);
        float cov = 0.0;
        if (d.y > 0.0) {
          // stars + milky way
          if (uNight > 0.01) {
            vec3 p = d * 130.0; vec3 c = floor(p); float h = hashS(c);
            // a star only where its cell outranks all six neighbours: no two stars in adjacent cells (no "pairs")
            if (h > 0.99 && h > max(max(hashS(c+vec3(1,0,0)), hashS(c-vec3(1,0,0))), max(max(hashS(c+vec3(0,1,0)), hashS(c-vec3(0,1,0))), max(hashS(c+vec3(0,0,1)), hashS(c-vec3(0,0,1)))))) {
              vec3 o = vec3(hashS(c+17.3), hashS(c+31.7), hashS(c+53.1)) - 0.5;
              vec3 q = fract(p) - 0.5 - o*0.34; // well off the cell centre, so the stars do not sit on a grid
              // a soft round spot at least ~2 px across, sized from the pixel footprint: a star smaller than a pixel
              // blinks on and off and hops between pixels as the view turns even a little
              float px = length(fwidth(p)) * 0.577, sg = clamp(0.8*px, 0.065, 0.11);
              float s = exp(-dot(q, q) / (2.0*sg*sg)) * (0.35 + (h-0.99)/0.01) * min(1.0, 0.0043/(sg*sg)); // same light in a wider spot
              // most stars shine steadily; the brightest and the low ones scintillate, slowly and irregularly,
              // stronger near the horizon, hardly at the zenith
              float low = 1.0 - smoothstep(0.05, 0.5, d.y);
              float sel = clamp(smoothstep(0.9955, 0.998, h) + low * step(0.5, fract(h*91.7)), 0.0, 1.0);
              float amp = sel * (0.1 + 0.15*low) * (0.25 + 0.75*low);
              float f1 = 6.2832 * (0.3 + 0.7*fract(h*37.3));
              float tw = 1.0 - amp * (0.5 + 0.5*(0.6*sin(uTime*f1 + h*80.0) + 0.4*sin(uTime*f1*1.618 + h*13.0)));
              col += vec3(0.85, 0.9, 1.0) * s * tw * 1.4 * uNight * smoothstep(0.0, 0.25, d.y);
            }
            vec3 ax = normalize(vec3(0.45, 0.35, -0.82));
            float band = exp(-pow(dot(d, ax), 2.0) * 16.0);
            // seamless: triplanar noise by direction (no azimuth angle, so no wrap-around seam)
            vec3 tw = pow(abs(d), vec3(4.0)); tw /= (tw.x + tw.y + tw.z);
            float n1 = texture2D(tNoise, d.yz * 0.55 + 0.3).r * tw.x + texture2D(tNoise, d.xz * 0.55 + 0.7).r * tw.y + texture2D(tNoise, d.xy * 0.55 + 0.1).r * tw.z;
            float n2 = texture2D(tNoise, d.yz * 2.0).g * tw.x + texture2D(tNoise, d.xz * 2.0).g * tw.y + texture2D(tNoise, d.xy * 2.0 + 0.5).g * tw.z;
            float mw = band * smoothstep(0.3, 0.9, n1 * 0.6 + n2 * 0.4);
            col += vec3(0.5, 0.55, 0.78) * mw * mw * 0.07 * uNight;
          }
          // moon
          float md = dot(d, uMoonDir);
          if (md > 0.9996 && uMoonVis > 0.0) {
            vec3 mr = normalize(cross(uMoonDir, vec3(0.0, 1.0, 0.001))); vec3 mu = cross(mr, uMoonDir);
            vec3 dd = d - uMoonDir*md; vec2 q = vec2(dot(dd, mr), dot(dd, mu)) / 0.0283;
            float r = length(q);
            if (r < 1.0) {
              float ph = uMoonPhase * 6.2831853;
              float term = cos(ph) * sqrt(max(1.0 - q.y*q.y, 0.0));
              float lit = uMoonPhase < 0.5 ? smoothstep(-0.06, 0.06, q.x - term) : smoothstep(-0.06, 0.06, -q.x - term);
              float maria = 0.78 + 0.22*texture2D(tNoise, q*0.18 + 0.3).r;
              float edge = (1.0 - smoothstep(0.92, 1.0, r));
              col = mix(col, vec3(1.0, 0.97, 0.88) * maria * (0.08 + 1.4*lit), edge * uMoonVis);
            }
          }
          col += vec3(0.55, 0.65, 0.9) * (pow(max(md,0.0), 900.0)*0.35 + pow(max(md,0.0), 60.0)*0.04) * uMoonVis * (1.0 - uDark);
          // sun disk
          col += uSunCol * smoothstep(0.99955, 0.99975, sd) * 14.0 * uSunOccM; // (0.0.71) uSunOccM: only clouds / fog dim the disc; the mountains hide it by being in front, the horizon (d.y > 0) cuts it
          // clouds
          vec2 uv = d.xz / (d.y + 0.06) * 0.35;
          float den = cloudDensity(uv);
          cov = cloudCov(den);
          float den2 = cloudDensity(uv + uSunDir.xz * 0.025);
          float shade = clamp(1.0 - (den2 - den) * 5.5, 0.0, 1.0);
          shade *= mix(1.0, 0.55, smoothstep(0.0, 0.25, den - (1.0-uCover)));
          vec3 cc = mix(uCloudDark, uCloudLit, shade);
          float rim = pow(max(sd, 0.0), 6.0) * (1.0 - smoothstep(0.0, 0.3, den - (1.0-uCover-0.1)));
          cc += uGlow * rim * 0.9 * (1.0 - uDark);
          float a = cov * smoothstep(0.0, 0.12, d.y) * (0.72 + 0.28*uCover);
          col = mix(col, cc, a);
          col = mix(col, uHor, (1.0 - smoothstep(0.0, 0.06, d.y)) * 0.6);
        }
        if (uRainbow > 0.001 && d.y > 0.0) {
          // primary bow: red outside at ~42 deg from the antisolar point, violet inside at ~40 deg
          float ang = acos(clamp(dot(d, -uSunDir), -1.0, 1.0));
          float t = (ang - 0.698) / 0.035;               // 0 = violet edge, 1 = red edge
          float hz = smoothstep(0.0, 0.08, d.y) * uRainbow * (1.0 - cov * 0.5);
          if (t > -0.35 && t < 1.35) {
            float wl = 400.0 + 300.0 * clamp(t, 0.0, 1.0); // wavelength, nm
            vec3 rb;                                        // spectral colour (Bruton's approximation)
            if (wl < 440.0) rb = vec3(-(wl - 440.0) / 40.0, 0.0, 1.0);
            else if (wl < 490.0) rb = vec3(0.0, (wl - 440.0) / 50.0, 1.0);
            else if (wl < 510.0) rb = vec3(0.0, 1.0, -(wl - 510.0) / 20.0);
            else if (wl < 580.0) rb = vec3((wl - 510.0) / 70.0, 1.0, 0.0);
            else if (wl < 645.0) rb = vec3(1.0, -(wl - 645.0) / 65.0, 0.0);
            else rb = vec3(1.0, 0.0, 0.0);
            float fe = wl < 420.0 ? 0.35 + 0.65 * (wl - 380.0) / 40.0 : (wl > 680.0 ? 0.35 + 0.65 * (720.0 - wl) / 40.0 : 1.0);
            rb *= fe;
            float a = smoothstep(-0.35, 0.05, t) * (1.0 - smoothstep(1.02, 1.25, t)) * hz;
            float lum = dot(col, vec3(0.3, 0.55, 0.15));
            col = mix(col, rb * (0.2 + 1.15 * lum), a * 0.62) + rb * a * 0.05;
          }
          // brighter sky inside the bow, darker Alexander band just outside it
          col *= 1.0 + 0.07 * (1.0 - smoothstep(0.62, 0.7, ang)) * smoothstep(0.2, 0.55, ang) * hz;
          col *= 1.0 - 0.06 * smoothstep(0.735, 0.76, ang) * (1.0 - smoothstep(0.82, 0.88, ang)) * hz;
        }
        float hb = uFogSky * (1.0 - smoothstep(-0.02, 0.22 + 0.55*uFogSky, d.y));
        col = mix(col, uSkyFog, max(max(hb, uFogSky*uFogSky*0.8), uNFog.y)); // (0.0.92) at night in fog: wholly (no mountain outlines)
        if (uHF.x > 0.0) { // (0.0.85) the ground fog on the horizon: a thin pale band, the ray never leaves it below the horizon
          float od = d.y > 0.0 ? uHF.x * uHF.y * exp(min((uHF.z - cameraPosition.y) / uHF.y, 0.0)) / max(d.y, 0.003) : 1e3;
          col = mix(col, hfCol(uSkyFog, d), (1.0 - exp(-od)) * 0.94);
        }
        col += vec3(0.75, 0.8, 1.0) * uFlash * (0.4 + 0.8*cov);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

// ---------- water ----------
export function waterMaterial() {
  const m = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog]), transparent: true, fog: true,
    vertexShader: /* glsl */`
      #include <fog_pars_vertex>
      varying vec3 vWp;
      void main(){ vec4 w = modelMatrix * vec4(position,1.0); vWp = w.xyz; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      #include <fog_pars_fragment>
      uniform sampler2D tNoise, tWaterN, tDepth, tHzn; uniform vec2 uCloudOff, uWindDir; uniform float uCover, uDark, uSunVis, uTime, uRain, uWind, uMoonVis, uFlash, uNight, uSunOcc, uMoonOcc; uniform vec4 uPhB, uPhC;
      uniform vec3 uSunDir, uMoonDir, uZen, uHor, uGlow, uSunCol, uCloudLit, uCloudDark, uAmb, uCam, uSkyFog, uMtnK; uniform float uFogSky; uniform vec4 uLee; uniform vec3 uLeeS;
      uniform vec4 uFireW, uFlashP, uFlashD, uFlashC; uniform vec2 uFlashK; uniform vec4 uRip[4]; uniform vec4 uDuck[6]; uniform vec4 uBirdW[9]; uniform vec4 uSnk[72]; uniform vec4 uSnB[3]; uniform vec4 uDepthBox, uRiver, uBolt;
      varying vec3 vWp;
      ${CLOUD}${SKYFN}
      float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float mzf(float x){ float s = sign(x), ax = abs(x); return uRiver.x * s * (125.0 * smoothstep(110.0, 430.0, ax) - 85.0 * smoothstep(620.0, 1050.0, ax)) + uRiver.z * sin(x * 0.019 + uRiver.y); }
      vec2 ripple(vec2 p, vec2 c, float age, float amp){
        vec2 dv = p - c; float d = length(dv); float r = age*1.4;
        float w = sin((d - r)*14.0) * exp(-abs(d - r)*5.0) * exp(-age*0.9) * amp;
        return d > 0.001 ? dv/d * w : vec2(0.0);
      }
      void main(){
        vec3 V = uCam - vWp; float dist = length(V); V /= dist;
        vec2 flow = normalize(vec2(1.0, (mzf(vWp.x + 2.0) - mzf(vWp.x - 2.0)) * 0.25));
        vec2 q = mat2(flow.x, -flow.y, flow.y, flow.x) * vWp.xz; // river frame: x along the current
        vec3 n1 = texture2D(tWaterN, q*0.045 - vec2(uPhB.y, 0.0)).xyz*2.0 - 1.0; // pattern moves downstream (+x)
        vec3 n2 = texture2D(tWaterN, vWp.xz*0.11 + vec2(0.3,-0.6)*uPhB.y*1.3 + uPhC.xy).xyz*2.0 - 1.0;
        vec3 n3 = texture2D(tWaterN, q*0.013 - vec2(uTime*0.012, 0.0)).xyz*2.0 - 1.0;
        // calm wake behind the island and its tail bar: the current's streaks fade, the water is smoother
        vec2 lp = vWp.xz - uLee.xy; float la = dot(lp, uLee.zw), lb = -lp.x * uLee.w + lp.y * uLee.z;
        float lee = smoothstep(uLeeS.x * 0.05, uLeeS.x * 0.3, la) * (1.0 - smoothstep(uLeeS.x + 10.0, uLeeS.x + 38.0, la))
                  * (1.0 - smoothstep(uLeeS.y + 2.5 + la * 0.1, uLeeS.y + 8.0 + la * 0.18, abs(lb - uLeeS.z * clamp(la / uLeeS.x, 0.0, 1.0))));
        vec2 nxy = n1.xy*0.55*(1.0 - 0.65*lee) + n2.xy*0.35*(0.5+uWind)*(1.0 - 0.25*lee) + n3.xy*0.5*(1.0 - 0.6*lee);
        // rain ripples
        if (uRain > 0.01) {
          // each drop's ring stays within 0.75 m, so the 3x3 neighbourhood sees every ring: no cell seams
          vec2 g0 = floor(vWp.xz / 0.7);
          for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
            vec2 id = g0 + vec2(float(i), float(j));
            float rnd = h21(id); if (rnd >= uRain) continue;
            float t = fract(uTime*0.9 + rnd);
            vec2 c = (id + 0.25 + 0.5*vec2(h21(id+3.1), h21(id+7.7))) * 0.7;
            vec2 dv = vWp.xz - c; float d = length(dv), r = t*0.55;
            float w = sin((d - r)*22.0) * exp(-abs(d - r)*9.0) * (1.0 - t) * (1.0 - t) * 0.5 * (1.0 - smoothstep(0.55, 0.75, d));
            if (d > 0.001) nxy += dv/d * w;
          }
        }
        // duck wakes: a small bow ring and a V of waves trailing behind each swimming duck
        for (int i = 0; i < 6; i++) {
          vec2 vel = uDuck[i].zw; float spd = length(vel); if (spd < 0.01) continue;
          vec2 fwd = vel / spd, lat = vec2(-fwd.y, fwd.x), dv = vWp.xz - uDuck[i].xy;
          float along = -dot(dv, fwd), l = dot(dv, lat), al = abs(l), dd = length(dv);
          if (dd > 6.0) continue;
          float k = min(1.0, spd / 0.3);
          float arm = al - max(along, 0.0) * 0.36 - 0.12;
          float vW = sin(arm * 38.0 - uTime * 5.0) * exp(-arm * arm * 30.0) * step(-0.15, along) * exp(-max(along, 0.0) * 0.55) * k;
          nxy += lat * sign(l) * vW * 0.5;
          float ring = sin((dd - 0.24) * 40.0 - uTime * 6.0) * exp(-(dd - 0.26) * (dd - 0.26) * 60.0) * k;
          nxy += dv / max(dd, 0.001) * ring * 0.15;
        }
        for (int i = 0; i < 4; i++) { float age = uTime - uRip[i].z; if (age > 0.0 && age < 4.0) nxy += ripple(vWp.xz, uRip[i].xy, age, uRip[i].w); }
        // grass snakes: each loop apex the body passes in the water becomes a fixed source of a half-circle of thin
        // crests on its convex side (alternating sides overlap into a wide wake); a curved bow wave ahead of the head;
        // a thin rim along the body; the water over the submerged body is clearer.  uSnk: 10 body points + 8 sources
        float snkClr = 0.0, snkRim = 0.0, snkCrest = 0.0;
        for (int sI = 0; sI < 3; sI++) {
          vec4 B = uSnB[sI]; if (B.z <= 0.0) continue;
          if (length(vWp.xz - B.xy) > B.z + 1.4) continue;
          float dB = 9.0; vec2 dirB = vec2(0.0);
          for (int q = 0; q < 15; q++) {
            vec4 a = uSnk[sI * 24 + q], b = uSnk[sI * 24 + q + 1];
            vec2 ab = b.xy - a.xy; float h = clamp(dot(vWp.xz - a.xy, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
            vec2 c = a.xy + ab * h, dv = vWp.xz - c; float d = length(dv);
            if (d < dB) { dB = d; dirB = dv / max(d, 1e-4); }
          }
          float rr = 0.0125, xb = dB - rr;
          // 1-2 thin lines hugging the body
          // half-circles from loop apexes
          for (int q = 0; q < 8; q++) {
            vec4 e = uSnk[sI * 24 + 16 + q];
            float age = uTime - e.z; if (age < 0.0 || age > 3.2) continue;
            vec2 dv = vWp.xz - e.xy; float r = length(dv); if (r < 1e-4) continue;
            vec2 nd = dv / r;
            float R0 = 0.03 + 0.3 * age, x = r - R0;
            if (abs(x) > 0.08) continue;
            float side = dot(nd, vec2(cos(e.w), sin(e.w)));
            float arc = smoothstep(-0.4, 0.1, side);               // ~220 degrees toward the convex side
            float w = sin(x * 290.0) * exp(-x * x * 1400.0) * exp(-age * 1.0) * arc * (1.0 - smoothstep(2.6, 3.2, age));
            nxy += nd * w * 0.35; snkCrest = max(snkCrest, abs(w));
          }
          // curved bow wave ahead of the head
          vec2 hp = uSnk[sI * 24].xy, hd = uSnk[sI * 24].xy - uSnk[sI * 24 + 1].xy; float hl = length(hd);
          if (hl > 1e-4) {
            vec2 fw = hd / hl, dv = vWp.xz - hp; float r = length(dv);
            if (r > 1e-4) {
              float front = smoothstep(-0.3, 0.4, dot(dv / r, fw));
              float bw = sin(r * 300.0 - uTime * 8.0) * exp(-r * 22.0) * front * B.w;
              nxy += dv / r * bw * 0.25; snkCrest = max(snkCrest, abs(bw));
            }
          }
        }
        float flt = smoothstep(30.0, 220.0, dist);
        nxy *= mix(0.55, 0.12, flt);
        vec3 N = normalize(vec3(nxy.x, 1.0, nxy.y));
        // depth
        vec2 duv = (vWp.xz - uDepthBox.xy) / uDepthBox.zw;
        float depth = 1.8;
        if (duv.x > 0.0 && duv.x < 1.0 && duv.y > 0.0 && duv.y < 1.0) depth = texture2D(tDepth, duv).r * 4.0;
        // reflection
        vec3 R = reflect(-V, N); R.y = abs(R.y);
        vec3 refl = skyBase(R);
        vec2 cuv = R.xz / (R.y + 0.06) * 0.35;
        float cv = cloudCov(cloudDensity(cuv)) * smoothstep(0.0, 0.12, R.y);
        refl = mix(refl, mix(uCloudDark, uCloudLit, 0.7), cv * 0.8);
        // reflected mountain ridges (from the horizon profile)
        {
          float u = fract(atan(R.z, R.x) / 6.2831853 + 1.0);
          float hz = texture2D(tHzn, vec2(u, 0.5)).r * 0.4 - 0.05;
          float rel = asin(clamp(R.y, 0.0, 1.0));
          float mtn = (1.0 - smoothstep(hz - 0.004, hz + 0.004, rel));
          vec3 vdf = normalize(vec3(R.x, max(R.y, 0.015), R.z));
          float sdm = max(dot(vdf, uSunDir), 0.0), sunLow = 1.0 - smoothstep(0.04, 0.4, uSunDir.y);
          vec3 mcol = mix(uSkyFog, uHor + uGlow * pow(sdm, 4.0) * 0.22 * (1.0 - uDark), 0.55 * (1.0 - uFogSky)) * (0.8 - 0.32 * pow(sdm, 3.0) * sunLow * (1.0 - uDark)) * mix(uMtnK.x, 1.0, smoothstep(0.45, 0.95, uFogSky));
          refl = mix(refl, mcol, mtn * (1.0 - uFogSky * 0.6));
        }
        refl = mix(refl, uSkyFog, uFogSky*0.75);
        if (uBolt.w > 0.01 && uBolt.z > 0.5) {
          vec2 bd = normalize(uBolt.xy - uCam.xz), rd = normalize(R.xz);
          float da = 1.0 - dot(bd, rd);
          refl += vec3(0.85, 0.9, 1.0) * exp(-da * 9000.0) * smoothstep(0.0, 0.02, R.y) * uBolt.w * 2.5;
        }
        // reflected forest wall along banks
        // one ray decides the bank, the hit point and the height; it uses a calmer normal so wind waves don't punch hard sky patches
        vec3 Rs = reflect(-V, normalize(vec3(nxy.x * 0.35, 1.0, nxy.y * 0.35))); Rs.y = abs(Rs.y);
        float side = sign(Rs.z + 1e-4);
        float mz = mzf(vWp.x);
        float bankZ = mz + side*(uRiver.w + 14.0);
        float tz = min((bankZ - vWp.z) / (Rs.z + side*1e-4), 3000.0);
        if (tz > 0.0) {
          float hx = vWp.x + Rs.x*tz;
          float th = 15.0 + 9.0*texture2D(tNoise, vec2(hx*0.004, side*0.3)).g + 7.0*texture2D(tNoise, vec2(hx*0.017, 0.2)).r;
          float hs = Rs.y * tz, ew = 2.5 + min(fwidth(hs) * 2.0, 6.0);
          float tree = (1.0 - smoothstep(th - ew, th + ew, hs));
          vec3 forest = uAmb * vec3(0.16, 0.24, 0.13) * 1.6 + uSunCol*uSunVis*uSunOcc*vec3(0.06,0.08,0.03);
          refl = mix(refl, forest, tree * 0.92);
        }
        float fres = 0.04 + 0.96*pow(1.0 - max(dot(N, V), 0.0), 4.0);
        fres = mix(fres, 0.85, flt*0.4);
        vec3 deepC = vec3(0.02, 0.075, 0.07), shallowC = vec3(0.07, 0.2, 0.15);
        vec3 body = mix(shallowC, deepC, smoothstep(0.2, 2.6, depth)) * (uAmb*1.2 + uSunCol*uSunVis*uSunOcc*0.35);
        vec3 col = mix(body, refl, fres);
        // sun / moon glints
        float sg = pow(max(dot(R, uSunDir), 0.0), 380.0) * 22.0 + pow(max(dot(R, uSunDir), 0.0), 40.0) * 0.4;
        col += uSunCol * sg * uSunVis * uSunOcc * (1.0 - uDark*0.9) * (1.0 - cloudCov(cloudDensity(vWp.xz*0.00035 + uSunDir.xz*0.35))*0.8);
        col += vec3(0.75, 0.8, 1.0) * pow(max(dot(R, uMoonDir), 0.0), 220.0) * 3.0 * uMoonVis * uMoonOcc * (1.0 - uDark);
        // (flashlight) a hand torch on the water: a glint of its lens on the waves, and its spot on the surface (the light
        // the water scatters back); uFlashP: position, strength (0: off); uFlashD: direction, cos of the outer edge;
        // uFlashC: colour, cos of the inner edge
        float fSpot = 0.0; vec3 lampL = vec3(0.0);   // (0.0.103) lampL: the torch's and the fire's light on the foam
        if (uFlashP.w > 0.001) {
          vec3 Lh = uFlashP.xyz - vWp; float dh = length(Lh); Lh /= dh;
          float cone = smoothstep(uFlashD.w, uFlashC.w, dot(-Lh, uFlashD.xyz));
          // (0.0.80) the spot: the torch's falloff (uFlashK, as the light itself). The glints: the lens seen in the ripples
          // (near only: further out the beam grazes the water and no ripple faces the eye); their brightness hardly drops
          // with the distance (dG). (0.0.81) the sparse sparkle points along the beam of 0.0.80 are gone: drawn from the
          // tiled noise texture they made a regular grid
          float dK = uFlashK.y / (1.0 + pow(dh, uFlashK.x));
          float rl = max(dot(R, Lh), 0.0);
          float gh = pow(rl, 160.0) * 6.0 + pow(rl, 18.0) * 0.25;
          float dG = 0.138 * pow(2.5 / max(dh, 2.5), 0.5);
          col += uFlashC.rgb * uFlashP.w * cone * (gh * 0.8 * dG + 0.007 * (0.5 + 0.5 * max(dot(N, Lh), 0.0)) * (1.0 - fres) * dK);
          // (0.0.80) the shallows in the spot: the water turns clearer there, the lit bottom shows through (below)
          fSpot = clamp(uFlashP.w * cone * dK * 8.0, 0.0, 1.0) * (1.0 - smoothstep(0.25, 1.1, depth));
          lampL += uFlashC.rgb * uFlashP.w * cone * dK * max(Lh.y, 0.0) * 11.0;
        }
        // (0.0.74) the campfire on the water at night: a trembling orange path towards the eye, on the real waves; weaker
        // with distance from the fire, none by day (uFireW: fire position, strength)
        if (uFireW.w > 0.001) {
          vec3 Lf = uFireW.xyz - vWp; float df = length(Lf); Lf /= df;
          float gf = pow(max(dot(R, Lf), 0.0), 70.0) * 3.0 + pow(max(dot(R, Lf), 0.0), 9.0) * 0.12;
          col += vec3(1.0, 0.45, 0.13) * gf * uFireW.w * 40.0 / (30.0 + df * df);
          lampL += vec3(1.0, 0.6, 0.29) * uFireW.w * 0.8 / (6.0 + df * df);   // faint: the fire is far from the water
        }
        // (0.0.101) the waterline and its swash. sd: the distance to the shore in metres (the depth over the bed's slope,
        // both from the depth map). The water is seen from sd0 (1 cm of depth: past the ground's triangles) plus the swash:
        // every 8-10 s it draws back 8-25 cm and runs in again. Its phase is a smooth field along the shore (~0.1-0.2 of a
        // cycle a metre, independent past 6-8 m, drifting over minutes: no borders between stretches), its reach another
        // (8-25 cm, changing over 5-10 m) and a little different each cycle. A cycle wraps at full inflow (the edge at
        // sd0), so nothing jumps. The edge is soft by the pixel's size (no shimmer); behind a retreat the sand stays wet
        // for ~2 s
        float slope = 0.04; vec2 offN = vec2(0.0, 1.0);   // offN: away from the shore (towards the deep)
        if (depth < 1.79) { // inside the depth map (no step in sd: its fwidth would draw a line)
          vec2 dpx = vec2(0.35 / uDepthBox.z, 0.0), dpz = vec2(0.0, 0.35 / uDepthBox.w);
          vec2 gd = vec2(texture2D(tDepth, duv + dpx).r - texture2D(tDepth, duv - dpx).r, texture2D(tDepth, duv + dpz).r - texture2D(tDepth, duv - dpz).r);
          slope = clamp(length(gd) * 4.0 / 0.7, 0.03, 1.5);
          if (dot(gd, gd) > 1e-10) offN = normalize(gd);
        }
        float sd = depth / slope, sd0 = 0.01 / slope;
        float ph = uTime / 9.0 + 1.4 * texture2D(tNoise, vWp.xz / 30.0 + vec2(uTime * 0.002, 0.0)).r + 0.8 * texture2D(tNoise, vWp.xz / 70.0 - vec2(0.0, uTime * 0.0013)).b;
        float cyc = floor(ph), fp = ph - cyc;
        float reach = mix(0.08, 0.25, smoothstep(0.3, 0.7, texture2D(tNoise, vWp.xz / 45.0 + 0.37).g)) * (0.8 + 0.4 * fract(sin(cyc * 12.9898 + 4.1) * 43758.5453));
        // back (0 -> 0.7 of the cycle, ~6 s, slowing) and in again (0.7 -> 1, ~2.7 s)
        float cN = fp < 0.7 ? smoothstep(0.0, 0.7, fp) : 1.0 - smoothstep(0.7, 1.0, fp);
        float edgeN = sd0 + reach * cN, aa = clamp(fwidth(sd), 0.01, 0.3);
        float inW = smoothstep(edgeN - aa, edgeN + aa, sd);                       // 1 where the water is seen
        // wet: where the edge was over the last ~2 s (four looks back, fading), soft
        float wet = 0.0;
        for (int k = 1; k <= 4; k++) {
          float fq = fract(fp - 0.055 * float(k)), cq = fq < 0.7 ? smoothstep(0.0, 0.7, fq) : 1.0 - smoothstep(0.7, 1.0, fq);
          wet = max(wet, (1.1 - 0.25 * float(k)) * smoothstep(sd0 + reach * cq - 0.08, sd0 + reach * cq + 0.08, sd));
        }
        wet *= 1.0 - inW;
        float inflow = smoothstep(0.66, 0.74, fp) * (1.0 - smoothstep(0.96, 1.0, fp));
        // (0.0.102) the foam: a thin solid white line on the very edge (4 cm), and behind it a wide band (to ~0.5-0.8 m)
        // with large clear patches (~0.3-1 m). The patches ride with the water (in on the inflow, out on the backwash,
        // drifting downstream), the foam comes in dense and melts away as the water draws back (patches grow and merge;
        // ~2-3 s after the inflow little is left). A cycle starts at full inflow with the patches all closed, so the
        // pattern changes unseen. Whiter than before (x0.9 of the light, was 0.55): seen on sunlit sand too
        float dd = sd - edgeN;
        vec2 pw = vWp.xz - offN * reach * cN;
        // (0.0.103) a new pattern each cycle, but changed late in the backwash (0.6 of the cycle) when the wide foam is gone:
        // unseen (it was changed at full inflow, in plain sight)
        float cycP = floor(ph - 0.6);
        float fn = texture2D(tNoise, pw * 0.3 - vec2(uTime * 0.02, cycP * 0.37)).a;
        float fn2 = texture2D(tNoise, pw * 0.11 + vec2(cycP * 0.21, uTime * 0.006)).b;
        float fP = fn * 0.65 + fn2 * 0.35;
        // (0.0.103) the foam comes in with the water: grows from the edge through the inflow (it popped up whole)
        float decay = fp < 0.7 ? smoothstep(0.0, 0.45, fp) : 1.0 - smoothstep(0.7, 0.88, fp);
        float wB = (0.5 + 0.3 * inflow) * (fp < 0.7 ? 1.0 : mix(0.2, 1.0, smoothstep(0.7, 0.95, fp)));
        float band = (1.0 - smoothstep(0.35 * wB, wB, dd + (fP - 0.5) * 0.25)) * (1.0 - smoothstep(0.55, 1.0, decay));
        float thr = mix(0.3, 0.62, decay) + 0.12 * smoothstep(0.08, wB, dd), aN = max(fwidth(fP), 0.05);
        float patchy = smoothstep(thr - aN, thr + aN, fP);
        float line = (1.0 - smoothstep(0.04, 0.04 + aa, dd)) * (0.7 + 0.3 * inflow) * (1.0 - 0.5 * decay);
        float foam = max(line, band * patchy * (0.95 - 0.25 * decay)) * inW;
        col = mix(col, (uAmb + uSunCol*uSunVis + lampL)*vec3(0.88, 0.9, 0.92), clamp(foam, 0.0, 1.0)*0.33); // x1.5 opaque (was 0.22)
        col += vec3(0.75, 0.8, 1.0) * uFlash * 0.5;
        float clearW = 1.0 - smoothstep(0.35, 1.7, depth); // ~5 m strip along the shore
        float alpha = clamp(mix(0.42, 0.97, smoothstep(0.0, 1.4, depth)) * (1.0 - clearW * 0.82) + fres * mix(0.5, 0.25, clearW), 0.0, 1.0);
        col += (uAmb + uSunCol * uSunVis * 0.4) * (snkRim * 0.2 + snkCrest * 0.22);
        alpha = mix(alpha, alpha * 0.28, snkClr);
        // (0.0.99) the torch clears the shallows, but not the last ~25 cm at the waterline: there the edge stays seen
        alpha = mix(alpha, alpha * 0.35, fSpot * smoothstep(0.04, 0.3, depth));
        alpha *= inW;
        alpha = clamp(alpha + clamp(foam, 0.0, 1.0) * 0.225, 0.0, 1.0); // the foam x1.5 as opaque (was 0.15)
        // the wet sand left behind: darker, with a faint sheen of the sky
        col = mix(col, refl * 0.12 * (0.4 + fres), wet);
        alpha = max(alpha, wet * 0.3);
        // over deep water the feet of a swimming bird show faintly through the water: a small soft ellipse under the
        // body, only where the water is deep (the shallows are clear anyway) and when looked at from above; the
        // surface itself (ripples, glints, sky) is left as it is
        {
          float bw = 0.0;
          for (int i = 0; i < 9; i++) {
            vec4 b = uBirdW[i]; if (b.w <= 0.0) continue;
            vec2 dv = vWp.xz - b.xy; if (dot(dv, dv) > 0.2 * b.w * b.w) continue;
            vec2 f = vec2(cos(b.z), -sin(b.z));
            float a = dot(dv, f) + 0.03 * b.w, l = dot(dv, vec2(-f.y, f.x));
            float e = length(vec2(a / (0.17 * b.w), l / (0.11 * b.w)));
            bw = max(bw, 1.0 - smoothstep(0.3, 1.0, e));
          }
          float deepK = smoothstep(1.0, 1.8, depth) * smoothstep(0.25, 0.65, dot(N, V));
          alpha = mix(alpha, alpha * 0.38, bw * deepK);
        }
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
        { vec4 c_ = gl_FragColor; if (!(abs(c_.r) < 1e4 && abs(c_.g) < 1e4 && abs(c_.b) < 1e4 && abs(c_.a) < 1e4)) gl_FragColor = vec4(0.04, 0.07, 0.065, 1.0); } // never feed NaN/Inf to bloom
      }`,
  });
  Object.assign(m.uniforms, U);
  return m;
}

// ---------- rain (line segments around camera) ----------
export function rainMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, fog: false,
    vertexShader: /* glsl */`
      attribute vec3 seed; attribute float tip;
      uniform float uTime, uWind, uRain; uniform vec2 uWindDir, uFlashK; uniform vec3 uCam; uniform vec4 uFlashP, uFlashD;
      varying float vA; varying float vB;
      void main(){
        vec3 box = vec3(36.0, 22.0, 36.0);
        vec3 slant = normalize(vec3(uWindDir.x*(0.15+uWind*0.5), -1.0, uWindDir.y*(0.15+uWind*0.5)));
        float y = mod(seed.y*box.y - uTime*(11.0 + seed.x*3.0), box.y);
        vec3 p;
        p.x = uCam.x + mod(seed.x*box.x - uCam.x - slant.x*y, box.x) - box.x*0.5;
        p.z = uCam.z + mod(seed.z*box.z - uCam.z - slant.z*y, box.z) - box.z*0.5;
        p.y = uCam.y - 6.0 + y;
        p -= slant * tip * (0.45 + seed.y*0.3);
        vA = (1.0 - tip*0.7) * smoothstep(box.y, box.y - 3.0, y);
        // (0.0.78) a drop in the torch's beam glitters, the more the nearer
        vB = 0.0;
        if (uFlashP.w > 0.001) { vec3 lf = p - uFlashP.xyz; float df = length(lf); vB = smoothstep(uFlashD.w, mix(uFlashD.w, 1.0, 0.5), dot(lf / df, uFlashD.xyz)) * uFlashP.w * 6.0 * (1.0 + pow(1.25, uFlashK.x)) / 2.5625 / (1.0 + pow(df * 0.5, uFlashK.x)) * (0.6 + 0.8 * fract(seed.x * 91.7 + seed.z * 13.3)); }
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform float uRain, uFlash; uniform vec3 uAmb; uniform vec4 uFlashC; varying float vA; varying float vB;
      void main(){ vec3 c = uAmb*1.6 + 0.12 + uFlash*0.6 + uFlashC.rgb * vB * 2.0; gl_FragColor = vec4(c, min(1.0, vA * (0.38 + vB) * min(1.0, uRain*1.5)));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  });
}

// ---------- fireflies & sunlit dust ----------
export function pointsMaterial(kind) {
  const ff = kind === 'ff';
  return new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    vertexShader: /* glsl */`
      attribute vec4 seed; uniform float uTime, uPx, uCampOn, uTentY; uniform vec4 uCampA, uCampB; uniform vec3 uCam; varying float vB;
      void main(){
        vec3 p = position;
        ${ff ? `
          p += vec3(sin(uTime*0.4*seed.x + seed.y*6.0)*0.6, sin(uTime*0.6*seed.y + seed.z*5.0)*0.3, cos(uTime*0.35*seed.z + seed.x*4.0)*0.6);
          // (0.0.91) not through the tent: a point inside it (its narrowing shape, +20 cm) is moved out to the nearest wall
          // or over the top
          if (uCampOn > 0.5) {
            vec2 d = p.xz - uCampA.xy, l = vec2(d.x * uCampB.x - d.y * uCampB.y, d.x * uCampB.y + d.y * uCampB.x);
            float y = p.y - uTentY, u = clamp(y / 1.15, 0.0, 1.0), cc = pow(max(0.0, 1.0 - pow(u, 1.8)), 0.6);
            vec2 hw = vec2(1.0, 0.75) * cc + 0.2;
            if (y < 1.35 && abs(l.x) < hw.x && abs(l.y) < hw.y) {
              float px = hw.x - abs(l.x), pz = hw.y - abs(l.y), py = 1.35 - y;
              if (py < min(px, pz)) p.y = uTentY + 1.35; else if (px < pz) l.x = sign(l.x) * hw.x; else l.y = sign(l.y) * hw.y;
              p.xz = uCampA.xy + vec2(l.x * uCampB.x + l.y * uCampB.y, -l.x * uCampB.y + l.y * uCampB.x);
            }
          }
          // slow glow: ~2-3 s lit with soft fade in/out, then a few seconds dark
          float ph = fract(uTime * (0.09 + seed.w * 0.06) + seed.x * 7.13);
          vB = smoothstep(0.0, 0.08, ph) * (1.0 - smoothstep(0.26, 0.4, ph)) * (0.85 + 0.15 * sin(uTime * 3.0 + seed.y * 30.0));
        ` : `
          vec3 box = vec3(14.0, 6.0, 14.0);
          vec3 q = seed.xyz*box + vec3(uTime*0.12, sin(uTime*0.3 + seed.w*6.0)*0.4 + uTime*0.03, uTime*0.07);
          p = uCam + mod(q - uCam, box) - box*0.5;
          vB = 0.4 + 0.6*sin(uTime*2.0 + seed.w*30.0)*0.5 + 0.3;
        `}
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = ${ff ? '0.32' : '0.03'} * uPx / -mv.z;
        ${ff ? 'vB *= clamp(gl_PointSize / 4.0, 0.4, 1.0); gl_PointSize = clamp(gl_PointSize, 2.5, 30.0);' : 'gl_PointSize = clamp(gl_PointSize, 1.0, 3.0); vB *= (1.0 - smoothstep(1.5, 7.0, -mv.z));'}
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform float uFF, uDust, uSunVis; uniform vec3 uSunCol; varying float vB;
      void main(){
        vec2 c = gl_PointCoord - 0.5; float r = length(c);
        ${ff ? `
          float g = (1.0 - smoothstep(0.0, 0.5, r)); g = g*g*0.6 + (1.0 - smoothstep(0.0, 0.09, r));
          gl_FragColor = vec4(vec3(0.75, 1.0, 0.35) * g * vB * uFF * 1.6, 1.0);
        ` : `
          float g = (1.0 - smoothstep(0.1, 0.5, r));
          gl_FragColor = vec4(uSunCol * vec3(1.0, 0.85, 0.6) * g * vB * uDust * 0.22, 1.0);
        `}
      }`,
  });
}

// ---------- low mist over the river ----------
// (0.0.85) two pale sheets (~0.3 and ~0.9 m) for the air between things; the fog itself is HFOG. A third of the old
// strength, clumps stretched along the wind, and a sheet fades out when looked at along it (that was the "liquid")
export function mistMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */`varying vec3 vWp; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vWp = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tNoise; uniform float uTime, uMist; uniform vec3 uFogCol, uCam; uniform vec2 uWindDir; varying vec3 vWp;
      ${HFOG}
      void main(){
        vec2 w = normalize(vec2(0.85, 0.53)); vec2 q = vec2(dot(vWp.xz, w), dot(vWp.xz, vec2(-w.y, w.x)));
        vec2 dr = vec2(uTime*0.006, uTime*0.002) + vWp.y*0.37;
        float n = texture2D(tNoise, q*vec2(0.006, 0.016) + dr).r;
        float n2 = texture2D(tNoise, q*vec2(0.017, 0.04) - dr*0.7).g;
        float a = smoothstep(0.4, 0.85, n*0.65 + n2*0.35) * uMist;
        vec3 vd = vWp - uCam; float d = length(vd); vd /= d;
        a *= smoothstep(2.0, 9.0, d) * (1.0 - smoothstep(60.0, 220.0, d));
        a *= smoothstep(0.03, 0.22, abs(vd.y));
        gl_FragColor = vec4(hfCol(uFogCol*1.05, vd), a*0.18);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
