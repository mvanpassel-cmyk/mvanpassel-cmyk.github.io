#!/usr/bin/env python3
"""Write shared/tool-updates.json: two dates per tool on the landing page.

  "tools" — when the tool itself last changed. Ignored for this date:
      - commits by bots (author name ending in "bot" / "[bot]"), i.e. the data refreshes
      - commits that only touch data: anything under data/ or archief/, and .json/.csv/.md
      - tiny edits (fewer than MIN_LINES changed lines in the tool), e.g. a counter or
        favicon tag added to every tool at once
  "data"  — when the tool's data last refreshed: the newest commit that touched any data
      file, whoever made it. For a tool with a feed this is the useful "how fresh is
      what I am looking at"; for a tool without one it just matches "tools".

The landing page shows both, and collapses to one line when they read the same.
Keeping them apart is the point: counting data refreshes as changes to the tool would
make every tool with a daily feed permanently say "today".

Tools that live in this repo are read from git history (needs a full-history checkout).
Tools in their own repo (no folder here) are read from the GitHub API.
"""
import json, os, re, subprocess, sys, urllib.request
from datetime import datetime, timezone

OWNER = "mvanpassel-cmyk"
OUT = "shared/tool-updates.json"
BOT = re.compile(r"(\bbot|\[bot\])$", re.I)
DATA_DIR = re.compile(r"(^|/)(data|archief)/")
DATA_EXT = (".json", ".csv", ".md")
ICON = re.compile(r"(favicon|icon|logo)[^/]*\.(png|ico|svg)$", re.I)
MIN_LINES = 6


def is_data(path):
    return bool(DATA_DIR.search(path)) or path.lower().endswith(DATA_EXT)


def significant(changes):
    """changes: list of (path, lines changed or None for binary). True if it is a real tool change."""
    lines = 0
    for path, n in changes:
        if is_data(path):
            continue
        if n is None:                      # binary file: samples, images...
            if not ICON.search(path):
                return True
            continue
        lines += n
    return lines >= MIN_LINES


def tools_on_landing_page():
    html = open("index.html", encoding="utf-8").read()
    return list(dict.fromkeys(re.findall(r'repo:"([^"]+)"', html)))


def local_dates(folder):
    """(last change to the tool itself, last data refresh) for a folder in this repo."""
    # One record per commit, newest first: header line, then "added<TAB>deleted<TAB>path".
    out = subprocess.run(
        ["git", "log", "--format=%x1e%an%x1f%cI", "--numstat", "--", folder + "/"],
        capture_output=True, text=True, check=True).stdout
    tool = data = None
    for rec in out.split("\x1e"):
        lines = [l for l in rec.strip().split("\n") if l.strip()]
        if not lines:
            continue
        author, date = lines[0].split("\x1f")
        changes = []
        for l in lines[1:]:
            a, d, path = l.split("\t", 2)
            n = None if a == "-" else int(a) + int(d)
            changes.append((path[len(folder) + 1:], n))
        if data is None and any(is_data(path) for path, _ in changes):
            data = date
        if tool is None and not BOT.search(author.strip()) and significant(changes):
            tool = date
        if tool and data:
            break
    return tool, data


def api(url):
    req = urllib.request.Request(url, headers={"Accept": "application/vnd.github+json"})
    tok = os.environ.get("GITHUB_TOKEN")
    if tok:
        req.add_header("Authorization", "Bearer " + tok)
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)


def remote_dates(repo, max_checks=25):
    """(last change to the tool itself, last data refresh) for a tool in its own repo."""
    commits = api(f"https://api.github.com/repos/{OWNER}/{repo}/commits?per_page=100")
    tool = data = None
    checked = 0
    for c in commits:
        if tool and data:
            break
        date = c["commit"]["committer"]["date"]
        author = (c.get("commit", {}).get("author") or {}).get("name", "")
        login = (c.get("author") or {}).get("login", "") or ""
        is_bot = BOT.search(author.strip()) or login.endswith("[bot]")
        if is_bot:
            # Bots in this toolbox only ever write data, so take it without spending a call.
            if data is None:
                data = date
            continue
        if checked >= max_checks:
            break
        checked += 1
        files = api(c["url"]).get("files", [])
        changes = [(f["filename"], f.get("changes") if "patch" in f else None) for f in files]
        if data is None and any(is_data(path) for path, _ in changes):
            data = date
        if tool is None and (not files or significant(changes)):
            tool = date
    return tool, data


def norm(date):
    """ISO string in UTC, seconds precision."""
    if not date:
        return None
    return datetime.fromisoformat(date.replace("Z", "+00:00")).astimezone(
        timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def check_full_history():
    """A shallow checkout silently hides every real change, leaving only recent bot commits.
    Refuse rather than write a file that says no tool has ever changed."""
    shallow = subprocess.run(["git", "rev-parse", "--is-shallow-repository"],
                             capture_output=True, text=True, check=True).stdout.strip()
    if shallow == "true":
        sys.exit("Shallow checkout: this needs the full history "
                 "(actions/checkout with fetch-depth: 0). Refusing to write a misleading file.")


def main():
    check_full_history()
    old_tools, old_data = {}, {}
    if os.path.exists(OUT):
        prev = json.load(open(OUT, encoding="utf-8"))
        old_tools, old_data = prev.get("tools", {}), prev.get("data", {})
    tools, data = {}, {}
    for repo in tools_on_landing_page():
        try:
            t, d = local_dates(repo) if os.path.isdir(repo) else remote_dates(repo)
        except Exception as e:  # keep the previous values rather than losing them
            print(f"{repo}: {e}", file=sys.stderr)
            t, d = old_tools.get(repo), old_data.get(repo)
        t, d = norm(t), norm(d)
        # A tool with no feed has no separate data date; fall back to the tool's own.
        if t:
            tools[repo] = t
        if d or t:
            data[repo] = max(x for x in (d, t) if x)
        print(f"{repo:32} tool {tools.get(repo, '-'):22} data {data.get(repo, '-')}")
    if tools == old_tools and data == old_data:
        print("No changes")
        return
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump({"generated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                   "tools": tools, "data": data}, f, indent=1, sort_keys=True)
        f.write("\n")


if __name__ == "__main__":
    main()
