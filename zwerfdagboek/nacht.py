#!/usr/bin/env python3
"""The start of a night. Run once from anywhere: python3 nacht.py
Fades threads that got no attention by 5% a night, puts faint ones to rest, and picks one old claim to check again.
Running it twice on the same day changes nothing."""
import datetime, json, pathlib, random, re, zoneinfo
R = pathlib.Path(__file__).resolve().parent
today = datetime.datetime.now(zoneinfo.ZoneInfo("Europe/Amsterdam")).date()
D = R / "draden.json"
d = json.loads(D.read_text())
nights = (today - datetime.date.fromisoformat(d["last_decay"])).days
if nights > 0:
    for t in d["threads"]:
        if t["status"] == "open":
            t["weight"] = round(t["weight"] * 0.95 ** nights)
            if t["weight"] < 50: t["status"] = "rust"
    d["last_decay"] = str(today)
    D.write_text(json.dumps(d, ensure_ascii=False, indent=1) + "\n")
sunday = today.weekday() == 6
print(f"Vandaag: {today}" + (" - ZONDAG: schrijf de zondagseditie in plaats van een tocht" if sunday else ""))
print("\nDraden:")
for t in sorted(d["threads"], key=lambda t: -t["weight"]):
    print(f"  {t['status']:5} {t['weight']:3}  {t['id']}: {t['title']} (laatst {t['last']})")
done = {(c["entry"], c["claim"]) for c in json.loads((R / "nagekeken.json").read_text())}
claims = []
for e in json.loads((R / "entries/index.json").read_text()):
    for p in (R / f"entries/{e['id']}.md").read_text().split("\n\n"):
        if p.startswith(("#", "!", "- ")): continue
        for m in re.finditer(r"[^.!?]*\]\(https://[^)\s]+\)[^.!?]*[.!?]", p):
            claims.append((e["id"], m[0].strip()))
random.seed(str(today))
if claims:
    e, c = random.choice(claims)
    print(f"\nKijk deze oude bewering na (uit {e}):\n  {c}")
print("\nEerder nagekeken: " + (", ".join(f"{e}: {c}" for e, c in sorted(done)) or "niets"))
