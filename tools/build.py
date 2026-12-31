"""Turns the raw downloads into one small file per city: cities/<id>.json
   python tools/build.py RAW_DIR
Keeps only streets for cars, splits them at junctions, joins pieces that meet without a junction,
drops everything that can't be reached both ways, and simplifies the shapes."""
import sys, json, math, base64, collections, numpy as np, pyarrow.parquet as pq, shapely
from shapely.geometry import box as sbox
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components
from cities import CITIES, WALK, CANALS, KX, KY, box
RAW = sys.argv[1]; ONLY = sys.argv[2:]
RANK = {"motorway": 0, "trunk": 0, "primary": 1, "secondary": 2, "tertiary": 2, "unclassified": 3, "residential": 3, "living_street": 3}
FOOT = {**RANK, "pedestrian": 2, "footway": 3, "steps": 3, "path": 3, "service": 3}
# Speeds in km/h where a street has no limit in the data: the usual one for its kind in the same city if enough streets have one, or else these
SPEED = {"motorway": 80, "trunk": 60, "primary": 50, "secondary": 50, "tertiary": 40, "unclassified": 30, "residential": 30, "living_street": 15}
def limits(r):     # [(from, to, km/h)] in shares of the street's length, leaving out limits that only hold at some times or for some vehicles
    out = []
    for s in r.get("speed_limits") or []:
        w = s.get("when") or {}; v = s.get("max_speed")
        if v and not any(w.get(k) for k in ("during", "using", "recognized", "mode", "vehicle")): out.append((*(s.get("between") or (0, 1)), min(130, max(5, v["value"] * (1.609 if v["unit"] == "mph" else 1)))))
    return out
def usual(rows):
    known = collections.defaultdict(list); n = collections.Counter()
    for r in rows:
        if r["subtype"] == "road" and r["class"] in SPEED: n[r["class"]] += 1; known[r["class"]] += [v for *_, v in limits(r)[:1]]
    return {k: float(np.median(known[k])) if len(known[k]) >= max(30, n[k] / 10) else v for k, v in SPEED.items()}
U = 0.5  # coordinates are stored as whole numbers of half metres
def varint(out, n):
    while n > 127: out.append(n & 127 | 128); n >>= 7
    out.append(n)
zig = lambda n: n * 2 if n >= 0 else -n * 2 - 1
b64 = lambda b: base64.b64encode(bytes(b)).decode()
index = []
for cid, c in CITIES.items():
    if ONLY and cid not in ONLY: continue
    name, lon0, lat0, W, H = c; walk = cid in WALK; kinds = FOOT if walk else RANK; fine = 1.5 if walk else 5; kx = KX * 1000 * math.cos(math.radians(lat0)); ky = KY * 1000; hw, hh = W * 500, H * 500
    proj = lambda a: np.column_stack(((a[:, 0] - lon0) * kx, -(a[:, 1] - lat0) * ky))   # y grows southwards, like the screen
    node = {}; pos = []; E = []   # E: [a, b, points, rank, oneway, seconds to drive it, metres with a known limit]
    rows = pq.read_table(f"{RAW}/{cid}-segment.parquet").to_pylist(); typical = {} if walk else usual(rows)
    for r in rows:
        if r["subtype"] != "road" or r["class"] not in kinds or walk and r.get("subclass") in ("sidewalk", "crosswalk"): continue
        way = 0
        for a in [] if walk else r["access_restrictions"] or []:
            w = a.get("when") or {}
            if a["access_type"] == "denied" and w.get("heading") and not a.get("between") and not w.get("during") and not w.get("vehicle") and (not w.get("mode") or set(w["mode"]) & {"motor_vehicle", "car", "vehicle"}):
                way = 1 if w["heading"] == "backward" else -1
        line = shapely.from_wkb(r["geometry"]); line = shapely.transform(line, proj); xy = np.array(line.coords); L = line.length
        if L < .5: continue
        d = np.concatenate(([0], np.cumsum(np.hypot(*np.diff(xy, axis=0).T))))
        lim = limits(r); cs = sorted(r["connectors"], key=lambda k: k["at"])
        for p, q in zip(cs, cs[1:]):
            s, t = p["at"] * L, q["at"] * L
            if t - s < .05: 
                if p["connector_id"] == q["connector_id"]: continue
            mid = xy[(d > s + .01) & (d < t - .01)]; ends = [np.array([np.interp(v, d, xy[:, 0]), np.interp(v, d, xy[:, 1])]) for v in (s, t)]
            if any(abs(e[0]) > hw or abs(e[1]) > hh for e in ends): continue
            ids = []
            for con, e in ((p, ends[0]), (q, ends[1])):
                k = con["connector_id"]
                if k not in node: node[k] = len(pos); pos.append(e)
                ids.append(node[k])
            pts = [pos[ids[0]], *mid, pos[ids[1]]]
            if way < 0: ids.reverse(); pts.reverse()
            # the time over the piece from s to t, part by part, as the limit can change along the way
            secs = real = 0
            if not walk:
                cuts = sorted({s, t, *(min(t, max(s, v * L)) for l in lim for v in l[:2])})
                for u, v in zip(cuts, cuts[1:]):
                    k = [l[2] for l in lim if l[0] * L <= (u + v) / 2 <= l[1] * L]; secs += (v - u) / (min(k) if k else typical[r["class"]]) * 3.6; real += (v - u) * bool(k)
            E.append([ids[0], ids[1], pts, kinds[r["class"]], abs(way), secs, real])
    # strongly connected core, so that every start can reach every goal
    def core(E):
        a = [e[0] for e in E] + [e[1] for e in E if not e[4]]; b = [e[1] for e in E] + [e[0] for e in E if not e[4]]
        lab = connected_components(csr_matrix((np.ones(len(a)), (a, b)), (len(pos), len(pos))), directed=True, connection="strong")[1]
        big = collections.Counter(lab[a]).most_common(1)[0][0]; return [e for e in E if lab[e[0]] == big and lab[e[1]] == big]
    E = [e for e in core(E) if e[0] != e[1]]
    # join pieces at points where only two meet
    inc = collections.defaultdict(set)
    for i, e in enumerate(E): inc[e[0]].add(i); inc[e[1]].add(i)
    for v in list(inc):
        if len(inc[v]) != 2: continue
        i, j = inc[v]; p, q = E[i], E[j]
        if p[4] != q[4]: continue
        if p[4]:
            if p[1] != v: i, j, p, q = j, i, q, p
            if p[1] != v or q[0] != v: continue
        else:
            if p[1] != v: p = [p[1], p[0], p[2][::-1], *p[3:]]
            if q[0] != v: q = [q[1], q[0], q[2][::-1], *q[3:]]
        if p[0] == q[1]: continue
        E[i] = [p[0], q[1], p[2] + q[2][1:], min(p[3], q[3]), p[4], p[5] + q[5], p[6] + q[6]]; E[j] = None
        inc[q[1]].discard(j); inc[q[1]].add(i); del inc[v]
    E = [e for e in E if e]; E = core(E)
    # number the junctions in small map squares, so neighbours get close numbers and the file stays small
    used = {n for e in E for n in e[:2]}; order = sorted(used, key=lambda n: (int(pos[n][1] // 400), pos[n][0] if int(pos[n][1] // 400) % 2 else -pos[n][0])); new = {n: i for i, n in enumerate(order)}
    q = lambda p: (round(p[0] / U), round(p[1] / U)); out = bytearray(); px = py = 0
    for n in order:
        x, y = q(pos[n]); varint(out, zig(x - px)); varint(out, zig(y - py)); px, py = x, y
    E.sort(key=lambda e: (new[e[0]], new[e[1]]))
    eb = bytearray(); sb = bytearray(); last = 0; tot = 0; shape = 0; known = 0
    for a, b, pts, rank, one, secs, real in E:
        length = float(np.hypot(*np.diff(np.array(pts), axis=0).T).sum()); tot += length
        simp = list(shapely.LineString(pts).simplify(fine).coords)[1:-1]; shape += len(simp)
        A, B = new[a], new[b]; varint(eb, A - last); last = A; varint(eb, zig(B - A)); varint(eb, len(simp) * 8 + rank * 2 + one)
        x, y = q(pos[a])
        for p in simp: X, Y = q(p); varint(eb, zig(X - x)); varint(eb, zig(Y - y)); x, y = X, Y
        varint(eb, max(1, math.ceil(length * 10))); known += real
        if not walk: sb.append(min(130, max(5, round(length / secs * 3.6))) if secs > 0 else 30)      # the average speed in km/h
    # water, cut to the map and to triangles
    polys = []; view = sbox(-hw - 6000, -hh - 6000, hw + 6000, hh + 6000)
    for r in pq.read_table(f"{RAW}/{cid}-water.parquet").to_pylist():
        if r["class"] in ("swimming_pool", "fountain", "wastewater"): continue
        g = shapely.from_wkb(r["geometry"])
        if "Polygon" not in g.geom_type: continue
        if r["subtype"] == "physical" : continue     # bays and straits lie on top of the sea itself
        g = shapely.make_valid(shapely.transform(g, proj)).intersection(view)
        if g.area > (300 if walk else 4000): polys.append(g)
    wb = bytearray(); wt = bytearray(); wn = 0; px = py = prev = 0; seen = {}
    if polys:
        thin = CANALS.get(cid, 9)
        g = shapely.unary_union(polys).buffer(-thin).buffer(thin).simplify(fine * 1.6)      # drops ditches and narrow canals
        for t in shapely.constrained_delaunay_triangles(shapely.make_valid(g).buffer(0)).geoms:
            v = [q(c) for c in t.exterior.coords[:3]]
            for c in v:
                if c not in seen: seen[c] = wn; wn += 1; varint(wb, zig(c[0] - px)); varint(wb, zig(c[1] - py)); px, py = c
                varint(wt, zig(seen[c] - prev)); prev = seen[c]
    data = {"id": cid, "name": name, "unit": U, "w": W, "h": H, "n": len(order), "m": len(E), "nodes": b64(out), "edges": b64(eb), "water": b64(wb), "waterTriangles": b64(wt)}
    if not walk: data["speeds"] = b64(sb); data["limits"] = round(known / tot * 100)      # limits: the share of the streets, in percent, whose speed is a real limit
    s = json.dumps(data, ensure_ascii=False, separators=(",", ":")); open(f"cities/{cid}.json", "w", encoding="utf8").write(s)
    print(f"{cid:14} {len(order):6} junctions {len(E):6} streets {tot/1000:6.0f} km  {shape:6} bends  water {wn:5}  {len(s.encode())/1024:5.0f} KB", flush=True)
