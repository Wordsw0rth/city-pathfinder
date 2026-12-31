// Puts a fingerprint of each file in index.html, so a reload always fetches what changed instead of an old copy: node tools/stamp.mjs
// With --check it only says whether the fingerprints are up to date.
import { createHash } from "node:crypto"; import { readFileSync, writeFileSync } from "node:fs";
const mark = (f) => `${f}?v=${createHash("sha256").update(readFileSync(f)).digest("hex").slice(0, 8)}`, old = readFileSync("index.html", "utf8");
const parts = Object.fromEntries(["graph.js", "search.js", "map.js", "sound.js", "traffic.js"].map((f) => [`./${f}`, `./${mark(f)}`]));
const now = old.replace(/style\.css(\?v=\w+)?/, mark("style.css")).replace(/src="app\.js(\?v=\w+)?"/, `src="${mark("app.js")}"`).replace(/(<script type="importmap">).*?(<\/script>)/, (_, a, b) => a + JSON.stringify({ imports: parts }) + b);
if (process.argv[2] === "--check") { console.log(now === old ? "stamps up to date" : "run node tools/stamp.mjs"); process.exit(now === old ? 0 : 1); }
writeFileSync("index.html", now); console.log(now === old ? "nothing changed" : "index.html stamped");
