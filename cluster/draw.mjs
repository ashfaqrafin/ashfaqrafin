// Draws the cluster: a page from a sketchbook with five of me on it, in pen
// over pencil. The leader holds the flag; whoever is down sits it out.
//
// Everything is drawn three times over, never quite the same, and the three are
// flicked through: the "boil" of hand-drawn animation. Every few seconds the
// leader hops and the others follow, which is the heartbeat.

import { readFileSync } from "node:fs";

const { glyphs } = JSON.parse(readFileSync(new URL("./letters.json", import.meta.url)));

const W = 640, H = 326, GROUND = 262, FRAMES = 3;
const SLOTS = [80, 198, 321, 441, 556];

// One pen, one pencil, one red, on cream paper (turned down a little at night).
const THEMES = {
  light: { paper: "#f8f3ea", ink: "#4a0c18", pencil: "#b98f90", red: "#c8102e", dark: "#930b21" },
  dark: { paper: "#eadfcb", ink: "#430a15", pencil: "#a97f80", red: "#c8102e", dark: "#930b21" },
};

const n1 = (v) => String(Math.round(v * 10) / 10);

function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A smooth curve through the points, sampled every few pixels.
function curve(points, closed = false, gap = 5.5) {
  const n = points.length, out = [], at = (i) => (closed ? points[(i + n) % n] : points[Math.min(n - 1, Math.max(0, i))]);
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)], steps = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / gap));
    for (let k = 0; k < steps; k++) {
      const t = k / steps, q = (j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
      out.push([q(0), q(1)]);
    }
  }
  if (!closed) out.push(points[n - 1]);
  return out;
}

// An outline, written as small steps from point to point to keep the file light.
function area(points) {
  let [x, y] = points[0].map((v) => Math.round(v * 10)), d = `M${x / 10} ${y / 10}l`;
  const num = (v) => String(v / 10).replace(/^(-?)0\./, "$1.");
  for (const p of points.slice(1)) {
    const [nx, ny] = p.map((v) => Math.round(v * 10)), a = num(nx - x), b = num(ny - y);
    if (a === "0" && b === "0") continue;
    d += `${d.endsWith("l") || a[0] === "-" ? "" : " "}${a}${b[0] === "-" ? "" : " "}${b}`;
    [x, y] = [nx, ny];
  }
  return `${d}z`;
}

// A pen in a hand. `frame` changes the wobble of the line but not the shading,
// which would only flicker.
class Pen {
  constructor(c, frame, ink = c.ink) {
    Object.assign(this, { c, color: ink, out: "", wobble: seeded(101 + frame * 977), steady: seeded(5), place: [0, 0, 0, 1], frame });
  }
  at(x, y, turn, draw, k = 1) {
    const before = this.place, [bx, by] = this.map([x, y]);
    this.place = [bx, by, before[2] + (turn * Math.PI) / 180, before[3] * k];
    draw();
    this.place = before;
  }
  map([x, y]) {
    const [px, py, a, k] = this.place;
    return [px + k * (x * Math.cos(a) - y * Math.sin(a)), py + k * (x * Math.sin(a) + y * Math.cos(a))];
  }
  fill(points, color = this.c.paper, smooth = true) {
    const p = points.map((q) => this.map(q));
    this.out += `<path fill="${color}" d="${area(smooth ? curve(p, true, 5) : p)}"/>`;
  }
  // One stroke: it starts light, presses, lifts off, and shakes a little.
  line(points, w = 2, { closed = false, color = this.color, shake = 0.55 } = {}) {
    let p = curve(points.map((q) => this.map(q)), closed);
    if (closed) p = [...p, ...p.slice(0, 3)]; // run past where it began
    const n = p.length, knots = Array.from({ length: Math.ceil(n / 3) + 3 }, () => [this.wobble() - 0.5, this.wobble() - 0.5]);
    const noise = (i, j) => { const t = i / 3, k = Math.floor(t), f = t - k, s = f * f * (3 - 2 * f); return knots[k][j] * (1 - s) + knots[k + 1][j] * s; };
    const left = [], right = [];
    for (let i = 0; i < n; i++) {
      const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len, press = 0.45 + 0.55 * Math.sin((Math.PI * (i + 0.6)) / (n + 0.2)) ** 0.5;
      const half = (w / 2) * press * (1 + noise(i, 1) * 0.5), off = noise(i, 0) * 2 * shake;
      left.push([p[i][0] + nx * (off + half), p[i][1] + ny * (off + half)]);
      right.push([p[i][0] + nx * (off - half), p[i][1] + ny * (off - half)]);
    }
    this.out += `<path fill="${color}" d="${area([...left, ...right.reverse()])}"/>`;
  }
  // Straight-sided things are drawn a side at a time, overshooting the corners.
  box(points, w = 2, over = 1.5, opts = {}) {
    points.forEach((a, i) => {
      const b = points[(i + 1) % points.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = ((b[0] - a[0]) / len) * over, uy = ((b[1] - a[1]) / len) * over;
      this.line([[a[0] - ux, a[1] - uy], [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], [b[0] + ux, b[1] + uy]], w, opts);
    });
  }
  // Shading: quick parallel strokes that don't all reach the edge.
  hatch(points, gap = 4, angle = 50, { w = 1, color = this.color, smooth = true } = {}) {
    const shape = smooth ? curve(points.map((q) => this.map(q)), true, 5) : points.map((q) => this.map(q));
    const a = (angle * Math.PI) / 180, dx = Math.cos(a), dy = Math.sin(a), across = shape.map((p) => -p[0] * dy + p[1] * dx);
    let d = "";
    for (let s = Math.min(...across) + gap * 0.6; s < Math.max(...across); s += gap * (0.8 + this.steady() * 0.4)) {
      const hits = [];
      shape.forEach((p, i) => {
        const q = shape[(i + 1) % shape.length], u = -p[0] * dy + p[1] * dx - s, v = -q[0] * dy + q[1] * dx - s;
        if (u < 0 !== v < 0) { const t = u / (u - v); hits.push((p[0] + (q[0] - p[0]) * t) * dx + (p[1] + (q[1] - p[1]) * t) * dy); }
      });
      hits.sort((x, y) => x - y);
      for (let i = 0; i + 1 < hits.length; i += 2) {
        const from = hits[i] + this.steady() * 2, to = hits[i + 1] - this.steady() * 3.5, tilt = (this.steady() - 0.5) * 1.4;
        if (to - from > 2) d += `M${n1(from * dx - s * dy)} ${n1(from * dy + s * dx)}L${n1(to * dx - (s + tilt) * dy)} ${n1(to * dy + (s + tilt) * dx)}`;
      }
    }
    this.out += `<path fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" d="${d}"/>`;
  }
  shape(points, w, shade) {
    this.fill(points);
    if (shade) shade();
    if (w >= 2) this.line(points, 0.8, { closed: true, shake: 2.2 });
    this.line(points, w, { closed: true });
  }
  dot(x, y, r, color = this.color) {
    const [px, py] = this.map([x, y]);
    this.out += `<circle cx="${n1(px)}" cy="${n1(py)}" r="${n1(r * this.place[3])}" fill="${color}"/>`;
  }
  // A sleeve or a trouser leg: a tube of cloth along a line.
  tube(points, from, to, { solid = false, gap = 0, angle = 20 } = {}) {
    const p = curve(points, false, 9), n = p.length, l = [], r = [];
    p.forEach((q, i) => {
      const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, half = (from + ((to - from) * i) / (n - 1)) / 2;
      l.push([q[0] - ((b[1] - a[1]) / len) * half, q[1] + ((b[0] - a[0]) / len) * half]);
      r.push([q[0] + ((b[1] - a[1]) / len) * half, q[1] - ((b[0] - a[0]) / len) * half]);
    });
    const ring = [...l, ...[...r].reverse()];
    this.fill(ring, solid ? this.color : this.c.paper, false);
    if (gap) this.hatch(ring, gap, angle, { smooth: false });
    this.line(l, 1.9);
    this.line(r, 1.9);
    this.line([l[n - 1], r[n - 1]], 1.7);
  }
  hand(x, y) {
    this.shape([[x - 4.5, y - 3], [x + 1, y - 5], [x + 5, y - 1], [x + 3, y + 4.5], [x - 3, y + 4]], 1.6);
  }
}

// ── me, from the neck up ─────────────────────────────────────────────────────

function curls(pen, rx, ry, from, to, bumps, inner) {
  const edge = [];
  for (let i = 0; i <= bumps * 4; i++) {
    const a = ((from + ((to - from) * i) / (bumps * 4)) * Math.PI) / 180, lift = 1 + 0.17 * Math.abs(Math.sin((Math.PI * i) / 4));
    edge.push([rx * lift * Math.cos(a), ry * lift * Math.sin(a)]);
  }
  pen.fill([...edge, ...inner], pen.color, false);
  pen.line(edge, 1.8);
}

function specs(pen, x, y, r, down, look) {
  for (const s of [-1, 1]) {
    const ring = Array.from({ length: 8 }, (_, i) => [s * x + r * Math.cos((i * Math.PI) / 4), y + r * 1.02 * Math.sin((i * Math.PI) / 4)]);
    pen.fill(ring);
    pen.line(ring, 1.7, { closed: true, shake: 0.35 });
    if (down) {
      pen.line([[s * x - 3, y - 3], [s * x + 3, y + 3]], 1.6, { shake: 0.2 });
      pen.line([[s * x + 3, y - 3], [s * x - 3, y + 3]], 1.6, { shake: 0.2 });
    } else pen.dot(s * x + look, y + 0.4, 1.9);
  }
  pen.line([[-x + r, y - 1], [0, y - 2.6], [x - r, y - 1]], 1.6, { shake: 0.2 });
}

function head(pen, { down, look = 1, shout = false, phones = false }) {
  pen.shape([[-17.5, -7], [-16.5, 8], [-9.5, 19.5], [0, 23.5], [9.5, 19.5], [16.5, 8], [17.5, -7], [9, -20], [-9, -20]], 2);
  for (const s of [-1, 1]) pen.line([[s * 17, -2], [s * 21.5, -3], [s * 21, 4], [s * 17, 6]], 1.7);
  curls(pen, 22.5, 27, 168, 372, 9, [[17, 2], [15.5, -8], [9, -13], [3, -10.5], [-4, -14], [-10, -10], [-15.5, -7], [-17, 2]]);
  for (const [x, y, r] of [[-12, -19, 3.4], [-2, -23, 3.8], [9, -20, 3.4], [16, -11, 2.6]]) pen.line([[x - r, y + 1], [x - r * 0.4, y - r], [x + r, y - r * 0.3], [x + r * 0.3, y + r * 0.8], [x - r * 0.3, y + 0.3]], 1, { color: pen.c.paper, shake: 0.3 });
  specs(pen, 8, 1, 6.6, down, look);
  pen.line([[-12, -8.5], [-8, -10], [-4, -8.5]], 1.9, { shake: 0.2 });
  pen.line([[4, -8.5], [8, -10], [12, -8.5]], 1.9, { shake: 0.2 });
  pen.line([[0.5, 5], [2.6, 9], [-0.6, 9.8]], 1.3, { shake: 0.2 });
  pen.line([[-7.5, 14], [-3, 12], [0, 12.8], [3, 12], [7.5, 14]], 2.9, { shake: 0.2 });
  if (shout) pen.fill([[-3.6, 15.6], [0, 14.8], [3.6, 15.6], [2.4, 19.6], [-2.4, 19.6]], pen.color);
  else if (down) pen.line([[-4, 17.5], [-1.5, 16.2], [1.5, 18], [4, 16.6]], 1.4, { shake: 0.2 });
  else pen.line([[-3.4, 16.4], [0, 17.8], [4, 16]], 1.4, { shake: 0.2 });
  pen.line([[-2, 21.2], [0, 21.8], [2, 21.2]], 2.4, { shake: 0.2 });
  if (phones) {
    pen.line([[-22, -4], [-20, -24], [0, -35], [20, -24], [22, -4]], 3.2);
    for (const s of [-1, 1]) pen.shape([[s * 19, -7], [s * 26, -6], [s * 27, 5], [s * 20, 7]], 2, () => pen.hatch([[s * 19, -7], [s * 26, -6], [s * 27, 5], [s * 20, 7]], 2.4, 60));
  }
}

// ── what each of me is wearing ───────────────────────────────────────────────

const BODY = [[-19, 2], [-10, -3], [10, -3], [19, 2], [18, 22], [16.5, 44], [0, 46], [-16.5, 44], [-18, 22]];

const CLOTHES = {
  coder(pen) { // a hoodie
    pen.shape([[-15, 2], [-17, -6], [0, -9], [17, -6], [15, 2], [0, 6]], 1.9, () => pen.hatch([[-15, 2], [-17, -6], [0, -9], [17, -6], [15, 2], [0, 6]], 2.6, 80));
    pen.shape(BODY, 2.1, () => pen.hatch(BODY, 4.6, 58));
    pen.line([[-4, 5], [-5, 12], [-4, 17]], 1.4);
    pen.line([[4, 5], [5, 11], [4.5, 15]], 1.4);
    pen.line([[-10, 42], [-8, 31], [8, 31], [10, 42]], 1.6);
  },
  economist(pen) { // a suit
    pen.fill(BODY, pen.color);
    pen.line(BODY, 2, { closed: true });
    pen.fill([[-7, -2], [7, -2], [0, 24]], pen.c.paper, false);
    pen.fill([[-2.2, 0], [2.2, 0], [1.4, 4], [3, 17], [0, 21], [-3, 17], [-1.4, 4]], pen.color, false);
    for (const s of [-1, 1]) pen.line([[s * 8, -2], [s * 12, 9], [s * 7, 12], [0, 26]], 1.1, { color: pen.c.paper });
    pen.line([[0, 27], [0.6, 36], [0, 44]], 1, { color: pen.c.paper });
    pen.dot(4, 31, 1.2, pen.c.paper);
  },
  organiser(pen) { // a T-shirt with a star on it
    pen.shape(BODY, 2.1, () => pen.hatch([[8, 2], [18, 4], [17, 24], [15, 43], [6, 44], [9, 24]], 3.6, 62));
    pen.line([[-7, -2], [0, 4], [7, -2]], 1.6);
    pen.fill(star(-1, 20, 9), pen.color, false);
  },
  tailor(pen) { // a shirt, a waistcoat and a tape measure
    pen.shape(BODY, 2);
    for (const s of [-1, 1]) {
      const side = [[s * 8, -2], [s * 15, 0], [s * 16.5, 22], [s * 15.5, 43], [s * 1, 47], [s * 1, 24]];
      pen.fill(side, pen.color, false);
      pen.line([...side, side[0]], 1.6);
    }
    for (const y of [28, 34, 40]) pen.dot(-3.4, y, 1.1, pen.c.paper);
    for (const s of [-1, 1]) {
      const tape = [[s * 7, -4], [s * 11, 8], [s * 10, 24], [s * 11.5, 35]];
      pen.tube(tape, 5, 5);
      for (let k = 1; k < 7; k++) pen.line([[s * 10.6 - 2, 3 + k * 4.6], [s * 10.6 + (k % 2 ? 0 : 1.6), 3 + k * 4.6]], 0.9, { shake: 0.1 });
    }
  },
};

const star = (x, y, r, turn = 0) => Array.from({ length: 10 }, (_, i) => {
  const a = ((-90 + turn + i * 36) * Math.PI) / 180, k = i % 2 ? r * 0.42 : r;
  return [x + k * Math.cos(a), y + k * Math.sin(a)];
});

// What each of me is holding, drawn around the hand.
const PROPS = {
  coder(pen) {
    pen.fill([[-20, -27], [19, -30], [21, -3], [-18, 1]], pen.c.paper, false);
    pen.box([[-20, -27], [19, -30], [21, -3], [-18, 1]], 2);
    pen.fill([[-18, 1], [21, -3], [25, 1], [-16, 6]], pen.color, false);
    pen.line([[-7.5, -20], [-13, -13.5], [-7, -8]], 2);
    pen.line([[8, -21.5], [14, -16], [9, -9.5]], 2);
    pen.line([[3.5, -23], [-1.5, -7]], 2);
  },
  economist(pen) {
    const sheet = [[-8, -49], [33, -52], [35, -8], [-6, -5]];
    pen.fill(sheet, pen.c.paper, false);
    pen.box(sheet, 1.9, 2);
    pen.line([[-1, -44], [0.5, -12]], 1.5);
    pen.line([[-2, -13], [29, -15]], 1.5);
    pen.line([[4, -41], [12, -29], [27, -21]], 2);
    pen.line([[4, -19], [15, -27], [25, -43]], 2);
    pen.dot(13.2, -27.6, 2.9, pen.c.red);
  },
  organiser(pen) {
    const cone = [[2, -6], [25, -19], [30, 7], [5, 3]];
    pen.fill(cone, pen.c.paper, false);
    pen.hatch([[14, -12], [25, -19], [30, 7], [17, 5]], 3, 78, { smooth: false });
    pen.box(cone, 1.9, 1);
    pen.line([[25, -20], [31, -8], [30, 8], [25, -3], [25, -20]], 1.8);
    for (const [a, b] of [[[35, -17], [42, -22]], [[37, -7], [45, -8]], [[36, 3], [43, 7]]]) pen.line([a, b], 1.8);
  },
  tailor(pen) {
    pen.line([[-1, -2], [3, -18], [11, -41]], 3.4);
    pen.line([[3, -2], [2, -18], [-5, -42]], 3.4);
    pen.dot(2.4, -17, 1.8, pen.c.paper);
    for (const [x, y] of [[-5, 4], [8, 4]]) pen.line(Array.from({ length: 7 }, (_, i) => [x + 5 * Math.cos((i * Math.PI) / 3.5), y + 6 * Math.sin((i * Math.PI) / 3.5)]), 2.3, { closed: true });
  },
  penguin(pen) {
    pen.fill([[-13, -29], [17, -31], [18, -8], [-12, -6]], pen.c.paper, false);
    pen.box([[-13, -29], [17, -31], [18, -8], [-12, -6]], 1.9, 1.5);
    pen.line([[-7, -23], [-1, -18.5], [-6.5, -14]], 2);
    pen.line([[2, -13.5], [11, -14]], 2);
  },
};

// ── standing, sitting it out, and the flag ───────────────────────────────────

function flag(pen, x, top) {
  pen.line([[x, 0], [x + 0.6, top / 2], [x, top - 4]], 2.8, { shake: 0.4 });
  const phase = (pen.frame / FRAMES) * 2 * Math.PI, wave = (u) => Math.sin(u * 5.2 - phase) * 4.2 * (0.25 + u);
  const over = [], under = [];
  for (let u = 0; u <= 1.001; u += 0.125) { over.push([x + 1 + u * 62, top + wave(u)]); under.push([x + 1 + u * 60, top + 37 + wave(u - 0.06)]); }
  const cloth = [...over, ...[...under].reverse()];
  pen.fill(cloth, pen.c.red, false);
  pen.hatch(cloth, 3.4, 64, { color: pen.c.dark, w: 1.1, smooth: false });
  pen.fill(star(x + 30, top + 18 + wave(0.48), 11, 4), pen.c.paper, false);
  pen.line(over, 2);
  pen.line(under, 2);
  pen.line([over.at(-1), under.at(-1)], 2);
}

function feet(pen) {
  for (const s of [-1, 1]) pen.fill([[s * 8, -5], [s * 21, -6], [s * 27, -1], [s * 20, 1], [s * 8, 1]], pen.color);
}

function standing(pen, name, led) {
  if (name === "penguin") return penguin(pen, false, led);
  const dressed = name === "economist" ? { solid: true } : name === "coder" ? { gap: 4.6, angle: 20 } : {};
  const legs = { coder: {}, economist: { gap: 4.2, angle: 84 }, organiser: { solid: true }, tailor: { gap: 5.5, angle: 92 } }[name];
  const bare = name === "organiser";
  feet(pen);
  pen.tube([[-8, -66], [-12, -36], [-15, -4]], 15, 20, legs);
  pen.tube([[8, -66], [12, -36], [15, -4]], 15, 20, legs);
  if (legs.solid) pen.line([[0, -60], [0.5, -40], [0, -8]], 1.2, { color: pen.c.paper });
  pen.tube([[0, -118], [0, -104]], 11, 12);
  const sleeve = (arm) => {
    const [a, b, d] = arm;
    if (!bare) return pen.tube(arm, 11, 9, dressed);
    pen.tube([[a[0] * 0.3 + b[0] * 0.7, a[1] * 0.3 + b[1] * 0.7], [b[0] * 0.9 + d[0] * 0.1, b[1]], d], 7, 6);
    pen.tube([a, [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]], 11, 12);
  };
  // the arm that is free, or holding the flag
  if (!led) pen.hand(-25, -62);
  sleeve(led ? [[-16, -103], [-32, -92], [-41, -112]] : [[-16, -103], [-27, -85], [-25, -66]]);
  pen.at(0, -106, 0, () => CLOTHES[name](pen));
  const reach = { coder: [[16, -103], [30, -86], [27, -66]], economist: [[16, -103], [29, -84], [34, -95]], organiser: [[16, -103], [31, -100], [29, -117]], tailor: [[16, -103], [31, -87], [35, -99]] }[name];
  const [hx, hy] = reach[2];
  const hold = () => pen.at(hx, hy, 0, () => PROPS[name](pen));
  if (name !== "coder") hold();
  sleeve(reach);
  if (name === "coder") hold();
  pen.hand(hx, hy);
  pen.at(0, -138, { coder: 3, economist: -3, organiser: 5, tailor: -4 }[name], () => head(pen, { look: led ? 0 : { coder: 1.8, economist: 1.5, organiser: 2, tailor: 1.6 }[name], shout: name === "organiser", phones: name === "coder" }));
  if (led) { flag(pen, -42, -214); pen.hand(-42, -114); }
}

function dizzy(pen, x, y) {
  pen.line(Array.from({ length: 15 }, (_, i) => { const a = i * 0.9, r = 1.5 + i * 0.62; return [x + r * 1.5 * Math.cos(a), y + r * 0.62 * Math.sin(a)]; }), 1.5);
  pen.line([[x - 21, y + 2], [x - 26, y - 3]], 1.5);
  pen.line([[x + 21, y + 1], [x + 27, y - 4]], 1.5);
}

function slumped(pen, name) {
  if (name === "penguin") return penguin(pen, true, false);
  const legs = { coder: {}, economist: { gap: 4.2, angle: 84 }, organiser: { gap: 3, angle: 30 }, tailor: { gap: 5.5, angle: 10 } }[name];
  pen.tube([[-6, -10], [-24, -14], [-44, -6]], 15, 15, legs);
  pen.tube([[8, -10], [26, -13], [45, -6]], 15, 15, legs);
  for (const s of [-1, 1]) pen.shape([[s * 42, -14], [s * 50, -17], [s * 53, -4], [s * 50, 1], [s * 42, 0]], 1.8);
  pen.at(0, -50, 4, () => CLOTHES[name](pen));
  for (const s of [-1, 1]) { pen.tube([[s * 16, -46], [s * 27, -28], [s * 29, -8]], 10, 8, name === "economist" ? { solid: true } : {}); pen.hand(s * 29, -4); }
  pen.at(5, -78, 17, () => head(pen, { down: true, phones: name === "coder" }));
  dizzy(pen, 12, -122);
}

function penguin(pen, down, led) {
  const bird = () => {
    for (const s of [-1, 1]) pen.shape([[s * 4, -5], [s * 20, -7], [s * 30, 0], [s * 22, 0], [s * 20, 3], [s * 14, 0], [s * 10, 3]], 1.8);
    if (!led) pen.fill([[-27, -74], [-41, -52], [-43, -32], [-34, -36], [-27, -50]], pen.color);
    else pen.fill([[-24, -78], [-40, -84], [-46, -100], [-37, -99], [-28, -66]], pen.color);
    const body = [[0, -119], [20, -112], [28, -92], [31, -66], [37, -38], [31, -11], [14, -3], [-14, -3], [-31, -11], [-37, -38], [-31, -66], [-28, -92], [-20, -112]];
    pen.fill(body, pen.color);
    pen.line(body, 2, { closed: true });
    pen.fill([[0, -72], [17, -66], [26, -40], [21, -14], [0, -7], [-21, -14], [-26, -40], [-17, -66]]);
    pen.hatch([[10, -66], [19, -62], [26, -40], [21, -14], [8, -9], [18, -30]], 3.8, 60);
    pen.fill([[0, -98], [9, -106], [20, -98], [19, -82], [8, -75], [-8, -75], [-19, -82], [-20, -98], [-9, -106]]);
    specs(pen, 9, -92, 7.4, down, led ? 0 : -1.6);
    pen.shape([[-6.5, -82], [0, -85], [6.5, -82], [0, -73]], 1.7, () => pen.hatch([[-6.5, -82], [0, -85], [6.5, -82], [0, -73]], 2.2, 10));
    pen.at(0, -108, 0, () => {
      curls(pen, 19, 18, 176, 364, 7, [[14, 4], [0, 1], [-14, 4]]);
      for (const [x, y, r] of [[-10, -7, 3], [0, -11, 3.4], [10, -7, 3]]) pen.line([[x - r, y + 1], [x - r * 0.4, y - r], [x + r, y - r * 0.3], [x + r * 0.3, y + r * 0.8], [x - r * 0.3, y + 0.3]], 1, { color: pen.c.paper, shake: 0.3 });
    });
    if (!down) { // the other flipper, and a prompt
      pen.at(40, -62, 0, () => PROPS.penguin(pen));
      pen.fill([[26, -76], [37, -70], [47, -66], [42, -58], [30, -58]], pen.color);
    } else pen.fill([[27, -74], [41, -52], [43, -32], [34, -36], [27, -50]], pen.color);
  };
  if (down) { pen.at(50, -33, -84, () => pen.at(0, 0, 0, bird, 0.86)); dizzy(pen, -38, -76); } else bird();
  if (led) flag(pen, -43, -214);
}

// ── the page ─────────────────────────────────────────────────────────────────

function write(text, x, y, size, fill) {
  const k = size / 100;
  let at = x - ([...text].reduce((w, ch) => w + glyphs[ch][0], 0) * k) / 2, out = "";
  for (const ch of text) {
    const [advance, d] = glyphs[ch];
    if (d) out += `<path transform="translate(${n1(at)} ${n1(y)}) scale(${k})" d="${d}"/>`;
    at += advance * k;
  }
  return `<g fill="${fill}">${out}</g>`;
}

const wide = (text, size) => ([...text].reduce((w, ch) => w + glyphs[ch][0], 0) * size) / 100;

// The pencil that went down first, before the pen.
function underdrawing(c, x, down, small, i) {
  const rnd = seeded(40 + i), jog = () => (rnd() - 0.5) * 5;
  const loop = (cx, cy, rx, ry) => curve(Array.from({ length: 15 }, (_, k) => [cx + jog() * 0.6 + rx * Math.cos(k * 0.9), cy + jog() * 0.6 + ry * Math.sin(k * 0.9)]), false, 6);
  const top = down ? -84 : small ? -94 : -140, lines = down
    ? [loop(4, top, 27, 29), [[-58 + jog(), 2], [58, 1 + jog()]]]
    : [loop(0, top, small ? 27 : 28, small ? 28 : 33), [[jog(), top - 44], [jog(), top - 22]], [[-30, small ? -72 : -104 + jog()], [30, small ? -70 : -106 + jog()]], [[-26, -62 + jog()], [27, -63 + jog()]], [[-34, 2 + jog()], [-20, -60], [-24, -112]], [[35, 2 + jog()], [21, -58], [25, -110]]];
  return lines.map((p, k) => `<path class="pencil" pathLength="1" style="animation-delay:${n1(0.1 + i * 0.14 + k * 0.09)}s" d="M${(p.length < 6 ? curve(p, false, 14) : p).map(([a, b]) => `${n1(x + a)} ${n1(GROUND + b)}`).join("L")}"/>`).join("");
}

export function draw(state, names, scheme) {
  const c = THEMES[scheme], lead = names.indexOf(state.leader);
  let people = "", pencil = "", css = "";

  names.forEach((name, i) => {
    const down = Boolean(state.nodes[name].down), led = i === lead;
    if (!(down && name === "penguin")) pencil += underdrawing(c, SLOTS[i], down, name === "penguin", i);
    let frames = "";
    for (let frame = 0; frame < FRAMES; frame++) {
      const pen = new Pen(c, frame + i * FRAMES, c.ink);
      pen.frame = frame;
      pen.at(SLOTS[i], GROUND, 0, () => (down ? slumped(pen, name) : standing(pen, name, led)));
      frames += `<g class="f${frame}">${pen.out}</g>`;
    }
    const hop = down || lead < 0 ? "" : ` class="hop" style="animation-delay:${n1(2.6 + Math.abs(i - lead) * 0.16)}s"`;
    people += `<g class="inked" style="animation-delay:${n1(0.75 + i * 0.2)}s"><g${hop}>${frames}</g></g>`;
  });

  // The page itself: a ruled-by-hand frame, pencil rubbed into two corners, a floor to stand on.
  const still = new Pen(c, 50), shade = new Pen(c, 51);
  shade.hatch([[17, 17], [104, 17], [66, 44], [42, 86], [17, 156]], 4.2, 118, { color: c.pencil, w: 1.2, smooth: false });
  shade.hatch([[623, 309], [623, 190], [613, 232], [606, 309]], 4.2, 118, { color: c.pencil, w: 1.2, smooth: false });
  still.box([[9, 9], [W - 9, 8], [W - 8, H - 9], [8, H - 8]], 2, 3);
  still.box([[13, 12], [W - 12, 13], [W - 13, H - 12], [12, H - 13]], 1, 2);
  still.line([[26, GROUND + 2], [170, GROUND + 0.5], [330, GROUND + 2.5], [480, GROUND + 1], [W - 26, GROUND + 2]], 1.8);
  names.forEach((name, i) => shade.hatch([[SLOTS[i] - 34, GROUND + 4], [SLOTS[i] + 46, GROUND + 4], [SLOTS[i] + 34, GROUND + 11], [SLOTS[i] - 20, GROUND + 11]], 3.6, 150, { color: c.ink, w: 1 }));

  const text = names.map((name, i) => {
    const down = Boolean(state.nodes[name].down), led = i === lead, x = SLOTS[i], y = GROUND + 37, half = wide(name, 29) / 2;
    if (led) still.line([[x - half - 2, y + 7], [x - 4, y + 5], [x + half + 4, y + 7.5]], 2.4, { color: c.red });
    if (down) still.line([[x - half - 5, y - 5], [x, y - 8.5], [x + half + 6, y - 9]], 2);
    return write(name, x, y, 29, led ? c.red : down ? c.pencil : c.ink);
  }).join("");

  css += `.pencil{fill:none;stroke:${c.pencil};stroke-width:1.1;stroke-linecap:round;stroke-dasharray:1;opacity:.42;animation:sketch .5s ease-in-out both}@keyframes sketch{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}`
    + `.inked{animation:ink .28s ease-out both}@keyframes ink{from{opacity:0}}`
    + `.f1,.f2{opacity:0}.f0,.f1,.f2{animation:boil .54s step-end infinite}.f1{animation-delay:.18s}.f2{animation-delay:.36s}@keyframes boil{0%{opacity:1}33.334%,100%{opacity:0}}`
    + `.hop{animation:hop 4.4s ease-in-out infinite}@keyframes hop{0%,14%,100%{transform:translateY(0)}6%{transform:translateY(-9px)}}`
    + `@media (prefers-reduced-motion:reduce){*{animation:none!important}}`;

  const up = names.filter((n) => !state.nodes[n].down), down = names.filter((n) => state.nodes[n].down);
  const says = `A sketchbook page with five little drawings of me: ${names.join(", ")}. ${state.leader ? `The ${state.leader} holds the red flag.` : "Nobody holds the flag: too few are up to elect a leader."} Up: ${up.join(", ") || "nobody"}.${down.length ? ` Slumped on the floor: ${down.join(", ")}.` : ""}`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${says}"><!-- drawn by cluster/draw.mjs; lettering: Caveat, SIL Open Font License 1.1 --><style>${css}</style><rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="5" fill="${c.paper}"/>${shade.out}${still.out}${people}${pencil}${text}</svg>\n`;
}
