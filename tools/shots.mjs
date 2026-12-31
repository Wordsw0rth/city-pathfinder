// Opens the page in Chrome and saves pictures. node tools/shots.mjs OUT_DIR   (needs puppeteer-core; CHROME sets the browser)
import puppeteer from "puppeteer-core"; import http from "node:http"; import { readFile, mkdir } from "node:fs/promises"; import { extname } from "node:path";
const out = process.argv[2] ?? "/tmp/shots", only = process.argv[3]; await mkdir(out, { recursive: true });
const kinds = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };
const srv = http.createServer(async (q, r) => { const p = new URL(q.url, "http://x").pathname; try { const b = await readFile("." + (p === "/" ? "/index.html" : p)); r.writeHead(200, { "content-type": kinds[extname(p)] ?? "text/html" }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(0); const url = `http://localhost:${srv.address().port}/`;
const br = await puppeteer.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-angle=swiftshader", "--window-size=1440,900", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }), errors = [];
export async function visit(w, h, hash, phone = false) { const p = await br.newPage(); await p.evaluateOnNewDocument(() => { try { const k = JSON.parse(localStorage.getItem("city-pathfinder") ?? "{}"); k.auto = true; localStorage.setItem("city-pathfinder", JSON.stringify(k)); } catch {} }); p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => m.type() === "error" && !/favicon|ERR_|404/.test(m.text()) && errors.push(m.text())); await p.setViewport({ width: w, height: h, deviceScaleFactor: phone ? 2 : 1, isMobile: phone, hasTouch: phone }); await p.goto(url + "#" + hash, { waitUntil: "load" }); await p.waitForFunction(() => window.pathfinder?.state.ready, { timeout: 60000 }); await p.evaluate(() => window.pathfinder.go()); return p; }
// Plays by hand until a moment (1 = the slower search is done), so the picture is the same every time.
const scene = async (p, algs, until, name) => {
  await p.evaluate(async (algs, until) => {
    const f = window.pathfinder; f.manual = true; if (f.state.race !== algs.length > 1) document.getElementById("race").click();
    document.querySelectorAll(".view select").forEach((s, i) => { s.value = algs[i]; s.dispatchEvent(new Event("change")); });
    const t = Math.max(...f.state.views.map((v) => v.time)) * until; for (let i = 0; i < 2000 && f.state.clock < t; i++) f.step(.12); await new Promise(requestAnimationFrame); f.step(.001);
  }, algs, until);
  await p.screenshot({ path: `${out}/${name}.jpg`, type: "jpeg", quality: 90 }); console.log(name, JSON.stringify(await p.evaluate(() => window.pathfinder.state.views)));
};
if (!only) {
  const p = await visit(1440, 860, "london"); await scene(p, ["dijkstra"], .6, "london-dijkstra"); await scene(p, ["two-way"], .8, "london-two-way"); await scene(p, ["astar"], 1.6, "london-astar-done"); await scene(p, ["dijkstra", "astar"], .55, "london-race");
  const q = await visit(390, 780, "new-york", true); await scene(q, ["dijkstra"], .55, "phone"); await scene(q, ["dijkstra", "landmarks"], 1.4, "phone-race");
}
console.log("page errors:", errors.length ? errors : "none"); await br.close(); srv.close();
