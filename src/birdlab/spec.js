// Bird species for the bird lab: sizes in centimetres, bird frame +x forward, +y up, +z the bird's right.
// Taken from the approved schematic sheets (birdsheets/geo.py).

function scaleX(pts, k) { return pts.map(([x, y]) => [x * k, y]); }

export const DUCK = {
  name: 'duck',
  torso: scaleX([[15, 0], [14, 4], [10, 6.8], [3, 7.6], [-5, 7.2], [-11, 5.5], [-15.5, 3], [-17, 0.5],
    [-16, -2], [-12, -5], [-5, -7.2], [3, -7.4], [10, -5.5], [14, -3]], 1.06),
  W: 14.5, shoulder: [7.5, 6.5], neck0: [12.5, 3.5], hip: [-3, -3], knee: [0, -4.5], legZ: 3.2,
  tib: 7.0, tar: 4.6, toe: 5.6, legw: 0.8, tailB: [-15.5 * 1.06, 1.4], tailL: 10.5, tailW: 9, tailN: 14,
  neckL: [4.5, 4.5, 3.6], neckW: [7.2, 5.6, 4.8], headA: 3.6, headB: 2.8, headW: 2.5,
  bill: { L: 5.6, top: [[0, 1.1], [0.27, 0.75], [0.7, 0.6], [0.92, 0.4], [1, 0]], bot: [[0, -0.95], [0.2, -0.75], [0.9, -0.5], [1, 0]],
    w: [[0, 1.15], [0.6, 1.2], [0.9, 1.05], [1, 0.5]] },
  wing: { hum: 7.0, uln: 6.8, hand: 7.5, prim: [14, 15, 16, 17, 17.5, 18, 18.5, 18.5, 18, 16.5], pw: 4.3,
    ns: 12, sl: 11.5, sw: 3.9, nt: 4, tl: 11, tw: 3.8, cs: 5.5, cp: 5.0 },
  tuck: { elev: 82, z: 0.40 }, leg: 0xe98a2b,
};

export const GULL = {
  name: 'gull',
  torso: scaleX([[15, 0.5], [13.5, 5.5], [9, 8.2], [2, 8.8], [-6, 7.8], [-13, 5.2], [-17, 2.2], [-17.5, -0.5],
    [-14, -4], [-7, -7.8], [1, -8.6], [9, -7], [13.5, -3.5]], 1.04),
  W: 15.5, shoulder: [8, 7.5], neck0: [13, 5.5], hip: [-1.5, -4], knee: [1.5, -5], legZ: 2.8,
  tib: 9.0, tar: 6.6, toe: 6.0, legw: 0.75, tailB: [-16.5 * 1.04, 1.4], tailL: 14.0, tailW: 13, tailN: 12,
  neckL: [3.0, 2.8, 2.4], neckW: [10.5, 9.4, 8.2], headA: 4.2, headB: 3.6, headW: 3.4,
  bill: { L: 5.7, top: [[0, 0.95], [0.44, 0.75], [0.77, 0.75], [0.93, 0.4], [1, -0.25]], bot: [[0, -0.95], [0.26, -0.85], [0.67, -1.05], [0.75, -0.6], [0.93, -0.4], [1, -0.25]],
    w: [[0, 0.75], [0.5, 0.5], [0.85, 0.38], [1, 0.15]] },
  wing: { hum: 11.0, uln: 12.5, hand: 11.0, prim: [22, 23.5, 25, 26.5, 28, 29.5, 31, 31.5, 31, 29.5], pw: 5.6,
    ns: 14, sl: 15.5, sw: 4.6, nt: 5, tl: 15, tw: 4.6, cs: 7.0, cp: 6.0 },
  tuck: { elev: 82, z: 0.40 }, leg: 0xe3a7a0,
};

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
      const k = i - 4, seg = [];
      if (k >= 0) {
        seg.push([lerp(0.80, 0.42, k / 5), 1.0, 0x1e1f22]);
        if (i === 9) seg.push([0.80, 0.91, 0xf3f3ef]);
        if (i === 8) seg.push([0.86, 0.91, 0xf3f3ef]);
      }
      seg.push([0.965, 1.0, 0xf3f3ef]);
      return [0xb3bcc5, 0xdfe3e6, seg];
    }
    if (part === 'S') return [0xb3bcc5, 0xeef0f0, [[0.84, 1, 0xf3f3ef]]];
    if (part === 'T') return [0xb3bcc5, 0xeef0f0, [[0.72, 1, 0xf3f3ef]]];
    if (part === 'R') return [0xf1f1ed, 0xf1f1ed, []];
    return [0xb3bcc5, 0xf3f3ef, []];
  }
  const hen = kind === 'hen';
  if (part === 'P') return [0x7d766d, 0xb9b5ae, []];
  if (part === 'S') return [0x7d766d, 0xbdb9b2, [[0.18, 0.82, 0x2f49a8], [0.82, 0.9, 0x141414], [0.9, 1, 0xf2f0ea]], [[0.9, 1, 0xe2dfd8]]];
  if (part === 'T') return [hen ? 0x7a6048 : 0x8e8a83, 0xd8d5cf, []];
  if (part === 'R') return hen ? [0x8a6a46, 0x9a7a56, [[0.7, 1, 0xb89a70]]] : [0xd8d5ce, 0xe6e3dc, [[0, 0.25, 0x5a564f]]];
  return [hen ? 0x7d6448 : 0x8f877c, 0xebe8e1, []];
}
