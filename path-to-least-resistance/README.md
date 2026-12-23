# The Path to Least Resistance

AMR promise tracker: every ambition from the global ministerial conferences on antimicrobial
resistance (The Hague 2014, Noordwijk 2019, Muscat 2022, Jeddah 2024, Abuja 2026), the two
UN General Assembly political declarations (2016, 2024) and the G7 (from 2015) and G20 (from 2016),
checked against the latest evidence.
Live: https://mvanpassel-cmyk.github.io/path-to-least-resistance/
(The old address, `/zone-of-inhibition/`, redirects here and keeps any `#` link.)

Single page (`index.html`) that renders everything from `data.json`. No build step, no libraries.
The same `data.json` also feeds [The full record](../promises-kept/record/), the second page of Promises Made, Promises Kept.

## The plate

The hero is a square agar plate with nine antibiotic disks, one per **unit**: a single meeting, or a
pooled series (all G7 meetings on one disk, all G20 meetings on another). Units are numbered by their
first meeting and laid out along a streak (row 1 left to right, row 2 right to left, row 3 left to
right), so the plate reads in date order. The clear zone around a disk is the share of its assessable
pledges (all but `early` and `nodata`) that are `delivered`, `late` or `ontrack`. S / I / R: 50% and
up, 25–49%, under 25%. A disk with nothing measurable shows "incubating". The grid has room for nine
disks; the data check fails if there are more.

## The timeline

One row per year from 2014 to the last deadline (2030). Left: meetings in date order (`start`), with
a "today" marker at `meta.checked`, and `planned` meetings for the years ahead. Right: pledges whose
`deadline` falls in that year. Meetings marked `silent` (a summit whose leaders made no AMR
commitment) show as dashed cards with their `note`.

## data.json

| key | what |
|---|---|
| `meta` | title, `checked` (YYYY-MM-DD), `checkedNote`, `nextCheck` |
| `statuses` | delivered, late, ontrack, partial, offtrack, failed, early, nodata |
| `forums` | ministerial, unga, g7, g20 (tag shown on the timeline) |
| `units` | the pooled disks (`g7`, `g20`) with their label, disk code, doc, who and blurb; single meetings are their own unit |
| `meetings` | every outcome document: `id`, `short`, `where`, `start` (YYYY-MM-DD), `date` (as written), `forum`, `unit`, `disk` (single meetings), `doc`, `docUrl`, `who`, `blurb`; optional `silent`, `upcoming`, `note`, `noteSrc[]` |
| `planned` | meetings already fixed for later years (`year`, `forum`, `where`, `label`, `src[]`), timeline only |
| `threads` | lines of promises used for the "Promises on repeat" grid |
| `ambitions` | `id`, `m` (meeting), `thread`, `text` (our paraphrase), `deadline`, `kind` (deadline / mechanism / target / general), `status`, `evidence`, `src[]`, optional `para` (UN paragraph), `ref` (place in another text, such as "commitment 5") and `target` (scoreboard id) |
| `targets` | the 2030 scoreboard: `scale`, `latest`, `target`, optional `target2`, `baseline`, `forecast`, `best`, `lowerBetter` |
| `wins`, `gaps` | the curated highlights |
| `tracss` | TrACSS series 2017–2026, our own tabulation of the published exports (shares of respondents) |
| `hosts` | host countries' TrACSS self-ratings, 2026 and 2025 |
| `clubs` | the 19 G20 countries in TrACSS: plan level in 2018–19 (the G20's 2018 deadline) and 2026, prescription laws for people and animals, growth-promoter law |
| `sources` | every source; every `src` refers to a `sources` id. `kind`: official, data, research, ngo or news, shown in the source list |
| `websites` | the "Key websites" section: groups of `name`, `url`, `what` |

`kind` drives the headline: dated process promises kept vs numerical targets on track.

## The EU companion page

`eu/` is a separate page with its own `data.json`, on the EU specifically: the six 2030 targets
(five from the 2023 Council Recommendation, one from Farm to Fork), the EU-level pledges behind them,
a table of all 27 member states against each country's own 2030 figure, a timeline to 2029 and the
same citation machinery as this page. It exists because the Netherlands holds the Council presidency
from July to December 2029, the same half-year as the next UN high-level meeting on AMR.

| Key in `eu/data.json` | What it holds |
| --- | --- |
| `targets` | the six 2030 targets. `mode: "level"` plots measured units (base, target); `mode: "change"` plots the percentage change ECDC publishes, with `tgtPct`, because ECDC revises the underlying baseline between editions |
| `ambitions` | EU-level pledges, same shape as the parent page: `id`, `theme`, `doc`, `status`, `evidence`, `src` |
| `countries` | 27 rows. Human consumption and its 2030 target, Access share, the three resistance indicators each with that country's own target, and veterinary sales |
| `timeline` | 2001 to 2030, one entry per event, each with sources |
| `websites`, `sources` | as on the parent page |

Veterinary figures need care: the per-country column is mg per kg of biomass, while the EU target is
mg per PCU. They are not the same basis, and the page says so.

## Citing

- Every pledge has a permalink: `#` plus its id (`#P6`, `#G7-4`). The page opens the ledger on that
  pledge and highlights it. Keep ids stable; add new ones rather than renumbering.
- "Copy citation" puts the full reference on the clipboard: pledge text, meeting, paragraph, status on
  `meta.checked`, the evidence and every source with its address.
- Sources used on the page are numbered in data order; `[n]` after each source link jumps to the list,
  and each list entry links back to the pledges that cite it (`#src-<id>`).

## G7 and G20

Leaders' declarations plus health and finance ministers' texts. Only commitments that can be checked
are kept; a year that only restated earlier lines gets no meeting entry. Recent summits with no AMR
commitment at all (G7 2025 and 2026, G20 2025 and 2026) are kept as `silent` meetings so the
silence shows on the timeline. To add a meeting: give it `forum` and `unit` (`g7` or `g20`), a `start`
date and its pledges with ids `G7-n` / `G20-n`.

## Updating

- `/promises-kept/` is the short front page to this record: 13 promises followed from text to text. It has
  its own `data.json` and links to pledge ids here, so change both together. `check-data.py` compares the
  figures the two pages share and the pledge ids it links to.
- The Abuja items (A1–A17) follow the adopted Compact of 8 December 2026. They stay `early` until there is
  something to measure; the first moment is the Secretary-General's report, due by September 2027.
- Each autumn when TrACSS is released: rerun the tabulation (shares of respondents; NAP levels were
  reworded in 2022 and 2025, see `tracss.series[].def`), update `hosts`, `clubs`, P2, P7, P15, P17, J4,
  G7-1 to G7-3 and G20-2 to G20-4.
- When pull incentives move (UK-wide subscription contracts from January 2027, the EU voucher in force
  from 23 December 2026, Canada's pilot, the US PASTEUR Act): update G7-6, G7-9, G7-10, G7-12.
- When GLASS, ANIMUSE, the JMP WASH update, the IPC report or new burden estimates appear: update
  the matching `targets` and ambitions, change a status only when a source supports it, update
  `meta.checked`.

`python3 .github/scripts/check-data.py` checks ids, statuses, forums, units, dates and source references.
