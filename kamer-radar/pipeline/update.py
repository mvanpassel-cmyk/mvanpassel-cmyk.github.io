"""Kamer-radar: haalt dagelijks Kamerzaken van VWS en van BHO (Buitenlandse Handel en
Ontwikkelingssamenwerking, BZ) uit de open data van de Tweede Kamer.

Bron: het Gegevensmagazijn (OData v4) van de Tweede Kamer, zonder sleutel.
Per profiel een hoofdbestand en een jaarbestand:
  VWS  kamer-radar/data/radar.json  + data/jaar.json
  BZ   kamer-radar/data/bz.json     + data/bz-jaar.json
Onderdelen per profiel:
  vragen        schriftelijke Kamervragen aan de bewindspersonen van het profiel
  brieven       Kamerbrieven (voortouwcommissie), met de stand van een schriftelijk overleg
  moties        moties in de dossiers van het profiel, met stemuitslag
  toezeggingen  openstaande en recent afgedane toezeggingen
  agenda        commissie- en plenaire activiteiten
  debatten      debatten waar het profiel direct bij betrokken is (laatste drie maanden + komende)
Elk item krijgt ook:
  beide         raakt VWS en BZ allebei (zelfde zaak bij beide, of mondiale gezondheid)
  geld          gaat over geld (budget, bijdragen, bezuinigingen); bedrag als het in de titel staat
  thema         (BZ) gezondheid, srgr, pppr, humanitair, handel
BZ krijgt daarnaast 'puls' (thema's per week, een jaar terug) en moties van een jaar in bz-jaar.json,
voor de themapuls en de fractiespiegel op de pagina.

Alleen standaardbibliotheek. Een profiel dat een leeg onderdeel terugkrijgt, wordt niet
overschreven; het andere profiel gaat gewoon door.
"""
import datetime as dt
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

API = "https://gegevensmagazijn.tweedekamer.nl/OData/v4/2.0/"
HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data")

TODAY = dt.date.today()
VRAGEN_DAGEN = 120      # vragen en brieven van de afgelopen vier maanden (hoofdbestand)
ARCHIEF_DAGEN = 366     # terugkijken: het afgelopen jaar (jaarbestand)
MOTIES_DAGEN = 60       # moties in het hoofdbestand
AFGEDAAN_DAGEN = 60     # afgedane toezeggingen nog even laten zien
AGENDA_TERUG, AGENDA_VOORUIT = 14, 150
DEBATTEN_TERUG = 92     # debatten van de afgelopen drie maanden (tab Debatten)
PULS_WEKEN = 52

# Mondiale gezondheid: raakt VWS en BZ allebei.
MONDIAAL = re.compile(
    r"\bWHO\b|Wereldgezondheid|mondiale gezondheid|global health|pandemi|\bIHR\b|"
    r"Internationale Gezondheidsregeling|antimicrobi|antibioticaresist|ebola|mpox|"
    r"marburg|cholera|polio|malaria|tubercul|\bhiv\b|UNAIDS|Gavi|Global Fund|CEPI|"
    r"vogelgriep|zoön|one health|\bECDC\b|\bHERA\b|EU-Gezondheidsraad|uitbraak",
    re.I)

PROFIELEN = {
    "vws": {
        "naam": "VWS",
        "uit": "radar.json", "jaar": "jaar.json",
        # Bewindspersonen herkennen aan hun functie (namen wisselen per kabinet).
        "functie": re.compile(r"Volksgezondheid|Langdurige|Jeugd, Preventie|Maatschappelijke Zorg", re.I),
        "commissies": ["VWS"],
        "ministerie": "Volksgezondheid, Welzijn en Sport",
        "begroting": "XVI",
        "extra": MONDIAAL,                 # mondiale gezondheid ook meenemen als een ander ministerie het trekt
        "extra_zoek": ["WHO", "Wereldgezondheid", "pandemi", "mondiale gezondheid", "Gezondheidsregeling",
                       "antimicrobi", "antibiotica", "Gavi", "Global Fund", "UNAIDS", "CEPI", "ebola", "mpox"],
        "moties_jaar": True,               # een jaar moties, voor de fractiespiegel
        "themas": "vws",
    },
    "bz": {
        "naam": "BHO",
        "uit": "bz.json", "jaar": "bz-jaar.json",
        "functie": re.compile(r"Buitenlandse Handel|Ontwikkelingssamenwerking|Ontwikkelingshulp", re.I),
        "commissies": ["BHO", "BuHaOS"],
        "ministerie": "Buitenlandse Zaken",
        "begroting": "XVII",
        "extra": None,
        "extra_zoek": [],
        "moties_jaar": True,               # een jaar moties, voor de fractiespiegel
        "themas": "bz",
        # Humanitaire zaken die bij de minister van Buitenlandse Zaken liggen (Gaza, Soedan, UNRWA …)
        # horen er ook bij; ze krijgen het label 'via BuZa'.
        "buur": {"commissies": ["BUZA"], "begroting": "V",
                 "functie": re.compile(r"Buitenlandse Zaken", re.I)},
    },
}
HUMANITAIR_BUZA = re.compile(
    r"Gaza|humanit|noodhulp|noodsteun|\bUNRWA\b|\bOCHA\b|\bWFP\b|Wereldvoedselprogramma|hongersnood|"
    r"voedselonzekerheid|Rode Kruis|Soedan|Sudan|Jemen|Rohingya|vluchtelingenkamp|hulpkonvooi|hulpgoederen|"
    r"Palestijn|Westelijke Jordaanoever", re.I)
# Zo duidelijk humanitair dat een motie erbij hoort, in welk dossier ze ook staat (bv. Raad Buitenlandse Zaken).
HUMANITAIR_KERN = re.compile(
    r"Gaza|\bUNRWA\b|humanitaire (hulp|toegang|situatie|crisis|noodsituatie)|noodhulp|hongersnood|"
    r"Soedan|Sudan|Jemen|Rohingya", re.I)


def via_buza(P, tekst):
    return bool(P.get("buur") and HUMANITAIR_BUZA.search(tekst or ""))

# ---------------------------------------------------------------- thema's (BZ) en geld
THEMAS_BZ = {
    "gezondheid": re.compile(
        r"gezondheid|\bWHO\b|Wereldgezondheid|\bzorg\b|zorgstelsel|Gavi|Global Fund|Wereldfonds|UNAIDS|\bhiv\b|aids\b|"
        r"malaria|tubercul|vaccin|polio|cholera|ebola|mpox|marburg|antimicrobi|antibiotica|\bAMR\b|geneesmiddel|"
        r"medicijn|ziekenhui|ondervoeding|\bUNICEF\b|kindersterfte|moedersterfte|mentale|ggz|\bNTD", re.I),
    "srgr": re.compile(
        r"SRGR|SRHR|seksuele|reproductiev|abortus|anticonceptie|gezinsplanning|She ?Decides|\bUNFPA\b|\bIPPF\b|"
        r"genitale verminking|meisjesbesnijdenis|kindhuwelijk|LHBT|LGBT|gender|vrouwenrechten|rechten van vrouwen|"
        r"meisjes en vrouwen|vrouwen en meisjes|moedersterfte|seksueel geweld|Mexico City", re.I),
    "pppr": re.compile(
        r"pandemi|paraatheid|preparedness|\bIHR\b|Gezondheidsregeling|\bCEPI\b|Pandemic Fund|uitbraak|epidemie|"
        r"one health|zoön|vogelgriep|ebola|mpox|marburg|bioterror|biologische wapens|gezondheidsbeveiliging|"
        r"health security|\bHERA\b|\bECDC\b", re.I),
    "humanitair": re.compile(
        r"humanit|noodhulp|noodsteun|vluchteling|ontheemd|\bUNHCR\b|\bUNRWA\b|\bOCHA\b|\bWFP\b|Wereldvoedselprogramma|"
        r"hongersnood|honger\b|voedselonzekerheid|Rode Kruis|Dutch Relief Alliance|\bDRA\b|Gaza|Soedan|Sudan|Jemen|"
        r"Sahel|Rohingya|Haïti|Congo|crisisgebied|hulporganisatie|wederopbouw|ramp\b|aardbeving|overstroming|cycloon", re.I),
    "handel": re.compile(
        r"\bhandel(s\w*)?\b|\bexport|\bimport|douane|tarieven|heffingen|Mercosur|\bWTO\b|\binvester|exportkrediet|"
        r"Invest International|\bRVO\b|\bIMVO\b|due diligence|ketenverantwoordelijk|bedrijfsleven|\bondernem|"
        r"economische diplomatie|grondstoffen|exportcontrole|vrijhandel|\bCETA\b|\bCSDDD\b|wapenexport", re.I),
}
# Thema's aan de VWS-kant
THEMAS_VWS = {
    "mondiaal": MONDIAAL,
    "paraatheid": re.compile(
        r"pandemi|paraatheid|infectieziekte|uitbraak|\bGGD|publieke gezondheid|\bRIVM\b|vaccin|vogelgriep|"
        r"zoön|one health|\bIHR\b|crisisstructuur|antimicrobi|antibioticaresist|\bAMR\b|bevolkingsonderzoek", re.I),
    "preventie": re.compile(
        r"preventie|\broken|rookverbod|tabak|vape|vapen|e-sigaret|nicotine|alcohol|overgewicht|obesitas|suiker|"
        r"leefstijl|drugs|verslaving|gokken|\bsport|bewegen|gezonde (schoolkantine|voeding)|valpreventie", re.I),
    "stelsel": re.compile(
        r"zorgverzeker|eigen risico|zorgpremie|basispakket|ziekenhui|huisarts|\bNZa\b|wachttijd|wachtlijst|"
        r"zorgkosten|zorgaanbieder|acute zorg|spoedeisende|ambulance|zorgpersoneel|arbeidsmarkt|personeelstekort|"
        r"medisch-specialist|beschikbaarheidsbijdrage|IGJ|Integraal Zorgakkoord|\bIZA\b|\bAZWA\b|zorgfraude", re.I),
    "langdurig": re.compile(
        r"ouderen|verpleeghui|\bWlz\b|langdurige zorg|wijkverpleging|mantelzorg|dementie|\bWmo\b|gehandicapt|"
        r"thuiszorg|zorgwoning|huishoudelijke hulp|persoonsgebonden budget|\bpgb\b|levenseinde", re.I),
    "jeugd": re.compile(
        r"jeugd|kinderen|\bggz\b|mentale|psychisch|psychiatr|eetstoorni|wachtlijst ggz|kinderopvang|"
        r"zwanger|geboortezorg|kraamzorg", re.I),
    "geneesmiddelen": re.compile(
        r"geneesmiddel|medicijn|apothe|hulpmiddel|medische technologie|\bCBG\b|\bEMA\b|biosimilar|"
        r"farma|vaccinproductie|medische producten|weesgeneesmiddel", re.I),
}
THEMA_SETS = {"bz": THEMAS_BZ, "vws": THEMAS_VWS}

GELD = re.compile(
    r"€|\beuro\b|miljoen|miljard|\bbudget|begroting|bezuinig|\bbijdrage|financier|\bmiddelen\b|\bfonds|\bfund\b|"
    r"\bHGIS\b|\bODA\b|0,7 ?%|subsidie|kasschuif|\bkorting(en)?\b|uitgaven|onderuitputting|garantie|exportkrediet|"
    r"suppletoire|voorjaarsnota|najaarsnota|ontwikkelingsbudget|kortingen", re.I)
BEDRAG = re.compile(
    r"(?:€|EUR)\s?(\d[\d.,]*)\s?(miljoen|miljard|mln|mld|mrd)?|(\d[\d.,]*)\s?(miljoen|miljard|mln|mld|mrd)\s?(?:euro|€)?",
    re.I)


def bedrag(s):
    """Eerste bedrag in een titel, als '€ 50 mln'; anders None."""
    m = BEDRAG.search(s or "")
    if not m:
        return None
    n, eenheid = (m.group(1), m.group(2)) if m.group(1) else (m.group(3), m.group(4))
    if not eenheid and not m.group(1):
        return None
    e = {"miljoen": "mln", "mln": "mln", "miljard": "mld", "mld": "mld", "mrd": "mld"}.get((eenheid or "").lower(), "")
    return f"€ {n.rstrip('.,')}{' ' + e if e else ''}"


def get(entity, params, limit=None):
    """Alle pagina's van een OData-query (max 250 per pagina)."""
    out, skip = [], 0
    while True:
        q = dict(params, **{"$top": "250", "$skip": str(skip)})
        url = API + entity + "?" + urllib.parse.urlencode(q, quote_via=urllib.parse.quote)
        for attempt in range(4):
            try:
                with urllib.request.urlopen(url, timeout=120) as r:
                    data = json.load(r)
                break
            except Exception as e:  # netwerkhik: even wachten en opnieuw
                if attempt == 3:
                    raise
                print(f"  opnieuw ({e})", file=sys.stderr)
                time.sleep(5 * (attempt + 1))
        out += data["value"]
        if len(data["value"]) < 250 or (limit and len(out) >= limit):
            return out
        skip += 250


def d(s):
    """ISO-datum (yyyy-mm-dd) of None; '0001-01-01' betekent 'geen'."""
    if not s or s.startswith("0001"):
        return None
    return s[:10]


def iso(n_days):
    return (TODAY + dt.timedelta(days=n_days)).isoformat()


def personen(actors, rollen):
    sel = [a for a in actors if a.get("Relatie") in rollen and not a.get("Verwijderd")]
    sel.sort(key=lambda a: rollen.index(a["Relatie"]))  # indiener eerst
    return [{"naam": a.get("ActorNaam"), "fractie": a.get("ActorFractie")} for a in sel]


def kort_functie(f):
    if not f:
        return ""
    f = f[0].upper() + f[1:]
    return (f.replace("Volksgezondheid, Welzijn en Sport", "VWS")
             .replace("Buitenlandse Handel en Ontwikkelingshulp", "BHO")
             .replace("Buitenlandse Handel en Ontwikkelingssamenwerking", "BHO"))


def voortouw_filter(P, pad="a"):
    """OData-voorwaarde: voortouwcommissie is een van de commissies van het profiel."""
    alts = " or ".join(f"{pad}/ActorAfkorting eq '{c}'" for c in P["commissies"])
    return f"ZaakActor/any({pad}: {pad}/Relatie eq 'Voortouwcommissie' and ({alts}))"


def extra(P, s):
    return bool(P["extra"] and P["extra"].search(s or ""))


# ---------------------------------------------------------------- Kamervragen
def vragen(P, dagen=ARCHIEF_DAGEN):
    rows = get("Zaak", {
        "$filter": f"Soort eq 'Schriftelijke vragen' and Verwijderd eq false and GestartOp ge {iso(-dagen)}",
        "$select": "Id,Nummer,Onderwerp,GestartOp,Afgedaan",
        "$orderby": "GestartOp desc",
        "$expand": "ZaakActor($select=ActorNaam,ActorFractie,Functie,Relatie,Verwijderd),"
                   "Document($select=Soort,DocumentNummer,Datum,Verwijderd)",
    })
    res = []
    for z in rows:
        gericht = [a for a in z["ZaakActor"] if a["Relatie"] == "Gericht aan" and not a["Verwijderd"]]
        eigen = any(P["functie"].search(a.get("Functie") or "") for a in gericht)
        buza = (not eigen and via_buza(P, z["Onderwerp"])
                and any(P["buur"]["functie"].search(a.get("Functie") or "") for a in gericht))
        if not (eigen or buza or extra(P, z["Onderwerp"])):
            continue
        docs = [x for x in z["Document"] if not x["Verwijderd"]]
        vraagdoc = next((x for x in docs if x["Soort"] == "Schriftelijke vragen"), None)
        antw = sorted((x for x in docs if x["Soort"].startswith("Antwoord schriftelijke vragen")),
                      key=lambda x: x["Datum"] or "")
        uitstel = sorted((x for x in docs if "uitstel" in x["Soort"].lower()), key=lambda x: x["Datum"] or "")
        start = d(z["GestartOp"])
        termijn = (dt.date.fromisoformat(start) + dt.timedelta(days=21)).isoformat() if start else None
        if antw:
            status = "beantwoord"
        elif uitstel:
            status = "uitstel"
        else:
            status = "open"
        res.append({
            "nr": z["Nummer"],
            "did": vraagdoc["DocumentNummer"] if vraagdoc else None,
            "onderwerp": (z["Onderwerp"] or "").strip(),
            "datum": start,
            "termijn": termijn,
            "status": status,
            "antwoord": d(antw[-1]["Datum"]) if antw else None,
            "antwoordDid": antw[-1]["DocumentNummer"] if antw else None,
            "uitstel": d(uitstel[-1]["Datum"]) if uitstel else None,
            "indieners": personen(z["ZaakActor"], ("Indiener", "Medeindiener")),
            "gericht": sorted({kort_functie(a.get("Functie")) for a in gericht if a.get("Functie")}),
            "vws": eigen,          # (historische naam) gericht aan een bewindspersoon van dit profiel
            "mondiaal": bool(MONDIAAL.search(z["Onderwerp"] or "")),
            **({"buza": True} if buza else {}),
        })
    return res


# ---------------------------------------------------------------- dossiers van het profiel
GENERIEK = re.compile(r"Nota over de toestand|Voorjaarsnota|Najaarsnota|Kabinetsformatie|NAVO|"
                      r"begrotingsstaten|Jaarverslag en slotwet", re.I)
EIGEN_DOSSIER = re.compile(r"^(Wijziging|Voorstel van wet|Goedkeuring|Regels|Initiatiefnota|Evaluatie)", re.I)


def dossiers(P):
    """Kamerstukdossiers waarin het profiel de voortouwcommissie heeft (sinds 2024)."""
    zaken = get("Zaak", {
        "$filter": f"Verwijderd eq false and GestartOp ge 2024-01-01 and {voortouw_filter(P)}",
        "$select": "Id",
        "$expand": "Kamerstukdossier($select=Nummer,Toevoeging,Titel)",
    })
    tel, titel = {}, {}
    for z in zaken:
        for k in z["Kamerstukdossier"]:
            key = (k["Nummer"], k["Toevoeging"] or "")
            tel[key] = tel.get(key, 0) + 1
            titel[key] = k["Titel"] or ""
    keep, kandidaten = set(), []
    for key, n in tel.items():
        t = titel[key]
        if key[1] == P["begroting"]:             # eigen begroting en suppletoire wetten
            keep.add(key)
        elif GENERIEK.search(t):
            continue
        elif n >= 2 or EIGEN_DOSSIER.search(t):
            kandidaten.append(key)

    # Gedeelde dossiers eruit: het profiel moet een flink deel trekken.
    def aandeel(key):
        toev = "null" if not key[1] else "'" + key[1].replace("'", "''") + "'"
        url = API + "Zaak?" + urllib.parse.urlencode({
            "$filter": f"Verwijderd eq false and GestartOp ge 2024-01-01 and "
                       f"Kamerstukdossier/any(k: k/Nummer eq {key[0]} and k/Toevoeging eq {toev})",
            "$count": "true", "$top": "0"}, quote_via=urllib.parse.quote)
        for attempt in range(3):
            try:
                with urllib.request.urlopen(url, timeout=60) as r:
                    totaal = json.load(r)["@odata.count"]
                return key, tel[key] / max(totaal, 1)
            except Exception:
                time.sleep(3)
        return key, 1.0  # bij twijfel houden
    with ThreadPoolExecutor(max_workers=6) as ex:
        for key, share in ex.map(aandeel, kandidaten):
            if share >= 0.2:
                keep.add(key)
    return keep


# ---------------------------------------------------------------- Moties
UITSLAG = {
    "Stemmen - aangenomen": "aangenomen",
    "Stemmen - verworpen": "verworpen",
    "Stemmen - aangehouden": "aangehouden",
    "Stemmen - aangehouden (al tijdens debat)": "aangehouden",
    "Stemmen - ingetrokken": "ingetrokken",
    "Ingetrokken": "ingetrokken",
    "Stemmen - vervallen": "vervallen",
}


def motie_titel(s):
    """'Motie van het lid X c.s. over iets' -> 'iets'."""
    s = (s or "").strip()
    m = re.match(r"^(?:(?:Nader )?[Gg]ewijzigde )?[Mm]otie van (?:het lid|de leden) .+? over (.+)$", s)
    s = (m.group(1) if m else s).strip()
    return s[:1].upper() + s[1:]


def moties(P, doss, dagen=MOTIES_DAGEN, buur_doss=frozenset()):
    rows = get("Zaak", {
        "$filter": f"Soort eq 'Motie' and Verwijderd eq false and GestartOp ge {iso(-dagen)}",
        "$select": "Id,Nummer,Onderwerp,GestartOp,Kabinetsappreciatie",
        "$orderby": "GestartOp desc",
        "$expand": "ZaakActor($select=ActorNaam,ActorFractie,Relatie,Verwijderd),"
                   "Document($select=DocumentNummer,Soort,Verwijderd;$expand=Kamerstukdossier($select=Nummer,Toevoeging,Titel)),"
                   "Agendapunt($select=Id,Verwijderd;$expand=Activiteit($select=Nummer,Soort,Datum,Onderwerp)),"
                   "Besluit($select=BesluitSoort,StemmingsSoort,Status,Verwijderd;"
                   "$expand=Agendapunt($select=Id;$expand=Activiteit($select=Datum,Soort)),"
                   "Stemming($select=Soort,ActorFractie,FractieGrootte,Verwijderd))",
    })
    res = []
    for z in rows:
        docs = [x for x in z["Document"] if not x["Verwijderd"]]
        ksd = [k for x in docs for k in x["Kamerstukdossier"]]
        eigen = any((k["Nummer"], k["Toevoeging"] or "") in doss for k in ksd)
        deb0 = next((p["Activiteit"]["Onderwerp"] for p in z["Agendapunt"]
                     if p.get("Activiteit") and p["Activiteit"].get("Soort") != "Stemmingen"), "")
        buza = not eigen and bool(P.get("buur")) and (
            (any((k["Nummer"], k["Toevoeging"] or "") in buur_doss for k in ksd) and via_buza(P, f"{z['Onderwerp']} {deb0}"))
            or bool(HUMANITAIR_KERN.search(z["Onderwerp"] or "")))
        if not (eigen or buza or extra(P, z["Onderwerp"])):
            continue
        doc = next((x for x in docs if x["Soort"] and "otie" in x["Soort"]), docs[0] if docs else None)

        # Uitslag: het laatste besluit met een echte uitkomst
        uitslag, stemdatum, soort, voor, tegen = "ingediend", None, None, [], []
        best = None
        for b in z["Besluit"]:
            if b["Verwijderd"] or b["BesluitSoort"] not in UITSLAG:
                continue
            datum = ((b.get("Agendapunt") or {}).get("Activiteit") or {}).get("Datum") or ""
            if best is None or datum >= best[0]:
                best = (datum, b)
        if best:
            b = best[1]
            uitslag, stemdatum, soort = UITSLAG[b["BesluitSoort"]], d(best[0]), b["StemmingsSoort"]
            perfractie = {}
            for s in b["Stemming"]:
                if s["Verwijderd"] or not s["ActorFractie"]:
                    continue
                n = s["FractieGrootte"] if soort == "Met handopsteken" else 1
                f = perfractie.setdefault(s["ActorFractie"], {"Voor": 0, "Tegen": 0, "n": s["FractieGrootte"] or 0})
                if s["Soort"] in ("Voor", "Tegen"):
                    f[s["Soort"]] += n or 0
            for f, v in sorted(perfractie.items(), key=lambda x: -x[1]["n"]):
                if v["Voor"]:
                    voor.append([f, v["Voor"]])
                if v["Tegen"]:
                    tegen.append([f, v["Tegen"]])

        # Nog in stemming: agendapunt in een stemmingenactiviteit vandaag of later
        gepland = None
        if uitslag == "ingediend":
            for p in z["Agendapunt"]:
                a = p.get("Activiteit") or {}
                if not p["Verwijderd"] and a.get("Soort") == "Stemmingen" and d(a.get("Datum")) and d(a["Datum"]) >= TODAY.isoformat():
                    gepland = min(filter(None, [gepland, d(a["Datum"])]))
        deb = next((p["Activiteit"] for p in z["Agendapunt"]
                    if p.get("Activiteit") and p["Activiteit"].get("Soort") != "Stemmingen"), None)
        debat = deb["Onderwerp"] if deb else None

        k = ksd[0] if ksd else None
        res.append({
            "nr": z["Nummer"],
            "did": doc["DocumentNummer"] if doc else None,
            "onderwerp": motie_titel(z["Onderwerp"]),
            "volledig": (z["Onderwerp"] or "").strip(),
            "datum": d(z["GestartOp"]),
            "indieners": personen(z["ZaakActor"], ("Indiener", "Medeindiener")),
            "dossier": {"nr": k["Nummer"], "toev": k["Toevoeging"], "titel": k["Titel"]} if k else None,
            "debat": debat,
            "debatNr": deb.get("Nummer") if deb else None,
            "appreciatie": z["Kabinetsappreciatie"] if z["Kabinetsappreciatie"] not in (None, "Niet ingevuld") else None,
            "uitslag": uitslag,
            "stemdatum": stemdatum,
            "stemming": soort,
            "gepland": gepland,
            "voor": voor,
            "tegen": tegen,
            "vws": eigen,
            "mondiaal": bool(MONDIAAL.search(z["Onderwerp"] or "")),
            **({"buza": True} if buza else {}),
        })
    return res


# ---------------------------------------------------------------- Toezeggingen
def toezeggingen(P):
    rows = get("Toezegging", {
        "$filter": f"Verwijderd eq false and Ministerie eq '{P['ministerie']}' and "
                   f"(Status eq 'Openstaand' or Status eq 'Deels Afgedaan' or "
                   f"(Status eq 'Afgedaan' and GewijzigdOp ge {iso(-AFGEDAAN_DAGEN)}))",
        "$select": "Nummer,Tekst,Naam,Functie,Status,DatumNakoming,Aanmaakdatum,GewijzigdOp,ActiviteitNummer",
        "$orderby": "Aanmaakdatum desc",
        "$expand": "Activiteit($select=Nummer,Onderwerp,Datum,Soort)",
    })
    res = []
    for t in rows:
        # Bij BZ: alleen toezeggingen van de BHO-bewindspersoon, niet die van de minister van BuZa.
        buza = False
        if P["ministerie"] == "Buitenlandse Zaken" and not P["functie"].search(t.get("Functie") or ""):
            onderw = " ".join(a.get("Onderwerp") or "" for a in (t.get("Activiteit") or []))
            if not via_buza(P, f"{t['Tekst']} {onderw}"):
                continue
            buza = True
        acts = sorted(t.get("Activiteit") or [], key=lambda a: a.get("Datum") or "")
        a = acts[0] if acts else None
        naam = re.sub(r"\s+", " ", (t["Naam"] or "").replace(",,", ",")).strip(" ,")
        res.append({
            "nr": t["Nummer"],
            "tekst": re.sub(r"\s+", " ", t["Tekst"] or "").strip(),
            "wie": naam,
            "functie": kort_functie(t["Functie"]),
            "status": t["Status"],
            "deadline": d(t["DatumNakoming"]),
            "datum": d(t["Aanmaakdatum"]),
            "gewijzigd": d(t["GewijzigdOp"]),
            "debat": {"nr": a["Nummer"], "onderwerp": a["Onderwerp"], "datum": d(a["Datum"]), "soort": a["Soort"]} if a else None,
            "mondiaal": bool(MONDIAAL.search(t["Tekst"] or "")),
            **({"buza": True} if buza else {}),
        })
    return res


# ---------------------------------------------------------------- Kamerbrieven + schriftelijk overleg
SKIP_SOORT = {"Petitie", "Reservering", "Werkbezoek"}
KAMERSTUK_REF = re.compile(r"\(Kamerstuk(?:ken)? (\d+)(?:-([A-Z0-9]+))?-(\d+)\)")


def norm(s):
    return re.sub(r"\W+", " ", (s or "").lower()).strip()


def brieven(P, agenda_items, dagen=ARCHIEF_DAGEN):
    exp = ("Document($select=Soort,DocumentNummer,Datum,Volgnummer,Verwijderd;"
           "$expand=Kamerstukdossier($select=Nummer,Toevoeging,Titel)),"
           "Kamerstukdossier($select=Nummer,Toevoeging,Titel)")
    sel = "Id,Nummer,Onderwerp,GestartOp"
    basis = f"Verwijderd eq false and Soort eq 'Brief regering' and GestartOp ge {iso(-dagen)}"
    rows = get("Zaak", {"$filter": f"{basis} and {voortouw_filter(P)}",
                        "$select": sel, "$expand": exp, "$orderby": "GestartOp desc"})
    eigen_ids = {z["Id"] for z in rows}
    buza_ids = set()
    if P.get("buur"):
        buur = get("Zaak", {"$filter": f"{basis} and {voortouw_filter(P['buur'])}", "$select": sel, "$expand": exp})
        buur = [z for z in buur if z["Id"] not in eigen_ids and via_buza(P, z["Onderwerp"])]
        buza_ids = {z["Id"] for z in buur}
        rows += buur
    if P["extra_zoek"]:
        kw = " or ".join(f"contains(Onderwerp,'{k}')" for k in P["extra_zoek"])
        more = get("Zaak", {"$filter": f"{basis} and ({kw})", "$select": sel, "$expand": exp})
        rows += [z for z in more if z["Id"] not in eigen_ids and extra(P, z["Onderwerp"])]

    # Inbrengdata van schriftelijke overleggen uit de agenda (ook toekomstige), op onderwerp
    so_datum = {}
    for a in agenda_items:
        if a["soort"] == "Inbreng schriftelijk overleg":
            so_datum.setdefault(norm(a["onderwerp"]), []).append((a["datum"], a["nr"]))

    res, per_kamerstuk = [], {}
    for z in rows:
        docs = [x for x in z["Document"] if not x["Verwijderd"]]
        brief = next((x for x in docs if x["Soort"] == "Brief regering"), docs[0] if docs else None)
        k = (brief or {}).get("Kamerstukdossier") or z["Kamerstukdossier"]
        k = k[0] if k else None
        kamerstuk = None
        if k and brief and brief.get("Volgnummer"):
            kamerstuk = f"{k['Nummer']}{'-' + k['Toevoeging'] if k['Toevoeging'] else ''}-{brief['Volgnummer']}"
        inbreng = sorted((x for x in docs if x["Soort"] == "Inbreng verslag schriftelijk overleg"), key=lambda x: x["Datum"] or "")
        verslag = sorted((x for x in docs if x["Soort"] == "Verslag van een schriftelijk overleg"), key=lambda x: x["Datum"] or "")
        onderwerp = re.sub(r"\s+", " ", z["Onderwerp"] or "").strip()
        geplande = [x for x in so_datum.get(norm(onderwerp), [])]
        ref = KAMERSTUK_REF.search(onderwerp)
        item = {
            "nr": z["Nummer"],
            "did": brief["DocumentNummer"] if brief else None,
            "onderwerp": onderwerp,
            "datum": d(z["GestartOp"]),
            "dossier": {"nr": k["Nummer"], "toev": k["Toevoeging"], "titel": k["Titel"]} if k else None,
            "kamerstuk": kamerstuk,
            "inbreng": d(inbreng[-1]["Datum"]) if inbreng else (max(g[0] for g in geplande) if geplande else None),
            "inbrengDid": inbreng[-1]["DocumentNummer"] if inbreng else None,
            "inbrengAct": max(geplande)[1] if geplande else None,
            "antwoord": d(verslag[-1]["Datum"]) if verslag else None,
            "antwoordNr": z["Nummer"] if verslag else None,
            "antwoordDid": verslag[-1]["DocumentNummer"] if verslag else None,
            # Antwoorden op een SO komen vaak als aparte brief "Antwoorden op vragen commissie over … (Kamerstuk x-y)"
            "antwoordOp": "-".join(filter(None, ref.groups())) if ref and onderwerp.lower().startswith("antwoorden op vragen") else None,
            "vws": z["Id"] in eigen_ids,
            "mondiaal": bool(MONDIAAL.search(onderwerp)),
            **({"buza": True} if z["Id"] in buza_ids else {}),
        }
        res.append(item)
        if kamerstuk:
            per_kamerstuk[kamerstuk] = item
    # Koppel losse antwoordbrieven aan de oorspronkelijke brief
    for b in res:
        if b["antwoordOp"] and b["antwoordOp"] in per_kamerstuk:
            o = per_kamerstuk[b["antwoordOp"]]
            if not o["antwoord"] or (b["datum"] or "") > o["antwoord"]:
                o["antwoord"], o["antwoordNr"], o["antwoordDid"] = b["datum"], b["nr"], b["did"]
    for b in res:
        if b["antwoord"]:
            b["so"] = "beantwoord"
        elif b["inbreng"] and b["inbreng"] < TODAY.isoformat():
            b["so"] = "wacht"           # Kamer heeft vragen gesteld, kabinet moet nog antwoorden
        elif b["inbreng"]:
            b["so"] = "gepland"         # inbrengdatum ligt nog in de toekomst
        else:
            b["so"] = None
    res.sort(key=lambda b: (b["datum"] or "", b["nr"]), reverse=True)
    return res


# ---------------------------------------------------------------- Agenda
def plenair_eigen(P, a):
    """Een plenaire activiteit hoort bij het profiel als minstens de helft van de zaken erin het
    profiel als voortouw heeft (een begroting van een ander ministerie met één zaakje telt niet)."""
    zaken = list(a["Zaak"]) + [z for p in a["Agendapunt"] for z in p["Zaak"]]
    sets = [s for s in ({x["ActorAfkorting"] for x in z["ZaakActor"]} - {"TK", None} for z in zaken) if s]
    eigen = sum(bool(s & set(P["commissies"])) for s in sets)
    return bool(sets) and eigen / len(sets) >= 0.5


def agenda(P, terug=ARCHIEF_DAGEN):
    sel = "Id,Nummer,Soort,Onderwerp,Datum,Aanvangstijd,Eindtijd,Status,Besloten,DatumSoort,Locatie,Noot,Voortouwafkorting"
    van, tot = iso(-terug), iso(AGENDA_VOORUIT)
    vt_or = " or ".join(f"Voortouwafkorting eq '{c}'" for c in P["commissies"])
    commissie = get("Activiteit", {
        "$filter": f"Verwijderd eq false and Datum ge {van} and Datum lt {tot} and ({vt_or})",
        "$select": sel, "$orderby": "Datum",
    })
    buza_nrs = set()
    if P.get("buur"):
        bo = " or ".join(f"Voortouwafkorting eq '{c}'" for c in P["buur"]["commissies"])
        buur = get("Activiteit", {"$filter": f"Verwijderd eq false and Datum ge {van} and Datum lt {tot} and ({bo})",
                                  "$select": sel, "$orderby": "Datum"})
        buur = [a for a in buur if via_buza(P, a["Onderwerp"])]
        buza_nrs = {a["Nummer"] for a in buur}
        commissie += buur
    vt = "ZaakActor($select=ActorAfkorting;$filter=Relatie eq 'Voortouwcommissie')"
    plenair_alle = get("Activiteit", {
        "$filter": f"Verwijderd eq false and Datum ge {van} and Datum lt {tot} and startswith(Soort,'Plenair')",
        "$select": sel, "$orderby": "Datum",
        "$expand": f"Zaak($select=Id;$expand={vt}),Agendapunt($select=Id;$expand=Zaak($select=Id;$expand={vt}))",
    })
    plenair = []
    for a in plenair_alle:
        if plenair_eigen(P, a) or extra(P, a["Onderwerp"]):
            plenair.append(a)
        elif via_buza(P, a["Onderwerp"]):
            plenair.append(a); buza_nrs.add(a["Nummer"])
    res = []
    for a in commissie + plenair:
        if a["Soort"] in SKIP_SOORT:
            continue
        tijd = a["Aanvangstijd"][11:16] if a.get("Aanvangstijd") else None
        res.append({
            "nr": a["Nummer"],
            "soort": a["Soort"],
            "onderwerp": re.sub(r"\s+", " ", a["Onderwerp"] or "").strip(),
            "datum": d(a["Datum"]),
            "tijd": tijd if a.get("DatumSoort") == "Dag" else None,
            "eind": a["Eindtijd"][11:16] if a.get("Eindtijd") and a.get("DatumSoort") == "Dag" else None,
            "week": a.get("DatumSoort") == "Weeknummer",
            "status": a["Status"],
            "besloten": bool(a["Besloten"]),
            "locatie": a.get("Locatie"),
            "plenair": a["Soort"].startswith("Plenair"),
            "mondiaal": bool(MONDIAAL.search(a["Onderwerp"] or "")),
            **({"buza": True} if a["Nummer"] in buza_nrs else {}),
        })
    res.sort(key=lambda x: (x["datum"] or "", x["tijd"] or "99"))
    return res


def debat_status(onderwerp, status):
    """De Kamer zet 'geannuleerd' of 'uitgesteld' soms alleen in de titel, terwijl de status Uitgevoerd blijft."""
    if re.search(r"geannuleerd", onderwerp, re.I):
        return "Geannuleerd"
    if re.search(r"uitgesteld|verplaatst", onderwerp, re.I) and status != "Geannuleerd":
        return "Verplaatst"
    return status


def debatten(P, terug=DEBATTEN_TERUG):
    """Alle debatten waar het profiel direct bij betrokken is: zijn commissie heeft het voortouw,
    een bewindspersoon van het profiel doet mee (ook bij debatten van andere commissies,
    tweeminutendebatten, begroting, vragenuur), of bij plenaire debatten hoort minstens de helft
    van de zaken bij het profiel. Geen overleggen, briefings of procedures."""
    sel = "Id,Nummer,Soort,Onderwerp,Datum,Aanvangstijd,Eindtijd,Status,Besloten,DatumSoort,Locatie,Voortouwafkorting"
    van, tot = iso(-terug), iso(AGENDA_VOORUIT)
    basis = f"Verwijderd eq false and Datum ge {van} and Datum lt {tot}"
    actor = "ActiviteitActor($select=Relatie,Functie,ActorNaam,Verwijderd)"
    commissie = get("Activiteit", {
        "$filter": basis + " and (Soort eq 'Commissiedebat' or Soort eq 'Wetgevingsoverleg' or Soort eq 'Notaoverleg' or Soort eq 'Vragenuur')",
        "$select": sel, "$orderby": "Datum", "$expand": actor,
    })
    vt = "ZaakActor($select=ActorAfkorting;$filter=Relatie eq 'Voortouwcommissie')"
    plenair = get("Activiteit", {
        "$filter": basis + " and startswith(Soort,'Plenair debat')",
        "$select": sel, "$orderby": "Datum",
        "$expand": f"{actor},Zaak($select=Id;$expand={vt}),Agendapunt($select=Id;$expand=Zaak($select=Id;$expand={vt}))",
    })
    res = []
    for a in commissie + plenair:
        mins = []
        for x in a["ActiviteitActor"]:
            if (not x.get("Verwijderd") and x["Relatie"] == "Bewindspersoon c.a."
                    and P["functie"].search(x["Functie"] or "") and x["ActorNaam"] not in mins):
                mins.append(x["ActorNaam"])
        voortouw = a.get("Voortouwafkorting")
        via = None
        if voortouw in P["commissies"]:
            via = "voortouw"
        elif mins:
            via = "bewindspersoon"
        elif a["Soort"].startswith("Plenair") and plenair_eigen(P, a):
            via = "zaken"
        if not via and extra(P, a["Onderwerp"]):
            via = "onderwerp"
        if not via and via_buza(P, a["Onderwerp"]) and (
                voortouw in P["buur"]["commissies"] or a["Soort"].startswith("Plenair")):
            via = "buza"
        if not via:
            continue
        onderwerp = re.sub(r"\s+", " ", a["Onderwerp"] or "").strip()
        dag = a.get("DatumSoort") == "Dag"
        res.append({
            "nr": a["Nummer"],
            "soort": a["Soort"],
            "onderwerp": onderwerp,
            "datum": d(a["Datum"]),
            "tijd": a["Aanvangstijd"][11:16] if a.get("Aanvangstijd") and dag else None,
            "eind": a["Eindtijd"][11:16] if a.get("Eindtijd") and dag else None,
            "week": not dag,
            "status": debat_status(onderwerp, a["Status"]),
            "besloten": bool(a["Besloten"]),
            "plenair": a["Soort"].startswith("Plenair") or a["Soort"] == "Vragenuur",
            "commissie": voortouw if voortouw and voortouw != "TK" else None,
            "via": via,
            "bewindspersonen": mins,
            "mondiaal": bool(MONDIAAL.search(onderwerp)),
            **({"buza": True} if via == "buza" else {}),
        })
    res.sort(key=lambda x: (x["datum"] or "", x["tijd"] or "99", x["nr"]))
    return res


def koppel_debatten(deb, moties_, toez):
    """Per debat: aantal moties en toezeggingen dat eruit voortkwam."""
    m, t = {}, {}
    for x in moties_:
        if x.get("debatNr"):
            m[x["debatNr"]] = m.get(x["debatNr"], 0) + 1
    for x in toez:
        if x.get("debat"):
            t[x["debat"]["nr"]] = t.get(x["debat"]["nr"], 0) + 1
    for a in deb:
        a["moties"] = m.get(a["nr"], 0)
        a["toezeggingen"] = t.get(a["nr"], 0)


# ---------------------------------------------------------------- verrijken: thema, geld, beide
# De naam van ministerie en commissie zegt niets over het thema ("Begroting Buitenlandse Handel en …").
NAAM_BHO = re.compile(r"(Buitenlandse )?Handel en Ontwikkelings(samenwerking|hulp)|"
                      r"Volksgezondheid, Welzijn en Sport|Jeugd, Preventie en Sport|Langdurige Zorg, Jeugd en Sport", re.I)


def teksten(soort, x):
    """(tekst voor thema's, tekst voor geld) per soort item."""
    if soort == "moties":
        return " ".join(filter(None, [x["volledig"], x.get("debat")])), x["volledig"]
    if soort == "toezeggingen":
        return " ".join(filter(None, [x["tekst"], (x.get("debat") or {}).get("onderwerp")])), x["tekst"]
    if soort == "brieven":
        return " ".join(filter(None, [x["onderwerp"], (x.get("dossier") or {}).get("titel")])), x["onderwerp"]
    return x["onderwerp"], x["onderwerp"]


def verrijk(P, out):
    for soort in ("vragen", "brieven", "moties", "toezeggingen", "agenda", "debatten"):
        for x in out[soort]:
            t_thema, t_geld = teksten(soort, x)
            t_thema = NAAM_BHO.sub(" ", t_thema or "")
            if P["themas"]:
                x["thema"] = [k for k, r in THEMA_SETS[P["themas"]].items() if r.search(t_thema)]
            if soort not in ("agenda", "debatten") and GELD.search(t_geld or ""):
                x["geld"] = bedrag(t_geld) or True


def markeer_beide(alle):
    """'beide' = dezelfde zaak staat bij VWS en BZ, of het gaat over mondiale gezondheid."""
    nrs = {p: {s: {x["nr"] for x in out[s]} for s in out if isinstance(out[s], list)} for p, out in alle.items()}
    for p, out in alle.items():
        ander = [q for q in alle if q != p]
        for s, xs in out.items():
            if not isinstance(xs, list):
                continue
            for x in xs:
                if x.get("mondiaal") or any(x["nr"] in nrs[q].get(s, ()) for q in ander):
                    x["beide"] = True


def maandag(iso_s):
    dd = dt.date.fromisoformat(iso_s)
    return (dd - dt.timedelta(days=dd.weekday())).isoformat()


def puls(P, out):
    """Thema's per week, een jaar terug: aantal vragen, moties, brieven en toezeggingen."""
    deze = maandag(TODAY.isoformat())
    weken = [(dt.date.fromisoformat(deze) - dt.timedelta(weeks=i)).isoformat() for i in range(PULS_WEKEN - 1, -1, -1)]
    idx = {w: i for i, w in enumerate(weken)}
    rijen = {k: {s: [0] * len(weken) for s in "vmbt"} for k in list(THEMA_SETS[P["themas"]]) + ["geld", "beide"]}
    for soort, s in (("vragen", "v"), ("moties", "m"), ("brieven", "b"), ("toezeggingen", "t")):
        for x in out[soort]:
            if not x.get("datum"):
                continue
            i = idx.get(maandag(x["datum"]))
            if i is None:
                continue
            for k in x.get("thema", []):
                rijen[k][s][i] += 1
            if x.get("geld"):
                rijen["geld"][s][i] += 1
            if x.get("beide"):
                rijen["beide"][s][i] += 1
    return {"weken": weken, "rijen": rijen}


# ---------------------------------------------------------------- hoofdprogramma
def haal(pid):
    P = PROFIELEN[pid]
    print(f"== {P['naam']} ==")
    doss = dossiers(P)
    print(f"  {len(doss)} dossiers")
    buur_doss = frozenset()
    if P.get("buur"):
        buur_doss = frozenset(dossiers(P["buur"])) - doss
        print(f"  {len(buur_doss)} BuZa-dossiers (alleen humanitaire zaken)")
    out = {"profiel": pid, "bijgewerkt": dt.datetime.now(dt.timezone.utc).isoformat(timespec="minutes"),
           "bron": "Gegevensmagazijn Tweede Kamer (open data)"}
    stappen = (("vragen", lambda: vragen(P)),
               ("moties", lambda: moties(P, doss, ARCHIEF_DAGEN if P["moties_jaar"] else MOTIES_DAGEN, buur_doss)),
               ("toezeggingen", lambda: toezeggingen(P)), ("agenda", lambda: agenda(P)),
               ("debatten", lambda: debatten(P)), ("brieven", lambda: brieven(P, out["agenda"])))
    for naam, fn in stappen:
        print(" ", naam + "…", end=" ", flush=True)
        out[naam] = fn()
        print(len(out[naam]))
        if not out[naam]:
            raise RuntimeError(f"Leeg resultaat voor {naam}")
    koppel_debatten(out["debatten"], out["moties"], out["toezeggingen"])
    verrijk(P, out)
    return out


def schrijf(pid, out):
    P = PROFIELEN[pid]
    # Het jaar gaat in een apart bestand, zodat de pagina snel opent; het hoofdbestand houdt
    # vier maanden vragen en brieven, twee maanden moties en de agenda vanaf twee weken terug.
    jaar = {"bijgewerkt": out["bijgewerkt"], "vanaf": iso(-ARCHIEF_DAGEN),
            "vragen": out["vragen"], "brieven": out["brieven"], "agenda": out["agenda"]}
    if P["moties_jaar"]:
        jaar["moties"] = out["moties"]
    if P["themas"]:
        out["puls"] = puls(P, out)
    recent = iso(-VRAGEN_DAGEN)
    hoofd = dict(out)
    hoofd["vragen"] = [v for v in out["vragen"] if (v["datum"] or "") >= recent]
    hoofd["brieven"] = [b for b in out["brieven"] if (b["datum"] or "") >= recent or b["so"] in ("wacht", "gepland")]
    hoofd["agenda"] = [a for a in out["agenda"] if (a["datum"] or "") >= iso(-AGENDA_TERUG)]
    hoofd["moties"] = [m for m in out["moties"] if (m["datum"] or "") >= iso(-MOTIES_DAGEN) or m["uitslag"] == "ingediend"]
    if P["moties_jaar"]:
        hoofd["motiesJaar"] = True
    os.makedirs(DATA, exist_ok=True)
    for naam, inhoud in ((P["uit"], hoofd), (P["jaar"], jaar)):
        with open(os.path.join(DATA, naam), "w", encoding="utf-8") as f:
            json.dump(inhoud, f, ensure_ascii=False, separators=(",", ":"))
    print(f"{P['naam']}: {os.path.getsize(os.path.join(DATA, P['uit'])) // 1024} kB hoofd, "
          f"{os.path.getsize(os.path.join(DATA, P['jaar'])) // 1024} kB jaar")


def main():
    t0 = time.time()
    keuze = sys.argv[1:] or list(PROFIELEN)
    alle, fout = {}, []
    for pid in keuze:
        try:
            alle[pid] = haal(pid)
        except Exception as e:
            print(f"!! {pid}: {e}; bestanden van {pid} niet overschreven", file=sys.stderr)
            fout.append(pid)
    # Voor 'beide' ook de bestaande bestanden van een profiel dat nu niet is opgehaald gebruiken.
    vergelijk = dict(alle)
    for pid, Q in PROFIELEN.items():
        if pid in vergelijk:
            continue
        try:
            ref = {}
            for naam in (Q["uit"], Q["jaar"]):
                with open(os.path.join(DATA, naam), encoding="utf-8") as f:
                    for k, v in json.load(f).items():
                        if isinstance(v, list):
                            ref.setdefault(k, []).extend(v)
            vergelijk[pid] = ref
        except OSError:
            pass
    markeer_beide(vergelijk)
    for pid, out in alle.items():
        schrijf(pid, out)
    oud = os.path.join(DATA, "vragen-jaar.json")
    if os.path.exists(oud):
        os.remove(oud)
    print(f"Klaar in {time.time() - t0:.0f}s")
    if fout:
        sys.exit(1)


if __name__ == "__main__":
    main()
