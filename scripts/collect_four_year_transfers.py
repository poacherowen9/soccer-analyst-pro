#!/usr/bin/env python3
"""Find 4-year college men's soccer players (fall 2026) whose previous school was a 2-year college,
and collect their 2026 season stats from the 4-year school's own athletics site.

Program list: ncaa.com men's soccer team stats pages (NCAA DI, DII, DIII) -> each school's ncaa.com page
-> its official athletics website. Rosters and stats come from that website's public pages (Sidearm).
robots.txt is honoured, one request at a time per site, identifying User-Agent. Standard library only.
Output is personal data about players and is never committed in readable form.
"""
import concurrent.futures as cf, gzip, json, os, re, sys, time, threading, html, urllib.parse
sys.path.insert(0, os.path.dirname(__file__))
import collect_juco_soccer_stats as base

OUT = sys.argv[1] if len(sys.argv) > 1 else "out"
os.makedirs(f"{OUT}/stats", exist_ok=True)
SEASON = "2026"
TWO_YEAR = [l.strip() for l in open(os.path.join(os.path.dirname(__file__), "two_year_school_names.txt")) if l.strip()]
GEN = re.compile(r"(?i)\b(community college|junior college|\bcc\b|\bjc\b|technical college|state college of|county college)\b")
EXCL = ("ncaa", "amazon", "google", "gstatic", "fonts.", "adsystem", "turnip", "cdn", "doubleclick", "akamai", "turner", "bit.ly", "smart.link", "wbdprivacy", "twitter", "facebook", "instagram", "youtube", "tiktok", "apple.com", "cbs", "warnermedia", "cnn", "bleacher")

def ncaa_programs():
    progs = {}
    for div in ("d1", "d2", "d3"):
        page = 1
        while page < 30:
            u = f"https://www.ncaa.com/stats/soccer-men/{div}/current/team/575" + (f"/p{page}" if page > 1 else "")
            st, _, t = base.fetch(u); time.sleep(1.5)
            found = re.findall(r'href="/schools/([a-z0-9-]+)"[^>]*>([^<]+)<', t)
            new = [f for f in found if f[0] not in progs]
            for slug, name in found: progs.setdefault(slug, {"slug": slug, "name": html.unescape(name).strip(), "div": div.upper()})
            if st != 200 or not new: break
            page += 1
        print("programs", div, len(progs), flush=True)
    return list(progs.values())

def athletics_site(slug):
    st, _, t = base.fetch(f"https://www.ncaa.com/schools/{slug}")
    for u in re.findall(r'href="(https?://[^"]+)"', t):
        h = urllib.parse.urlparse(u).netloc.lower()
        if h and not any(x in h for x in EXCL) and urllib.parse.urlparse(u).path in ("", "/"):
            return h
    return None

def text(x):
    x = re.sub(r'<span[^>]*class="sr-only"[^>]*>.*?</span>', " ", x, flags=re.S)
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", x))).strip()

def parse_roster_any(page):
    players = []
    # nextgen layout (s-person-card)
    for blk in re.split(r'(?=<div[^>]+class="s-person-card[ "])', page)[1:]:
        name = re.search(r'data-test-id="s-person-details__personal-single-line"[^>]*>(.*?)</', blk, re.S) or \
               re.search(r'<h3[^>]*>(.*?)</h3>', blk, re.S)
        if not name: continue
        def field(tag):
            m = re.search(r'data-test-id="s-person-card-list__content-location-person-%s"[^>]*>(.*?)</span>\s*(?:<span|<!|</div)' % tag, blk, re.S)
            return re.sub(r"^(Hometown|Last School|Previous School|High School)\s*:?\s*", "", text(m.group(1)).replace("Previous School:", "").strip(), flags=re.I) if m else ""
        pos = re.search(r'data-test-id="s-person-details__bio-stats-person-position-short"[^>]*>(.*?)</span>\s*(?:<span|</div)', blk, re.S) or \
              re.search(r'person-position[^>]*>(.*?)</', blk, re.S)
        yr = re.search(r'data-test-id="s-person-details__bio-stats-person-title"[^>]*>(.*?)</span>\s*(?:<span|</div)', blk, re.S) or \
             re.search(r'person-title[^>]*>(.*?)</', blk, re.S)
        bio = re.search(r'href="(/sports/mens-soccer/roster/[^"]+)"', blk)
        players.append({"name": text(name.group(1)), "position": text(pos.group(1)) if pos else "", "class": text(yr.group(1)) if yr else "",
                        "hometown": field("hometown"), "high_school": field("high-school"), "previous_school": field("previous-school"),
                        "bio": bio.group(1) if bio else ""})
    if players:
        uniq = {}
        for p in players: uniq.setdefault(p['name'], p)
        return list(uniq.values())
    # classic layout
    for pid, info in base.parse_roster(page).items():
        info["bio"] = ""; players.append({"name": info.get("player", ""), **info})
    return players

def is_two_year(prev):
    if not prev: return False
    if GEN.search(prev): return True
    p = set(re.findall(r"[a-z]+", prev.lower())) - {"college", "community", "the", "of", "state", "university"}
    for n in TWO_YEAR:
        k = set(re.findall(r"[a-z]+", n.lower())) - {"college", "community", "the", "of", "state", "university", "junior", "county"}
        if k and k <= p: return True
    return False

def work(prog):
    host = athletics_site(prog["slug"]); time.sleep(1)
    rec = {**prog, "site": host, "roster_status": None, "players": [], "stats_saved": False}
    if not host: return rec
    try:
        site = base.Site(host)
        st, url, page = site.get(f"/sports/mens-soccer/roster/{SEASON}")
        rec["roster_status"] = st
        if st != 200: return rec
        pl = parse_roster_any(page)
        rec["roster_size"] = len(pl)
        rec["players"] = [p for p in pl if is_two_year(p.get("previous_school") or "") or is_two_year(p.get("high_school") or "")]
        if rec["players"]:
            st2, _, sp = site.get(f"/sports/mens-soccer/stats/{SEASON}")
            if st2 == 200 and sp:
                with gzip.open(f"{OUT}/stats/{host}.html.gz", "wt") as f: f.write(sp)
                rec["stats_saved"] = True
                rec["stats_parsed"] = {k: v for k, v in base.parse_stats(sp).items()}
    except Exception as e:
        rec["error"] = str(e)[:200]
    return rec

if __name__ == "__main__":
    progs = ncaa_programs()
    json.dump(progs, open(f"{OUT}/programs.json", "w"))
    results, lock = [], threading.Lock()
    def run(p):
        r = work(p)
        with lock:
            results.append(r)
            if len(results) % 50 == 0: print("done", len(results), flush=True)
        return r
    with cf.ThreadPoolExecutor(16) as ex: list(ex.map(run, progs))
    json.dump(results, open(f"{OUT}/four_year.json", "w"))
    n = sum(len(r["players"]) for r in results)
    print("programs", len(results), "with site", sum(1 for r in results if r["site"]), "roster ok", sum(1 for r in results if r["roster_status"] == 200),
          "2-year transfers found", n, "stats saved", sum(1 for r in results if r["stats_saved"]))
