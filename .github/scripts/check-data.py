#!/usr/bin/env python3
"""Lightweight integrity check for the good-practice portals and the NPHI map.

Checks only things that would silently break a page or mislabel evidence:
  - every data file parses as JSON
  - literature ids are unique and every source has title, url and type
  - a source's type is one the page knows how to label
  - cross-framework references (benchmark, SPAR, PHEPA, JEE ids) point to items that exist
  - NPHI map ids are unique and every entry has a source url and a checked date

No network, no dependencies. Run: python3 .github/scripts/check-data.py
Exit code 1 on errors; warnings are printed but do not fail.
"""
import json, pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
errors, warnings = [], []


def load(rel):
    p = ROOT / rel
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except Exception as e:  # noqa: BLE001
        errors.append(f"{rel}: cannot parse ({e})")
        return None


def err(msg): errors.append(msg)
def warn(msg): warnings.append(msg)


# ---- reference id sets -------------------------------------------------------
bench = load("ihr-benchmarks-good-practices/data/benchmarks.json")
spar = load("spar-good-practices/data/spar.json")
phepa = load("phepa-good-practices/data/phepa.json")
jee = load("jee-good-practices/data/jee-v3-framework.json")

BM = {b["id"] for b in bench["benchmarks"]} if bench else set()
SPAR_IND = {i["id"] for i in spar["indicators"]} if spar else set()
SPAR_CAP = {c["id"] for c in spar["caps"]} if spar else set()
PHEPA_CAP = {str(c["id"]) for c in phepa["capacities"]} if phepa else set()


def jee_ids(o, out):
    if isinstance(o, dict):
        i = o.get("id")
        if isinstance(i, str) and len(i) <= 6 and any(ch.isdigit() for ch in i):
            out.add(i)
        for v in o.values():
            jee_ids(v, out)
    elif isinstance(o, list):
        for v in o:
            jee_ids(v, out)
    return out


JEE = jee_ids(jee, set()) if jee else set()

# ---- literature files --------------------------------------------------------
LIT = [
    "ihr-benchmarks-good-practices/data/literature.json",
    "spar-good-practices/data/literature.json",
    "ianphi-good-practices/data/literature.json",
    "tracss-good-practices/data/literature.json",
    "woah-pvs-good-practices/data/literature.json",
    "climate-health-good-practices/data/literature.json",
]
# SPAR labels types with the IHR benchmark type list
ihr_types = (load(LIT[0]) or {}).get("meta", {}).get("types", {})

for rel in LIT:
    d = load(rel)
    if not d:
        continue
    types = d.get("meta", {}).get("types") or ihr_types
    seen = set()
    for s in d.get("sources", []):
        sid = s.get("id", "?")
        if sid in seen:
            err(f"{rel}: duplicate id {sid}")
        seen.add(sid)
        for f in ("title", "url", "type"):
            if not s.get(f):
                err(f"{rel}: {sid} missing {f}")
        if s.get("type") and s["type"] not in types:
            warn(f"{rel}: {sid} has type '{s['type']}' with no label")
        if "pr" in s and not isinstance(s["pr"], bool):
            err(f"{rel}: {sid} pr must be true/false")
        for b in s.get("bm", []) or []:
            if BM and b not in BM:
                err(f"{rel}: {sid} links unknown IHR benchmark {b}")
        for i in s.get("ind", []) or []:
            if SPAR_IND and i not in SPAR_IND:
                err(f"{rel}: {sid} links unknown SPAR indicator {i}")

# ---- cross-framework references in topic files -------------------------------


def walk_refs(rel, o):
    if isinstance(o, dict):
        for c in o.get("spar", []) if isinstance(o.get("spar"), list) else []:
            if str(c) not in SPAR_IND | SPAR_CAP:
                err(f"{rel}: unknown SPAR reference {c}")
        for c in o.get("phepa", []) if isinstance(o.get("phepa"), list) else []:
            if str(c) not in PHEPA_CAP:
                err(f"{rel}: unknown PHEPA capacity {c}")
        for c in o.get("jee", []) if isinstance(o.get("jee"), list) else []:
            if isinstance(c, str) and JEE and c not in JEE:
                warn(f"{rel}: JEE id {c} not found in v3 framework")
        for v in o.values():
            walk_refs(rel, v)
    elif isinstance(o, list):
        for v in o:
            walk_refs(rel, v)


for rel in [
    "ianphi-good-practices/data/ianphi.json",
    "tracss-good-practices/data/tracss-2025.json",
    "tracss-good-practices/data/tracss-2026.json",
    "woah-pvs-good-practices/data/data.json",
    "climate-health-good-practices/data/data.json",
    "spar-good-practices/data/spar.json",
    "ihr-benchmarks-good-practices/data/benchmarks.json",
    "phepa-good-practices/data/phepa.json",
]:
    d = load(rel)
    if d:
        walk_refs(rel, d)

if spar:
    for i in spar["indicators"]:
        for b in i.get("bm", []):
            if b not in BM:
                err(f"spar.json: {i['id']} links unknown IHR benchmark {b}")

# ---- NPHI map ----------------------------------------------------------------
nphi = load("nphi-map/projects.json")
if nphi:
    seen = set()
    for p in nphi["projects"]:
        pid = p.get("id", "?")
        if pid in seen:
            err(f"nphi-map: duplicate id {pid}")
        seen.add(pid)
        if not p.get("url"):
            err(f"nphi-map: {pid} has no source url")
        if not p.get("checked"):
            warn(f"nphi-map: {pid} has no checked date")

# ---- The Path to Least Resistance (AMR pledge tracker) ---------------------------------
zoi = load("path-to-least-resistance/data.json")
if zoi:
    st = {s["id"] for s in zoi["statuses"]}
    ms = {m["id"] for m in zoi["meetings"]}
    th = {t["id"] for t in zoi["threads"]}
    src = {s["id"] for s in zoi["sources"]}
    tg = {t["id"] for t in zoi["targets"]}
    seen = set()
    for a in zoi["ambitions"]:
        aid = a.get("id", "?")
        if aid in seen:
            err(f"path-to-least-resistance: duplicate id {aid}")
        seen.add(aid)
        if a.get("status") not in st:
            err(f"path-to-least-resistance: {aid} has unknown status {a.get('status')}")
        if a.get("m") not in ms:
            err(f"path-to-least-resistance: {aid} has unknown meeting {a.get('m')}")
        if a.get("thread") not in th:
            err(f"path-to-least-resistance: {aid} has unknown thread {a.get('thread')}")
        if a.get("target") and a["target"] not in tg:
            err(f"path-to-least-resistance: {aid} links unknown target {a['target']}")
        if not a.get("src"):
            err(f"path-to-least-resistance: {aid} has no source")
        for s in a.get("src", []):
            if s not in src:
                err(f"path-to-least-resistance: {aid} cites unknown source {s}")
    for key in ("targets", "wins", "gaps"):
        for x in zoi.get(key, []):
            for s in x.get("src", []):
                if s not in src:
                    err(f"path-to-least-resistance: {key} item cites unknown source {s}")
    for s in zoi["sources"]:
        if not s.get("url"):
            err(f"path-to-least-resistance: source {s['id']} has no url")
    # meetings sit in a forum and a unit (one disk on the plate); dates drive the timeline
    fo = {f["id"] for f in zoi.get("forums", [])}
    pooled = {u["id"] for u in zoi.get("units", [])}
    for m in zoi["meetings"]:
        mid = m.get("id", "?")
        if m.get("forum") not in fo:
            err(f"path-to-least-resistance: meeting {mid} has unknown forum {m.get('forum')}")
        if m.get("unit") not in pooled and m.get("unit") != mid:
            err(f"path-to-least-resistance: meeting {mid} has unknown unit {m.get('unit')}")
        if not re.match(r"^\d{4}-\d{2}-\d{2}$", str(m.get("start", ""))):
            err(f"path-to-least-resistance: meeting {mid} needs a start date (YYYY-MM-DD)")
        for s in m.get("noteSrc", []):
            if s not in src:
                err(f"path-to-least-resistance: meeting {mid} cites unknown source {s}")
        if m.get("silent") and any(a.get("m") == mid for a in zoi["ambitions"]):
            err(f"path-to-least-resistance: meeting {mid} is marked silent but has pledges")
    units = {m.get("unit") for m in zoi["meetings"]}
    if len(units) > 9:
        err(f"path-to-least-resistance: {len(units)} disks; the plate has room for 9")
    for p in zoi.get("planned", []):
        if p.get("forum") not in fo:
            err(f"path-to-least-resistance: planned meeting {p.get('where')} has unknown forum")
        for s in p.get("src", []):
            if s not in src:
                err(f"path-to-least-resistance: planned meeting {p.get('where')} cites unknown source {s}")
    for s in zoi["sources"]:
        if s.get("kind", "official") not in ("official", "data", "research", "ngo", "news"):
            err(f"path-to-least-resistance: source {s['id']} has odd kind {s.get('kind')}")
    eu = load("path-to-least-resistance/eu/data.json")
    eu_src = {s["id"] for s in eu["sources"]}
    for s in eu["sources"]:
        if s.get("kind", "official") not in ("official", "data", "research", "ngo", "news"):
            err(f"path-to-least-resistance/eu: source {s['id']} has odd kind {s.get('kind')}")
    seen_ids = set()
    for a in eu["ambitions"]:
        if a["id"] in seen_ids:
            err(f"path-to-least-resistance/eu: duplicate pledge id {a['id']}")
        seen_ids.add(a["id"])
        if a["status"] not in eu["status"]:
            err(f"path-to-least-resistance/eu: pledge {a['id']} has unknown status {a['status']}")
        if a["theme"] not in eu["themes"]:
            err(f"path-to-least-resistance/eu: pledge {a['id']} has unknown theme {a['theme']}")
        for s in a["src"]:
            if s not in eu_src:
                err(f"path-to-least-resistance/eu: pledge {a['id']} cites unknown source {s}")
        if not a.get("evidence"):
            err(f"path-to-least-resistance/eu: pledge {a['id']} has no evidence")
    for t in eu["targets"]:
        for s in t["src"]:
            if s not in eu_src:
                err(f"path-to-least-resistance/eu: target {t['id']} cites unknown source {s}")
        if t.get("mode") == "change" and t.get("tgtPct") is None:
            err(f"path-to-least-resistance/eu: target {t['id']} is in change mode but has no tgtPct")
        if t.get("mode") == "level" and (t.get("base") is None or t.get("target") is None):
            err(f"path-to-least-resistance/eu: target {t['id']} is in level mode but lacks base or target")
    for t in eu["timeline"]:
        for s in t["src"]:
            if s not in eu_src:
                err(f"path-to-least-resistance/eu: timeline entry {t['title']} cites unknown source {s}")
    if len(eu["countries"]) != 27:
        err(f"path-to-least-resistance/eu: expected 27 member states, found {len(eu['countries'])}")
    for c_ in eu["countries"]:
        if not re.fullmatch(r"[A-Z]{2}", c_["code"]):
            err(f"path-to-least-resistance/eu: odd country code {c_['code']}")
        for k in ("consT", "mrsaT", "ecoliT", "crkpT"):
            if c_.get(k) is None:
                err(f"path-to-least-resistance/eu: {c_['code']} has no {k}")
    for g in eu.get("websites", []):
        for w in g.get("items", []):
            if not str(w.get("url", "")).startswith("https://") or not w.get("name"):
                err(f"path-to-least-resistance/eu: website entry {w.get('name')} needs a name and an https url")

    for g in zoi.get("websites", []):
        for w in g.get("items", []):
            if not str(w.get("url", "")).startswith("https://") or not w.get("name"):
                err(f"path-to-least-resistance: website entry {w.get('name')} needs a name and an https url")
    for r in zoi.get("clubs", {}).get("rows", []):
        for k in ("rxh", "rxa", "agp"):
            if r.get(k) not in ("Yes", "No", ""):
                err(f"path-to-least-resistance: clubs row {r.get('country')} has odd {k} value {r.get(k)}")

# ---- Promises Made, Promises Kept (the short front page to the pledge tracker) --------------
pk = load("promises-kept/data.json")
if pk:
    where = "promises-kept"
    meets = {m["id"] for m in pk["meetings"]}
    groups = [g["id"] for g in pk["groups"]]
    pledges = {a["id"] for a in zoi["ambitions"]} if zoi else set()
    survey = load("tracss-good-practices/data/tracss-2026.json")
    questions = {q["id"] for q in survey["questions"]} if survey else set()
    cited = set()
    for t in pk["trails"]:
        if t["group"] not in groups:
            err(f"{where}: {t['id']} has unknown group {t['group']}")
        for x in t["steps"]:
            if x["m"] not in meets or x["lv"] not in (1, 2, 3, 4) or not x.get("t") or not x.get("ref"):
                err(f"{where}: {t['id']} has an incomplete step at {x.get('m')}")
        for x in t["src"]:
            cited.add(x)
            if x not in pk["sources"]:
                err(f"{where}: {t['id']} cites unknown source {x}")
        # every sentence needs a source marker: {id}, {tracss:2.3.a} for a survey question, or {own} for our own conclusion
        texts = [t["happened"]] + [m["note"] for m in t["meters"]] + ([t["line"]["note"]] if t.get("line") else [])
        for part in re.split(r"(?<=[.”}])\s+(?=[A-Z])", t["happened"]):
            if not re.search(r"\{\w+(:[\w.]+)?\}", part):
                err(f"{where}: {t['id']} has a sentence without a source: {part[:70]}")
        marks = re.findall(r"\{(\w+)(?::([\w.]+))?\}", " ".join(texts))
        for k, q in marks:
            if k != "own" and k not in t["src"]:
                err(f"{where}: {t['id']} marks source {k}, which is not in its list")
            if q and questions and q not in questions:
                err(f"{where}: {t['id']} points to survey question {q}, which does not exist")
        for k in t["src"]:
            if k not in [m[0] for m in marks]:
                err(f"{where}: {t['id']} lists source {k} without using it")
        for x in t["archive"]:
            if zoi and x not in pledges:
                err(f"{where}: {t['id']} links to pledge {x}, which is not in path-to-least-resistance")
    for k, x in pk["sources"].items():
        if not str(x.get("u", "")).startswith("https://"):
            err(f"{where}: source {k} has no https url")
        if k not in cited:
            warn(f"{where}: source {k} is not used")
    # the counts in the page's description must match the data
    n = {g: sum(t["group"] == g for t in pk["trails"]) for g in groups}
    line = f"{n['kept']} kept, {n['moving']} moving, {n['off']} off course"
    if line not in (ROOT / "promises-kept/index.html").read_text(encoding="utf-8"):
        err(f"{where}: index.html should say '{line}' in its description; also rerun make-share.py")
    # figures that both AMR pages show must be the same
    if zoi:
        old = {t["id"]: t["latest"]["v"] for t in zoi["targets"]}
        for trail, i, target in [("money", 0, "fundedNap"), ("money", 1, "money"), ("first-choice-antibiotics", 0, "access"),
                                 ("data-and-testing", 0, "glass"), ("data-and-testing", 1, "ast"), ("infection-prevention", 0, "ipc"),
                                 ("infection-prevention", 1, "wash"), ("growth-promoters", 0, "agp")]:
            t = next((t for t in pk["trails"] if t["id"] == trail), None)
            v = t["meters"][i]["v"] if t and len(t["meters"]) > i else None
            if v != old.get(target):
                err(f"{where}: {trail} shows {v}, path-to-least-resistance shows {old.get(target)} ({target})")

    # the timeline "Year by year": every promise in the full record that carries a date appears once, in its own year, with the same outcome
    if zoi and pk.get("timeline"):
        tl, rec = pk["timeline"], {a["id"]: a for a in zoi["ambitions"]}
        same = {"kept": ("delivered", "late"), "partly": ("partial",), "missed": ("failed",), "untraced": ("nodata",), "late": ("late",),
                "open": ("early",), "off": ("offtrack", "early"), "moving": ("partial", "early"), "on": ("ontrack", "early")}
        shown = []
        for d in tl["due"]:
            for i in d["ids"]:
                a = rec.get(i)
                if not a:
                    err(f"{where}: timeline {d['y']} names promise {i}, which is not in the full record")
                    continue
                if a["status"] not in same.get(d["s"], ()):
                    err(f"{where}: timeline calls {i} '{d['s']}', the full record says '{a['status']}'")
                if str(a["deadline"]) != str(d["y"]) and not (a["status"] == "late" and d["s"] == "kept"):
                    err(f"{where}: timeline puts {i} in {d['y']}, the full record says {a['deadline']}")
                if d["s"] != "late":
                    shown.append(i)
            if d.get("tr") and d["tr"] not in {t["id"] for t in pk["trails"]}:
                err(f"{where}: timeline {d['y']} points to promise '{d['tr']}', which is not on the page")
        dated = [a["id"] for a in zoi["ambitions"] if a.get("deadline")]
        if sorted(shown) != sorted(dated):
            err(f"{where}: timeline and full record differ on promises with a date: {sorted(set(shown) ^ set(dated)) or 'one is listed twice'}")
        for m in tl["meetings"]:
            mine = [a for a in zoi["ambitions"] if a["m"] == m["id"]]
            if m["n"] != len(mine) or m["d"] != sum(1 for a in mine if a.get("deadline")):
                err(f"{where}: timeline counts for {m['id']} do not match the full record")
        if {m["id"] for m in tl["meetings"]} != {a["m"] for a in zoi["ambitions"]}:
            err(f"{where}: timeline misses a meeting that has promises in the full record")
    if not (ROOT / "promises-kept/record/index.html").exists():
        err(f"{where}: record/index.html (the full record) is missing; the page links to it")

# ---------- progress views: JEE rounds, SPAR (own yearly score) and ten TrACSS rounds
jp, ja = load("jee-good-practices/data/progress.json"), load("jee-good-practices/data/assessments.json")
if jp and ja:
    where = "jee-good-practices/data/progress.json"
    known = {e: {i["id"] for i in ja["editions"][e]["indicators"]} for e in ja["editions"]}
    for new, (v1, v2) in jp["xwalk"].items():
        if new not in known["3"] or (v1 and v1 not in known["1"]) or v2 not in known["2"]:
            err(f"{where}: the pair {new} / {v1} / {v2} names an indicator that does not exist")
    for c in sorted({e["country"] for e in ja["evaluations"]}):
        if c not in jp["iso"]:
            err(f"{where}: no country code for {c}; its evaluations would be missing from the progress view")
    size = len(jp["spar"]["codes"]) * len(jp["spar"]["years"])
    for k, c in jp["spar"]["c"].items():
        if len(c["v"]) != size or not re.fullmatch(r"[0-5-]+", c["v"]):
            err(f"{where}: SPAR scores of {k} have the wrong length or a value outside 0-5")
    seen = set()
    for e in ja["evaluations"]:
        if (e["country"], e["year"], e["edition"]) in seen:
            err(f"jee-good-practices/data/assessments.json: {e['country']} {e['year']} is listed twice")
        seen.add((e["country"], e["year"], e["edition"]))
        for i, v in e["scores"].items():
            if i not in known[str(e["edition"])] or not 1 <= v[0] <= 5:
                err(f"jee-good-practices/data/assessments.json: {e['country']} {e['year']} has an unknown indicator or score: {i} {v}")
tp = load("tracss-good-practices/data/progress.json")
if tp:
    where = "tracss-good-practices/data/progress.json"
    for rel, y in (("tracss-good-practices/data/tracss-2026.json", 2026), ("tracss-good-practices/data/tracss-2025.json", 2025)):
        cur = load(rel); k = tp["years"].index(y); qs = {q["id"]: q for q in cur["questions"]}
        for i, q in enumerate(tp["q"]):
            for j, c in enumerate(cur["countries"]):
                a = qs[q["ids"][k]]["a"][j]
                want = qs[q["ids"][k]]["opts"][a][0] if a >= 0 and "|" in qs[q["ids"][k]]["opts"][a] else "-"
                got = tp["c"].get(c["iso"], {"s": ["-" * len(tp["years"])] * len(tp["q"])})["s"][i][k]
                if want != got:
                    err(f"{where}: {c['n']} {y}, {q['t']}: {got}, but {rel} says {want}")

for w in warnings:
    print("warning:", w)
for e in errors:
    print("ERROR:", e)
print(f"{len(errors)} errors, {len(warnings)} warnings")
sys.exit(1 if errors else 0)
