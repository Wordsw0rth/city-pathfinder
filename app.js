import { unpack, nearest, under } from "./graph.js";
import { ALGORITHMS, run, landmarks, looked } from "./search.js";
import { createMap, SHUT } from "./map.js";
import { createSound } from "./sound.js";
import { jammed, price, busy } from "./traffic.js";

const CITIES = [["amsterdam", "Amsterdam"], ["barcelona", "Barcelona"], ["cairo", "Cairo"], ["fez", "Fez"], ["istanbul", "Istanbul"], ["london", "London"], ["mumbai", "Mumbai"], ["new-york", "New York"], ["paris", "Paris"], ["san-francisco", "San Francisco"], ["sao-paulo", "São Paulo"], ["saint-petersburg", "St. Petersburg"], ["stockholm", "Stockholm"], ["sydney", "Sydney"], ["tokyo", "Tokyo"], ["venice", "Venice"]];
const $ = (id) => document.getElementById(id), canvas = $("map"), still = matchMedia("(prefers-reduced-motion: reduce)");
const kept = (() => { try { return JSON.parse(localStorage.getItem("city-pathfinder")) ?? {}; } catch { return {}; } })();
const keep = () => { try { localStorage.setItem("city-pathfinder", JSON.stringify({ city: cityId ?? kept.city, algs: views.map((v) => v.alg.id), speed, loud, met, auto, pinned })); } catch {} };
let auto = !!kept.auto;      // Auto-run: a change starts a new search by itself. Without it, only Play does
let pinned = !!kept.pinned;      // the performance numbers stand in the top bar
let met = !!kept.met, first = true;      // met: the welcome window has been closed once. first: the page has just opened, and the search waits for Play
const whole = (n) => Math.round(n).toLocaleString("en"), km = (m) => (m < 99950 ? (m / 1000).toFixed(1) : whole(m / 1000)) + " km", ms = (t) => (t < 9.95 ? t.toFixed(1) : whole(t)) + " ms";
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), find = (id, or) => ALGORITHMS.find((a) => a.id === id) ?? ALGORITHMS.find((a) => a.id === or);

// ---------- Hills: the search as a landscape, seen from an angle that can be turned ----------
// turn: how far the view is turned, lean: how far it is tilted. tip: from 0, the flat map, to 1, the hills; it glides from one to the other.
const FRONT = { turn: 0, lean: .78 }, eye = () => .75 * (size().w + size().h); let hills = false, tip = 0, glide = null, turn = FRONT.turn, lean = FRONT.lean, angle = null;
function face() { const a = turn * tip, b = lean * tip; angle = { ct: Math.cos(a), st: Math.sin(a), c: Math.cos(b), s: Math.sin(b), d: eye() }; $("front").firstChild.style.transform = `perspective(110px) rotateX(${b * .5}rad) rotate(${a}rad)`; }      // the compass turns and tilts along
// From the map to the screen, z being the height in metres, and from the screen back to the place on the map at that height.
const onto = (x, y, z = 0) => { const { w, h } = size(), X = (x - cam.x) * scale, Y = (y - cam.y) * scale; if (!tip) return [X + w / 2, Y + h / 2]; const { ct, st, c, s, d } = angle, u = X * ct - Y * st, v = X * st + Y * ct, k = d / Math.max(.15 * d, d - v * s - z * scale * c); return [u * k + w / 2, (v * c - z * scale * s) * k + h / 2]; };
const ground = (x, y, z = 0) => { const { w, h } = size(), X = x - w / 2, Y = y - h / 2; if (!tip) return [cam.x + X / scale, cam.y + Y / scale]; const { ct, st, c, s, d } = angle, Z = z * scale, v = (Y * (d - Z * c) + d * Z * s) / Math.max(.25 * c * d, c * d + Y * s), u = X * (d - v * s - Z * c) / d; return [cam.x + (u * ct + v * st) / scale, cam.y + (v * ct - u * st) / scale]; };
// How high the hill of a view stands at a place right now, in metres.
function height(v, x, y) {
  if (!tip || hidden || !v.hill || !v.result) return 0; const [c, r] = g.grid, u = Math.max(0, Math.min(1, (x + g.halfW) / g.halfW / 2)) * (c - 1), w = Math.max(0, Math.min(1, (y + g.halfH) / g.halfH / 2)) * (r - 1), a = Math.min(c - 2, Math.floor(u)), b = Math.min(r - 2, Math.floor(w)), p = u - a, q = w - b, f = v.hill, i = b * c + a;
  const t = (f[i] * (1 - p) + f[i + 1] * p) * (1 - q) + (f[i + c] * (1 - p) + f[i + c + 1] * p) * q; return tip * v.top * Math.max(0, Math.min(1, (Math.min(v.at, v.span) - t) / v.span));
}
const stand = (v, n) => onto(g.x[n], g.y[n], height(v, g.x[n], g.y[n]));
// The place a pointer is on: the first bit of hill in its way, or else the ground.
function seenAt(v, x, y) { if (tip && v.hill && !hidden) for (let i = 60; i > 0; i--) { const z = v.top * i / 60, p = ground(x, y, z); if (height(v, ...p) >= z) return p; } return ground(x, y); }
// Shapes the hill of a view: when each place was first explored, on a grid, evened out so that it rolls instead of jumping, and lowered to the ground at the edge of the map.
function shape(v, first) {
  const [c, r] = g.grid, N = c * r, from = v.alg.begins === "goal" ? goal : start; let far = 0, span = 1; for (const s of first) for (let n = 0; n < g.n; n++) if (s[n] >= 0) { if (s[n] + 1 > span) span = s[n] + 1; far = Math.max(far, Math.hypot(g.x[n] - g.x[from], g.y[n] - g.y[from])); }
  if (!v.events.length) v.span = span; const T = v.span; v.top = Math.min(.24 * far, .26 * Math.min(g.halfW, g.halfH));
  let sum = new Float32Array(N), many = new Float32Array(N); const X = (c - 1) / g.halfW / 2, Y = (r - 1) / g.halfH / 2;
  for (let n = 0; n < g.n; n++) { const a = first[0][n], b = first[1][n], t = Math.min(T, a < 0 ? (b < 0 ? T : b) : b < 0 ? a : Math.min(a, b)), i = Math.max(0, Math.min(r - 1, Math.round((g.y[n] + g.halfH) * Y))) * c + Math.max(0, Math.min(c - 1, Math.round((g.x[n] + g.halfW) * X))); sum[i] += t; many[i]++; }
  const seen = []; for (let n = 0; n < g.n; n++) if (first[0][n] >= 0 || first[1][n] >= 0) seen.push(n); const mid = (l) => { const s = Float32Array.from(l).sort(); return [s[Math.floor(s.length * .03)], s[Math.floor(s.length * .97)]]; }; v.reach = seen.length ? [...mid(seen.map((n) => g.x[n])), ...mid(seen.map((n) => g.y[n]))] : null;
  const smooth = (f, k) => { const o = new Float32Array(N); for (let y = 0; y < r; y++) { let t = 0; for (let x = -k; x < c; x++) { if (x + k < c) t += f[y * c + x + k]; if (x - k > 0) t -= f[y * c + x - k - 1]; if (x >= 0) o[y * c + x] = t; } } const q = new Float32Array(N); for (let x = 0; x < c; x++) { let t = 0; for (let y = -k; y < r; y++) { if (y + k < r) t += o[(y + k) * c + x]; if (y - k > 0) t -= o[(y - k - 1) * c + x]; if (y >= 0) q[y * c + x] = t; } } return q; };
  const near = (f) => smooth(smooth(f, 1), 2), wide = (f) => smooth(smooth(f, 5), 5), [a, b, A, B] = [near(sum), near(many), wide(sum), wide(many)], hill = v.hill = new Float32Array(N);      // where there are no streets, as in a park, it follows what lies around it
  for (let i = 0; i < N; i++) { const x = i % c, y = Math.floor(i / c), e = Math.min(1, Math.min(x, c - 1 - x, y, r - 1 - y) / 9), k = e * e * (3 - 2 * e); hill[i] = T - (T - (a[i] + .004 * A[i] + 1e-3 * T) / (b[i] + .004 * B[i] + 1e-3)) * k; }
  map.setHill(v.i, hill, T);
}
// Brings the whole hill into the picture, from side to side.
function overview() { const on = shown().filter((v) => v.reach), of = (i, f) => f(...on.map((v) => v.reach[i])); if (!on.length) return both(); frameIn(of(0, Math.min), of(1, Math.max), of(2, Math.min), of(3, Math.max), 0, 0); }
// On: the map tilts and the hill rises. Off: it lies down again, and the next time it starts from the front.
function setHills(on) {
  hills = on; $("hills").setAttribute("aria-pressed", on); if (on) { turn = FRONT.turn; lean = FRONT.lean; } $("front").hidden = true; if (!g) { tip = on ? 1 : 0; face(); return; }
  if (on) for (const v of shown()) if (v.result && !hidden) lay(v); const was = { ...cam, scale, tip }; tip = on ? 1 : 0; face(); on && !hidden && clock >= finish - DRAW ? overview() : both(); const to = { ...cam, scale, tip }; if (still.matches) { dirty = true; return; }
  Object.assign(cam, { x: was.x, y: was.y }); scale = was.scale; tip = was.tip; face(); glide = { was, to, t: 0 }; dirty = true;
}
function slide(dt) { if (!glide) return; const { was, to } = glide, t = glide.t = Math.min(1, glide.t + dt / .9), k = t * t * (3 - 2 * t), mix = (a, b) => a + (b - a) * k; tip = mix(was.tip, to.tip); if (to.lean) { turn = mix(was.turn, to.turn); lean = mix(was.lean, to.lean); } if (!glide.free) { cam.x = mix(was.x, to.x); cam.y = mix(was.y, to.y); scale = was.scale * (to.scale / was.scale) ** k; } if (t === 1) { if (to.lean) $("front").hidden = turn === FRONT.turn && lean === FRONT.lean; glide = null; } face(); dirty = true; }
// Turns the view, around the middle of the picture.
function orbit(a, b) { if (!hills) return; if (glide) glide.to.lean ? (glide = null) : (glide.free = true); turn = Math.atan2(Math.sin(turn + a), Math.cos(turn + a)); lean = Math.max(0, Math.min(1.22, lean + b)); $("front").hidden = false; face(); dirty = true; }
// The room the numbers and the controls take from the map they float on. Two maps above each other leave no room for that, so there they stand beside it.
const tall = matchMedia("(max-width:760px) and (orientation:portrait)"), stacked = () => race && tall.matches, high = (q) => document.querySelector(q).getBoundingClientRect().height;
const pads = () => { const up = hills ? Math.min(50, size().h * .12) : 0; return stacked() ? { t: up, b: 0 } : { t: (tall.matches ? Math.max(0, high(".view header") - 34) : 40) + up, b: high("footer") + 16 }; };

const map = createMap(canvas), cam = { x: 0, y: 0 }, DRAW = 1.1;                   // DRAW: seconds the finished route takes to appear
let g = null, cityId = null, start = 0, goal = 0, race = false, speed = kept.speed >= 1 / 16 && kept.speed <= 8 ? kept.speed : 1;
let clock = 0, playing = false, finish = 1, scale = .05, px = 1, dirty = true, drag = null, best = null, hidden = false, sound = null, loud = kept.loud !== false;   // hidden: an end is being moved, so nothing of the search shows
let stepping = false, count = 0, closing = false, shut = new Set(), known = new Set(), waiting = false, held = false;                  // stepping: count junctions are explored, one press at a time. shut: the closed streets, known: the ones the search knows of
// waiting: a street changed that the search had looked at already, so it has to start over. held: it was stopped for that

// fast: the searches count driving time instead of metres. jam: made-up traffic on top of that, the same everywhere all day (steady) or following the clock, with other jams each day.
let fast = false; const jam = { on: false, colours: false, steady: true, level: .85, hour: 8, day: 1 }, quick = () => fast && !!g?.speed; let rival = null;      // rival: the shortest route, to compare the fastest one with

// ---------- the one or two maps, each with its own algorithm ----------
const views = ["dijkstra", "astar"].map((d, i) => {
  const el = document.createElement("section"); el.className = "view";
  el.innerHTML = `<header><div class="pick"><select aria-label="Algorithm"></select><button class="info" aria-label="How it works" aria-expanded="false"><i>i</i></button></div><p class="stats"><span class="way"><span class="length" title="Length of the route"></span><span class="ratio" title="Compared with the true shortest route"></span></span><span class="route" title="Junctions along the route" hidden><b></b><em> junctions</em> taken</span><span class="live" title="The most junctions waiting to be explored at once, so far" hidden>queue <b></b></span><span class="checked" title="Junctions the search explored to find the route, or to repair it after a road closed"><b></b><em> junctions</em> explored</span><span class="perf"><button class="more" aria-expanded="false">Performance</button><span class="box">${[["time", "Time", "How long the search took in this browser"], ["queue", "Queue", "The most junctions waiting to be explored at once, a measure of memory"], ["efficient", "Efficiency", "Junctions on the shortest route, as a share of the junctions explored. 100% would be exploring nothing but the route"]].map(([k, name, t]) => `<span title="${t}">${name}<span class="${k}"></span></span>`).join("")}</span></span></p><p class="routes"><span class="mine" hidden><i></i><b></b> <u></u></span><span class="short" hidden><i></i><b>Shortest<em> route</em></b> <u></u></span></p><div class="about" role="status" hidden></div></header><div class="area"><i class="now" hidden></i><button class="pin" aria-label="Start. Drag it, or use the arrow keys"><i></i></button><button class="pin goal" aria-label="Goal. Drag it, or use the arrow keys"><i></i></button></div>`;
  const v = { i, el, alg: find(kept.algs?.[i], d), pick: el.querySelector("select"), info: el.querySelector(".info"), about: el.querySelector(".about"), stats: Object.fromEntries([...el.querySelectorAll(".stats span[class]")].map((s) => [s.className, s])), mine: el.querySelector(".mine"), short: el.querySelector(".short"), area: el.querySelector(".area"), now: el.querySelector(".now"), pins: [...el.querySelectorAll(".pin")], box: { x: 0, y: 0, w: 1, h: 1 }, ripples: [], result: null, time: 1, rate: 1, found: false, base: 0, events: [], since: 0 };   // base: when its search began. events: streets that changed on the way. since: junctions explored before the last repair
  for (const a of ALGORITHMS) v.pick.add(new Option(a.name, a.id)); v.pick.value = v.alg.id;
  v.pick.onchange = () => { v.alg = find(v.pick.value); explain(v, !v.about.hidden); keep(); rerun(); }; v.info.onclick = () => explain(v, v.about.hidden); v.more = el.querySelector(".more"); v.more.onclick = () => { if (mouse.matches) { pinned = !pinned; pin(); keep(); } else v.more.ariaExpanded = v.more.ariaExpanded !== "true"; }; hands(v); return v;
});
// Time, queue and efficiency: pointing at Performance shows them in a small window, and a click puts them in the top bar. Without a mouse, a tap opens the window and a tap anywhere else closes it.
const mouse = matchMedia("(hover:hover) and (pointer:fine)"), pin = () => { const on = pinned && mouse.matches; $("main").classList.toggle("pinned", on); for (const v of views) v.more.ariaExpanded = on; }; pin(); mouse.onchange = pin;
addEventListener("pointerdown", (e) => { const open = !mouse.matches && views.find((v) => v.more.ariaExpanded === "true"); if (!open || e.target.closest(".perf")) return; pin(); if (e.target.closest(".area")) { e.preventDefault(); e.stopPropagation(); } }, true);      // that tap only closes: it doesn't move the goal
const shown = () => (race ? views : views.slice(0, 1));

// Searches once more when it was quick, and keeps the best time: the first run in a browser is always slow.
function solve(v, timed) { let r = run(g, v.alg, start, goal, v.events); if (timed) for (let i = 0; i < 4 && r.ms < 40; i++) r.ms = Math.min(r.ms, run(g, v.alg, start, goal, v.events).ms); return r; }

// The true shortest route, to compare with.
const shortest = (on) => on.find((v) => v.alg.exact)?.result ?? run(g, ALGORITHMS[0], start, goal);

// How many junctions a view has got through, and how long a search of n junctions should take on the screen.
const at = (v) => (stepping ? count - Math.round(v.base * v.rate) : (clock - v.base) * v.rate), so = (v) => Math.max(0, Math.min(v.result.checked, stepping ? at(v) : Math.floor(at(v)) + 1));
const lasts = (n) => 2 + 6.5 * Math.sqrt(Math.min(1, n / g.n)), most = (on) => Math.max(...on.map((v) => Math.round(v.base * v.rate) + v.result.checked));

function show(play) {
  if (!g) return; first = false; greet(false); landmarks(g); stepping = waiting = held = false; known = new Set(shut); const on = shown(); for (const v of on) { v.base = v.since = 0; v.events = []; v.result = solve(v, play); }
  // Alone, a small search is slowed down enough to follow. In a race both check junctions at the same pace, so the smaller search wins.
  best = shortest(on); compare(); if (rival) fit(best.path);
  const all = most(on), tempo = all / lasts(all);
  map.setShut(shut, []); for (const v of on) { v.time = race ? Math.max(.25, v.result.checked / tempo) : lasts(v.result.checked); v.rate = v.result.checked / v.time; lay(v); v.el.style.setProperty("--c", v.alg.colour); v.found = !play; v.ripples = []; close(v); }
  finish = Math.max(...on.map((v) => v.time)) + DRAW; begin(play); if (play) mark();
}
// After a change: a new search with Auto-run, or else a clear map that waits for Play.
function clear() { hidden = true; playing = stepping = waiting = held = false; clock = 0; dirty = true; for (const v of views) { v.ripples = []; v.el.style.setProperty("--c", v.alg.colour); } map.setShut(shut, []); }
function rerun() { if (!g) return; if (auto) return show(true); greet(false); clear(); mark(); }
function begin(play) {
  unstep(); hidden = false; playing = play && !still.matches; clock = playing ? 0 : finish; dirty = true;
  if (playing) for (const v of shown()) { v.found = false; v.ripples = []; set(v); }
}
const set = (v) => { const both = v.alg.id.startsWith("two-way"); if (both || v.alg.begins !== "goal") ripple(v, start); if (both || v.alg.begins === "goal") ripple(v, goal); };
const ripple = (v, n, strength = 1) => { if (!still.matches) v.ripples.push({ x: g.x[n], y: g.y[n], age: 0, strength, radius: 0, power: strength }); };

// How close the search has come to the goal, from 0 to 1, for the sound: mostly the nearest it has been, partly how much of it is done.
function close(v) {
  const r = v.result, n = r.checked, whole = Math.hypot(g.x[start] - g.x[goal], g.y[start] - g.y[goal]) || 1, ends = v.alg.id.startsWith("two-way") || v.alg.repairs; let least = whole; v.near = new Float32Array(n);
  for (let i = 0; i < n; i++) { const k = r.scans[i * 2], done = i / n; least = Math.min(least, Math.hypot(g.x[k] - g.x[goal], g.y[k] - g.y[goal])); v.near[i] = ends ? done : .6 * done + .4 * (1 - least / whole); }
}
// Turns the log of a search into the moment each street lights up.
function lay(v) {
  const r = v.result, total = r.checked, from = new Float32Array(g.m).fill(1e9), to = new Float32Array(g.m).fill(1e9), again = new Float32Array(g.m).fill(-1), first = [new Float64Array(g.n).fill(-1), new Float64Array(g.n).fill(-1)];
  for (let i = 0; i < total; i++) { const n = r.scans[i * 2], s = first[r.scans[i * 2 + 1]]; if (s[n] < 0) s[n] = i; }
  v.hill = null; if (hills || tip) shape(v, first);
  const lo = stepping ? .5 : v.rate * .1, hi = stepping ? .5 : v.rate * .5, repeats = v.alg.id === "bellman" || v.alg.repairs;
  for (let i = 0; i < total; i++) {
    const n = r.scans[i * 2], side = r.scans[i * 2 + 1], net = side ? g.in : g.out;
    for (let j = net.at[n]; j < net.at[n + 1]; j++) {
      const e = net.edge[j]; if (g.len[e] === Infinity) continue; if (from[e] < 1e9) { if (repeats) again[e] = i; continue; }
      const later = first[side][net.node[j]], t = i + Math.min(hi, Math.max(lo, later > i ? later - i : lo));
      if (g.from[e] === n) { from[e] = i; to[e] = t; } else { from[e] = t; to[e] = i; }
    }
  }
  map.setSearch(v.i, from, to, again); map.setPath(v.i, r.path, r.edges, total, total + DRAW * v.rate);
}
// Puts an end somewhere and clears the map; show() then starts the search.
function put(which, n) { if (n === start || n === goal) return false; greet(false); if (which) goal = n; else start = n; hidden = true; playing = stepping = false; clock = 0; for (const v of views) v.ripples = []; return dirty = true; }

// ---------- one junction at a time ----------
function next(back) {
  if (!g) return; if (hidden || waiting || (!stepping && clock >= finish && patched())) show(true); const on = shown(), all = most(on);
  if (!stepping) {
    count = clock >= finish ? 0 : Math.min(all, Math.floor(clock * Math.max(...on.map((v) => v.rate)))); stepping = true; for (const v of on) { v.ripples = []; lay(v); }
    if (count < 40) { cam.x = g.x[start]; cam.y = g.y[start]; scale = Math.max(scale, .5); hold(); }        // close enough to see single streets
  }
  playing = false; dirty = true; count = Math.max(1, Math.min(all, count + (back ? -1 : 1))); clock = count >= all ? finish : count / all * (finish - DRAW);
  for (const v of on) { const done = at(v) >= v.result.checked; if (done && !v.found && loud && v.result.path.length) sound?.arrive(v.i, on.length, sound.now?.()); v.found = done; }
  if (count >= all) { pressed = null; stepping = false; for (const v of on) lay(v); playing = !still.matches; return; }
  // Steps back when the search leaves the picture.
  const { w, h } = size(), out = () => on.some((v) => { if (v.found || at(v) < 1) return false; const n = v.result.scans[at(v) * 2 - 2]; const [X, Y] = stand(v, n), p = pads(); return X < 20 || X > w - 20 || Y < p.t + 20 || Y > h - p.b - 20; });
  for (let i = 0; i < 20 && out(); i++) zoom(1 / 1.2);
}
function unstep() { if (!stepping) return; stepping = false; for (const v of shown()) lay(v); both(); dirty = true; }

// ---------- closed streets ----------
// The streets of the routes on show, not of one still to be found.
const routes = () => new Set(shown().flatMap((v) => (v.found && !hidden ? v.result.edges : [])));
const patched = () => shown().some((v) => v.base || v.events.length);
const news = () => [...shut].filter((e) => !known.has(e)).concat([...known].filter((e) => !shut.has(e))), touched = (v, list) => list.some(looked(g, v.result.scans, so(v)));
// Streets a search hasn't looked at yet can change while it runs. For the others, the algorithms that repair carry on too.
// The rest start over, but not while the brush is out or Auto-run is off: then everything waits for Play. Without Auto-run, so does the repair of a route that was already found.
function changed() {
  shutting(); if (hidden) return; if (!stepping && clock > finish) clock = finish; const list = news(); waiting = shown().some((v) => (!v.alg.repairs || (!auto && !stepping && clock >= finish)) && touched(v, list));
  if (waiting) { if (!closing && auto) again(); else if (playing && clock < finish) { playing = false; held = true; } return; }
  if (held) { held = false; playing = true; } if (list.length) patch(list);
}
// After the wait. In a race against one that repairs, the other starts over at the moment the repair begins.
function again() { if (hidden || !shown().some((v) => v.alg.repairs)) return show(true); unstep(); held = false; patch(news()); playing = !still.matches; if (!playing) clock = finish; }
function patch(list) {
  const on = shown(), was = list.map((e) => (known.has(e) ? Infinity : g.full[e])), now = list.map((e) => g.len[e]), stop = !stepping && clock >= finish; known = new Set(shut); map.setShut(shut, []);
  for (const v of on) {
    const hit = touched(v, list), done = v.result.checked, late = at(v) - done, ms = v.result.ms;
    if (v.alg.repairs) {
      const upto = so(v); v.events.push({ at: upto, edges: list, was, now }); v.result = solve(v, true); const more = v.result.checked - done;
      if (hit && (late < 0 || more)) v.since = upto; else if (late >= 0) v.result.ms = ms;
      if (late > 0 && more) { if (!race) v.rate = more / (lasts(more) - 1); v.base = clock - done / v.rate; }      // alone, a small repair is slow enough to follow
    } else { v.result = solve(v, true); if (hit) { v.base = clock; v.ripples = []; set(v); } }
    v.time = v.base + v.result.checked / v.rate; v.found = at(v) >= v.result.checked; lay(v); close(v);
  }
  best = shortest(on); compare(); finish = Math.max(...on.map((v) => v.time)) + DRAW; if (stepping) clock = count / most(on) * (finish - DRAW); else if (stop && still.matches) clock = finish;
  waiting = false; mark(); dirty = true;
}
function shutting() { for (let e = 0; e < g.m; e++) g.len[e] = shut.has(e) ? Infinity : g.full[e]; map.setShut(shut, routes()); map.setHint([]); $("reopen").hidden = !shut.size; dirty = true; }
function setClosing(on) { closing = on; $("close").setAttribute("aria-pressed", on); $("views").classList.toggle("closing", on); if (!g) return; map.setHint([]); dirty = true; if (!on && waiting && auto) again(); }

// ---------- driving time and traffic ----------
const traffic = () => (quick() && jam.on ? (jam.steady ? { level: jam.level } : { hour: jam.hour, day: jam.day }) : null);
function reprice() { const now = traffic(), heat = jammed(g, now); price(g, quick(), heat); map.setJam(now && heat); map.tint(jam.colours); shutting(); }
// The shortest route in metres, and how long driving it takes.
function compare() {
  rival = null; map.setOther([]); if (!quick()) return; const len = g.len; g.len = g.dist.map((d, e) => (shut.has(e) ? Infinity : d)); const r = run(g, ALGORITHMS[0], start, goal); g.len = len;
  rival = { edges: r.edges, metres: r.length, seconds: r.edges.reduce((a, e) => a + len[e], 0) }; map.setOther(r.edges);
}
function dash() {      // the controls show what is on
  const on = quick(), t = on && jam.on, word = (v) => ["Quiet", "Light", "Busy", "Very busy", "Jammed"][v < .12 ? 0 : v < .4 ? 1 : v < .7 ? 2 : v < .93 ? 3 : 4], clock = `${String(Math.floor(jam.hour) % 24).padStart(2, "0")}:${String(jam.hour % 1 * 60).padStart(2, "0")}`;
  $("fast").hidden = !!g && !g.speed; $("drive").hidden = !on; $("main").classList.toggle("timed", on); for (const [id, v] of [["fast", fast], ["traffic", jam.on], ["colours", jam.colours], ["steady", jam.steady], ["daily", !jam.steady]]) $(id).setAttribute("aria-pressed", v);
  for (const id of ["colours", "steady", "daily", "much", "level"]) $(id).hidden = !t; $("day").hidden = !t || jam.steady;
  const s = $("much"), [max, step, value, name] = jam.steady ? [1, .01, jam.level, "How busy it is"] : [24, .25, jam.hour, "Time of day"]; s.max = max; s.step = step; s.value = value; s.style.setProperty("--at", value / max * 100 + "%"); s.ariaLabel = name;
  $("level").textContent = jam.steady ? word(jam.level) : `${clock} ${word(busy(jam.hour) * .9).toLowerCase()}`; s.ariaValueText = $("level").textContent;
  for (const v of views) { explain(v, !v.about.hidden); }
}
// A new price for the streets clears the search.
function drive() { dash(); if (g) { reprice(); clear(); } }
const gears = (change) => () => { change(); drive(); rerun(); };

// ---------- the link: #city-start-goal-algorithm, or #city-start-goal-first-vs-second for a race, then @ and the driving time and traffic, then ~ and the closed streets ----------
function mark() { try { history.replaceState(null, "", `#${cityId}-${start}-${goal}-${shown().map((v) => v.alg.id).join("-vs-")}${gear()}${pack()}`); } catch {} }
const gear = () => (!quick() ? "" : !jam.on ? "@fast" : jam.steady ? "@s" + Math.round(jam.level * 100) : `@h${jam.hour * 4}d${jam.day}`);      // @fast, @s85 for steady traffic at 85%, or @h32d7 for quarter 32 of day 7
const pack = () => { let last = 0; return shut.size ? "~" + [...shut].sort((a, b) => a - b).map((e) => { const d = e - last; last = e; return d.toString(36); }).join(".") : ""; };
function read() {
  const [, city, a, b, algs, gears, closed] = location.hash.match(/^#([a-z-]+?)(?:-(\d+)-(\d+)-([a-z-]+)(?:@([a-z0-9]+))?(?:~([a-z0-9.]+))?)?$/) ?? []; if (!CITIES.some((c) => c[0] === city)) return null;
  const ids = algs?.split("-vs-") ?? []; let last = 0; return { city, gears, shut: closed?.split(".").map((d) => (last += parseInt(d, 36))) ?? [], ends: a && [+a, +b], algs: ids.length && ids.length < 3 && ids.every((i) => ALGORITHMS.some((x) => x.id === i)) ? ids : null };
}
function use(link) {
  if (link?.ends) { const [, s, h, d] = link.gears?.match(/^(?:s(\d+)|h(\d+)d(\d+))$/) ?? []; fast = !!link.gears; jam.on = !!(s || h); if (s) { jam.steady = true; jam.level = Math.min(1, s / 100); } if (h) { jam.steady = false; jam.hour = Math.min(24, h / 4); jam.day = +d; } dash(); }
  if (link?.algs) { link.algs.forEach((id, i) => { views[i].alg = find(id); views[i].pick.value = id; explain(views[i], !views[i].about.hidden); }); setRace(link.algs.length > 1); } }

// ---------- cities ----------
async function open(id, ends, closed = []) {
  const mine = open.now = Symbol(), said = $("wait"), title = CITIES.find((c) => c[0] === id)[1]; g = null; playing = false; cityId = id; $("city").value = id; said.hidden = false; said.textContent = "Loading " + title; for (const v of views) v.pins.forEach((p) => (p.hidden = true)); dirty = true;
  try {
    const res = await fetch(`cities/${id}.json`, { cache: "no-cache" }); if (!res.ok) throw new Error(res.status);
    const parts = [], rd = res.body.getReader(); let got = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; if (mine === open.now) said.textContent = `Loading ${title}, ${whole(got / 1024)} KB`; }
    const data = JSON.parse(await new Blob(parts).text()); if (mine !== open.now) return;
    const city = unpack(data); map.setCity(city); g = city; shut = new Set(closed.filter((e) => e < g.m)); reprice(); landmarks(g); dash();
  } catch (e) { if (mine === open.now) { said.textContent = `Could not load ${title}. Pick it again to retry.`; $("city").selectedIndex = -1; console.error(e); } return; }
  said.hidden = true; for (const v of views) v.pins.forEach((p) => (p.hidden = false)); resize(); cover(); const [vx, vy] = seen(); start = nearest(g, -vx * .55, vy * .5); goal = nearest(g, vx * .55, -vy * .5);
  if (ends && ends[0] !== ends[1] && ends.every((n) => n < g.n)) { [start, goal] = ends; } both(); keep();
  if (first) clear(); else rerun();
}

// ---------- the picture ----------
const size = () => views[0].box, seen = () => [Math.min(g.halfW, size().w / 2 / scale), Math.min(g.halfH, size().h / 2 / scale)];
function resize() {
  const o = canvas.getBoundingClientRect(); px = Math.min(devicePixelRatio || 1, 2); const w = Math.round(o.width * px), h = Math.round(o.height * px); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  for (const v of shown()) { const r = v.area.getBoundingClientRect(); v.box = { x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height }; } $("front").style.top = shown()[0].box.y + 14 + "px"; face(); dirty = true;
}
function cover() { const { w, h } = size(); scale = Math.max(w / g.halfW, h / g.halfH) / 2; cam.x = cam.y = 0; }
function hold() { if (!g) return; const { w, h } = size(), least = Math.min(w / g.halfW, h / g.halfH) / 2 * .9; scale = Math.min(1.5, Math.max(hills ? least * .7 : least, scale)); cam.x = Math.max(-g.halfW, Math.min(g.halfW, cam.x)); cam.y = Math.max(-g.halfH, Math.min(g.halfH, cam.y)); dirty = true; }
function zoom(f, x = size().w / 2, y = size().h / 2) { if (glide) glide.free = true; const a = ground(x, y); scale *= f; hold(); const b = ground(x, y); cam.x += a[0] - b[0]; cam.y += a[1] - b[1]; hold(); }
// Steps back until a whole route fits: the fastest one can swing far out, to a ring road.
function fit(path) { if (!path.length) return; const xs = path.map((n) => g.x[n]), ys = path.map((n) => g.y[n]); frameIn(Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys), 12, 60); }
// Moves the map only when this part of it isn't all in view, clear of what floats on it.
function frameIn(a, b, c, d, edge, room) {
  const { w, h } = size(), p = pads(), fits = () => [[a, c], [a, d], [b, c], [b, d]].every(([x, y]) => { const [X, Y] = onto(x, y); return X > edge && X < w - edge && Y > p.t + edge && Y < h - p.b - edge; });
  if (fits()) return; scale = Math.min(scale, (w - room) / (b - a || 1), Math.max(60, h - p.t - p.b - room) / (d - c || 1)); const mid = () => { cam.x = (a + b) / 2; cam.y = (c + d) / 2; [cam.x, cam.y] = ground(w / 2, h / 2 - (p.t - p.b) / 2); hold(); };
  mid(); for (let i = 0; i < 12 && tip && !fits(); i++) { scale /= 1.07; mid(); }
}
// Moves the map just enough to have both ends in view.
function both() { const [a, b] = [g.x[start], g.x[goal]].sort((p, q) => p - q), [c, d] = [g.y[start], g.y[goal]].sort((p, q) => p - q); frameIn(a, b, c, d, 30, 90); }

const say = (el, s) => { if (el.textContent !== s) el.textContent = s; };
const ratio = (r) => (r < 1.0005 ? (rival ? "fastest" : "shortest") : r < 2 ? `${((r - 1) * 100).toFixed(r < 1.0995 ? 1 : 0)}% ${rival ? "slower" : "longer"}` : `${r.toFixed(r < 9.95 ? 1 : 0)}× as long`);
const mins = (s) => { const m = Math.round(s / 60); return s < 59.5 ? `${Math.round(s)} s` : s < 597 ? `${(s / 60).toFixed(1)} min` : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
// Junctions the shortest route needs, out of those explored.
const share = (f) => { const p = Math.min(100, f * 100); return `${p.toFixed(p < .095 ? 2 : p < 9.95 ? 1 : 0)}%`; };
// With driving time on, the top bar names both routes: the one on the map, once it is found, and the shortest one, once every search is done.
function name(v, found, over) {
  const r = v.result, way = found && r.path.length > 0, right = way && r.length < best.length * 1.0005, same = over && right && rival.seconds < best.length * 1.0005;
  v.mine.hidden = !found; v.short.hidden = !over || same || rival.seconds === Infinity; if (!found) return;
  say(v.mine.children[1], !way ? "No way through" : same ? "Fastest and shortest" : right ? "Fastest route" : "This route"); say(v.mine.lastChild, way ? `${mins(r.length)}, ${km(r.edges.reduce((a, e) => a + g.dist[e], 0))}${right ? "" : `, ${ratio(r.length / best.length)}`}` : "");
  if (over) say(v.short.lastChild, `${mins(rival.seconds)}, ${km(rival.metres)}`);
}
function tell(v, s) { for (const k of ["length", "ratio", "time", "efficient"]) say(v.stats[k], s[k] ?? ""); say(v.stats.route.firstChild, s.route ?? ""); v.stats.route.hidden = !s.route; say(v.stats.live.lastChild, s.live ? whole(s.live) : ""); v.stats.live.hidden = !s.live; v.stats.length.classList.toggle("drawn", !!s.length?.endsWith("km")); say(v.stats.queue, s.queue === undefined ? "" : whole(s.queue)); say(v.stats.checked.firstChild, whole(s.checked ?? 0)); }
function step(dt) {
  slide(dt);
  if (playing) { clock += dt * (clock < finish ? speed : 1); if (clock > finish + 60) clock -= 20 / .55; }      // the pulse along the found route goes on until something new starts; .55 is its beat in map.js
  let busy = false; if (pressed) { pressed.t += dt; while (pressed.t > .35) { pressed.t -= 1 / (10 * speed); pressed.ran = true; next(); } }
  for (const v of shown()) {
    if (playing && !v.found && clock >= v.time) { v.found = true; if (!v.result.path.length) continue; ripple(v, v.alg.begins === "goal" ? start : goal, .9); if (loud) sound?.arrive(v.i, shown().length, sound.now?.()); }
    for (const r of v.ripples) { r.age += dt; r.radius = r.age * 320; r.power = r.strength * Math.exp(-r.age * 1.7); } v.ripples = v.ripples.filter((r) => r.age < 2.5); busy ||= v.ripples.length > 0;
  }
  sound?.play(shown().map((v) => (loud && g && playing && clock < v.time ? v.near[Math.max(0, Math.floor(at(v)))] : null)), sound.now?.());
  if (!dirty && !playing && !busy) return; dirty = false;
  let over = !!rival && !hidden;      // the shortest route shows once every search is done, so it gives nothing away
  for (const v of shown()) if (over && (stepping ? at(v) < v.result.checked : clock < v.time)) over = false;
  for (const v of shown()) {
    v.at = g && !hidden && v.result ? at(v) : 0; const look = { tip, tilt: tip ? { ...angle, high: v.hill && !hidden ? v.top * tip : 0 } : null, box: v.box, cam, scale, px, now: -1, rate: 1, total: 1, dim: 1, colour: rgb(v.alg.colour), ripples: v.ripples, calm: true };
    if (g) [start, goal].forEach((n, k) => (v.pins[k].style.transform = `translate(${stand(v, n).join("px,")}px)`));
    if (!g || hidden) { map.draw(v.i, { ...look, ripples: [] }); tell(v, {}); v.mine.hidden = v.short.hidden = v.now.hidden = true; continue; }
    const r = v.result, p = at(v), done = stepping && p >= r.checked, after = stepping ? (done ? 9 : -1) : clock - v.time, one = stepping && !done && p > 0;
    if (v.now.hidden === one) v.now.hidden = !one; if (one) { const k = r.scans[p * 2 - 2]; v.now.style.transform = `translate(${stand(v, k).join("px,")}px)`; }
    // The found route stands out by dimming the search. Among coloured streets it dims less, or it would be hard to see where the search has been.
    map.draw(v.i, { ...look, now: done ? r.checked + DRAW * v.rate + 1 : Math.max(-1, p), rate: stepping ? 5 : v.rate, total: r.checked, dim: 1 - (rival && jam.on && jam.colours ? .15 : .42) * Math.max(0, Math.min(1, after / .8)), rival: over, calm: still.matches || stepping || (!playing && clock >= finish) });
    const n = Math.max(0, Math.min(r.checked, Math.round(p))), run = { checked: v.since && n >= v.since ? n - v.since : n, queue: r.peak[Math.min(n, r.peak.length) - 1] };
    name(v, !!rival && after >= 0, over);
    tell(v, after < 0 ? { ...run, live: run.queue } : !r.path.length ? { ...run, length: rival ? "" : "no way through", time: ms(r.ms) } : { ...run, ...(rival ? {} : { length: km(r.length), ratio: ratio(r.length / best.length) }), time: ms(r.ms), route: whole(r.path.length), efficient: v.since ? "" : share(best.path.length / r.checked) });
  }
  const done = g ? Math.min(1, clock / finish) : 0, label = playing && clock < finish ? "Pause" : clock >= finish && !waiting ? "Play again" : "Play"; $("seek").value = done * 1000; $("seek").style.setProperty("--at", done * 100 + "%"); $("main").style.setProperty("--done", done); $("main").style.setProperty("--c", shown()[0].alg.colour); aside();
  if ($("play").ariaLabel !== label) { $("play").ariaLabel = label; $("play-icon").setAttribute("d", label === "Pause" ? "M6 4h4v16H6zM14 4h4v16h-4z" : label === "Play" ? "M7 4l13 8-13 8z" : "M12 5V1L6 6l6 5V7.5a5.5 5.5 0 1 1-5.5 5.5H4a8 8 0 1 0 8-8z"); }
}
// The controls step aside while a search runs, and come back with the pointer, a key, or the route.
let moved = 0; for (const e of ["pointermove", "pointerdown", "keydown"]) addEventListener(e, () => { moved = performance.now(); aside(); }, true);
function aside() { const c = $("main").classList, run = playing && clock < finish; c.toggle("aside", run && !stacked() && performance.now() - moved > 1400); }
let last = 0, skip = false; const frame = (t) => { if (playing && clock > finish + 2 && (skip = !skip)) return requestAnimationFrame(frame);      // the pulse alone needs only half the pictures, which spares the battery
  if (!globalThis.pathfinder.manual) step(Math.min(.05, (t - last) / 1000 || 0)); last = t; requestAnimationFrame(frame); };

// ---------- hands: drag the map, drag an end, tap to move the nearest end, wheel or pinch to zoom ----------
function hands(v) {
  const fingers = new Map(), at = (e) => { const r = v.area.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }, spot = (p) => nearest(g, ...seenAt(v, ...p));
  const place = (n) => stand(v, n), off = (n, p) => { const q = place(n); return Math.hypot(q[0] - p[0], q[1] - p[1]); };
  // Closing roads: the pointer is a small brush, and everything it touches closes when it lifts. If all it touches first is closed already, it reopens.
  const real = (p) => seenAt(v, ...p);
  const brush = (a, b, e) => { const s = under(g, ...real(a), ...real(b), (e.pointerType === "touch" ? 14 : 8) / scale), d = drag?.brush ?? { all: new Set() }; if (d.open == null && s.length) d.open = s.every((k) => shut.has(k)); for (const k of s) if (shut.has(k) === d.open) d.all.add(k); map.setHint(d.all, routes(), d.open ? [.62, .64, .68] : [1, .36, .28]); dirty = true; };
  // With the hills on, the right mouse button, or Ctrl and the left one, turns the view: sideways spins it, up and down tilts it. On a Mac, Ctrl and a click arrive as a right click.
  const turns = (e) => e.pointerType === "mouse" && (e.button === 2 || (e.button === 0 && e.ctrlKey)); v.area.addEventListener("contextmenu", (e) => { if (hills) e.preventDefault(); });
  v.area.addEventListener("pointerdown", (e) => { if (g && hills && turns(e) && !drag) { e.preventDefault(); v.area.setPointerCapture(e.pointerId); fingers.set(e.pointerId, at(e)); drag = { orbit: true }; v.area.classList.add("drag"); return; }
    if (!g || e.button) return; v.area.setPointerCapture(e.pointerId); fingers.set(e.pointerId, at(e)); if (drag?.brush) map.setHint([]); drag = fingers.size === 1 ? (closing ? { brush: { all: new Set(), open: null } } : { from: at(e) }) : { moved: true }; if (drag.brush) brush(at(e), at(e), e); });
  v.area.addEventListener("pointerleave", () => { if (g && closing && !drag) { map.setHint([]); dirty = true; } });
  v.area.addEventListener("pointermove", (e) => {
    const was = fingers.get(e.pointerId), now = at(e); if (g && closing && !drag && e.pointerType !== "touch") brush(now, now, e); if (!was || !g || !drag) return;
    if (drag.orbit) { orbit((now[0] - was[0]) * -.006, (now[1] - was[1]) * -.005); fingers.set(e.pointerId, now); return; }
    if (drag.brush) { brush(was, now, e); fingers.set(e.pointerId, now); return; }
    if (fingers.size === 1) { if (!drag.moved && Math.hypot(now[0] - drag.from[0], now[1] - drag.from[1]) < 6) return; drag.moved = true; v.area.classList.add("drag"); if (glide) glide.free = true; const a = ground(...was), b = ground(...now); cam.x -= b[0] - a[0]; cam.y -= b[1] - a[1]; hold(); }
    else {      // two fingers: pinch to zoom and, among the hills, twist to spin, or move both up or down to tilt
      const o = [...fingers].find(([k]) => k !== e.pointerId)[1], d0 = Math.hypot(was[0] - o[0], was[1] - o[1]), d1 = Math.hypot(now[0] - o[0], now[1] - o[1]), mx = (now[0] + o[0]) / 2, my = (now[1] + o[1]) / 2, dx = (now[0] - was[0]) / 2, dy = (now[1] - was[1]) / 2;
      if (hills) {
        const twist = Math.atan2(now[1] - o[1], now[0] - o[0]) - Math.atan2(was[1] - o[1], was[0] - o[0]), way = Math.atan2(Math.sin(twist), Math.cos(twist)), t = drag.two ??= { up: 0, side: 0 };
        if (!t.kind) { t.up += dy; t.side += Math.abs(d1 - d0) / 2 + Math.abs(way) * d1 / 2; t[e.pointerId] = (t[e.pointerId] ?? 0) + dy * 2; const l = [...fingers.keys()].map((k) => t[k] ?? 0); if (Math.abs(t.up) > 9 && l[0] * l[1] > 0 && Math.min(Math.abs(l[0]), Math.abs(l[1])) > 5) t.kind = "tilt"; else if (t.side > 16 && Math.abs(t.up) < t.side) t.kind = "spin"; }
        if (t.kind === "tilt") orbit(0, dy * -.008); else if (t.kind) { if (way) orbit(way, 0); zoom(d1 / (d0 || 1), mx, my); }
      } else { const a = ground(mx - dx, my - dy), b = ground(mx, my); cam.x -= b[0] - a[0]; cam.y -= b[1] - a[1]; zoom(d1 / (d0 || 1), mx, my); }
    }
    fingers.set(e.pointerId, now);
  });
  const lift = (e) => { if (!fingers.delete(e.pointerId)) return; v.area.classList.remove("drag"); if (drag?.orbit) { drag = null; return; }
    if (drag?.brush) { const { all, open } = drag.brush; drag = null; if (g && e.type === "pointerup" && all.size) { for (const k of all) open ? shut.delete(k) : shut.add(k); changed(); } else if (g) { map.setHint([]); dirty = true; } return; }
    const tap = e.type === "pointerup" && drag && !drag.moved && g; if (!fingers.size) drag = null; if (tap) { const p = at(e); if (put(off(start, p) < off(goal, p) ? 0 : 1, spot(p))) rerun(); } };
  v.area.addEventListener("pointerup", lift); v.area.addEventListener("pointercancel", lift);
  v.area.addEventListener("wheel", (e) => { e.preventDefault(); if (g) zoom(Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0016)), ...at(e)); }, { passive: false });
  v.pins.forEach((pin, which) => {
    const now = () => (which ? goal : start);
    pin.addEventListener("pointerdown", (e) => { if (hills && turns(e)) return; e.stopPropagation(); if (!g || e.button) return; pin.setPointerCapture(e.pointerId); const p = at(e), q = place(now()); drag = { pin, dx: q[0] - p[0], dy: q[1] - p[1] }; });
    pin.addEventListener("pointermove", (e) => {       // only the end moves; the search waits for the drop
      if (drag?.pin !== pin) return; const [x, y] = at(e); drag.to = [x + drag.dx, y + drag.dy]; if (drag.asked) return; drag.asked = true;
      requestAnimationFrame(() => { if (drag?.pin !== pin || !g) return; drag.asked = false; if (put(which, spot(drag.to))) drag.moved = true; });
    });
    const drop = () => { if (drag?.pin !== pin) return; const m = drag.moved || (drag.to && g && put(which, spot(drag.to))); drag = null; if (m) rerun(); }; pin.addEventListener("pointerup", drop); pin.addEventListener("pointercancel", drop);
    pin.addEventListener("keydown", (e) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d || !g) return; e.preventDefault(); const c = Math.cos(turn * tip), s = Math.sin(turn * tip); if (put(which, nearest(g, g.x[now()] + (d[0] * c + d[1] * s) * 30 / scale, g.y[now()] + (d[1] * c - d[0] * s) * 30 / scale))) { clearTimeout(put.wait); put.wait = setTimeout(() => hidden && rerun(), 600); } });
  });
}
$("random").onclick = () => {
  if (!g) return; const [vx, vy] = seen(), one = () => nearest(g, cam.x + (Math.random() * 1.7 - .85) * vx, cam.y + (Math.random() * 1.6 - .8) * vy); let a, b, i = 0;
  do { a = one(); b = one(); } while ((a === b || Math.hypot(g.x[a] - g.x[b], g.y[a] - g.y[b]) < Math.max(vx, vy) * .8) && i++ < 40); if (a === b) return; start = a; goal = b; rerun();
};
function setRace(on) { race = on; $("race").setAttribute("aria-pressed", on); $("main").classList.toggle("race", on); stack(); $("views").replaceChildren(...shown().map((v) => v.el)); resize(); if (g) { both(); rerun(); } }
$("race").onclick = () => setRace(!race); $("hills").onclick = () => setHills(!hills); $("front").onclick = () => { glide = { was: { tip, turn, lean }, to: { tip: 1, ...FRONT }, t: still.matches ? 1 : 0, free: true }; dirty = true; };
function stack() { $("main").classList.toggle("stack", stacked()); } tall.onchange = () => { stack(); resize(); };
function toggle() { if (!g) return; if (stepping && clock < finish) unstep(); if (hidden) show(true); else if (waiting) again(); else if (clock >= finish) patched() ? show(true) : begin(true); else playing = !playing; dirty = true; }
$("play").onclick = toggle; $("auto").setAttribute("aria-pressed", auto); $("auto").onclick = () => { auto = !auto; $("auto").setAttribute("aria-pressed", auto); keep(); if (auto && (!playing || hidden || waiting || clock >= finish)) toggle(); };   // on, it starts the search too; off, whatever runs goes on
let sought = false;            // the timeline is being dragged
$("seek").addEventListener("input", (e) => { if (!g || hidden) return; unstep(); sought = true; playing = false; clock = e.target.value / 1000 * finish; for (const v of shown()) { v.found = clock >= v.time; v.ripples = []; } playing = clock >= finish && !still.matches; dirty = true; });
// Let go of it, and with Auto-run on the search plays on from there. Not "change" alone: moving the slider from here can keep it from firing.
for (const e of ["pointerup", "pointercancel", "touchend", "keyup", "change"]) addEventListener(e, () => { if (!sought) return; sought = false; if (auto && !hidden && !waiting && clock < finish && !still.matches) playing = dirty = true; }, true);
// Browsers allow sound only after a click, tap or key, so it starts with the first one.
let ctx = null; const wake = () => { if (!loud || !window.AudioContext) return; if (!ctx) { ctx = new AudioContext(); sound = createSound(ctx); } if (ctx.state === "suspended") ctx.resume(); };
for (const e of ["pointerup", "keydown"]) addEventListener(e, wake);
document.addEventListener("visibilitychange", () => { if (ctx) document.hidden ? ctx.suspend() : loud && ctx.resume(); });
$("sound").setAttribute("aria-pressed", loud); $("sound").onclick = () => { loud = !loud; $("sound").setAttribute("aria-pressed", loud); if (loud) wake(); keep(); };
const pace = () => { $("speed").value = Math.log2(speed); $("speed").style.setProperty("--at", (Math.log2(speed) + 4) / 7 * 100 + "%"); $("normal").textContent = +speed.toFixed(speed < 1 ? 2 : 1) + "×"; };
$("speed").oninput = (e) => { speed = 2 ** e.target.value; pace(); keep(); }; $("normal").onclick = () => { speed = 1; pace(); keep(); };
// Step: a press explores one junction, holding it goes on by itself, faster with the speed slider.
let pressed = null, ran = false; $("step").onpointerdown = (e) => { if (!e.button) pressed = { t: 0 }; };
for (const e of ["pointerup", "pointercancel"]) addEventListener(e, () => { ran = !!pressed?.ran; pressed = null; });
$("step").onclick = () => { if (!ran) next(); ran = false; }; $("step").oncontextmenu = (e) => e.preventDefault();
$("fast").onclick = gears(() => { fast = !fast; }); $("traffic").onclick = gears(() => { jam.on = !jam.on; });
for (const [id, v] of [["steady", true], ["daily", false]]) $(id).onclick = () => { if (jam.steady !== v) gears(() => { jam.steady = v; })(); };
$("colours").onclick = () => { jam.colours = !jam.colours; map.tint(jam.colours); dash(); dirty = true; };
$("day").onclick = gears(() => { jam.day = 1 + jam.day % 999; }); $("much").oninput = (e) => { jam[jam.steady ? "level" : "hour"] = +e.target.value; drive(); }; $("much").onchange = rerun;
$("close").onclick = () => setClosing(!closing); $("reopen").onclick = () => { if (!g) return; shut.clear(); changed(); };
// Space plays and pauses, whatever was clicked last. A browser would press that button again, some when the key goes down and some when it comes up. Enter still presses it, and in the welcome window space does too.
for (const kind of ["keydown", "keyup"]) addEventListener(kind, (e) => { if (e.key !== " " || e.ctrlKey || e.metaKey || e.altKey || document.activeElement === $("begin")) return; e.preventDefault(); if (kind === "keydown" && !e.repeat) toggle(); }, true);
addEventListener("keydown", (e) => { if (e.ctrlKey || e.metaKey || !g) return; if (/^Arrow(Left|Right)$/.test(e.key) && !e.defaultPrevented && !/^(INPUT|SELECT)$/.test(document.activeElement?.tagName)) next(e.key === "ArrowLeft"); else if (e.key === "+" || e.key === "=") zoom(1.4); else if (e.key === "-") zoom(1 / 1.4); });

for (const [id, n] of CITIES) $("city").add(new Option(n, id));
$("city").onchange = (e) => { first = false; open(e.target.value); };
addEventListener("hashchange", () => { const link = read(); if (link) { g = null; use(link); open(link.city, link.ends, link.shut); } });
$("link").hidden = window.top !== window;        // inside another page the address isn't ours to copy
$("link").onclick = async () => { mark(); try { await navigator.clipboard.writeText(location.href); $("link").textContent = "Copied"; $("link").classList.add("done"); } catch { $("link").textContent = "It's in the address bar"; } clearTimeout($("link").t); $("link").t = setTimeout(label, 1600); };
const small = matchMedia("(max-width:430px)"), label = () => { $("auto").textContent = small.matches ? "Auto" : "Auto-run"; $("link").textContent = "Copy link"; $("link").classList.remove("done"); }; small.onchange = label; label();
canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); $("wait").hidden = false; $("wait").textContent = "The graphics stopped. Reload the page to go on."; });

// For the tools that take pictures: manual stops the page's own clock, and step moves it by hand.
// The few words on how an algorithm works. Each stays open until its own button is pressed again, so a race can show both.
function explain(v, open) { v.about.hidden = !open; v.info.ariaExpanded = open; v.about.replaceChildren(); if (open) for (const s of [v.alg.about, quick() ? v.alg.gives.replace("shortest", "fastest").replace("longer", "slower") : v.alg.gives]) v.about.append(Object.assign(document.createElement("p"), { textContent: s })); }
addEventListener("keydown", (e) => { if (e.key === "Escape") { greet(false); for (const v of views) explain(v, false); setClosing(false); } });
// The welcome window: by itself until it has been closed once, and later with the Info button. Anything that starts a search closes it, and Escape just closes it.
const hello = $("hello"), go = () => { greet(false); const wait = first; first = false; if (wait) show(true); };
function greet(open) { if (hello.open === open) return; $("help").setAttribute("aria-pressed", open); if (open) { $("begin").textContent = first ? "Start" : "Close"; hello.show(); } else { hello.close(); if (!met) { met = true; keep(); } } }
$("begin").onclick = go; $("help").onclick = () => greet(!hello.open); if (!met) greet(true);
// The outline that shows where the keyboard is appears only for someone moving around with Tab.
addEventListener("keydown", (e) => { if (e.key === "Tab") document.documentElement.classList.add("tab"); }, true); addEventListener("pointerdown", () => document.documentElement.classList.remove("tab"), true);
// where: a junction's place in the first map. roads: the streets looked at in the first so many junctions. around: the streets that touch a junction, written as in the link.
globalThis.pathfinder = { manual: false, where: (n) => stand(views[0], n),
  roads: (f) => Array.from({ length: g.m }, (_, e) => e).filter(looked(g, views[0].result.scans, f)),
  under: (x, y, r) => under(g, cam.x + (x - size().w / 2) / scale, cam.y + (y - size().h / 2) / scale, cam.x + (x - size().w / 2) / scale, cam.y + (y - size().h / 2) / scale, r / scale),
  around: (n) => { let last = 0; return Array.from({ length: g.m }, (_, e) => e).filter((e) => g.from[e] === n || g.to[e] === n).map((e) => { const d = e - last; last = e; return d.toString(36); }).join("."); },
  go, zoom, step, orbit, north: () => { const p = onto(cam.x, cam.y), q = onto(cam.x, cam.y - 50); return Math.atan2(q[0] - p[0], p[1] - q[1]); }, heightAt: (n) => height(views[0], g.x[n], g.y[n]), apart: (a, b) => Math.hypot(g.x[a] - g.x[b], g.y[a] - g.y[b]), sing(s) { sound = s; loud = true; }, createSound, get state() { return { ready: !!g, cityId, race, hidden, hills, turn, lean, tip, clock, finish, playing, scale, start, goal, stepping, count, closing, waiting, shut: [...shut], speed, cam: { ...cam }, views: shown().map((v) => ({ alg: v.alg.id, checked: v.result?.checked, length: v.result?.length, since: v.since, base: v.base, path: v.result?.path, time: v.time, ripples: v.ripples.length, box: v.box, peak: v.result?.peak.at(-1) })) }; } };
// Browsers may show a copy of the page that is up to ten minutes old. So it asks for the newest one, and if the stamps in it differ, it loads itself again. The address keeps the trip. Once per version, so it can't go round in circles.
const stamps = (html) => (html.match(/\w+\.(js|css)\?v=\w+/g) ?? []).join(), here = stamps([...document.querySelectorAll("script,link")].map((e) => e.outerHTML).join());
if (here) fetch(location.href, { cache: "no-cache" }).then((r) => (r.ok ? r.text() : "")).then((html) => { const newest = stamps(html), tried = sessionStorage.getItem("city-pathfinder-tried") ?? ""; if (newest && newest !== here && !tried.includes(newest)) { sessionStorage.setItem("city-pathfinder-tried", tried + newest + " "); location.reload(); } }).catch(() => {});
setRace(false); pace(); const sizes = new ResizeObserver(() => { resize(); hold(); }); sizes.observe($("views")); for (const v of views) sizes.observe(v.area);
if (map) { requestAnimationFrame(frame); const link = read(); use(link); open(link?.city ?? (CITIES.some((c) => c[0] === kept.city) ? kept.city : "london"), link?.ends, link?.shut); } else $("wait").textContent = "This browser has no WebGL 2, which the map needs.";
