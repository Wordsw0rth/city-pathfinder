// Checks that a visitor whose browser kept an old copy of the page gets the newest one by itself: node tools/fresh.mjs
// The server lets files be kept for ten minutes, as GitHub Pages does, and swaps the version between two visits.
import puppeteer from "puppeteer-core"; import http from "node:http"; import { readFile } from "node:fs/promises"; import { extname } from "node:path";
const kinds = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" }; let version = "1", pages = 0, bad = 0;
const srv = http.createServer(async (q, r) => {
  const p = new URL(q.url, "http://x").pathname; try {
    let b = await readFile("." + (p === "/" ? "/index.html" : p)); if (p === "/") { pages++; b = String(b).replace(/app\.js\?v=\w+/, `app.js?v=${version === "both" ? "3" + "ab"[pages % 2] : version}`); }
    r.writeHead(200, { "content-type": kinds[extname(p)] ?? "text/html", "cache-control": "max-age=600" }); r.end(b); } catch { r.writeHead(404); r.end(); }
}).listen(0), url = `http://localhost:${srv.address().port}/`;
const br = await puppeteer.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }), ok = (n, c, x = "") => { if (!c) bad++; console.log(c ? "ok  " : "FAIL", n, x); };
for (const size of [{ width: 1200, height: 750 }, { width: 390, height: 844, isMobile: true, hasTouch: true }]) {
  const c = await br.createBrowserContext(), p = await c.newPage(), who = size.isMobile ? "phone:" : "desktop:"; await p.setViewport(size); let loads = 0; p.on("load", () => loads++);
  const go = async (hash) => { await p.goto("about:blank"); loads = 0; await p.goto(url + hash); await new Promise((r) => setTimeout(r, 2500)); await p.waitForFunction(() => window.pathfinder?.state.ready); return p.evaluate(() => ({ v: document.querySelector("script[src]").src.split("=")[1], hash: location.hash, shut: window.pathfinder.state.shut.length, hello: document.getElementById("hello").open })); };
  version = "1"; await go("#venice-100-3000-astar-vs-dstar~a.5.5"); ok(`${who} the newest version loads once`, loads === 1, loads);
  await p.keyboard.press("Escape"); version = "2"; const at = await go("#venice-100-3000-astar-vs-dstar~a.5.5"); ok(`${who} an old copy replaces itself`, at.v === "2" && loads === 2, `version ${at.v}, ${loads} loads`); ok(`${who} the trip and the closed roads stay`, at.hash === "#venice-100-3000-astar-vs-dstar~a.5.5" && at.shut === 3, at.hash);
  ok(`${who} a closed welcome window stays closed`, !at.hello);
  // A new version while the window is still open: it comes back after the reload.
  await p.evaluate(() => localStorage.clear()); version = "2b"; ok(`${who} an update does not swallow the welcome window`, (await go("#venice")).hello);
  // While an update spreads, one request can get the old version and the next one the new.
  version = "both"; await go("#venice-100-3000-astar"); const n = loads; await new Promise((r) => setTimeout(r, 2500)); ok(`${who} it can't go round in circles`, loads === n && n <= 4, `${loads} loads`); await c.close();
}
await br.close(); srv.close(); process.exit(bad ? 1 : 0);
