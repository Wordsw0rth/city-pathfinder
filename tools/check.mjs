// Runs every algorithm on random trips in every city, every other trip with some streets closed: node tools/check.mjs [trips per city] [part/parts, such as 1/4, for some of the cities]
// The exact ones must agree on the length, and every route must be a real drive along the streets.
// The trips take turns at counting metres, driving time, steady traffic and traffic by the hour, two of each: with 8 trips a city, all of them come up.
// Closing streets a search hasn't looked at yet must leave everything before that moment as it was.
import { readFile, readdir } from "node:fs/promises";
import { unpack } from "../graph.js"; import { ALGORITHMS, run, landmarks, looked } from "../search.js"; import { jammed, price } from "../traffic.js";
const trips = +(process.argv[2] ?? 12); let bad = 0, cut = 0, carried = 0, repairs = 0, seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const [part, parts] = (process.argv[3] ?? "1/1").split("/").map(Number);
for (const f of (await readdir("cities")).sort().filter((_, i) => i % parts === part - 1)) {
  const g = unpack(JSON.parse(await readFile("cities/" + f, "utf8"))), t0 = performance.now(); landmarks(g); const prep = performance.now() - t0, sum = {};
  for (let i = 0; i < trips; i++) {
    const s = Math.floor(rnd() * g.n), t = Math.floor(rnd() * g.n); if (s === t) continue; let ref;
    const gear = g.speed ? (i >> 1) % 4 : 0; price(g, gear > 0, jammed(g, gear < 2 ? null : gear === 2 ? { level: rnd() } : { hour: rnd() * 24, day: 1 + Math.floor(rnd() * 99) })); landmarks(g);
    for (let e = 0; e < g.m; e++) g.len[e] = i % 2 && rnd() < [.02, .2, .5][(i >> 1) % 3] ? Infinity : g.full[e];
    for (const a of ALGORITHMS) {
      const r = run(g, a, s, t); ref ??= r.length; const o = sum[a.id] ??= { c: 0, l: 0, ms: 0 }; o.c += r.checked; o.l += ref === Infinity ? 0 : r.length / ref; o.ms = Math.max(o.ms, r.ms);
      if (i < 3) {
        const upto = Math.ceil(r.checked * (.2 + .6 * rnd())), old = looked(g, r.scans, upto), was = g.len.slice(); let n = 0;
        for (let e = 0; e < g.m; e++) if (!old(e) && rnd() < .3) { g.len[e] = g.len[e] < Infinity ? Infinity : g.full[e]; n++; }
        const now = run(g, a, s, t).scans; for (let k = 0; k < upto * 2; k++) if (now[k] !== r.scans[k]) { bad++; console.log("WRONG, a street ahead changed the past", g.title, a.id, s, t); break; }
        g.len.set(was); if (n) carried++;
      }
      if (a.repairs) {      // streets close and reopen three times on the way, some near the route: the repaired route must be as short as a new one
        const len = g.len.slice(), events = []; let now = r;
        for (let k = 0; k < 3; k++) {
          const near = new Set(now.edges.filter(() => rnd() < .04)), edges = []; for (let e = 0; e < g.m; e++) if (rnd() < .01 || near.has(e)) edges.push(e);
          const was = edges.map((e) => g.len[e]), to = was.map((l, i) => (l < Infinity ? Infinity : g.full[edges[i]])); edges.forEach((e, i) => { g.len[e] = to[i]; });
          const before = now.checked; events.push({ at: k === 1 ? Math.floor((events[0].at + before) / 2) : before, edges, was, now: to }); now = run(g, a, s, t, events); const want = run(g, ALGORITHMS[0], s, t).length;
          repairs++; if (now.length !== want && !(Math.abs(now.length - want) < .01) || now.edges.some((e) => g.len[e] === Infinity)) { bad++; console.log("WRONG repair", g.title, a.id, s, t, now.length, want); }
        }
        g.len.set(len);
      }
      if (ref === Infinity) { if (a === ALGORITHMS[0]) cut++; if (r.path.length || r.length !== Infinity) { bad++; console.log("WRONG, found a way through", g.title, a.id, s, t); } o.l++; continue; }
      const fail = r.edges.some((e) => g.len[e] === Infinity) || r.path[0] !== s || r.path.at(-1) !== t || r.edges.includes(-1) || (a.exact ? Math.abs(r.length - ref) > .01 : r.length < ref - .01);
      if (fail) { bad++; console.log("WRONG", g.title, a.id, s, t, r.length, ref); }
    }
  }
  console.log(g.title.padEnd(14), "landmarks", Math.round(prep) + " ms |", Object.entries(sum).map(([k, o]) => `${k} ${Math.round(o.c / trips / g.n * 100)}% x${(o.l / trips).toFixed(2)} ${Math.round(o.ms)}ms`).join(" | "));
}
console.log(bad ? bad + " wrong" : `all routes right, ${cut} trips rightly without one, ${carried} searches carried on past newly closed streets, ${repairs} repairs`); process.exit(bad ? 1 : 0);
