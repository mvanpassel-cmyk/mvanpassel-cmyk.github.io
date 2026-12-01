# Monthly refresh: good-practice portals and the Risk Radar register

Run once a month by a scheduled Claude session (around the 8th). Nothing here calls
a paid API: the work is done in the session itself. Takes one session; if it runs
long, finish the portals you started and leave the rest for next month rather than
committing half-checked entries.

## 1. Good-practice portals

Portals: `jee-`, `ihr-benchmarks-`, `spar-`, `ianphi-`, `tracss-`, `woah-pvs-`,
`climate-health-` and `phepa-good-practices`. Data lives in each portal's `data/`
folder (`literature.json` has `meta` and `sources`; PHEPA keeps its findings in
`phepa.json`, JEE in `practices.json` and `solutions.json`).

For each portal:

1. Find what was published since the portal's last data commit
   (`git log -1 --format=%ci -- <portal>/data`): peer-reviewed studies, after-action
   reviews, WHO/ECDC/WOAH/IANPHI case studies and country reports that describe
   **what a country actually did** to build a capacity. New JEE, PHEPA, SPAR or PVS
   reports count too. Favour thin topics (the ones with the fewest good practices).
2. Open every source before adding it. Add only sources whose page you have read:
   working `https` link (a DOI where there is one), correct title, authors, year
   and the capacity or indicator it belongs to.
3. Write the `takeaway` yourself, in one or two plain sentences about what was done
   and what came of it. Never paste an abstract or long passages from the source.
4. Follow the exact field names and id style of the existing entries in that file.
5. Good practices come first on these portals: prefer an entry a reader can learn
   from over another framework document.

Then run `python3 .github/scripts/check-data.py` and fix every error.

## 2. Risk Radar register

`risk-radar/data/risks.json` is the hand-curated register; the weekly pipeline only
detects publications. Once a month:

1. Look for institutional risk assessments published since `generated`: WEF, UN,
   IMF, ECB, World Bank, OECD, WMO, UNEP, UNDRR, FAO/WFP, WHO, ECDC, EFSA, ENISA,
   NCTV, SIPRI, ACLED and the like. Also read the unreviewed detected items in
   `data/signals.json` since that date.
2. Add each finding as an assessment on the existing risk id (new risks only when
   nothing fits), with the source's own rating in `rating.native`, numbers in their
   original units, `verification` stating what you checked, and quotes of at most
   a short sentence. Register any new source in `data/sources.json`.
3. Add a line per new report to `data/curated-signals.json`.
4. Set `generated` in `risks.json` to today, then run
   `python3 -m unittest discover -s risk-radar/tests` and
   `python3 risk-radar/pipeline/analysis.py`.

## 3. Finish

Commit with a message listing what was added per portal, rebase on `origin/main`
(the bots push often) and push. Then report in one short message: how many sources
per portal, which Risk Radar risks changed, and anything you could not verify.
