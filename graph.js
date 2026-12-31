// Loads a city file and unpacks it into flat arrays the searches can run on.
function reader(b64) {
  const s = atob(b64), b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  let p = 0;
  const num = () => { let n = 0, f = 1, c; do { c = b[p++]; n += (c & 127) * f; f *= 128; } while (c > 127); return n; };
  return { num, signed: () => { const n = num(); return n % 2 ? -(n + 1) / 2 : n / 2; }, more: () => p < b.length };
}

export function unpack(d) {
  const n = d.n, m = d.m, x = new Float32Array(n), y = new Float32Array(n);
  let r = reader(d.nodes), a = 0, b = 0;
  for (let i = 0; i < n; i++) { a += r.signed(); b += r.signed(); x[i] = a * d.unit; y[i] = b * d.unit; }

  const from = new Uint32Array(m), to = new Uint32Array(m), len = new Float64Array(m), rank = new Uint8Array(m), oneWay = new Uint8Array(m);
  const shapeAt = new Uint32Array(m + 1), shape = [];   // shape: every point of every street, ends included
  // No piece is longer than 130 metres, so that a long street can follow a hill.
  const draw = (X, Y) => { const i = shape.length, px = shape[i - 2], py = shape[i - 1], k = Math.ceil(Math.hypot(X - px, Y - py) / 130); for (let j = 1; j < k; j++) shape.push(px + (X - px) * j / k, py + (Y - py) * j / k); shape.push(X, Y); };
  r = reader(d.edges); a = 0;
  for (let e = 0; e < m; e++) {
    a += r.num(); from[e] = a; to[e] = a + r.signed();
    const h = r.num(), bends = h >> 3; rank[e] = h >> 1 & 3; oneWay[e] = h & 1;
    shapeAt[e] = shape.length / 2; shape.push(x[a], y[a]);
    let u = Math.round(x[a] / d.unit), v = Math.round(y[a] / d.unit);
    for (let i = 0; i < bends; i++) { u += r.signed(); v += r.signed(); draw(u * d.unit, v * d.unit); }
    draw(x[to[e]], y[to[e]]);
    len[e] = Math.max(r.num() / 10, Math.hypot(x[a] - x[to[e]], y[a] - y[to[e]]));      // positions are rounded, and no street may be shorter than the straight line between its ends: A* counts on that
  }
  shapeAt[m] = shape.length / 2;

  // Outgoing and incoming streets of every junction, packed one after the other.
  const pack = (back) => {
    const at = new Uint32Array(n + 1), each = (f) => { for (let e = 0; e < m; e++) { f(back ? to[e] : from[e], back ? from[e] : to[e], e); if (!oneWay[e]) f(back ? from[e] : to[e], back ? to[e] : from[e], e); } };
    each((p) => at[p + 1]++); for (let i = 0; i < n; i++) at[i + 1] += at[i];
    const next = at.slice(), node = new Uint32Array(at[n]), edge = new Uint32Array(at[n]);
    each((p, q, e) => { node[next[p]] = q; edge[next[p]++] = e; });
    return { at, node, edge };
  };

  const speed = d.speeds ? Uint8Array.from(atob(d.speeds), (c) => c.charCodeAt(0)) : null;      // km/h, one for each street. None where the map is for people on foot

  const water = [], tri = []; r = reader(d.water); a = b = 0;
  while (r.more()) { a += r.signed(); b += r.signed(); water.push(a * d.unit, b * d.unit); }
  r = reader(d.waterTriangles); a = 0; while (r.more()) { a += r.signed(); tri.push(a); }

  return { id: d.id, title: d.name, n, m, x, y, from, to, len, full: len.slice(), dist: len.slice(), pace: 1, speed, limits: d.limits, rank, oneWay, shapeAt, shape: new Float32Array(shape),
    out: pack(false), in: pack(true), halfW: d.w * 500, halfH: d.h * 500, grid: [Math.round(d.w * 10) + 1, Math.round(d.h * 10) + 1],      // grid: points every 100 metres, for the hills
    water: new Float32Array(water), waterTri: new Uint32Array(tri) };
}

export function nearest(g, px, py) {
  let best = 0, bd = Infinity;
  for (let i = 0; i < g.n; i++) { const dx = g.x[i] - px, dy = g.y[i] - py, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } }
  return best;
}

// The streets that come within r metres of the line from a to b.
export function under(g, ax, ay, bx, by, r) {
  const x0 = Math.min(ax, bx) - r, x1 = Math.max(ax, bx) + r, y0 = Math.min(ay, by) - r, y1 = Math.max(ay, by) + r, { shape, shapeAt } = g, out = [];
  const far = (px, py, cx, cy, dx, dy) => { const u = dx - cx, v = dy - cy, k = Math.max(0, Math.min(1, ((px - cx) * u + (py - cy) * v) / (u * u + v * v || 1))); return Math.hypot(px - cx - u * k, py - cy - v * k); };
  const side = (px, py, cx, cy, dx, dy) => Math.sign((dx - cx) * (py - cy) - (dy - cy) * (px - cx));
  for (let e = 0; e < g.m; e++) for (let k = shapeAt[e]; k < shapeAt[e + 1] - 1; k++) {
    const cx = shape[k * 2], cy = shape[k * 2 + 1], dx = shape[k * 2 + 2], dy = shape[k * 2 + 3];
    if ((cx < x0 && dx < x0) || (cx > x1 && dx > x1) || (cy < y0 && dy < y0) || (cy > y1 && dy > y1)) continue;
    const cross = side(ax, ay, cx, cy, dx, dy) * side(bx, by, cx, cy, dx, dy) < 0 && side(cx, cy, ax, ay, bx, by) * side(dx, dy, ax, ay, bx, by) < 0;
    if (cross || Math.min(far(ax, ay, cx, cy, dx, dy), far(bx, by, cx, cy, dx, dy), far(cx, cy, ax, ay, bx, by), far(dx, dy, ax, ay, bx, by)) < r) { out.push(e); break; }
  }
  return out;
}
