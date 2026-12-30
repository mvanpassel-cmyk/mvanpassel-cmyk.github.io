#!/usr/bin/env python3
"""Wander first, read back later.
python3 nacht.py        before leaving: fades quiet threads by 5% a night and shows only what may be known now
python3 nacht.py terug  after the walk: which old entries to read, and one old claim to check again
Running either twice on the same day changes nothing."""
import datetime, json, pathlib, random, re, sys, zoneinfo
R = pathlib.Path(__file__).resolve().parent
today = datetime.datetime.now(zoneinfo.ZoneInfo("Europe/Amsterdam")).date()
entries = json.loads((R / "entries/index.json").read_text())
old = [e for e in entries if e["date"] < str(today)]
random.seed(str(today))
back = sys.argv[1:] == ["terug"]
if sys.argv[1:] and not back: sys.exit("Gebruik: python3 nacht.py [terug]")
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
month = sunday and (today + datetime.timedelta(days=7)).month != today.month
text = lambda e: (R / f"entries/{e['id']}.md").read_text()

if not back:
    print(f"Vandaag: {today}" + (" - LAATSTE ZONDAG VAN DE MAAND: schrijf het maandstuk" if month else " - ZONDAG: schrijf de zondagseditie in plaats van een tocht" if sunday else ""))
    print("\nTitels:")
    for e in entries: print(f"  {e['id']}: {e['title']}" + (f" (van {e['from']} naar {e['to']})" if e.get("from") else ""))
    print("\nDraden:")
    for t in sorted(d["threads"], key=lambda t: -t["weight"]):
        print(f"  {t['status']:5} {t['weight']:3}  {t['id']}: {t['title']} (laatst {t['last']})")
    paths = [l for e in old for l in text(e).split("### Paden die ik liet liggen")[-1].splitlines() if l.startswith("- ")]
    print("\nOude paden (mag, hoeft niet):")
    for l in random.sample(paths, min(3, len(paths))): print("  " + l)
    notes = re.split(r"^## ", (R / "NIEUWSGIERIG.md").read_text(), flags=re.M)
    for h in ("Naar buiten", "Proefje voor vannacht"):
        for n in notes:
            if n.startswith(h): print("\n" + n.strip())
    print("\nGa nu eerst zwerven. Daarna: python3 nacht.py terug")
    sys.exit()

print("Lees nu heel NIEUWSGIERIG.md en deze stukken:")
if month: read = old
elif sunday: read = [e for e in old if (today - datetime.date.fromisoformat(e["date"])).days <= 7]
else: read = old[:2] + random.sample(old[2:], min(1, len(old) - 2) if len(old) > 2 else 0)
for e in read: print(f"  entries/{e['id']}.md: {e['title']}")
done = {(c["entry"], c["claim"]) for c in json.loads((R / "nagekeken.json").read_text())}
claims = []
for e in old:
    for p in text(e).split("\n\n"):
        if p.startswith(("#", "!", "- ")): continue
        for m in re.finditer(r"(?:[^.!?\[]|\[[^\]]*\]\([^)\s]+\))+[.!?]", p):
            if "](https://" in m[0]: claims.append((e["id"], m[0].strip()))
if claims:
    e, c = random.choice(claims)
    print(f"\nKijk deze oude bewering na (uit {e}):\n  {c}")
print("\nEerder nagekeken: " + (", ".join(f"{e}: {c}" for e, c in sorted(done)) or "niets"))
