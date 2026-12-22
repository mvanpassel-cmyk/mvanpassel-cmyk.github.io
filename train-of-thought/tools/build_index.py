"""Rebuild library/index.json from the starter lessons in library/*.json.

Run from the repo root:  python3 train-of-thought/tools/build_index.py
Checks each lesson against the format in STYLE.md and prints its spoken word count.
"""
import json, pathlib, re, sys

LIB = pathlib.Path(__file__).resolve().parent.parent / "library"
REQUIRED = ["id", "title", "subtitle", "topic", "level", "minutes", "language", "chapters", "takeaways", "glossary", "questions", "next", "sources"]

lessons, problems = [], []
for f in sorted(LIB.glob("*.json")):
    if f.name == "index.json":
        continue
    d = json.loads(f.read_text(encoding="utf-8"))
    missing = [k for k in REQUIRED if k not in d]
    if missing:
        problems.append(f"{f.name}: missing {missing}")
    if d.get("id") != f.stem:
        problems.append(f"{f.name}: id {d.get('id')!r} does not match the file name")
    words = sum(len(c.get("text", "").split()) for c in d.get("chapters", []))
    nums = {s.get("n") for s in d.get("sources", [])}
    for c in d.get("chapters", []):
        bad = [n for n in c.get("sources", []) if n not in nums]
        if bad:
            problems.append(f"{f.name}: chapter {c.get('title')!r} cites unknown sources {bad}")
        if re.search(r"\[\d+\]|https?://|^#|\*\*", c.get("text", ""), re.M):
            problems.append(f"{f.name}: chapter {c.get('title')!r} has markup, URLs or citation markers in the spoken text")
    lessons.append({
        "id": d["id"], "title": d["title"], "subtitle": d.get("subtitle", ""), "topic": d.get("topic", ""),
        "level": d.get("level", "informed"), "minutes": d.get("minutes", 25), "language": d.get("language", "en"),
        "chapters": len(d.get("chapters", [])), "words": words, "sources": len(d.get("sources", [])),
        "created": d.get("created", ""),
    })
    print(f"{d['id']:45s} {words:5d} words  {len(d.get('chapters', [])):d} chapters  {len(d.get('sources', [])):2d} sources")

(LIB / "index.json").write_text(json.dumps({"lessons": lessons}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
print(f"index.json: {len(lessons)} lessons")
if problems:
    print("\nProblems:\n  " + "\n  ".join(problems))
    sys.exit(1)
