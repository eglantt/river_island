// Wind v2 settings of the game: the user's build from the wind demo (11.12; storm = wind 0.8)
export const WIND_BUILD = { gusty: 0.63, gustSize: 28, gustSpeed: 6, lean: 0.16, sway: 0.25, period: 1.9, gustResp: 0.9, stretch: 0.14, branch: 0.57, strands: 0.59, flutter: 0.35, flutHz: 1.8, under: 0.35, fBirch: 1, lBirch: 1, fWillow: 0.85, lWillow: 1, fOak: 0.5, lOak: 1, fDead: 0.2, lDead: 1, fSpruce: 0.8, fPoplar: 0.8, lPoplar: 0.88, fBush: 1.34, grassLean: 0.88, grassGust: 0.92, reedLean: 0.53, reedGust: 0.9, bushLean: 0.88, tips: 0.4, stripes: 0.95, forest: 0.95 };
// parameter block -> uniforms (shared by the game and the demo)
export function applyWindParams(U, P) {
  const W = U.uWP.value;
  W[0].set(P.lean, P.sway, P.period, P.gustResp);
  W[1].set(P.stretch, P.branch, P.strands, P.flutter);
  W[2].set(P.flutHz, P.under, P.gustSize, P.gustSpeed);
  W[3].set(P.grassLean, P.grassGust, P.reedLean, P.reedGust);
  W[4].set(P.bushLean, P.tips, P.stripes, P.gusty);
  W[5].set(P.forest, 0, 0, 0);
  const F = U.uSpF.value, L = U.uSpL.value;
  F[0] = P.fBirch; F[1] = P.fWillow; F[2] = P.fOak; F[3] = P.fDead; F[4] = P.fSpruce; F[5] = P.fPoplar; F[6] = P.fBush; F[7] = 0.6;
  L[0] = P.lBirch; L[1] = P.lWillow; L[2] = P.lOak; L[3] = P.lDead; L[4] = 1; L[5] = P.lPoplar; L[6] = 1; L[7] = 1;
}
// the same gust field as the shader (w2gust), on the CPU: for the campfire and the sound
export function makeGustCPU(noise, U) {
  const n = 256, B = (u, v) => {
    u = u * n - 0.5; v = v * n - 0.5; const x0 = Math.floor(u), y0 = Math.floor(v), fx = u - x0, fy = v - y0;
    const at = (a, b) => noise[((((b % n) + n) % n) * n + (((a % n) + n) % n)) * 4 + 2] / 255;
    return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
  };
  return (x, z) => {
    const W = U.uWP.value, d = U.uWindDir.value, t = U.uTime.value, w = U.uWind.value, sz = Math.max(W[2].z, 2), sp = W[2].w * (0.3 + w);
    const qx = (x - d.x * t * sp) / sz, qz = (z - d.y * t * sp) / sz;
    const g = B(qx, qz) * 0.65 + B(qx * 2.3 + 0.37, qz * 2.3 + 0.37) * 0.35, c = 0.5 - 0.5 * Math.min(1, Math.max(0.05, W[4].w)) * 0.6;
    const s = Math.min(1, Math.max(0, (g - (c - 0.05)) / (1 - 2 * c + 0.1))); return s * s * (3 - 2 * s);
  };
}
