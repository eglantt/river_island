import * as THREE from 'three';
// (0.0.104) flower heads drawn by code after the user's reference photos, seen from above, on a transparent
// square: cosmos (pink), buttercup (yellow), meadow cranesbill (violet), oxeye daisy (white), cornflower (blue), field
// poppy (red). FLOWER_SIZE: the real head's diameter in metres (for the models).
export const FLOWER_KINDS = ['cosmos', 'buttercup', 'geranium', 'daisy', 'cornflower', 'poppy'];
// (19.12) all but the poppy 25% larger than in life, to read from a distance (the user's choice)
export const FLOWER_SIZE = { cosmos: 0.075, buttercup: 0.0275, geranium: 0.044, daisy: 0.056, cornflower: 0.0375, poppy: 0.065 };

let SEED = 1;
const rnd = () => (SEED = (SEED * 16807) % 2147483647) / 2147483647;
const TAU = Math.PI * 2;
const rgba = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const mixc = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// a petal along +y from the centre: base width wb, widest wm at fraction fm of the length L; tip: a function drawing the
// outer edge from the right side to the left (in petal space)
function petal(g, L, wb, wm, fm, tip) {
  g.beginPath();
  g.moveTo(wb / 2, 0);
  g.bezierCurveTo(wm * 0.55, L * fm * 0.6, wm / 2, L * fm, wm / 2, L * fm);
  tip(g, L, wm, fm);
  g.bezierCurveTo(-wm / 2, L * fm, -wm * 0.55, L * fm * 0.6, -wb / 2, 0);
  g.closePath();
}
const roundTip = (k = 1) => (g, L, wm, fm) => { g.bezierCurveTo(wm / 2, L * (fm + (1 - fm) * 0.75 * k), wm * 0.25, L, 0, L); g.bezierCurveTo(-wm * 0.25, L, -wm / 2, L * (fm + (1 - fm) * 0.75 * k), -wm / 2, L * fm); };
// a tip with n small irregular teeth (cosmos: 3-4 shallow notches)
const toothTip = (n, depth) => (g, L, wm, fm) => {
  const y0 = L * fm, pts = [];
  for (let i = 0; i <= n * 2; i++) {
    const t = i / (n * 2), x = wm / 2 - t * wm, ang = (t - 0.5) * 1.1, bulge = Math.cos(ang) * (L - y0);
    const dent = i % 2 ? depth * (0.6 + 0.8 * rnd()) : 0;
    pts.push([x * (1 - 0.12 * Math.abs(t - 0.5)), y0 + bulge * (0.35 + 0.65 * Math.cos((t - 0.5) * 2.6)) - dent * L]);
  }
  g.bezierCurveTo(wm / 2, y0 + (L - y0) * 0.4, pts[0][0], pts[0][1] - L * 0.05, pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) { const p0 = pts[i - 1], p1 = pts[i]; g.quadraticCurveTo((p0[0] + p1[0]) / 2, Math.max(p0[1], p1[1]) + L * 0.012, p1[0], p1[1]); }
  g.bezierCurveTo(-wm / 2, y0 + (L - y0) * 0.4, -wm / 2, y0, -wm / 2, y0);
};
// fine radial veins inside the current clip
function veins(g, L, wm, n, col, a, w, fan = 1) {
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n - 0.5, x1 = t * wm * fan, bend = (rnd() - 0.5) * wm * 0.06;
    g.strokeStyle = rgba(col, a * (0.6 + 0.4 * rnd())); g.lineWidth = w * (0.6 + 0.6 * rnd());
    g.beginPath(); g.moveTo(t * wm * 0.15, L * 0.02); g.quadraticCurveTo(x1 * 0.6 + bend, L * 0.5, x1, L * (0.92 + 0.06 * rnd())); g.stroke();
  }
}
function canvas(S) { const c = document.createElement('canvas'); c.width = c.height = S; return c; }
// a soft shading pass inside a petal: darker at the base, lighter towards the tip, plus faint noise streaks
function petalFill(g, L, wm, base, tip, mid) {
  const gr = g.createLinearGradient(0, 0, 0, L);
  gr.addColorStop(0, rgba(base)); gr.addColorStop(0.35, rgba(mid || mixc(base, tip, 0.5))); gr.addColorStop(1, rgba(tip));
  g.fillStyle = gr; g.fill();
}

function cosmos(S) {
  SEED = 11; const c = canvas(S), g = c.getContext('2d'), R = S * 0.48;
  g.translate(S / 2, S / 2);
  const n = 8;
  for (let k = 0; k < n; k++) {
    g.save(); g.rotate(k / n * TAU + (rnd() - 0.5) * 0.12 + Math.PI);
    const L = R * (0.94 + rnd() * 0.06), wm = R * 0.5;
    petal(g, L, R * 0.07, wm, 0.8, toothTip(3, 0.035));
    g.save(); g.clip();
    petalFill(g, L, wm, [196, 60, 130], [246, 168, 212], [236, 140, 196]);
    veins(g, L, wm, 9, [205, 90, 160], 0.4, S * 0.0025, 0.95);
    // the dark magenta ring at the base
    const rg = g.createRadialGradient(0, 0, 0, 0, 0, L * 0.36); rg.addColorStop(0, 'rgba(150,10,80,.95)'); rg.addColorStop(0.6, 'rgba(170,30,100,.6)'); rg.addColorStop(1, 'rgba(180,40,110,0)');
    g.fillStyle = rg; g.fillRect(-wm, 0, wm * 2, L * 0.4);
    // a light edge and a soft shadow line down the middle
    g.strokeStyle = 'rgba(255,220,240,.35)'; g.lineWidth = S * 0.004; g.stroke();
    g.restore();
    g.strokeStyle = 'rgba(150,40,100,.4)'; g.lineWidth = S * 0.0022; g.stroke();
    g.restore();
  }
  disc(g, R * 0.25, [236, 172, 30], [190, 110, 10], 150, S, [120, 150, 40]);
  return c;
}
// a composite disc of florets: small dots in a sunflower spiral
function disc(g, r, c1, c2, n, S, centre) {
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, r); gr.addColorStop(0, rgba(centre || c2)); gr.addColorStop(0.5, rgba(c1)); gr.addColorStop(1, rgba(c2));
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill();
  const ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const t = Math.sqrt((i + 0.5) / n), a = i * ga, x = Math.cos(a) * t * r * 0.96, y = Math.sin(a) * t * r * 0.96, s = r * (0.05 + 0.05 * t);
    g.fillStyle = rgba(mixc(c1, [255, 230, 120], 0.35 * rnd()), 0.95); g.beginPath(); g.arc(x, y, s, 0, TAU); g.fill();
    g.fillStyle = rgba(c2, 0.5); g.beginPath(); g.arc(x + s * 0.3, y + s * 0.35, s * 0.45, 0, TAU); g.fill();
  }
  // a shade on the lower right: the dome
  const sh = g.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r * 1.05); sh.addColorStop(0, 'rgba(255,255,255,.12)'); sh.addColorStop(0.7, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(60,30,0,.35)');
  g.fillStyle = sh; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill();
}

function buttercup(S) {
  SEED = 23; const c = canvas(S), g = c.getContext('2d'), R = S * 0.48;
  g.translate(S / 2, S / 2);
  for (let k = 0; k < 5; k++) {
    g.save(); g.rotate(k / 5 * TAU + (rnd() - 0.5) * 0.1 + Math.PI);
    const L = R * (0.93 + rnd() * 0.07), wm = R * 0.86;
    petal(g, L, R * 0.18, wm, 0.62, (gg, LL, w, fm) => { gg.bezierCurveTo(w / 2, LL * 0.95, w * 0.18, LL * 1.0, 0, LL * 0.93); gg.bezierCurveTo(-w * 0.18, LL * 1.0, -w / 2, LL * 0.95, -w / 2, LL * fm); });
    g.save(); g.clip();
    petalFill(g, L, wm, [222, 168, 0], [252, 214, 20], [250, 204, 10]);
    // the gloss: a pale sheen across the middle of the petal, and streaks
    const gl = g.createRadialGradient(-wm * 0.12, L * 0.58, 0, -wm * 0.12, L * 0.58, wm * 0.42); gl.addColorStop(0, 'rgba(255,252,200,.55)'); gl.addColorStop(1, 'rgba(255,250,200,0)');
    g.fillStyle = gl; g.fillRect(-wm, 0, wm * 2, L);
    veins(g, L, wm, 9, [215, 160, 0], 0.18, S * 0.002, 0.8);
    g.strokeStyle = 'rgba(205,145,0,.35)'; g.lineWidth = S * 0.004; g.stroke();
    g.restore(); g.restore();
  }
  // stamens: many short yellow filaments radiating, anthers as small dots
  for (let i = 0; i < 80; i++) {
    const a = rnd() * TAU, r0 = R * 0.1, r1 = R * (0.2 + rnd() * 0.2);
    g.strokeStyle = 'rgba(200,140,0,.9)'; g.lineWidth = S * 0.005; g.beginPath(); g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); g.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); g.stroke();
    g.fillStyle = 'rgba(255,224,60,1)'; g.beginPath(); g.ellipse(Math.cos(a) * r1, Math.sin(a) * r1, S * 0.011, S * 0.005, a, 0, TAU); g.fill(); g.strokeStyle = 'rgba(190,130,0,.7)'; g.lineWidth = S * 0.0015; g.stroke();
  }
  // the green centre: a cluster of pistils
  for (let i = 0; i < 45; i++) { const a = rnd() * TAU, r = Math.sqrt(rnd()) * R * 0.1; g.fillStyle = rgba(mixc([150, 200, 40], [210, 225, 80], rnd())); g.beginPath(); g.arc(Math.cos(a) * r, Math.sin(a) * r, S * 0.007, 0, TAU); g.fill(); }
  return c;
}

function geranium(S) {
  SEED = 37; const c = canvas(S), g = c.getContext('2d'), R = S * 0.48;
  g.translate(S / 2, S / 2);
  // green sepal tips peeking between the petals
  for (let k = 0; k < 5; k++) { g.save(); g.rotate((k + 0.5) / 5 * TAU + Math.PI); g.fillStyle = 'rgba(110,140,60,1)'; g.beginPath(); g.moveTo(-R * 0.05, R * 0.4); g.lineTo(0, R * 0.68); g.lineTo(R * 0.05, R * 0.4); g.fill(); g.restore(); }
  for (let k = 0; k < 5; k++) {
    g.save(); g.rotate(k / 5 * TAU + (rnd() - 0.5) * 0.08 + Math.PI);
    const L = R * (0.95 + rnd() * 0.05), wm = R * 0.9;
    petal(g, L, R * 0.16, wm, 0.62, (gg, LL, w, fm) => { gg.bezierCurveTo(w / 2, LL * 0.93, w * 0.2, LL * 1.0, 0, LL * 0.96); gg.bezierCurveTo(-w * 0.2, LL * 1.0, -w / 2, LL * 0.93, -w / 2, LL * fm); });
    g.save(); g.clip();
    petalFill(g, L, wm, [236, 232, 245], [134, 120, 226], [146, 132, 232]);
    const cg = g.createLinearGradient(0, 0, 0, L); cg.addColorStop(0, 'rgba(250,250,255,.85)'); cg.addColorStop(0.18, 'rgba(205,195,245,.35)'); cg.addColorStop(0.32, 'rgba(150,135,230,0)');
    g.fillStyle = cg; g.fillRect(-wm, 0, wm * 2, L);
    veins(g, L, wm, 11, [92, 60, 170], 0.55, S * 0.0028, 0.9);
    g.strokeStyle = 'rgba(90,70,170,.45)'; g.lineWidth = S * 0.005; g.stroke();
    g.restore(); g.restore();
  }
  // 10 stamens with dark violet anthers, a pale green-white centre
  const cg = g.createRadialGradient(0, 0, 0, 0, 0, R * 0.14); cg.addColorStop(0, 'rgba(225,230,200,1)'); cg.addColorStop(1, 'rgba(225,230,210,0)'); g.fillStyle = cg; g.beginPath(); g.arc(0, 0, R * 0.14, 0, TAU); g.fill();
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * TAU + 0.3, r1 = R * (i % 2 ? 0.17 : 0.22);
    g.strokeStyle = 'rgba(220,215,235,.95)'; g.lineWidth = S * 0.004; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); g.stroke();
    g.fillStyle = 'rgba(95,70,120,1)'; g.beginPath(); g.ellipse(Math.cos(a) * r1, Math.sin(a) * r1, S * 0.011, S * 0.006, a + 1.57, 0, TAU); g.fill();
  }
  g.fillStyle = 'rgba(200,170,210,1)'; for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; g.beginPath(); g.ellipse(Math.cos(a) * R * 0.03, Math.sin(a) * R * 0.03, S * 0.006, S * 0.003, a, 0, TAU); g.fill(); }
  return c;
}

function daisy(S) {
  SEED = 41; const c = canvas(S), g = c.getContext('2d'), R = S * 0.48;
  g.translate(S / 2, S / 2);
  for (const [n, off, lk, shade] of [[9, 0.5, 0.95, 0.82], [21, 0, 1.0, 1.0]]) {
    for (let k = 0; k < n; k++) {
      g.save(); g.rotate((k + off) / n * TAU + (rnd() - 0.5) * 0.05);
      const L = R * lk * (0.92 + rnd() * 0.08), wm = R * 0.17;
      petal(g, L, R * 0.07, wm, 0.8, (gg, LL, w, fm) => { gg.bezierCurveTo(w / 2, LL * 0.97, w * 0.2, LL * 1.0, 0, LL * (0.97 - 0.03 * rnd())); gg.bezierCurveTo(-w * 0.2, LL * 1.0, -w / 2, LL * 0.97, -w / 2, LL * fm); });
      g.save(); g.clip();
      const b = 255 * shade; petalFill(g, L, wm, [b * 0.86, b * 0.88, b * 0.82], [b, b, b * 0.99], [b * 0.97, b * 0.97, b * 0.96]);
      // the groove down the middle and two faint lines
      g.strokeStyle = 'rgba(150,155,150,.35)'; g.lineWidth = S * 0.004; g.beginPath(); g.moveTo(0, L * 0.3); g.lineTo(0, L * 0.95); g.stroke();
      veins(g, L, wm, 4, [190, 195, 190], 0.4, S * 0.002, 0.6);
      g.restore();
      g.strokeStyle = 'rgba(160,165,160,.45)'; g.lineWidth = S * 0.0025; g.stroke();
      g.restore();
    }
  }
  // a soft shadow round the disc, then the disc
  const sh = g.createRadialGradient(0, 0, R * 0.32, 0, 0, R * 0.46); sh.addColorStop(0, 'rgba(90,90,60,.45)'); sh.addColorStop(1, 'rgba(90,90,60,0)'); g.fillStyle = sh; g.beginPath(); g.arc(0, 0, R * 0.46, 0, TAU); g.fill();
  disc(g, R * 0.36, [246, 190, 20], [200, 130, 0], 420, S, [190, 140, 10]);
  return c;
}

function cornflower(S) {
  SEED = 53; const c = canvas(S), g = c.getContext('2d'), R = S * 0.48;
  g.translate(S / 2, S / 2);
  // the outer florets: funnels opening into 5-7 sharp teeth, two rings
  const floret = (L, w, col1, col2) => {
    const teeth = 4 + Math.floor(rnd() * 2);
    g.beginPath(); g.moveTo(w * 0.04, L * 0.3); g.quadraticCurveTo(w * 0.06, L * 0.5, w * 0.36, L * 0.64);
    for (let i = 0; i <= teeth; i++) {
      const t = i / teeth, x = w * 0.5 - t * w, yT = L * (0.9 + 0.1 * Math.cos((t - 0.5) * 2.4)) * (0.95 + 0.08 * rnd());
      const yV = L * (0.78 + 0.06 * rnd());
      g.lineTo(x, yT);
      if (i < teeth) g.lineTo(x - w / teeth * 0.5, yV);
    }
    g.quadraticCurveTo(-w * 0.06, L * 0.5, -w * 0.04, L * 0.3); g.closePath();
    const gr = g.createLinearGradient(0, 0, 0, L); gr.addColorStop(0, rgba(col1)); gr.addColorStop(0.5, rgba(mixc(col1, col2, 0.6))); gr.addColorStop(1, rgba(col2));
    g.fillStyle = gr; g.fill();
    g.save(); g.clip(); veins(g, L, w, 6, [60, 80, 200], 0.5, S * 0.0025, 0.9); g.restore();
    g.strokeStyle = 'rgba(50,70,190,.45)'; g.lineWidth = S * 0.0025; g.stroke();
  };
  for (const [n, off, lk, wk] of [[9, 0.5, 1.0, 0.56], [6, 0.1, 0.72, 0.46]]) {
    for (let k = 0; k < n; k++) { g.save(); g.rotate((k + off) / n * TAU + (rnd() - 0.5) * 0.12); floret(R * lk * (0.88 + rnd() * 0.12), R * wk, [70, 80, 200], [112, 140, 250]); g.restore(); }
  }
  // the inner florets: violet-purple tubes with dark stamens, white pollen
  const ig = g.createRadialGradient(0, 0, 0, 0, 0, R * 0.4); ig.addColorStop(0, 'rgba(40,30,90,1)'); ig.addColorStop(0.7, 'rgba(90,70,190,1)'); ig.addColorStop(1, 'rgba(90,80,200,0)');
  g.fillStyle = ig; g.beginPath(); g.arc(0, 0, R * 0.4, 0, TAU); g.fill();
  for (let i = 0; i < 26; i++) {
    const a = rnd() * TAU, r1 = R * (0.12 + rnd() * 0.24);
    g.strokeStyle = 'rgba(120,90,210,.95)'; g.lineWidth = S * 0.007; g.beginPath(); g.moveTo(Math.cos(a) * r1 * 0.3, Math.sin(a) * r1 * 0.3); g.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); g.stroke();
    g.strokeStyle = 'rgba(40,25,70,1)'; g.lineWidth = S * 0.004; g.beginPath(); g.moveTo(Math.cos(a) * r1 * 0.85, Math.sin(a) * r1 * 0.85); g.lineTo(Math.cos(a) * r1 * 1.12, Math.sin(a) * r1 * 1.12); g.stroke();
    g.fillStyle = 'rgba(235,230,250,1)'; g.beginPath(); g.arc(Math.cos(a) * r1 * 1.12, Math.sin(a) * r1 * 1.12, S * 0.004, 0, TAU); g.fill();
  }
  return c;
}

function poppy(S) {
  SEED = 67; const c = canvas(S), g = c.getContext('2d'), R = S * 0.49;
  g.translate(S / 2, S / 2);
  // four broad overlapping petals: two outer (larger) under two inner; crinkled, with dark blotches at the base
  const order = [[0.25, 1.0, 1.1], [0.75, 1.0, 1.1], [0.0, 0.86, 1.05], [0.5, 0.86, 1.05]];
  for (const [rot, lk, wk] of order) {
    g.save(); g.rotate(rot * TAU + (rnd() - 0.5) * 0.1 + 0.4);
    const L = R * lk, wm = R * 1.25 * wk;
    g.beginPath(); g.moveTo(R * 0.12, 0);
    g.bezierCurveTo(wm * 0.55, L * 0.15, wm * 0.62, L * 0.75, wm * 0.3, L * 0.97);
    for (let i = 0; i <= 10; i++) { const t = i / 10, x = wm * 0.3 - t * wm * 0.6, y = L * (0.97 + 0.03 * Math.sin(t * Math.PI)) - (i % 2 ? L * 0.02 * rnd() : 0); g.lineTo(x, y); }
    g.bezierCurveTo(-wm * 0.62, L * 0.75, -wm * 0.55, L * 0.15, -R * 0.12, 0); g.closePath();
    g.save(); g.clip();
    petalFill(g, L, wm, [190, 30, 20], [240, 90, 50], [228, 56, 34]);
    // crinkles: many faint wavy lines fanning out, light and dark
    for (let i = 0; i < 46; i++) {
      const t = (rnd() - 0.5), x1 = t * wm * 1.1, ph = rnd() * 6;
      g.strokeStyle = i % 2 ? 'rgba(255,150,110,.22)' : 'rgba(150,20,10,.22)'; g.lineWidth = S * (0.002 + 0.003 * rnd());
      g.beginPath(); g.moveTo(t * wm * 0.2, L * 0.08);
      for (let s = 1; s <= 12; s++) { const u = s / 12; g.lineTo(t * wm * 0.2 + (x1 - t * wm * 0.2) * u + Math.sin(u * 14 + ph) * S * 0.004, L * (0.08 + 0.9 * u)); }
      g.stroke();
    }
    // the dark blotch with a pale rim at the base
    g.fillStyle = 'rgba(240,220,230,.55)'; g.beginPath(); g.ellipse(0, L * 0.2, wm * 0.15, L * 0.11, 0, 0, TAU); g.fill();
    g.fillStyle = 'rgba(25,15,20,.95)'; g.beginPath(); g.ellipse(0, L * 0.19, wm * 0.12, L * 0.09, 0, 0, TAU); g.fill();
    // the edge: shade on the overlapping side
    g.strokeStyle = 'rgba(140,20,10,.4)'; g.lineWidth = S * 0.008; g.stroke();
    g.restore();
    const sh = g.createLinearGradient(0, 0, 0, L * 0.3); sh.addColorStop(0, 'rgba(60,0,0,.25)'); sh.addColorStop(1, 'rgba(60,0,0,0)');
    g.restore();
  }
  // a ring of black stamens with dark-violet anthers, and the seed capsule: grey-green with a radiating stigma disc
  for (let i = 0; i < 90; i++) {
    const a = rnd() * TAU, r0 = R * 0.1, r1 = R * (0.17 + rnd() * 0.07);
    g.strokeStyle = 'rgba(20,15,20,.9)'; g.lineWidth = S * 0.003; g.beginPath(); g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); g.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); g.stroke();
    g.fillStyle = 'rgba(40,30,50,1)'; g.beginPath(); g.arc(Math.cos(a) * r1, Math.sin(a) * r1, S * 0.0055, 0, TAU); g.fill();
  }
  const cg = g.createRadialGradient(-R * 0.03, -R * 0.03, 0, 0, 0, R * 0.11); cg.addColorStop(0, 'rgba(190,200,150,1)'); cg.addColorStop(1, 'rgba(120,130,90,1)');
  g.fillStyle = cg; g.beginPath(); g.arc(0, 0, R * 0.11, 0, TAU); g.fill();
  for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; g.strokeStyle = 'rgba(80,70,60,.9)'; g.lineWidth = S * 0.004; g.beginPath(); g.moveTo(Math.cos(a) * R * 0.015, Math.sin(a) * R * 0.015); g.lineTo(Math.cos(a) * R * 0.1, Math.sin(a) * R * 0.1); g.stroke(); }
  return c;
}

export function drawFlower(kind, S = 256) {
  return { cosmos, buttercup, geranium, daisy, cornflower, poppy }[kind](S);
}

// ---- leaves, drawn on a transparent canvas (pointing up, base at the bottom) ----
export function drawLeaf(kind, S = 128) {
  SEED = 91 + FLOWER_KINDS.indexOf(kind) * 7; const c = canvas(S), g = c.getContext('2d');
  const green = { cosmos: [92, 140, 52], buttercup: [70, 120, 40], geranium: [72, 118, 48], daisy: [64, 110, 44], cornflower: [110, 140, 100], poppy: [90, 130, 60] }[kind];
  g.translate(S / 2, S);
  const fillLeaf = () => { const gr = g.createLinearGradient(0, 0, 0, -S); gr.addColorStop(0, rgba(mixc(green, [30, 50, 20], 0.3))); gr.addColorStop(1, rgba(mixc(green, [200, 220, 150], 0.15))); g.fillStyle = gr; g.fill(); g.strokeStyle = rgba(mixc(green, [20, 40, 10], 0.4), 0.7); g.lineWidth = S * 0.01; g.stroke(); };
  const lobe = (ang, len, w) => { g.save(); g.rotate(ang); g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(w, -len * 0.3, w * 0.8, -len * 0.8, 0, -len); g.bezierCurveTo(-w * 0.8, -len * 0.8, -w, -len * 0.3, 0, 0); fillLeaf(); g.restore(); };
  const midrib = (len) => { g.strokeStyle = rgba(mixc(green, [220, 240, 180], 0.35), 0.8); g.lineWidth = S * 0.012; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -len); g.stroke(); };
  if (kind === 'cosmos') { // thread-like pinnate
    g.strokeStyle = rgba(green); g.lineWidth = S * 0.025; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -S * 0.95); g.stroke();
    for (let i = 1; i < 9; i++) for (const sd of [-1, 1]) { const y = -S * i * 0.1, l = S * (0.36 - i * 0.03); g.lineWidth = S * 0.018; g.beginPath(); g.moveTo(0, y); g.quadraticCurveTo(sd * l * 0.6, y - l * 0.2, sd * l, y - l * 0.5); g.stroke(); }
  } else if (kind === 'buttercup' || kind === 'geranium') { // palmate, deeply lobed
    const n = kind === 'geranium' ? 7 : 5;
    g.translate(0, -S * 0.1);
    for (let i = 0; i < n; i++) { const a = (i / (n - 1) - 0.5) * (kind === 'geranium' ? 3.6 : 3.0); lobe(a, S * (0.5 - Math.abs(a) * 0.07), S * 0.12); }
    for (let i = 0; i < n; i++) { const a = (i / (n - 1) - 0.5) * (kind === 'geranium' ? 3.6 : 3.0); g.save(); g.rotate(a); midrib(S * 0.4); g.restore(); }
  } else if (kind === 'daisy') { // spatulate with blunt teeth
    g.beginPath(); g.moveTo(0, 0); g.lineTo(S * 0.04, -S * 0.4);
    for (let i = 0; i <= 8; i++) { const t = i / 8, a = Math.PI * (1 - t), x = Math.cos(a) * S * 0.14, y = -S * 0.62 - Math.sin(a) * S * 0.32; g.lineTo(x * (i % 2 ? 0.85 : 1), y * (i % 2 ? 0.97 : 1)); }
    g.lineTo(-S * 0.04, -S * 0.4); g.closePath(); fillLeaf(); midrib(S * 0.85);
  } else if (kind === 'cornflower') { // narrow lance, grey-green
    g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(S * 0.07, -S * 0.3, S * 0.06, -S * 0.75, 0, -S * 0.98); g.bezierCurveTo(-S * 0.06, -S * 0.75, -S * 0.07, -S * 0.3, 0, 0); fillLeaf(); midrib(S * 0.9);
  } else { // poppy: pinnately lobed
    midrib(S * 0.95);
    for (let i = 0; i < 6; i++) for (const sd of [-1, 1]) { g.save(); g.translate(0, -S * (0.12 + i * 0.14)); g.rotate(sd * (1.0 - i * 0.08)); g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(S * 0.06, -S * 0.05, S * 0.07, -S * 0.17, 0, -S * (0.24 - i * 0.025)); g.bezierCurveTo(-S * 0.05, -S * 0.15, -S * 0.04, -S * 0.04, 0, 0); fillLeaf(); g.restore(); }
    g.beginPath(); g.moveTo(-S * 0.03, 0); g.lineTo(S * 0.03, 0); g.lineTo(S * 0.02, -S * 0.95); g.lineTo(-S * 0.02, -S * 0.95); g.closePath(); g.fillStyle = rgba(green); g.fill();
  }
  return c;
}
// the head's cup: the height (in head radii) at a fraction t of the radius. Poppy and buttercup cups, cranesbill a
// shallow one, cornflower's florets fanning up, daisy and cosmos almost flat (the disc a low dome)
export const CUP = {
  poppy: (t) => 0.75 * Math.pow(t, 1.6),
  buttercup: (t) => 0.42 * Math.pow(t, 1.8),
  geranium: (t) => 0.22 * Math.pow(t, 1.6),
  cornflower: (t) => 0.3 * Math.pow(t, 1.3),
  // (0.0.106) more body: the daisy's rays droop towards their tips, the cosmos a shallow bowl
  daisy: (t) => (t < 0.38 ? 0.12 * (1 - (t / 0.38) ** 2) : -0.16 * ((t - 0.38) / 0.62) ** 1.6),
  cosmos: (t) => (t < 0.27 ? 0.08 * (1 - (t / 0.27) ** 2) : 0.17 * ((t - 0.27) / 0.73) ** 1.5),
};
export const FLOWER_STEM = { cosmos: [0.6, 0.9], buttercup: [0.3, 0.5], geranium: [0.4, 0.6], daisy: [0.3, 0.5], cornflower: [0.4, 0.6], poppy: [0.3, 0.5] };

// ---- the game's atlas and models (0.0.104) ----
// atlas (S x S): the six heads in 3 x 2 cells of S/4 (top half, a pad round each), the six leaves in a row of S/8
// cells below, and flat colour swatches on the right (stems, involucre, capsule, lid, calyx)
const SW = { stem: 0, stemCf: 1, invol: 2, caps: 3, lid: 4, calyx: 5 };
const SWC = ['#4f7d32', '#7f9a70', '#6f8a52', '#9aa878', '#7c7460', '#557f36'];
export function makeFlowerAtlas(S = 1024) {
  const c = canvas(S), g = c.getContext('2d'), hc = S / 4, lc = S / 8, pad = S / 64;
  FLOWER_KINDS.forEach((k, i) => g.drawImage(drawFlower(k, hc - 2 * pad), (i % 3) * hc + pad, Math.floor(i / 3) * hc + pad));
  FLOWER_KINDS.forEach((k, i) => g.drawImage(drawLeaf(k, lc - 2 * pad), i * lc + pad, S / 2 + pad));
  SWC.forEach((col, i) => { g.fillStyle = col; g.fillRect(S * 0.78, S * (0.02 + i * 0.07), S * 0.2, S * 0.06); });
  return c;
}
const headUV = (i) => [(i % 3) / 4 + 1 / 64, 1 - (Math.floor(i / 3) + 1) / 4 + 1 / 64, 1 / 4 - 2 / 64];   // u0, v0, size (v up)
const leafUV = (i) => [i / 8 + 1 / 64, 0.5 - 1 / 8 + 1 / 64, 1 / 8 - 2 / 64];
const swUV = (i) => [0.88, 1 - (0.05 + i * 0.07)];
// one species' plant as one geometry (head, calyx or capsule, stem, leaves), its stem of height H (the instance scales
// it +-20%), standing at the origin; sway: 0 at the ground, 1 at the head. det: 0 low, 1 medium, 2 high. Also gives
// the head's centre (for the butterflies)
export function flowerGeometry(kind, det = 2, seed = 1) {
  SEED = 300 + seed * 17 + FLOWER_KINDS.indexOf(kind) * 31;
  const P = [], N = [], UV = [], CO = [], SWY = [], I = [];
  const r = FLOWER_SIZE[kind] / 2, H = (FLOWER_STEM[kind][0] + FLOWER_STEM[kind][1]) / 2, ki = FLOWER_KINDS.indexOf(kind);
  const add = (g, mat, swayFn, uvFn, shade = 1) => {
    const gg = g.index ? g : g; g.applyMatrix4(mat); const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv, base = P.length / 3;
    for (let i = 0; i < p.count; i++) {
      P.push(p.getX(i), p.getY(i), p.getZ(i)); N.push(n.getX(i), n.getY(i), n.getZ(i));
      const u = uvFn(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0); UV.push(u[0], u[1]);
      const ao = shade * (0.6 + 0.4 * Math.min(1, p.getY(i) / 0.12)); CO.push(ao, ao, ao); SWY.push(swayFn(p.getY(i)));
    }
    const ix = g.index ? g.index.array : [...Array(p.count).keys()];
    for (const k of ix) I.push(base + k);
    void gg; g.dispose();
  };
  const swayStem = (y) => Math.pow(Math.max(0, y) / H, 2);
  // the stem: a gentle curve up to the head, tilted a little
  const tilt = kind === 'poppy' ? 0.12 : 0.22 + rnd() * 0.15;
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.01, H * 0.35, 0.005), new THREE.Vector3(0.02, H * 0.7, -0.004), new THREE.Vector3(0.026, H, 0)]);
  const sUV = swUV(kind === 'cornflower' ? SW.stemCf : SW.stem);
  add(new THREE.TubeGeometry(curve, [4, 6, 8][det], kind === 'cosmos' ? 0.0022 : 0.0017, [3, 4, 5][det]), new THREE.Matrix4(), swayStem, () => sUV);
  // the head
  const top = curve.getPoint(1), hm = new THREE.Matrix4().compose(top.clone().add(new THREE.Vector3(0, r * 0.08, 0)), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -tilt)), new THREE.Vector3(1, 1, 1));
  {
    const rings = [3, 4, 5][det], seg = [12, 16, 20][det], pos = [], uv = [], idx = [], [u0, v0, sz] = headUV(ki);
    for (let i = 0; i <= rings; i++) for (let j = 0; j <= seg; j++) {
      const t = Math.pow(i / rings, 1.3), a = j / seg * Math.PI * 2;   // (0.0.106) rings closer at the centre: the disc's dome
      pos.push(Math.cos(a) * t * r, CUP[kind](t) * r, Math.sin(a) * t * r); uv.push(u0 + sz * (0.5 + 0.5 * t * Math.cos(a)), v0 + sz * (0.5 + 0.5 * t * Math.sin(a)));
    }
    for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    add(g, hm, () => 1, (u, v) => [u, v]);
  }
  // under the head
  if (kind === 'cornflower') { const g = new THREE.SphereGeometry(r * 0.38, [5, 6, 8][det], 4, 0, Math.PI * 2, 0, Math.PI * 0.62); g.scale(1, 1.25, 1); g.rotateX(Math.PI); g.translate(0, r * 0.1, 0); add(g, hm, () => 1, () => swUV(SW.invol)); }
  else if (kind === 'poppy') {
    // the seed capsule: a rounded barrel with a flat ribbed lid, standing in the cup
    const g = new THREE.SphereGeometry(r * 0.17, [6, 8, 10][det], 5); g.scale(1, 1.15, 1); g.translate(0, r * 0.26, 0); add(g, hm, () => 1, () => swUV(SW.caps));
    const l = new THREE.CylinderGeometry(r * 0.2, r * 0.15, r * 0.035, [6, 8, 10][det]); l.translate(0, r * 0.45, 0); add(l, hm, () => 1, () => swUV(SW.lid), 0.85);
  } else { const g = new THREE.ConeGeometry(r * 0.22, r * 0.3, [4, 5, 6][det], 1, true); g.rotateX(Math.PI); g.translate(0, -r * 0.2, 0); add(g, hm, () => 1, () => swUV(SW.calyx)); } // (0.0.106) its rim well under the head, no cap (it showed through the disc as a green hexagon)
  // leaves: basal round the foot, and on the stem (40% larger than in the first models)
  const L = { cosmos: [0.03, 0.09], buttercup: [0.06, 0.06], geranium: [0.08, 0.08], daisy: [0.035, 0.07], cornflower: [0.012, 0.09], poppy: [0.04, 0.11] }[kind];
  const basal = { cosmos: 0, buttercup: 4, geranium: 3, daisy: 5, cornflower: 2, poppy: 4 }[kind], onStem = { cosmos: 5, buttercup: 1, geranium: 2, daisy: 2, cornflower: 4, poppy: 1 }[kind];
  const [lu0, lv0, lsz] = leafUV(ki);
  const leaf = (w, l, bend) => { const g = new THREE.PlaneGeometry(w, l, 1, [2, 2, 3][det]); g.translate(0, l / 2, 0); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const t = p.getY(i) / l; p.setZ(i, bend * l * t * t); } g.computeVertexNormals(); return g; };
  const lUV = (u, v) => [lu0 + lsz * u, lv0 + lsz * v];
  for (let i = 0; i < basal; i++) { const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(1.05, i / basal * Math.PI * 2 + 0.4 + rnd() * 0.4, 0, 'YXZ')); add(leaf(L[0], L[1], 0.35), m, (y) => swayStem(y) * 0.5, lUV); }
  for (let i = 0; i < onStem; i++) {
    const t = 0.25 + i / Math.max(1, onStem) * 0.5, p = curve.getPoint(t), k = (kind === 'buttercup' || kind === 'geranium' ? 0.6 : 0.8) * 1.4;
    const m = new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromEuler(new THREE.Euler(0.75, i * 2.4 + rnd() * 0.5, 0, 'YXZ')), new THREE.Vector3(1, 1, 1));
    add(leaf(L[0] * k, L[1] * k, 0.25), m, (y) => swayStem(y), lUV);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(CO, 3)); g.setAttribute('sway', new THREE.Float32BufferAttribute(SWY, 1)); g.setIndex(I); g.computeBoundingSphere();
  return { geo: g, head: new THREE.Vector3().setFromMatrixPosition(hm), H };
}
