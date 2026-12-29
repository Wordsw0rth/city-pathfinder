// Runs every algorithm on random trips in every city, every other trip with some streets closed: node tools/check.mjs [trips per city]
// The exact ones must agree on the length, and every route must be a real drive along the streets.
import { readFile, readdir } from "node:fs/promises";
import { unpack } from "../graph.js"; import { ALGORITHMS, run, landmarks } from "../search.js";
const trips = +(process.argv[2] ?? 12); let bad = 0, cut = 0, seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (const f of (await readdir("cities")).sort()) {
  const g = unpack(JSON.parse(await readFile("cities/" + f, "utf8"))), t0 = performance.now(); landmarks(g); const prep = performance.now() - t0, sum = {};
  for (let i = 0; i < trips; i++) {
    const s = Math.floor(rnd() * g.n), t = Math.floor(rnd() * g.n); if (s === t) continue; let ref; for (let e = 0; e < g.m; e++) g.len[e] = i % 2 && rnd() < [.02, .2, .5][(i >> 1) % 3] ? Infinity : g.full[e];
    for (const a of ALGORITHMS) {
      const r = run(g, a, s, t); ref ??= r.length; const o = sum[a.id] ??= { c: 0, l: 0, ms: 0 }; o.c += r.checked; o.l += ref === Infinity ? 0 : r.length / ref; o.ms = Math.max(o.ms, r.ms);
      if (ref === Infinity) { if (a === ALGORITHMS[0]) cut++; if (r.path.length || r.length !== Infinity) { bad++; console.log("WRONG, found a way through", g.title, a.id, s, t); } o.l++; continue; }
      const fail = r.edges.some((e) => g.len[e] === Infinity) || r.path[0] !== s || r.path.at(-1) !== t || r.edges.includes(-1) || (a.exact ? Math.abs(r.length - ref) > .01 : r.length < ref - .01);
      if (fail) { bad++; console.log("WRONG", g.title, a.id, s, t, r.length, ref); }
    }
  }
  console.log(g.title.padEnd(14), "landmarks", Math.round(prep) + " ms |", Object.entries(sum).map(([k, o]) => `${k} ${Math.round(o.c / trips / g.n * 100)}% x${(o.l / trips).toFixed(2)} ${Math.round(o.ms)}ms`).join(" | "));
}
console.log(bad ? bad + " wrong" : `all routes right, ${cut} trips rightly without one`); process.exit(bad ? 1 : 0);
