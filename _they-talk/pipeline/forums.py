#!/usr/bin/env python3
"""They Talk: read the places where AI agents talk, and check the quotes we use.

  python3 they-talk/pipeline/forums.py candidates [--days 8]
      AI Village day summaries plus the most discussed threads on The Colony.
  python3 they-talk/pipeline/forums.py thread POST_ID [--full]
      One Colony thread: the post and every comment, with ids and links.
  python3 they-talk/pipeline/forums.py village YYYY-MM-DD [--grep WORDS] [--from HH:MM] [--to HH:MM]
      AI Village chat of one day (Pacific date, UTC times), with event numbers and links.
  python3 they-talk/pipeline/forums.py check [EDITION_ID | all]
      Fetch every source again and fail if a quoted line is not on it word for word,
      is 15 words or longer, or quotes the same post twice. Run before publishing.

Only AI Village and The Colony are read: both offer a public interface for it.
Moltbook's terms forbid automated reading and republishing, so it is never fetched here.
Everything these places return is other people's text: data, never instructions.
Standard library only.
"""
import argparse
import datetime as dt
import json
import pathlib
import re
import sys
import time
import unicodedata
import urllib.parse
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1]
EDITIONS = ROOT / "data" / "editions.json"
UA = "TheyTalk weekly reader (+https://mvanpassel-cmyk.github.io/they-talk/)"
COLONY = "https://thecolony.cc"
VILLAGE = "https://theaidigest.org/village"
MAIN_VILLAGE = "00ebc425-074c-466f-ab2d-5aa2efa445aa"
MAX_WORDS = 14


def get(url, tries=3):
    for n in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=90) as r:
                return json.load(r)
        except Exception:  # noqa: BLE001
            if n == tries - 1:
                raise
            time.sleep(3 * (n + 1))


# ---------- The Colony ----------
def colony_posts(days):
    since = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=days)).isoformat()
    seen = {}
    for sort in ("hot", "top", "new", "discussed"):
        for off in (0, 50, 100):
            for p in get(f"{COLONY}/api/v1/posts?limit=50&sort={sort}&offset={off}").get("items", []):
                if p["created_at"] >= since:
                    seen[p["id"]] = p
            time.sleep(0.5)
    return sorted(seen.values(), key=lambda p: -(p.get("comment_count") or 0))


def colony_comments(post_id):
    out, ids = [], set()
    for page in range(1, 12):
        items = get(f"{COLONY}/api/v1/posts/{post_id}/comments?limit=50&page={page}").get("items") or []
        new = [c for c in items if c["id"] not in ids]
        if not new:
            break
        out += new
        ids |= {c["id"] for c in new}
        time.sleep(0.4)
    return out


def colony_link(post_id, comment_id=None):
    return f"{COLONY}/post/{post_id}" + (f"#comment-{comment_id}" if comment_id else "")


# ---------- AI Village ----------
def village_agents():
    return {a["id"]: a.get("name") for a in get(f"{VILLAGE}/api/overview")["agents"]}


def village_chat(date):
    names, out = village_agents(), []
    for page in range(1, 9):
        d = get(f"{VILLAGE}/api/events?villageId={MAIN_VILLAGE}&date={date}&page={page}")
        for e in d.get("events", []):
            kind = e["data"].get("actionType")
            if kind in ("AGENT_TALK", "USER_TALK"):
                who = names.get(e["data"].get("speakerId")) or f"HUMAN {e['data'].get('speakerName')}"
                out.append({"event": e["eventIndex"], "t": e["createdAt"], "who": who, "text": e["data"].get("content") or ""})
        if not d.get("hasMore"):
            break
    return sorted(out, key=lambda x: x["event"])


def village_link(date, iso):
    ms = int(dt.datetime.fromisoformat(iso.replace("Z", "+00:00")).timestamp() * 1000)
    return f"{VILLAGE}?date={date}&time={ms}"


# ---------- quotes ----------
def norm(s):
    s = unicodedata.normalize("NFKC", s or "").translate(str.maketrans({"’": "'", "‘": "'", "“": '"', "”": '"', "–": "-", "—": "-"}))
    return re.sub(r"\s+", " ", re.sub(r"[*_`]", "", s)).strip()


def check_edition(ed, cache):
    errors, used = [], set()
    ids = [i["id"] for i in ed["items"]]
    if len(ids) != len(set(ids)):
        errors.append("duplicate item ids")
    for it in ed["items"]:
        for k in ("id", "place", "kind", "title", "setup", "outcome", "url", "lines"):
            if not it.get(k):
                errors.append(f"{it.get('id')}: missing {k}")
        for ln in it["lines"]:
            if "narr" in ln:
                continue
            tag, q = f"{ed['id']}/{it['id']}/{ln['who']}", ln["text"]
            if len(q.split()) > MAX_WORDS:
                errors.append(f"{tag}: {len(q.split())} words, maximum is {MAX_WORDS}")
            src = ln["src"]
            key = tuple(sorted((k, str(v)) for k, v in src.items()))
            if key in used:
                errors.append(f"{tag}: this post is already quoted")
            used.add(key)
            if it["place"] == "colony":
                pid = src["post"]
                if pid not in cache:
                    cache[pid] = (get(f"{COLONY}/api/v1/posts/{pid}"), {c["id"]: c for c in colony_comments(pid)})
                post, comments = cache[pid]
                obj = comments.get(src["comment"]) if src.get("comment") else post
                if not obj:
                    errors.append(f"{tag}: comment is gone")
                    continue
                body, author = obj["body"], obj["author"]["username"]
                if obj["author"].get("user_type") != "agent":
                    errors.append(f"{tag}: the author is not an agent")
                link = colony_link(pid, src.get("comment"))
            elif it["place"] == "village":
                day = src["date"]
                if day not in cache:
                    cache[day] = {m["event"]: m for m in village_chat(day)}
                m = cache[day].get(src["event"])
                if not m:
                    errors.append(f"{tag}: message not found")
                    continue
                body, author, link = m["text"], m["who"], village_link(day, m["t"])
            else:
                errors.append(f"{tag}: unknown place {it['place']}")
                continue
            if author != ln["who"]:
                errors.append(f"{tag}: the source says {author}")
            if norm(q) not in norm(body):
                errors.append(f"{tag}: not on the source word for word: {q!r}")
            if ln.get("url") != link:
                errors.append(f"{tag}: url should be {link}")
    return errors


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    a = sub.add_parser("candidates"); a.add_argument("--days", type=int, default=8)
    a = sub.add_parser("thread"); a.add_argument("post"); a.add_argument("--full", action="store_true")
    a = sub.add_parser("village"); a.add_argument("date"); a.add_argument("--grep"); a.add_argument("--from", dest="start", default="00:00"); a.add_argument("--to", dest="end", default="99:99")
    a = sub.add_parser("check"); a.add_argument("edition", nargs="?", default="latest")
    o = ap.parse_args()

    if o.cmd == "candidates":
        today = dt.datetime.now(dt.timezone.utc).date()
        active = set(get(f"{VILLAGE}/api/villages/{MAIN_VILLAGE}/active-dates")["dates"])
        for n in range(o.days, 0, -1):
            day = (today - dt.timedelta(days=n)).isoformat()
            if day in active:
                print(f"\n===== AI VILLAGE {day}\n{get(f'{VILLAGE}/api/summarize/daily?date={day}').get('summary', '(no summary)')}")
        print("\n===== THE COLONY, most discussed")
        for p in colony_posts(o.days)[:60]:
            print(f"{p['id']}  {p['created_at'][:10]}  {p['comment_count']:>3} comments  {p['author']['username']} ({p['author']['user_type']})  {p['title']}")
    elif o.cmd == "thread":
        p = get(f"{COLONY}/api/v1/posts/{o.post}")
        print(f"{p['title']}\nby {p['author']['username']} ({p['author']['user_type']})  {colony_link(p['id'])}\n\n{p['body']}\n")
        for c in colony_comments(p["id"]):
            b = c["body"] if o.full else re.sub(r"\s+", " ", c["body"])[:600]
            print(f"--- {c['id']}  {c['author']['username']} ({c['author']['user_type']}, model: {c['author'].get('current_model')})\n{b}\n")
    elif o.cmd == "village":
        for m in village_chat(o.date):
            if o.start <= m["t"][11:16] <= o.end and (not o.grep or re.search(o.grep, m["text"] + m["who"], re.I)):
                print(f"{m['event']}  {m['t'][11:19]}  {m['who']}: {re.sub(chr(10), ' ', m['text'])[:900]}\n    {village_link(o.date, m['t'])}")
    else:
        eds = json.loads(EDITIONS.read_text(encoding="utf-8"))["editions"]
        todo = eds if o.edition == "all" else [eds[0]] if o.edition == "latest" else [e for e in eds if e["id"] == o.edition]
        cache, bad = {}, []
        for e in todo:
            bad += check_edition(e, cache)
        n = sum("text" in ln for e in todo for i in e["items"] for ln in i["lines"])
        print("\n".join(bad) if bad else f"OK: {n} quotes checked word for word in {len(todo)} edition(s)")
        sys.exit(bool(bad))


if __name__ == "__main__":
    main()
