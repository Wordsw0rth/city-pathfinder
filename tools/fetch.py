"""Downloads streets and water for each city from the Overture Maps open data on S3.
   python tools/fetch.py OUT_DIR [CITY ...]       (needs pyarrow)"""
import sys, os, pyarrow as pa, pyarrow.fs as fs, pyarrow.parquet as pq, pyarrow.compute as pc
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlparse
from cities import CITIES, box
OUT = sys.argv[1]; CITIES = {k: v for k, v in CITIES.items() if len(sys.argv) < 3 or k in sys.argv[2:]}; REL = "2026-12-16.0"
kw = {}
if os.environ.get("HTTPS_PROXY"):
    u = urlparse(os.environ["HTTPS_PROXY"]); kw["proxy_options"] = {"scheme": "http", "host": u.hostname, "port": u.port, **({"username": u.username, "password": u.password} if u.username else {})}
s3 = fs.S3FileSystem(anonymous=True, region="us-west-2", **kw)
SETS = {"segment": ("theme=transportation/type=segment", ["geometry", "bbox", "class", "subtype", "subclass", "connectors", "access_restrictions", "speed_limits"]),
        "water": ("theme=base/type=water", ["geometry", "bbox", "class", "subtype"])}
def hits(st, b):
    x0, y0, x1, y1 = b; return not (st["xmax"] < x0 or st["xmin"] > x1 or st["ymax"] < y0 or st["ymin"] > y1)
def footer(f):
    md = pq.ParquetFile(s3.open_input_file(f)).metadata; names = [md.schema.column(i).path for i in range(md.num_columns)]
    ix = {k: names.index("bbox." + k) for k in ("xmin", "xmax", "ymin", "ymax")}; out = []
    for g in range(md.num_row_groups):
        rg = md.row_group(g); s = {k: rg.column(i).statistics for k, i in ix.items()}
        out.append((g, {"xmin": s["xmin"].min, "ymin": s["ymin"].min, "xmax": s["xmax"].max, "ymax": s["ymax"].max}))
    return f, out
for kind, (path, cols) in SETS.items():
    files = [f.path for f in s3.get_file_info(fs.FileSelector(f"overturemaps-us-west-2/release/{REL}/{path}")) if f.size]
    print(kind, len(files), "files", flush=True)
    with ThreadPoolExecutor(24) as ex: feet = list(ex.map(footer, files))
    jobs = [(c, f, [g for g, st in gs if hits(st, box(CITIES[c]))]) for c in CITIES for f, gs in feet]; jobs = [j for j in jobs if j[2]]
    print(kind, len(jobs), "reads", sum(len(j[2]) for j in jobs), "row groups", flush=True)
    def read(j):
        c, f, gs = j; x0, y0, x1, y1 = box(CITIES[c]); parts = []
        for g in gs:
            t = pq.ParquetFile(s3.open_input_file(f)).read_row_group(g, columns=cols); b = t["bbox"].combine_chunks()
            m = pc.and_(pc.and_(pc.less_equal(pc.struct_field(b, "xmin"), x1), pc.greater_equal(pc.struct_field(b, "xmax"), x0)), pc.and_(pc.less_equal(pc.struct_field(b, "ymin"), y1), pc.greater_equal(pc.struct_field(b, "ymax"), y0)))
            parts.append(t.filter(m))
        return c, pa.concat_tables(parts)
    with ThreadPoolExecutor(8) as ex: res = list(ex.map(read, jobs))
    for c in CITIES:
        ts = [t for k, t in res if k == c]
        if ts: t = pa.concat_tables(ts); pq.write_table(t, f"{OUT}/{c}-{kind}.parquet"); print(c, kind, t.num_rows, flush=True)
