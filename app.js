import { unpack, nearest } from "./graph.js";
import { ALGORITHMS, run, landmarks } from "./search.js";
import { createMap } from "./map.js";
import { createSound } from "./sound.js";

const CITIES = [["barcelona", "Barcelona"], ["cairo", "Cairo"], ["istanbul", "Istanbul"], ["london", "London"], ["mumbai", "Mumbai"], ["new-york", "New York"], ["paris", "Paris"], ["san-francisco", "San Francisco"], ["sao-paulo", "São Paulo"], ["stockholm", "Stockholm"], ["sydney", "Sydney"], ["tokyo", "Tokyo"]];
const $ = (id) => document.getElementById(id), canvas = $("map"), still = matchMedia("(prefers-reduced-motion: reduce)");
const kept = (() => { try { return JSON.parse(localStorage.getItem("city-pathfinder")) ?? {}; } catch { return {}; } })();
const keep = () => { try { localStorage.setItem("city-pathfinder", JSON.stringify({ city: cityId, algs: views.map((v) => v.alg.id), speed, loud })); } catch {} };
const whole = (n) => Math.round(n).toLocaleString("en"), km = (m) => (m < 99950 ? (m / 1000).toFixed(1) : whole(m / 1000)) + " km", ms = (t) => (t < 9.95 ? t.toFixed(1) : whole(t)) + " ms";
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), find = (id, or) => ALGORITHMS.find((a) => a.id === id) ?? ALGORITHMS.find((a) => a.id === or);

const map = createMap(canvas), cam = { x: 0, y: 0 }, DRAW = 1.1;                   // DRAW: seconds the finished route takes to appear
let g = null, cityId = null, start = 0, goal = 0, race = false, speed = [.5, 1, 2, 4].includes(kept.speed) ? kept.speed : 1;
let clock = 0, playing = false, finish = 1, scale = .05, px = 1, dirty = true, drag = null, best = null, hidden = false, sound = null, loud = kept.loud !== false;   // hidden: an end is being moved, so nothing of the search shows

// ---------- the one or two maps, each with its own algorithm ----------
const views = ["dijkstra", "astar"].map((d, i) => {
  const el = document.createElement("section"); el.className = "view";
  el.innerHTML = `<header><div class="pick"><select aria-label="Algorithm"></select><button class="info" aria-label="How it works" aria-expanded="false"><i>i</i></button></div><p class="stats">${Object.entries({ length: "Length of the route", ratio: "Compared with the true shortest route", time: "Time the search took in this browser", queue: "The most junctions waiting to be explored at once, a measure of memory", route: "Junctions along the route", efficient: "Junctions on the shortest route, as a share of the junctions explored. 100% would be exploring nothing but the route", checked: "Junctions the search explored to find the route" }).map(([k, t]) => `<span class="${k}" title="${t}">${k === "checked" ? "<b></b><em> junctions</em> explored" : ""}</span>`).join("")}</p><div class="about" role="status" hidden></div></header><div class="area"><button class="pin" aria-label="Start. Drag it, or use the arrow keys"><i></i></button><button class="pin goal" aria-label="Goal. Drag it, or use the arrow keys"><i></i></button></div>`;
  const v = { i, el, alg: find(kept.algs?.[i], d), pick: el.querySelector("select"), info: el.querySelector(".info"), about: el.querySelector(".about"), stats: Object.fromEntries([...el.querySelectorAll(".stats span")].map((s) => [s.className, s])), area: el.querySelector(".area"), pins: [...el.querySelectorAll(".pin")], box: { x: 0, y: 0, w: 1, h: 1 }, ripples: [], result: null, time: 1, rate: 1, found: false };
  for (const a of ALGORITHMS) v.pick.add(new Option(a.name, a.id)); v.pick.value = v.alg.id;
  v.pick.onchange = () => { v.alg = find(v.pick.value); explain(v, !v.about.hidden); keep(); show(true); }; v.info.onclick = () => explain(v, v.about.hidden); hands(v); return v;
});
const shown = () => (race ? views : views.slice(0, 1));

// Searches once more when it was quick, and keeps the best time: the first run in a browser is always slow.
function solve(v, timed) { let r = run(g, v.alg, start, goal); if (timed) for (let i = 0; i < 4 && r.ms < 40; i++) r.ms = Math.min(r.ms, run(g, v.alg, start, goal).ms); return r; }

function show(play) {
  if (!g) return; const on = shown(); for (const v of on) v.result = solve(v, play);
  // Alone, a small search is slowed down enough to follow. In a race both check junctions at the same pace, so the smaller search wins.
  best = on.find((v) => v.alg.exact)?.result ?? run(g, ALGORITHMS[0], start, goal);       // the true shortest, to compare with
  const time = (n) => 2 + 6.5 * Math.sqrt(Math.min(1, n / g.n)), most = Math.max(...on.map((v) => v.result.checked)), tempo = most / time(most);
  for (const v of on) { v.time = race ? Math.max(.25, v.result.checked / tempo) : time(v.result.checked); v.rate = v.result.checked / v.time; lay(v); v.el.style.setProperty("--c", v.alg.colour); v.found = !play; v.ripples = []; close(v); }
  finish = Math.max(...on.map((v) => v.time)) + DRAW; begin(play); if (play) mark();
}
function begin(play) {
  hidden = false; playing = play && !still.matches; clock = playing ? 0 : finish; dirty = true;
  if (playing) for (const v of shown()) { v.found = false; v.ripples = []; ripple(v, start); if (v.alg.id.startsWith("two-way")) ripple(v, goal); }
}
const ripple = (v, n, strength = 1) => { if (!still.matches) v.ripples.push({ x: g.x[n], y: g.y[n], age: 0, strength, radius: 0, power: strength }); };

// How close the search has come to the goal, from 0 to 1, for the sound: mostly the nearest it has been, partly how much of it is done.
function close(v) {
  const r = v.result, n = r.checked, whole = Math.hypot(g.x[start] - g.x[goal], g.y[start] - g.y[goal]) || 1, ends = v.alg.id.startsWith("two-way"); let least = whole; v.near = new Float32Array(n);
  for (let i = 0; i < n; i++) { const k = r.scans[i * 2], done = i / n; least = Math.min(least, Math.hypot(g.x[k] - g.x[goal], g.y[k] - g.y[goal])); v.near[i] = ends ? done : .6 * done + .4 * (1 - least / whole); }
}
// Turns the log of a search into the moment each street lights up.
function lay(v) {
  const r = v.result, total = r.checked, from = new Float32Array(g.m).fill(1e9), to = new Float32Array(g.m).fill(1e9), again = new Float32Array(g.m).fill(-1), first = [new Float64Array(g.n).fill(-1), new Float64Array(g.n).fill(-1)];
  for (let i = 0; i < total; i++) { const n = r.scans[i * 2], s = first[r.scans[i * 2 + 1]]; if (s[n] < 0) s[n] = i; }
  const lo = v.rate * .1, hi = v.rate * .5, repeats = v.alg.id === "bellman";
  for (let i = 0; i < total; i++) {
    const n = r.scans[i * 2], side = r.scans[i * 2 + 1], net = side ? g.in : g.out;
    for (let j = net.at[n]; j < net.at[n + 1]; j++) {
      const e = net.edge[j]; if (from[e] < 1e9) { if (repeats) again[e] = i; continue; }
      const later = first[side][net.node[j]], t = i + Math.min(hi, Math.max(lo, later > i ? later - i : lo));
      if (g.from[e] === n) { from[e] = i; to[e] = t; } else { from[e] = t; to[e] = i; }
    }
  }
  map.setSearch(v.i, from, to, again); map.setPath(v.i, r.path, r.edges, total, total + DRAW * v.rate);
}
// Puts an end somewhere and clears the map; show() then starts the search.
function put(which, n) { if (n === start || n === goal) return false; if (which) goal = n; else start = n; hidden = true; playing = false; clock = 0; for (const v of views) v.ripples = []; return dirty = true; }

// ---------- the link: #city-start-goal-algorithm, or #city-start-goal-first-vs-second for a race ----------
function mark() { try { history.replaceState(null, "", `#${cityId}-${start}-${goal}-${shown().map((v) => v.alg.id).join("-vs-")}`); } catch {} }
function read() {
  const [, city, a, b, algs] = location.hash.match(/^#([a-z-]+?)(?:-(\d+)-(\d+)-([a-z-]+))?$/) ?? []; if (!CITIES.some((c) => c[0] === city)) return null;
  const ids = algs?.split("-vs-") ?? []; return { city, ends: a && [+a, +b], algs: ids.length && ids.length < 3 && ids.every((i) => ALGORITHMS.some((x) => x.id === i)) ? ids : null };
}
function use(link) { if (link?.algs) { link.algs.forEach((id, i) => { views[i].alg = find(id); views[i].pick.value = id; explain(views[i], false); }); setRace(link.algs.length > 1); } }

// ---------- cities ----------
async function open(id, ends) {
  const mine = open.now = Symbol(), said = $("wait"), title = CITIES.find((c) => c[0] === id)[1]; g = null; playing = false; cityId = id; $("city").value = id; said.hidden = false; said.textContent = "Loading " + title; for (const v of views) v.pins.forEach((p) => (p.hidden = true)); dirty = true;
  try {
    const res = await fetch(`cities/${id}.json`); if (!res.ok) throw new Error(res.status);
    const parts = [], rd = res.body.getReader(); let got = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; if (mine === open.now) said.textContent = `Loading ${title}, ${whole(got / 1024)} KB`; }
    const data = JSON.parse(await new Blob(parts).text()); if (mine !== open.now) return;
    const city = unpack(data); landmarks(city); map.setCity(city); g = city;
  } catch (e) { if (mine === open.now) { said.textContent = `Could not load ${title}. Pick it again to retry.`; $("city").selectedIndex = -1; console.error(e); } return; }
  said.hidden = true; for (const v of views) v.pins.forEach((p) => (p.hidden = false)); resize(); cover(); const [vx, vy] = seen(); start = nearest(g, -vx * .55, vy * .5); goal = nearest(g, vx * .55, -vy * .5);
  if (ends && ends[0] !== ends[1] && ends.every((n) => n < g.n)) { [start, goal] = ends; both(); } keep(); show(true);
}

// ---------- the picture ----------
const size = () => views[0].box, seen = () => [Math.min(g.halfW, size().w / 2 / scale), Math.min(g.halfH, size().h / 2 / scale)];
function resize() {
  const o = canvas.getBoundingClientRect(); px = Math.min(devicePixelRatio || 1, 2); const w = Math.round(o.width * px), h = Math.round(o.height * px); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  for (const v of shown()) { const r = v.area.getBoundingClientRect(); v.box = { x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height }; } dirty = true;
}
function cover() { const { w, h } = size(); scale = Math.max(w / g.halfW, h / g.halfH) / 2; cam.x = cam.y = 0; }
function hold() { if (!g) return; const { w, h } = size(), least = Math.min(w / g.halfW, h / g.halfH) / 2 * .9; scale = Math.min(1.5, Math.max(least, scale)); cam.x = Math.max(-g.halfW, Math.min(g.halfW, cam.x)); cam.y = Math.max(-g.halfH, Math.min(g.halfH, cam.y)); dirty = true; }
function zoom(f, x = size().w / 2, y = size().h / 2) { const { w, h } = size(), mx = cam.x + (x - w / 2) / scale, my = cam.y + (y - h / 2) / scale; scale *= f; hold(); cam.x = mx - (x - w / 2) / scale; cam.y = my - (y - h / 2) / scale; hold(); }
// Moves the map just enough to have both ends in view.
function both() { const { w, h } = size(), a = Math.abs(g.x[start] - g.x[goal]), b = Math.abs(g.y[start] - g.y[goal]), cx = (g.x[start] + g.x[goal]) / 2, cy = (g.y[start] + g.y[goal]) / 2; if ([start, goal].every((n) => Math.abs(g.x[n] - cam.x) * scale < w / 2 - 30 && Math.abs(g.y[n] - cam.y) * scale < h / 2 - 30)) return; scale = Math.min(scale, (w - 90) / a, (h - 90) / b); cam.x = cx; cam.y = cy; hold(); }

const say = (el, s) => { if (el.textContent !== s) el.textContent = s; };
const ratio = (r) => (r < 1.0005 ? "shortest" : r < 2 ? `${((r - 1) * 100).toFixed(r < 1.0995 ? 1 : 0)}% longer` : `${r.toFixed(r < 9.95 ? 1 : 0)}× as long`);
// Junctions the shortest route needs, out of those explored.
const share = (f) => { const p = Math.min(100, f * 100); return `${p.toFixed(p < .095 ? 2 : p < 9.95 ? 1 : 0)}% efficient`; };
function tell(v, s) { for (const k of ["length", "ratio", "time", "route", "efficient"]) say(v.stats[k], s[k] ?? ""); say(v.stats.queue, `queue ${whole(s.queue ?? 0)}`); say(v.stats.checked.firstChild, whole(s.checked ?? 0)); }
function step(dt) {
  if (playing) { clock += dt * speed; if (clock >= finish + 9) playing = false; }
  let busy = false;
  for (const v of shown()) {
    if (playing && !v.found && clock >= v.time) { v.found = true; ripple(v, goal, .9); if (loud) sound?.arrive(v.i, shown().length, sound.now?.()); }
    for (const r of v.ripples) { r.age += dt; r.radius = r.age * 320; r.power = r.strength * Math.exp(-r.age * 1.7); } v.ripples = v.ripples.filter((r) => r.age < 2.5); busy ||= v.ripples.length > 0;
  }
  sound?.play(shown().map((v) => (loud && g && playing && clock < v.time ? v.near[Math.floor(clock / v.time * v.result.checked)] : null)), sound.now?.());
  if (!dirty && !playing && !busy) return; dirty = false;
  for (const v of shown()) {
    const look = { box: v.box, cam, scale, px, now: -1, rate: 1, total: 1, dim: 1, colour: rgb(v.alg.colour), ripples: v.ripples, calm: true };
    if (g) [start, goal].forEach((n, k) => (v.pins[k].style.transform = `translate(${(g.x[n] - cam.x) * scale + v.box.w / 2}px,${(g.y[n] - cam.y) * scale + v.box.h / 2}px)`));
    if (!g || hidden) { map.draw(v.i, { ...look, ripples: [] }); tell(v, {}); continue; }
    const after = clock - v.time, r = v.result; map.draw(v.i, { ...look, now: clock * v.rate, rate: v.rate, total: r.checked, dim: 1 - .42 * Math.max(0, Math.min(1, after / .8)), calm: still.matches || (!playing && clock >= finish) });
    const n = Math.round(Math.min(1, clock / v.time) * r.checked), run = { checked: n, queue: r.peak[Math.min(n, r.peak.length) - 1] };
    tell(v, after < 0 ? run : { ...run, length: km(r.length), ratio: ratio(r.length / best.length), time: ms(r.ms), route: `${whole(r.path.length)} on route`, efficient: share(best.path.length / r.checked) });
  }
  const at = g ? Math.min(1, clock / finish) : 0, label = playing && clock < finish ? "Pause" : clock >= finish ? "Play again" : "Play"; $("seek").value = at * 1000; $("seek").style.setProperty("--at", at * 100 + "%");
  if ($("play").ariaLabel !== label) { $("play").ariaLabel = label; $("play-icon").setAttribute("d", label === "Pause" ? "M6 4h4v16H6zM14 4h4v16h-4z" : label === "Play" ? "M7 4l13 8-13 8z" : "M12 5V1L6 6l6 5V7.5a5.5 5.5 0 1 1-5.5 5.5H4a8 8 0 1 0 8-8z"); }
}
let last = 0; const frame = (t) => { if (!globalThis.pathfinder.manual) step(Math.min(.05, (t - last) / 1000 || 0)); last = t; requestAnimationFrame(frame); };

// ---------- hands: drag the map, drag an end, tap to move the nearest end, wheel or pinch to zoom ----------
function hands(v) {
  const fingers = new Map(), at = (e) => { const r = v.area.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }, spot = ([x, y]) => nearest(g, cam.x + (x - v.box.w / 2) / scale, cam.y + (y - v.box.h / 2) / scale);
  const place = (n) => [(g.x[n] - cam.x) * scale + v.box.w / 2, (g.y[n] - cam.y) * scale + v.box.h / 2], off = (n, p) => { const q = place(n); return Math.hypot(q[0] - p[0], q[1] - p[1]); };
  v.area.addEventListener("pointerdown", (e) => { if (!g || e.button) return; v.area.setPointerCapture(e.pointerId); fingers.set(e.pointerId, at(e)); drag = fingers.size === 1 ? { from: at(e) } : { moved: true }; });
  v.area.addEventListener("pointermove", (e) => {
    const was = fingers.get(e.pointerId); if (!was || !g || !drag) return; const now = at(e);
    if (fingers.size === 1) { if (!drag.moved && Math.hypot(now[0] - drag.from[0], now[1] - drag.from[1]) < 6) return; drag.moved = true; v.area.classList.add("drag"); cam.x -= (now[0] - was[0]) / scale; cam.y -= (now[1] - was[1]) / scale; hold(); }
    else { const o = [...fingers].find(([k]) => k !== e.pointerId)[1], d0 = Math.hypot(was[0] - o[0], was[1] - o[1]), d1 = Math.hypot(now[0] - o[0], now[1] - o[1]); cam.x -= (now[0] - was[0]) / 2 / scale; cam.y -= (now[1] - was[1]) / 2 / scale; zoom(d1 / (d0 || 1), (now[0] + o[0]) / 2, (now[1] + o[1]) / 2); }
    fingers.set(e.pointerId, now);
  });
  const lift = (e) => { if (!fingers.delete(e.pointerId)) return; v.area.classList.remove("drag"); const tap = e.type === "pointerup" && drag && !drag.moved && g; if (!fingers.size) drag = null; if (tap) { const p = at(e); if (put(off(start, p) < off(goal, p) ? 0 : 1, spot(p))) show(true); } };
  v.area.addEventListener("pointerup", lift); v.area.addEventListener("pointercancel", lift);
  v.area.addEventListener("wheel", (e) => { e.preventDefault(); if (g) zoom(Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0016)), ...at(e)); }, { passive: false });
  v.pins.forEach((pin, which) => {
    const now = () => (which ? goal : start);
    pin.addEventListener("pointerdown", (e) => { e.stopPropagation(); if (!g || e.button) return; pin.setPointerCapture(e.pointerId); const p = at(e), q = place(now()); drag = { pin, dx: q[0] - p[0], dy: q[1] - p[1] }; });
    pin.addEventListener("pointermove", (e) => {       // only the end moves; the search waits for the drop
      if (drag?.pin !== pin) return; const [x, y] = at(e); drag.to = [x + drag.dx, y + drag.dy]; if (drag.asked) return; drag.asked = true;
      requestAnimationFrame(() => { if (drag?.pin !== pin || !g) return; drag.asked = false; if (put(which, spot(drag.to))) drag.moved = true; });
    });
    const drop = () => { if (drag?.pin !== pin) return; const m = drag.moved || (drag.to && g && put(which, spot(drag.to))); drag = null; if (m) show(true); }; pin.addEventListener("pointerup", drop); pin.addEventListener("pointercancel", drop);
    pin.addEventListener("keydown", (e) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d || !g) return; e.preventDefault(); if (put(which, nearest(g, g.x[now()] + d[0] * 30 / scale, g.y[now()] + d[1] * 30 / scale))) { clearTimeout(put.wait); put.wait = setTimeout(() => hidden && show(true), 600); } });
  });
}
$("random").onclick = () => {
  if (!g) return; const [vx, vy] = seen(), one = () => nearest(g, cam.x + (Math.random() * 1.7 - .85) * vx, cam.y + (Math.random() * 1.6 - .8) * vy); let a, b, i = 0;
  do { a = one(); b = one(); } while ((a === b || Math.hypot(g.x[a] - g.x[b], g.y[a] - g.y[b]) < Math.max(vx, vy) * .8) && i++ < 40); if (a === b) return; start = a; goal = b; show(true);
};
function setRace(on) { race = on; $("race").setAttribute("aria-pressed", on); $("main").classList.toggle("race", on); $("views").replaceChildren(...shown().map((v) => v.el)); resize(); if (g) { both(); show(true); } }
$("race").onclick = () => setRace(!race);
function toggle() { if (!g) return; if (hidden) show(true); else if (clock >= finish) begin(true); else playing = !playing; dirty = true; }
$("play").onclick = toggle;
$("seek").addEventListener("input", (e) => { if (!g || hidden) return; playing = false; clock = e.target.value / 1000 * finish; for (const v of shown()) { v.found = clock >= v.time; v.ripples = []; } dirty = true; });
// Browsers allow sound only after a click, tap or key, so it starts with the first one.
let ctx = null; const wake = () => { if (!loud || !window.AudioContext) return; if (!ctx) { ctx = new AudioContext(); sound = createSound(ctx); } if (ctx.state === "suspended") ctx.resume(); };
for (const e of ["pointerup", "keydown"]) addEventListener(e, wake);
document.addEventListener("visibilitychange", () => { if (ctx) document.hidden ? ctx.suspend() : loud && ctx.resume(); });
$("sound").setAttribute("aria-pressed", loud); $("sound").onclick = () => { loud = !loud; $("sound").setAttribute("aria-pressed", loud); if (loud) wake(); keep(); };
const pace = () => { $("speed").textContent = (speed === .5 ? "½" : speed) + "×"; $("speed").ariaLabel = `Speed ${speed} times`; };
$("speed").onclick = () => { speed = speed === 4 ? .5 : speed * 2; pace(); keep(); };
addEventListener("keydown", (e) => { if (e.ctrlKey || e.metaKey || !g) return; if (e.key === " " && !/^(BUTTON|SELECT)$/.test(document.activeElement?.tagName)) { e.preventDefault(); toggle(); } else if (e.key === "+" || e.key === "=") zoom(1.4); else if (e.key === "-") zoom(1 / 1.4); });

for (const [id, n] of CITIES) $("city").add(new Option(n, id));
$("city").onchange = (e) => open(e.target.value);
addEventListener("hashchange", () => { const link = read(); if (link) { g = null; use(link); open(link.city, link.ends); } });
$("link").hidden = window.top !== window;        // inside another page the address isn't ours to copy
$("link").onclick = async () => { mark(); try { await navigator.clipboard.writeText(location.href); $("link").textContent = "Copied"; } catch { $("link").textContent = "It's in the address bar"; } clearTimeout($("link").t); $("link").t = setTimeout(() => ($("link").textContent = "Copy link"), 1600); };
canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); $("wait").hidden = false; $("wait").textContent = "The graphics stopped. Reload the page to go on."; });

// For the tools that take pictures: manual stops the page's own clock, and step moves it by hand.
// The few words on how an algorithm works. A press anywhere else puts them away, and does nothing more on the map.
function explain(v, open) { v.about.hidden = !open; v.info.ariaExpanded = open; v.about.replaceChildren(); if (open) for (const s of [v.alg.about, v.alg.gives]) v.about.append(Object.assign(document.createElement("p"), { textContent: s })); }
addEventListener("pointerdown", (e) => { for (const v of views) if (!v.about.hidden && !v.about.contains(e.target) && !v.info.contains(e.target) && e.target !== v.pick) { explain(v, false); if (e.target.closest(".area")) e.stopPropagation(); } }, true);
addEventListener("keydown", (e) => { if (e.key === "Escape") for (const v of views) explain(v, false); });
// The outline that shows where the keyboard is appears only for someone moving around with Tab.
addEventListener("keydown", (e) => { if (e.key === "Tab") document.documentElement.classList.add("tab"); }, true); addEventListener("pointerdown", () => document.documentElement.classList.remove("tab"), true);
globalThis.pathfinder = { manual: false, step, sing(s) { sound = s; loud = true; }, createSound, get state() { return { ready: !!g, cityId, race, hidden, clock, finish, playing, scale, start, goal, cam: { ...cam }, views: shown().map((v) => ({ alg: v.alg.id, checked: v.result?.checked, length: v.result?.length, time: v.time, ripples: v.ripples.length, box: v.box, peak: v.result?.peak.at(-1) })) }; } };
setRace(false); pace(); const sizes = new ResizeObserver(() => { resize(); hold(); }); sizes.observe($("views")); for (const v of views) sizes.observe(v.area);
if (map) { requestAnimationFrame(frame); const link = read(); use(link); open(link?.city ?? (CITIES.some((c) => c[0] === kept.city) ? kept.city : "london"), link?.ends); } else $("wait").textContent = "This browser has no WebGL 2, which the map needs.";
