# Monthly register review

`data/risks.json` is the hand-curated register; the weekly pipeline only *detects*
publications (`data/signals.json`, labelled unreviewed). Once a month a scheduled
Claude session turns what was published into curated findings. Nothing here calls a
paid API.

1. Look for institutional risk assessments published since `generated` in
   `risks.json`: WEF, UN, IMF, ECB, World Bank, OECD, WMO, UNEP, UNDRR, FAO/WFP, WHO,
   ECDC, EFSA, ENISA, NCTV, SIPRI, ACLED and the like. Also read the items in
   `data/signals.json` detected since that date.
2. Open every source before using it. Add each finding as an assessment on the
   existing risk id (a new risk only when nothing fits; ids stay stable, titles and
   summaries may be updated), with the source's own rating in `rating.native`,
   numbers in their original units, `verification` saying what you checked, and a
   quote of at most one short sentence. Register any new source in
   `data/sources.json`.
3. Add one line per new report to `data/curated-signals.json` (one item per line,
   like the existing ones).
4. Set `generated` in `risks.json` to today, then run
   `python3 -m unittest discover -s risk-radar/tests` and
   `python3 risk-radar/pipeline/analysis.py` (validates and rewrites `derived.json`).
5. Commit, rebase on `origin/main` (the bots push often) and push.
