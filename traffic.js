// What a street costs: its length, or the time it takes to drive it, with made-up traffic if there is any.
// The speeds are the real limits where the map has them. The traffic is invented: no city's real jams are in here.
const ROAD = [1, .9, .6, .2];            // how much of the traffic each kind of street gets, from main roads to side streets
const WORST = 2.5;                       // a full jam: driving takes this much longer again than on an empty road

const hump = (h, at, wide) => Math.exp(-(((h - at) / wide) ** 2));
// How busy the city is at an hour from 0 to 24, from 0 to 1, split into the morning rush, the evening rush and the rest of the day.
export const rush = (h) => [hump(h, 8.1, 1.4), hump(h, 17.3, 1.8), .4 * hump(h, 12.8, 3.4) + .16 * hump(h, 21, 1.8)].map((v) => Math.max(0, v - .01));
export const busy = (h) => Math.min(1, rush(h).reduce((a, b) => a + b));

const dice = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
// The places that jam on a given day: around the centre, and around a few junctions of main roads picked at random, others in the morning than in the evening.
function places(g, day) {
  if (g.jams?.day === day) return g.jams;
  const rnd = dice(day * 7919 + g.n), size = Math.min(g.halfW, g.halfH), main = []; for (let e = 0; e < g.m; e++) if (g.rank[e] < 2) main.push(g.from[e]);
  const spots = (n) => Array.from({ length: n }, () => { const v = main[Math.floor(rnd() * main.length)] ?? 0; return { x: g.x[v], y: g.y[v], r: size * (.1 + .16 * rnd()), s: .6 + .5 * rnd() }; });
  const at = [[...spots(7), { x: 0, y: 0, r: size * .5, s: .45 }], [...spots(8), { x: 0, y: 0, r: size * .6, s: .5 }], [...spots(5), { x: 0, y: 0, r: size * .4, s: .6 }]];
  const heat = at.map((list) => { const out = new Float32Array(g.m); for (let e = 0; e < g.m; e++) { const x = (g.x[g.from[e]] + g.x[g.to[e]]) / 2, y = (g.y[g.from[e]] + g.y[g.to[e]]) / 2; let v = .08; for (const p of list) v += p.s * Math.exp(-((x - p.x) ** 2 + (y - p.y) ** 2) / (p.r * p.r)); out[e] = Math.min(1, v); } return out; });
  return (g.jams = { day, heat });
}

// How jammed every street is, from 0 (empty) to 1. traffic: null, { level } for the same everywhere, or { hour, day } for jams that follow the clock.
export function jammed(g, traffic) {
  const out = new Float32Array(g.m); if (!traffic) return out;
  if (traffic.level != null) { for (let e = 0; e < g.m; e++) out[e] = traffic.level * ROAD[g.rank[e]]; return out; }
  const { heat } = places(g, traffic.day), now = rush(traffic.hour); for (let e = 0; e < g.m; e++) out[e] = Math.min(1, now[0] * heat[0][e] + now[1] * heat[1][e] + now[2] * heat[2][e]) * ROAD[g.rank[e]];
  return out;
}

// Sets what the searches count: metres, or seconds when fast is true. pace is the least that a metre as the crow flies can cost,
// so the guess of A* and its relatives can't be too high: with times, that is the straight line at the best speed anywhere on the map.
// Every closed street is open again afterwards, and the landmarks have to be measured anew.
export function price(g, fast, jam) {
  g.pace = 1; g.marks = null; if (!fast) { g.full.set(g.dist); g.len.set(g.dist); return; }
  let pace = Infinity;
  for (let e = 0; e < g.m; e++) {
    const cost = g.dist[e] / (g.speed[e] / 3.6) * (1 + WORST * jam[e]), line = Math.hypot(g.x[g.from[e]] - g.x[g.to[e]], g.y[g.from[e]] - g.y[g.to[e]]);
    g.full[e] = g.len[e] = cost; if (line > 0) pace = Math.min(pace, cost / line);
  }
  g.pace = pace;
}
