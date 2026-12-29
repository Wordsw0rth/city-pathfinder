// The pathfinding algorithms. Every search returns:
//   path     junctions from start to goal
//   length   metres along the path
//   checked  how many junctions the search took out of its queue
//   waiting  how many entries were left in the queue after each of those, so its peak stands for the memory needed
//   scans    a log for the animation: junction, side (0 from the start, 1 from the goal), one pair per junction taken out
// All of them see the same streets, with one-way streets respected. A closed street has an endless length.
// If nothing leads to the goal, the path is empty and the length endless.

class Heap {                                     // binary heap of (key, node); old entries are skipped, not removed
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  top() { return this.k[0]; }
  push(key, val) {
    const { k, v } = this; let i = k.length;
    while (i > 0) { const p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; }
    k[i] = key; v[i] = val;
  }
  pop() {
    const { k, v } = this, out = v[0], key = k.pop(), val = v.pop(), n = k.length;
    if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && k[c + 1] < k[c]) c++; if (k[c] >= key) break; k[i] = k[c]; v[i] = v[c]; i = c; } k[i] = key; v[i] = val; }
    return out;
  }
}

const air = (g, t) => { const { x, y } = g, a = x[t], b = y[t]; return (v) => Math.hypot(x[v] - a, y[v] - b) * 0.999; };  // a hair under, as positions are rounded
const blank = (g) => new Float64Array(g.n).fill(Infinity);
const none = (g) => new Int32Array(g.n).fill(-1);

function trace(g, via, s, t) {                   // via[v] is the street used to reach v
  const path = [t]; for (let v = t; v !== s;) { const e = via[v]; v = g.to[e] === v && (g.from[e] !== v) ? g.from[e] : g.to[e]; path.push(v); }
  return path.reverse();
}

// Dijkstra, A*, weighted A* and greedy are one loop with a different queue order: g·distance + w·guess.
function best(g, s, t, h, gw = 1, w = 1) {
  const { at, node, edge } = g.out, dist = blank(g), via = none(g), done = new Uint8Array(g.n), q = new Heap(), scans = [], waiting = [];
  dist[s] = 0; q.push(0, s);
  while (q.size) {
    const v = q.pop(); if (done[v]) continue;
    done[v] = 1; scans.push(v, 0); if (v === t) break;
    for (let i = at[v]; i < at[v + 1]; i++) {
      const u = node[i], d = dist[v] + g.len[edge[i]];
      if (!done[u] && d < dist[u]) { dist[u] = d; via[u] = edge[i]; q.push(gw * d + w * h(u), u); }
    }
    waiting.push(q.size);
  }
  return { via, waiting, scans, checked: scans.length / 2 };
}

function breadth(g, s, t) {
  const { at, node, edge } = g.out, via = none(g), seen = new Uint8Array(g.n), q = [s], scans = [], waiting = []; seen[s] = 1;
  for (let i = 0; i < q.length; i++) {
    const v = q[i]; scans.push(v, 0); if (v === t) break;
    for (let j = at[v]; j < at[v + 1]; j++) if (!seen[node[j]] && g.len[edge[j]] < Infinity) { seen[node[j]] = 1; via[node[j]] = edge[j]; q.push(node[j]); }
    waiting.push(q.length - i - 1);
  }
  return { via, waiting, scans, checked: scans.length / 2 };
}

function depth(g, s, t) {
  const { at, node, edge } = g.out, via = none(g), seen = new Uint8Array(g.n), stack = [s], how = [-1], scans = [], waiting = [];
  while (stack.length) {
    const v = stack.pop(), e = how.pop(); if (seen[v]) continue;
    seen[v] = 1; via[v] = e; scans.push(v, 0); if (v === t) break;
    for (let j = at[v]; j < at[v + 1]; j++) if (!seen[node[j]] && g.len[edge[j]] < Infinity) { stack.push(node[j]); how.push(edge[j]); }
    waiting.push(stack.length);
  }
  return { via, waiting, scans, checked: scans.length / 2 };
}

function bellman(g, s, t) {                      // Bellman-Ford with a queue: junctions go back in line whenever a shorter way turns up
  const { at, node, edge } = g.out, dist = blank(g), via = none(g), queued = new Uint8Array(g.n), scans = [], waiting = []; let q = [s]; dist[s] = 0;
  while (q.length) {
    const next = []; let left = q.length;
    for (const v of q) {
      queued[v] = 0; scans.push(v, 0);
      for (let i = at[v]; i < at[v + 1]; i++) { const u = node[i], d = dist[v] + g.len[edge[i]]; if (d < dist[u]) { dist[u] = d; via[u] = edge[i]; if (!queued[u]) { queued[u] = 1; next.push(u); } } }
      waiting.push(--left + next.length);
    }
    q = next;
  }
  return { via, waiting, scans, checked: scans.length / 2 };
}

// Two searches, one from each end. The guess (if any) is averaged so both sides agree and the result stays the shortest.
function both(g, s, t, guess) {
  const hs = guess && air(g, s), ht = guess && air(g, t), pot = guess ? (v) => (ht(v) - hs(v)) / 2 : () => 0;
  const sides = [g.out, g.in].map((net, i) => ({ net, sign: i ? -1 : 1, dist: blank(g), via: none(g), done: new Uint8Array(g.n), q: new Heap() }));
  sides[0].dist[s] = 0; sides[1].dist[t] = 0; sides[0].q.push(pot(s), s); sides[1].q.push(-pot(t), t);
  let shortest = Infinity, meet = -1, turn = 0; const scans = [], waiting = [];
  while (sides[0].q.size && sides[1].q.size) {
    if (sides[0].q.top() + sides[1].q.top() >= shortest) break;
    const a = sides[turn], b = sides[1 - turn], v = a.q.pop(); if (a.done[v]) continue;
    a.done[v] = 1; scans.push(v, turn);
    for (let i = a.net.at[v]; i < a.net.at[v + 1]; i++) {
      const u = a.net.node[i], d = a.dist[v] + g.len[a.net.edge[i]];
      if (d < a.dist[u]) { a.dist[u] = d; a.via[u] = a.net.edge[i]; a.q.push(d + a.sign * pot(u), u); if (d + b.dist[u] < shortest) { shortest = d + b.dist[u]; meet = u; } }
    }
    waiting.push(sides[0].q.size + sides[1].q.size); turn = 1 - turn;
  }
  const path = meet < 0 ? [] : trace(g, sides[0].via, s, meet).concat(trace(g, sides[1].via, t, meet).reverse().slice(1));
  return { path, waiting, scans, checked: scans.length / 2 };
}

// Landmarks: distances to and from a few far-apart junctions, worked out once per city, give a much sharper guess than the crow flies.
export function landmarks(g, count = 8) {
  if (g.marks) return g.marks;
  const all = (net, s) => { const d = blank(g), done = new Uint8Array(g.n), q = new Heap(); d[s] = 0; q.push(0, s); while (q.size) { const v = q.pop(); if (done[v]) continue; done[v] = 1; for (let i = net.at[v]; i < net.at[v + 1]; i++) { const u = net.node[i], k = d[v] + g.len[net.edge[i]]; if (k < d[u]) { d[u] = k; q.push(k, u); } } } return d; };
  const far = (d) => { let b = 0; for (let i = 0; i < g.n; i++) if (d[i] > d[b]) b = i; return b; };
  const near = blank(g), out = []; let at = far(all(g.out, 0));
  for (let k = 0; k < count; k++) { const a = all(g.out, at), b = all(g.in, at); out.push({ at, from: a, to: b }); for (let i = 0; i < g.n; i++) near[i] = Math.min(near[i], a[i]); at = far(near); }
  return g.marks = out;
}
function sharp(g, t) {
  const L = landmarks(g), h = air(g, t);
  return (v) => { let m = h(v); for (const l of L) { const a = l.from[t] - l.from[v], b = l.to[v] - l.to[t]; if (a > m) m = a; if (b > m) m = b; } return m; };
}

const zero = () => 0;
export const ALGORITHMS = [
  { id: "dijkstra", name: "Dijkstra", colour: "#19e3ff", exact: true, about: "Always explores the junction closest to the start next, so it spreads evenly in every direction.", gives: "Always finds the shortest route.", run: (g, s, t) => best(g, s, t, zero) },
  { id: "astar", name: "A*", colour: "#ff2e9a", exact: true, about: "Dijkstra with a sense of direction: it also counts the straight-line distance left to the goal.", gives: "Always finds the shortest route.", run: (g, s, t) => best(g, s, t, air(g, t)) },
  { id: "landmarks", name: "A* with landmarks", colour: "#b8ff2e", exact: true, about: "Measures the city from eight far corners first. That gives A* a much better guess of what is left, so it strays less.", gives: "Always finds the shortest route.", run: (g, s, t) => best(g, s, t, sharp(g, t)) },
  { id: "two-way", name: "Two-way Dijkstra", colour: "#8f7bff", exact: true, about: "Searches from both ends until they meet. Two small circles cover less ground than one big one.", gives: "Always finds the shortest route.", run: (g, s, t) => both(g, s, t, false) },
  { id: "two-way-astar", name: "Two-way A*", colour: "#ff7a1a", exact: true, about: "Searches from both ends, each leaning towards the other.", gives: "Always finds the shortest route.", run: (g, s, t) => both(g, s, t, true) },
  { id: "weighted", name: "Weighted A*", colour: "#ffd91a", exact: false, about: "A* that trusts its guess 1.6 times too much, so it heads for the goal and explores far less.", gives: "The route can be a little longer.", run: (g, s, t) => best(g, s, t, air(g, t), 1, 1.6) },
  { id: "greedy", name: "Greedy best-first", colour: "#ff3b3b", exact: false, about: "Always goes for the junction nearest the goal and ignores how far it has come.", gives: "Quick, but often misses the shortest route.", run: (g, s, t) => best(g, s, t, air(g, t), 0, 1) },
  { id: "breadth", name: "Breadth-first", colour: "#2effa8", exact: false, about: "Explores in rounds: every junction one step away, then two, then three.", gives: "Finds the fewest junctions, not the shortest route.", run: breadth },
  { id: "depth", name: "Depth-first", colour: "#e05cff", exact: false, about: "Follows one street until it is stuck, then backs up and tries the next.", gives: "Finds a route, usually a terrible one.", run: depth },
  { id: "bellman", name: "Bellman-Ford", colour: "#4d8dff", exact: true, about: "Keeps correcting the distances in the whole city until nothing changes.", gives: "Always finds the shortest route, the slow way.", run: bellman },
];

export function run(g, alg, s, t) {
  const t0 = performance.now(), r = alg.run(g, s, t), ms = performance.now() - t0;
  const path = r.path ?? (r.via[t] < 0 ? [] : trace(g, r.via, s, t)), edges = [];
  let length = path.length ? 0 : Infinity;                                 // measured along the path itself, the same way for all
  for (let i = 1; i < path.length; i++) { const v = path[i - 1]; let e = -1; for (let j = g.out.at[v]; j < g.out.at[v + 1]; j++) if (g.out.node[j] === path[i] && (e < 0 || g.len[g.out.edge[j]] < g.len[e])) e = g.out.edge[j]; edges.push(e); length += g.len[e]; }
  for (let i = 1; i < r.waiting.length; i++) if (r.waiting[i] < r.waiting[i - 1]) r.waiting[i] = r.waiting[i - 1];   // the peak so far
  return { path, edges, length, peak: r.waiting, scans: r.scans, checked: r.checked, ms };
}
