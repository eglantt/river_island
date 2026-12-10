// Bird species for the bird lab: sizes in centimetres, bird frame +x forward, +y up, +z the bird's right.
// Taken from the approved schematic sheets (birdsheets/geo.py).

function scaleX(pts, k) { return pts.map(([x, y]) => [x * k, y]); }

export const DUCK = {
  name: 'duck',
  // teardrop: deepest at the breast, straight back, the rear runs to a point at the tail
  torso: [[17, 2.5], [15.5, 6.0], [11, 8.8], [6, 9.8], [0, 9.6], [-6, 8.6], [-12, 6.8], [-17, 4.2], [-20.5, 1.8],
    [-18.5, -0.4], [-13, -3.0], [-7, -5.4], [0, -6.4], [7, -6.2], [12, -4.6], [15.5, -1.6]],
  W: 13.0, shoulder: [10.5, 8.0], neck0: [14.0, 5.6], neck0f: [14.5, 3.2], sag: 1.2, hip: [-3, -3], knee: [0, -4.5], legZ: 3.0,
  tib: 7.0, tar: 4.6, toe: 7.0, legw: 1.1, tailB: [-19.8, 1.8], tailL: 10.5, tailW: 10, tailN: 14,
  neckL: [4.5, 4.5, 3.6], neckW: [7.6, 4.8, 4.3], headA: 3.9, headB: 3.0, headW: 2.7,
  bill: { L: 5.6, top: [[0, 1.1], [0.27, 0.75], [0.7, 0.6], [0.92, 0.4], [1, 0]], bot: [[0, -0.95], [0.2, -0.75], [0.9, -0.5], [1, 0]],
    w: [[0, 1.15], [0.6, 1.2], [0.9, 1.05], [1, 0.5]] },
  wing: { hum: 7.2, uln: 7.0, hand: 7.5, prim: [11.5, 12.5, 13.5, 14.5, 15.5, 16.5, 17.2, 17.8, 18, 17.4], pw: 4.4, fan: 82,
    outline: { R: 40, le0: 0.5, leW: 1.8, c0: 15, cW: 14, sweep: 8, exp: 2.2, p1: 3, pexp: 0.8, p10: 1.2 },
    ns: 14, sl: 12.5, sw: 3.6, nt: 5, tl: 11.5, tw: 3.8, cs: 5.5, cp: 5.0 },
  tuck: { elev: 86, z: 0.30 }, leg: 0xe98a2b,
};

export const GULL = {
  name: 'gull',
  // the front runs on into the neck: in flight the head sits almost on the body
  torso: [[17.3, 1.4], [16, 5.2], [12.5, 7.3], [9, 7.5], [2, 6.9], [-6, 5.8], [-13.5, 4.6], [-19, 3.2], [-22, 1.6],
    [-19.2, -1.0], [-14, -2.6], [-8.3, -4.1], [1, -6.0], [9, -6.6], [13.8, -5.6], [16.6, -2.6]],
  W: 13.5, shoulder: [8, 6.3], neck0: [13.5, 4.0], neck0f: [15.5, 1.4], sag: 1.6, hip: [-1.5, -4], knee: [1.5, -5], legZ: 2.6,
  tib: 9.0, tar: 6.6, toe: 6.0, legw: 0.86, tailB: [-21.3, 1.3], tailL: 11.5, tailW: 13, tailN: 12,
  neckL: [3.0, 2.8, 2.4], neckW: [9.6, 8.4, 7.4], headA: 4.0, headB: 3.2, headW: 3.1,
  bill: { L: 5.7, top: [[0, 0.95], [0.44, 0.75], [0.77, 0.75], [0.93, 0.4], [1, -0.25]], bot: [[0, -0.95], [0.26, -0.85], [0.67, -1.05], [0.75, -0.6], [0.93, -0.4], [1, -0.25]],
    w: [[0, 0.75], [0.5, 0.5], [0.85, 0.38], [1, 0.15]] },
  wing: { hum: 11.5, uln: 13.0, hand: 11.0, prim: [20, 21.5, 23, 24.5, 26, 27.5, 28.5, 29.5, 30, 29], pw: 6.2, fan: 82,
    outline: { R: 66, le0: 0.5, leW: 4.0, c0: 21, cW: 17.5, sweep: 20, exp: 1.45, p1: 4, pexp: 0.85, p10: 1.5 },
    ns: 18, sl: 15.5, sw: 4.4, nt: 6, tl: 15, tw: 4.8, cs: 7.0, cp: 6.0 },
  tuck: { elev: 86, z: 0.30 }, leg: 0xe3a7a0,
};

// Overall size: the body is drawn in its own units and scaled by k (mallard ~58 cm long, herring gull ~60 cm);
// the wing keeps its real size (span ~88 and ~140 cm), so its numbers are divided by k.
DUCK.k = 0.85; GULL.k = 0.92;
for (const sp of [DUCK, GULL]) {
  const W = sp.wing, f = 1 / sp.k;
  for (const key of ['hum', 'uln', 'hand', 'pw', 'sw', 'tw', 'cs', 'cp', 'sl', 'tl']) W[key] *= f;
  W.prim = W.prim.map((v) => v * f);
  for (const key of ['R', 'le0', 'leW', 'c0', 'cW', 'p1', 'p10']) W.outline[key] *= f;
}

export const SPECIES = { drake: DUCK, hen: DUCK, gull: GULL };

export function palette(kind) {
  if (kind === 'gull') return { body: 0xf3f3ef, head: 0xf3f3ef, neck: [0xf3f3ef, 0xf3f3ef, 0xf3f3ef], tail: 0xf1f1ed,
    mantle: 0xb3bcc5, bill: 0xe9c23c, spot: 0xd23a2a, eye: 0xf1e6a0, ring: 0xc43a2a };
  if (kind === 'drake') return { body: 0xb1afa9, head: 0x1d5c3c, neck: [0x6b3a26, 0x1d5c3c, 0x1d5c3c], tail: 0xe6e3dc,
    breast: 0x6a3924, rear: 0x1b1b1b, back: 0x7a6f62, belly: 0xc4c2bc, bill: 0xd9c63c, nail: 0x2a2620, eye: 0x1a1208 };
  return { body: 0x9f7b51, head: 0x8d6b45, neck: [0x9f7b51, 0x8d6b45, 0x8d6b45], tail: 0x977550, mott: 0x5b4128,
    belly: 0xb69670, bill: 0xc8743a, saddle: 0x4a3a2a, nail: 0x2a2620, eye: 0x1a1208, stripe: 0x4a3522 };
}

const lerp = (a, b, t) => a + (b - a) * t;
// colour of a feather: [upper base, under base, upper bands [[t0, t1, colour]...], under bands (default: same)]
export function featherColors(kind, part, i) {
  if (kind === 'gull') {
    if (part === 'P') {
      const seg = [];
      if (i >= 5) {
        seg.push([lerp(0.80, 0.50, (i - 5) / 4), 1.0, 0x1e1f22]);
        if (i === 9) seg.push([0.80, 0.90, 0xf3f3ef]);
        if (i === 8) seg.push([0.87, 0.92, 0xf3f3ef]);
        seg.push([0.975, 1.0, 0xf3f3ef]);
      } else seg.push([0.93, 1.0, 0xf3f3ef]);
      const useg = seg.map(([a, b, c]) => [a, b, c === 0x1e1f22 ? 0x45474c : c]);
      return [0xb3bcc5, 0xdfe3e6, seg, useg];
    }
    if (part === 'S') return [0xb3bcc5, 0xeef0f0, [[0.9, 1, 0xf3f3ef]]];
    if (part === 'T') return [0xb3bcc5, 0xeef0f0, [[0.92, 1, 0xf3f3ef]]];
    if (part === 'TC') return [0xf3f3ef, 0xf3f3ef, []];
    if (part === 'R') return [0xf1f1ed, 0xf1f1ed, []];
    return [0xb3bcc5, 0xf3f3ef, []];
  }
  const hen = kind === 'hen';
  if (part === 'P') return [0x7d766d, 0xb9b5ae, []];
  if (part === 'S') return [0x7d766d, 0xbdb9b2, [[0.18, 0.82, 0x2f49a8], [0.82, 0.9, 0x141414], [0.9, 1, 0xf2f0ea]], [[0.9, 1, 0xe2dfd8]]];
  if (part === 'T') return [hen ? 0x7a6048 : 0x8e8a83, 0xd8d5cf, []];
  if (part === 'TC') return hen ? [0x7d5f3e, 0x9a7a56, []] : [0x161616, 0x161616, []];
  if (part === 'R') return hen ? [0x8a6a46, 0x9a7a56, [[0.7, 1, 0xb89a70]]] : [0xd8d5ce, 0xe6e3dc, [[0, 0.25, 0x5a564f]]];
  return [hen ? 0x7d6448 : 0x8f877c, 0xebe8e1, []];
}
