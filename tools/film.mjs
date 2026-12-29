// Films a trip frame by frame: node tools/film.mjs OUT_DIR HASH [width height fps speed], then ffmpeg makes the GIF and the video.
import puppeteer from "puppeteer-core"; import http from "node:http"; import { readFile, mkdir } from "node:fs/promises"; import { extname } from "node:path";
const [out, hash, w = 900, h = 560, fps = 15, speed = 1.3] = process.argv.slice(2), kinds = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" }; await mkdir(out, { recursive: true });
const srv = http.createServer(async (q, r) => { const p = new URL(q.url, "http://x").pathname; try { const b = await readFile("docs" + (p === "/" ? "/index.html" : p)); r.writeHead(200, { "content-type": kinds[extname(p)] ?? "text/html" }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(0);
const br = await puppeteer.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }), p = await br.newPage();
await p.setViewport({ width: +w, height: +h }); await p.goto(`http://localhost:${srv.address().port}/#${hash}`); await p.waitForFunction(() => window.pathfinder?.state.ready); await p.evaluate(async () => { await document.fonts.ready; window.pathfinder.manual = true; });
await p.evaluate(() => { const s = document.getElementById("seek"); s.value = 1000; s.dispatchEvent(new Event("input")); document.getElementById("play").click(); });
const end = await p.evaluate(() => window.pathfinder.state.finish); let i = 0;
for (let t = 0; t < end + 1.6; t += speed / fps) { await p.evaluate((d) => window.pathfinder.step(d), speed / fps); await p.screenshot({ path: `${out}/${String(i++).padStart(4, "0")}.png` }); }
console.log(i, "frames"); await br.close(); srv.close();
