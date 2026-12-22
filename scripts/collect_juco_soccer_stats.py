#!/usr/bin/env python3
"""Collect public men's soccer season stats for 2-year colleges (NJCAA, 3C2A, NWAC).

Source: each college's own athletics site, where it runs the common Sidearm
"cumulative statistics" and roster pages (plain HTML, no login).  League sites
and PrestoSports-hosted sites sit behind human-verification walls; this script
does not try to get past those and reports them as "not reachable".

Politeness: robots.txt is honoured (including Crawl-delay, capped at 30 s), one
request at a time per site, with an identifying User-Agent.

Only public athletic information is collected (name, number, position, class,
height, hometown, previous school, season statistics).  The output is personal
data about players, so it is never committed to the repository.

Standard library only.
"""
from __future__ import annotations

import argparse
import concurrent.futures as cf
import csv
import datetime as dt
import html
import os
import re
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import urllib.robotparser

UA = "SoccerPerformanceLab-research/0.2 (+https://github.com/poacherowen9/soccer-analyst-pro)"
TIMEOUT = 30
GENERIC = {"community", "college", "junior", "state", "county", "university", "of", "the", "and",
           "technical", "area", "valley", "city", "school", "college,", "suny", "usc", "cuny", "mt.",
           "san", "santa", "los", "angeles", "dallas", "west", "east", "north", "south", "central",
           "western", "eastern", "northern", "southern", "northeast", "northwest", "southeast", "southwest"}

FIELD_COLS = ["gp", "gs", "min", "g", "a", "pts", "sh", "sh_pct", "sog", "sog_pct", "yc", "rc", "gw", "pg", "pa"]
GK_COLS = ["gk_gp", "gk_gs", "gk_min", "ga", "gaa", "sv", "sv_pct", "w", "l", "t", "sho", "sf"]
OUT_COLS = (["school", "state", "league", "season", "player", "jersey", "position", "class", "height",
             "hometown", "high_school", "previous_school"] + FIELD_COLS + GK_COLS +
            ["stats_url", "roster_url", "retrieved_at"])


# ---------------------------------------------------------------- HTTP helpers
def fetch(url: str) -> tuple[int, str, str]:
    """Return (status, final_url, text). Network errors give status 0."""
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html"})
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            body = r.read(4_000_000).decode("utf-8", "replace")
            return r.status, r.geturl(), body
    except urllib.error.HTTPError as e:
        return e.code, url, ""
    except Exception:
        return 0, url, ""


class Site:
    """Per-host politeness: robots.txt rules and a minimum gap between requests."""

    def __init__(self, host: str):
        self.host = host
        self.rp = urllib.robotparser.RobotFileParser()
        self.delay = 3.0
        self.last = 0.0
        self.ok = True
        st, _, txt = fetch(f"https://{host}/robots.txt")
        if st == 200 and txt:
            self.rp.parse(txt.splitlines())
            cd = self.rp.crawl_delay(UA)
            if cd:
                self.delay = max(self.delay, min(float(cd), 30.0))
        else:
            self.rp.parse([])  # no robots file: everything allowed

    def get(self, path: str) -> tuple[int, str, str]:
        url = f"https://{self.host}{path}"
        if not self.rp.can_fetch(UA, url):
            return -1, url, ""
        wait = self.last + self.delay - time.time()
        if wait > 0:
            time.sleep(wait)
        self.last = time.time()
        return fetch(url)


# ------------------------------------------------------------------- parsing
def _text(fragment: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", fragment))).strip()


def _num(v: str):
    v = (v or "").strip()
    if v in ("", "-", "--"):
        return ""
    try:
        return int(v) if re.fullmatch(r"-?\d+", v) else float(v)
    except ValueError:
        return v


def _minutes(v: str):
    """'1260:00' -> 1260 ; plain numbers unchanged."""
    m = re.fullmatch(r"\s*(\d+):(\d\d)\s*", v or "")
    return int(m.group(1)) if m else _num(v)


def _pair(v: str) -> tuple:
    m = re.fullmatch(r"\s*(\d+)\s*-\s*(\d+)\s*", v or "")
    return (int(m.group(1)), int(m.group(2))) if m else ("", "")


def page_title(page: str) -> str:
    m = re.search(r"<title>(.*?)</title>", page, re.S | re.I)
    return _text(m.group(1)) if m else ""


def _table_by_caption(page: str, caption: str) -> str | None:
    for m in re.finditer(r"<table\b.*?</table>", page, re.S | re.I):
        cap = re.search(r"<caption[^>]*>(.*?)</caption>", m.group(0), re.S | re.I)
        if cap and _text(cap.group(1)).lower() == caption.lower():
            return m.group(0)
    return None


def _rows(table: str):
    for tr in re.findall(r"<tr\b[^>]*>(.*?)</tr>", table, re.S | re.I):
        if "<th" in tr and "data-label" not in tr:
            continue
        pid = re.search(r'data-player-id="(\d+)"', tr)
        cells = {lab.upper(): _text(val) for lab, val in
                 re.findall(r"<td[^>]*data-label=[\"']([^\"']+)[\"'][^>]*>(.*?)</td>", tr, re.S | re.I)}
        tds = re.findall(r"<td\b[^>]*>.*?</td>", tr, re.S | re.I)
        name_td = next((t for t in tds if "data-player-id" in t), None) or \
            next((t for t in tds if 'scope="row"' in t), None)
        name = ""
        if name_td:
            a = re.search(r"<a\b[^>]*>(.*?)</a>", name_td, re.S)
            name = _text(a.group(1) if a else name_td)
        jersey = _text(tds[0]) if tds and tds[0] is not name_td and "data-label" not in tds[0] else ""
        bio = re.search(r'href="(/sports/[^"]*/roster/[^"]+)"', tr)
        if not name or name.lower() in ("total", "totals", "opponent", "opponents", "team"):
            continue
        yield {"pid": pid.group(1) if pid else "", "name": name, "jersey": jersey,
               "bio": bio.group(1) if bio else "", "cells": cells}


def flip_name(n: str) -> str:
    """'Last, First' -> 'First Last'."""
    if "," in n:
        last, first = [p.strip() for p in n.split(",", 1)]
        return f"{first} {last}".strip()
    return n


def parse_stats(page: str) -> dict:
    """Return {key: record} from a Sidearm cumulative-stats page (overall tables)."""
    players: dict[str, dict] = {}
    off = _table_by_caption(page, "Individual Overall Offensive Statistics")
    gk = _table_by_caption(page, "Individual Overall Goalkeeping Statistics")
    for r in _rows(off or ""):
        c = r["cells"]
        yc, rc = _pair(c.get("YC-RC", ""))
        pg, pa = _pair(c.get("PG-PA", ""))
        rec = {"player": flip_name(r["name"]), "jersey": r["jersey"], "_bio": r["bio"],
               "gp": _num(c.get("GP")), "gs": _num(c.get("GS")), "min": _minutes(c.get("MIN")),
               "g": _num(c.get("G")), "a": _num(c.get("A")), "pts": _num(c.get("PTS")),
               "sh": _num(c.get("SH")), "sh_pct": _num(c.get("SH%")), "sog": _num(c.get("SOG")),
               "sog_pct": _num(c.get("SOG%")), "yc": yc, "rc": rc, "gw": _num(c.get("GW")), "pg": pg, "pa": pa}
        players[r["pid"] or r["name"]] = rec
    for r in _rows(gk or ""):
        c = r["cells"]
        rec = players.setdefault(r["pid"] or r["name"], {"player": flip_name(r["name"]), "jersey": r["jersey"], "_bio": r["bio"]})
        rec.update({"gk_gp": _num(c.get("GP")), "gk_gs": _num(c.get("GS")), "gk_min": _minutes(c.get("MIN")),
                    "ga": _num(c.get("GA")), "gaa": _num(c.get("GAA")), "sv": _num(c.get("SV")),
                    "sv_pct": _num(c.get("SV%")), "w": _num(c.get("W")), "l": _num(c.get("L")),
                    "t": _num(c.get("T")), "sho": _num((c.get("SHO/CBO") or c.get("SHO") or "").split("/")[0]),
                    "sf": _num(c.get("SF"))})
    return players


def parse_roster(page: str) -> dict:
    """Return {player_id: info} from a classic Sidearm roster page."""
    out = {}
    blocks = re.split(r'(?=<li class="sidearm-roster-player[ "])', page)
    for b in blocks[1:]:
        pid = re.search(r'data-player-id="(\d+)"', b)
        if not pid:
            continue

        def span(cls):
            vals = [_text(v) for v in re.findall(r'<span class="sidearm-roster-player-%s[^"]*"[^>]*>(.*?)</span>' % cls, b, re.S)]
            vals = [v for v in vals if v]
            return max(vals, key=len) if vals else ""
        pos = [_text(v) for v in re.findall(r'<span class="sidearm-roster-player-position-long-short[^"]*"[^>]*>(.*?)</span>', b, re.S)]
        pos = min([p for p in pos if p], key=len) if any(pos) else span("position")
        name = re.search(r'<div class="sidearm-roster-player-name">.*?<h3>(.*?)</h3>', b, re.S)
        out[pid.group(1)] = {
            "player": _text(name.group(1)) if name else "",
            "position": pos, "height": span("height"), "class": span("academic-year"),
            "hometown": span("hometown"), "high_school": span("highschool"),
            "previous_school": span("previous-school"), "jersey": span("jersey-number"),
        }
    return out


# ----------------------------------------------------------------- discovery
def candidate_hosts(row: dict) -> list[str]:
    edu = (row.get("edu") or "").strip().lower()
    root = edu.split(".")[0] if edu else ""
    nick = re.sub(r"[^a-z0-9]", "", (row.get("nick") or "").lower())
    abbr = re.sub(r"[^a-z0-9]", "", (row.get("abbr") or "").lower())
    c = [h.strip() for h in (row.get("known") or "").split(";") if h.strip()]
    if edu:
        c += [f"athletics.{edu}", f"sports.{edu}", f"{root}athletics.com"]
    if nick:
        c += [f"go{nick}.com", f"{abbr}{nick}.com" if abbr else "", f"{root}{nick}.com" if root else ""]
    if abbr:
        c += [f"{abbr}athletics.com"]
    seen, out = set(), []
    for h in c:
        if h and h not in seen:
            seen.add(h)
            out.append(h)
    return out


def name_tokens(school: str) -> list[str]:
    toks = [t for t in re.findall(r"[a-z0-9'.-]+", school.lower()) if t not in GENERIC and len(t) > 2]
    return toks or [school.lower().split()[0]]


def looks_like_school(page: str, school: str) -> bool:
    head = (page_title(page) + " " + page[:20000]).lower()
    return all(t in head for t in name_tokens(school)[:2])


def discover(row: dict) -> tuple[str, str, str]:
    """Return (status, host, note)."""
    notes = []
    for host in candidate_hosts(row):
        st, final, page = fetch(f"https://{host}/sports/mens-soccer/stats")
        if st == 200 and "Cumulative Statistics" in page and "Soccer" in page_title(page):
            if looks_like_school(page, row["school"]):
                return "found", urllib.parse.urlparse(final).netloc or host, ""
            notes.append(f"{host}: different school")
        elif st in (403, 405, 429, 503):
            notes.append(f"{host}: blocked ({st})")
    return "not-found", "", "; ".join(notes)[:300]


# ------------------------------------------------------------------ collect
def collect_school(row: dict, host: str, seasons: list[int]) -> tuple[list[dict], list[str]]:
    site = Site(host)
    rows, found = [], []
    now = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d")
    for yr in seasons:
        spath = f"/sports/mens-soccer/stats/{yr}"
        st, surl, spage = site.get(spath)
        if st != 200 or not spage.strip() or f"{yr} Men" not in page_title(spage):
            continue
        stats = parse_stats(spage)
        if not stats:
            continue
        rpath = f"/sports/mens-soccer/roster/{yr}"
        rst, rurl, rpage = site.get(rpath)
        roster = parse_roster(rpage) if rst == 200 else {}
        by_name = {v["player"].lower(): v for v in roster.values() if v.get("player")}
        found.append(str(yr))
        for pid, rec in stats.items():
            info = roster.get(pid) or by_name.get(rec["player"].lower()) or {}
            out = {k: "" for k in OUT_COLS}
            out.update({k: v for k, v in rec.items() if k in out})
            for k in ("position", "class", "height", "hometown", "high_school", "previous_school"):
                out[k] = info.get(k, "")
            if not out["jersey"]:
                out["jersey"] = info.get("jersey", "")
            out.update({"school": row["school"], "state": row["state"], "league": row["league"], "season": yr,
                        "stats_url": f"https://{host}{spath}",
                        "roster_url": f"https://{host}{rpath}" if roster else "", "retrieved_at": now})
            rows.append(out)
    return rows, found


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--schools", default=os.path.join(os.path.dirname(__file__), "juco_soccer_schools.csv"))
    ap.add_argument("--out-dir", default="out")
    ap.add_argument("--seasons", default="2024,2025,2026")
    ap.add_argument("--workers", type=int, default=12)
    ap.add_argument("--limit", type=int, default=0)
    a = ap.parse_args(argv)
    seasons = [int(s) for s in a.seasons.split(",")]
    os.makedirs(a.out_dir, exist_ok=True)
    with open(a.schools, newline="", encoding="utf-8") as f:
        schools = list(csv.DictReader(f))
    if a.limit:
        schools = schools[: a.limit]

    lock = threading.Lock()
    coverage, players = [], []

    def work(row):
        status, host, note = discover(row)
        seasons_found = []
        if status == "found":
            try:
                recs, seasons_found = collect_school(row, host, seasons)
            except Exception as e:  # keep going on one bad site
                recs, note = [], f"error: {e}"[:200]
            if not seasons_found:
                status, note = "no-player-tables", note or "stats page found but no parsable player tables"
            with lock:
                players.extend(recs)
        with lock:
            coverage.append({"school": row["school"], "state": row["state"], "league": row["league"],
                             "status": status, "site": host, "seasons": " ".join(seasons_found), "note": note})
            print(f"{row['school']}: {status} {host} {' '.join(seasons_found)}", flush=True)

    with cf.ThreadPoolExecutor(a.workers) as ex:
        list(ex.map(work, schools))

    players.sort(key=lambda r: (r["school"], -int(r["season"]), -(r["pts"] if isinstance(r["pts"], int) else -1)))
    with open(os.path.join(a.out_dir, "players.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=OUT_COLS, extrasaction="ignore")
        w.writeheader()
        w.writerows(players)
    coverage.sort(key=lambda r: (r["status"] != "found", r["league"], r["school"]))
    with open(os.path.join(a.out_dir, "coverage.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=["school", "state", "league", "status", "site", "seasons", "note"])
        w.writeheader()
        w.writerows(coverage)
    n_found = sum(1 for c in coverage if c["status"] == "found")
    print(f"schools found {n_found}/{len(coverage)}; player-season rows {len(players)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
