# Promises Made, Promises Kept

13 promises on antimicrobial resistance, followed through the seven summits of ministers and the UN since 2014
(The Hague, UN 2016, Noordwijk, Muscat, UN 2024, Jeddah, Abuja) and checked against the facts.
Live: https://mvanpassel-cmyk.github.io/promises-kept/

Two pages, no build step, no libraries:

- `index.html`, the main lines: the 13 trails and the timeline, from `data.json`.
- `record/index.html`, **the full record**: all 100 promises with outcome, evidence and sources, to search and filter.
  It has no data of its own; it reads `../path-to-least-resistance/data.json`, the same file as
  [The Path to Least Resistance](../path-to-least-resistance/). Change a promise there and both pages follow.
  Every promise has a permanent link: `record/#P7`.

## The idea

The firmer a promise, the thicker its line and the heavier its words. Two questions per text: could you measure the
result, and is there a date?

| level | meaning |
|---|---|
| (no step) | no promise found: dotted line |
| 1 | a concern, no promise |
| 2 | a promise in general terms |
| 3 | measurable, or with a date |
| 4 | measurable and with a date |

A general line that "reaffirms" earlier texts does not count as repeating a promise. Noordwijk 2019 had no joint text,
so only its announcements count. For Muscat 2022 only a draft (27 September 2022) and the official summaries are public.

What came of it: `kept` (done, even if late), `moving` (the figures improve, goal not reached), `off` (flat, worse, or
still far away). Where a promise has more than one figure, the first one shown decides.

## data.json

| key | what |
|---|---|
| `meta.checked` | date of the last full check |
| `meetings` | the seven texts, in order, with a link |
| `trails` | the promises: `group`, `title`, `result` (one line), `steps` (`m` meeting, `lv` level, `t` wording, `ref` place in the text, optional `u` link), `kept` (`x` is the position between meetings: 0 is The Hague, 6 is Abuja), `happened`, `meters` or `line` (the figure), `src`, `archive` (pledge ids in the full record) |
| `abuja` | which UN targets the Compact repeats and leaves out, and what it adds |
| `next` | the next moments to check; the timeline takes the sources for 2027 to 2029 from here |
| `timeline` | "Year by year, to 2030": `meetings` (`n` promises, `d` with a date), `silent` (years in which the G7 and G20 promised nothing) and `due`: every dated promise in the year it falls due, with `ids` in the full record, `s` (`kept`, `partly`, `missed`, `untraced`, `late` for "not in time, see later", `open`; for 2030 `off`, `moving`, `on`, `untraced`), `t` promise, `o` what came of it, `f` where it was made, `tr` the trail on this page |
| `sources` | every source, with its link |

## Sources behind every statement

Each sentence in `happened`, and each `note` under a figure, ends with a marker that the page turns into a numbered link:
`{whoIpc2024}` for a source, `{tracss:2.3.a}` for one question of the survey (opens the totals in the TrACSS portal), and
`{own}` for our own calculation or a "not found" (shown without a number, so say so in the sentence). `check-data.py`
fails on a sentence without a marker. Say "was not found" instead of "does not exist".

## Updating

- Change the figure here and in `path-to-least-resistance/data.json`: `python3 .github/scripts/check-data.py`
  compares the ones both pages show, the pledge ids and the counts in the page description.
- If a promise with a date changes outcome in the full record, change it in `timeline.due` too. `check-data.py` fails
  when a date, an outcome or a count differs, or when a dated promise is missing.
- If a promise changes group: update the counts in the `<meta name="description">` and rerun `make-share.py`
  (the preview picture shown when the link is shared).
- Links are permanent: `#farms`, `#money` and so on. Keep the ids.
- Moments: the UN Secretary-General's report (by September 2027), TrACSS each autumn, GLASS, ANIMUSE, new
  estimates of deaths, the conference in 2028.

Typeface: Archivo (SIL Open Font License, see `fonts/OFL.txt`), served from this folder.
