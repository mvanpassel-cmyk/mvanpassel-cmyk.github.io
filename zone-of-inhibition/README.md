# Zone of Inhibition

AMR promise tracker: every ambition from the global ministerial conferences on antimicrobial
resistance (The Hague 2014, Noordwijk 2019, Muscat 2022, Jeddah 2024, Abuja 2026) and the two
UN General Assembly political declarations (2016, 2024), checked against the latest evidence.
Live: https://mvanpassel-cmyk.github.io/zone-of-inhibition/

Single page (`index.html`) that renders everything from `data.json`. No build step, no libraries.

## The plate

The hero is an agar plate. Each meeting is an antibiotic disk; the clear zone around it is the
share of that meeting's assessable pledges (all but `early` and `nodata`) that are `delivered`,
`late` or `ontrack`. S / I / R: 50% and up, 25–49%, under 25%. The newest meeting sits in the
centre and shows "incubating" until something can be measured.

## data.json

| key | what |
|---|---|
| `meta` | title, `checked` (YYYY-MM-DD), `checkedNote`, `nextCheck` |
| `statuses` | delivered, late, ontrack, partial, offtrack, failed, early, nodata |
| `meetings` | the seven outcome documents, in date order (`disk` is the code on the plate) |
| `threads` | lines of promises used for the "Promises on repeat" grid |
| `ambitions` | `id`, `m` (meeting), `thread`, `text` (our paraphrase), `deadline`, `kind` (deadline / mechanism / target / general), `status`, `evidence`, `src[]`, optional `para` (UN paragraph) and `target` (scoreboard id) |
| `targets` | the 2030 scoreboard: `scale`, `latest`, `target`, optional `target2`, `baseline`, `forecast`, `best`, `lowerBetter` |
| `wins`, `gaps` | the curated highlights |
| `tracss` | TrACSS series 2017–2026, our own tabulation of the published exports (shares of respondents) |
| `hosts` | host countries' TrACSS self-ratings, 2026 and 2025 |
| `sources` | every source; every `src` refers to a `sources` id |

`kind` drives the headline: dated process promises kept vs numerical targets on track.

## Updating

- After the final Abuja Compact text is published: replace the A-items with the adopted text.
- Each autumn when TrACSS is released: rerun the tabulation (shares of respondents; NAP levels were
  reworded in 2022 and 2025, see `tracss.series[].def`), update `hosts`, P2, P7, P15, P17, J4.
- When GLASS, ANIMUSE, the JMP WASH update, the IPC report or new burden estimates appear: update
  the matching `targets` and ambitions, change a status only when a source supports it, update
  `meta.checked`.

`python3 .github/scripts/check-data.py` checks ids, statuses and source references.
