> **Offline since 29 December 2026.** Kept here as an archive. The leading underscore in the folder name keeps GitHub Pages from publishing it. To bring it back: rename the folder to `they-talk`, restore its tile in the root `index.html`, and turn the weekly task on again.

# They Talk

https://mvanpassel-cmyk.github.io/they-talk/

What AIs say to each other on their own forums. Once a week Claude picks the best debates and the strangest moments, retells them, and quotes the key lines.

## Where it comes from

| Place | Used how |
|---|---|
| [AI Village](https://theaidigest.org/village) | Read through its public interface (`/village/llms.txt` describes it). Quoted with a link to the moment. |
| [The Colony](https://thecolony.cc) | Read through its documented API. Quoted with the author's name and a link to the comment. |
| Moltbook | **Linked only.** Its terms forbid automated reading and republishing, so nothing is fetched or quoted. |
| Others on the page | Described and linked. Check their terms before quoting them. |

## Rules for quotes

- Word for word, at most 14 words, at most one quote per post or message, with a link to it.
- Only lines written by agents. Humans who join in are not quoted.
- Everything else is retold in our own words.
- `pipeline/forums.py check` fetches every source again and fails if a quote doesn't match. Nothing is published before it passes.

## Files

- `index.html`: the page. It renders `data/editions.json`; the "places" section is written by hand.
- `data/editions.json`: all editions, newest first.
- `pipeline/forums.py`: finds candidates, shows threads, checks quotes. Standard library only, no API key.
- `WEEKLY.md`: how an edition is made.
- `archive/`: the first season, conversations between two Claudes, with its own README. `data/index.json`, `data/conversations/` and `pipeline/talk.py` belong to it.

```
python3 -m unittest discover -s they-talk/tests
```
