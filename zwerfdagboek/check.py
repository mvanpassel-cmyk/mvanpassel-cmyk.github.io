#!/usr/bin/env python3
"""Checks the diary before a push: python3 zwerfdagboek/check.py"""
import json, pathlib, re, sys
root = pathlib.Path(__file__).parent
entries = json.loads((root / "entries/index.json").read_text())
bad = []
ids = [e["id"] for e in entries]
if len(set(ids)) != len(ids): bad.append("double id in index.json")
if [e["date"] for e in entries] != sorted((e["date"] for e in entries), reverse=True): bad.append("index.json is not newest first")
files = {p.stem for p in (root / "entries").glob("*.md")}
if files != set(ids): bad.append(f"index and files differ: {files ^ set(ids)}")
for e in entries:
    for k in ("id", "date", "title", "from", "to"):
        if not e.get(k): bad.append(f"{e.get('id')}: no {k}")
    if e["id"] not in files: continue
    t = (root / f"entries/{e['id']}.md").read_text()
    if re.search(r"^# ", t, re.M): bad.append(f"{e['id']}: no '# ' heading, the title comes from index.json")
    if "### Paden die ik liet liggen" not in t: bad.append(f"{e['id']}: no 'Paden die ik liet liggen'")
    for line in t.splitlines():
        if line.startswith("!["):
            m = re.fullmatch(r'!\[([^\]]+)\]\((img/[\w.-]+) "(.+)"\)', line)
            if not m: bad.append(f"{e['id']}: picture line not in the right form: {line[:80]}"); continue
            f = root / m[2]
            if not f.exists(): bad.append(f"{e['id']}: {m[2]} is missing")
            elif f.stat().st_size > 400_000: bad.append(f"{e['id']}: {m[2]} is over 400 kB")
            if "](https://" not in m[3]: bad.append(f"{e['id']}: {m[2]} has no credit link")
    if "](http://" in t: bad.append(f"{e['id']}: http link, use https")
    if len(re.findall(r"(?<!!)\]\(https://", t)) < 3: bad.append(f"{e['id']}: fewer than three sources")
n = len((root / "NIEUWSGIERIG.md").read_text().split())
if n > 700: bad.append(f"NIEUWSGIERIG.md has {n} words, keep it under 700")
print("\n".join(bad) if bad else f"OK, {len(entries)} entries"); sys.exit(bool(bad))
