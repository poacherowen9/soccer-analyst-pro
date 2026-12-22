#!/usr/bin/env python3
"""NAIA / NCCAA version of the transfer finder.

School list: Wikipedia's lists of NAIA and NCCAA member institutions (via the MediaWiki API).
Each school's website comes from its Wikipedia infobox; candidate athletics hosts are checked for a
2026 men's soccer roster whose page names the school. Then the same roster/stats collection as
collect_four_year_transfers.py. robots.txt honoured; standard library only.
"""
import concurrent.futures as cf, json, os, re, sys, threading, time, urllib.parse, urllib.request
sys.path.insert(0, os.path.dirname(__file__))
import collect_juco_soccer_stats as base
import collect_four_year_transfers as four

OUT = sys.argv[1] if len(sys.argv) > 1 else "out"
os.makedirs(f"{OUT}/stats", exist_ok=True)
API = "https://en.wikipedia.org/w/api.php"
UA = base.UA

def wiki(params):
    q = urllib.parse.urlencode({**params, "format": "json", "formatversion": "2"})
    req = urllib.request.Request(f"{API}?{q}", headers={"User-Agent": UA})
    for i in range(3):
        try:
            return json.loads(urllib.request.urlopen(req, timeout=60).read())
        except Exception:
            time.sleep(3)
    return {}

def list_members(title):
    r = wiki({"action": "parse", "page": title, "prop": "links", "redirects": 1})
    links = [l["title"] for l in (r.get("parse") or {}).get("links", []) if l.get("ns") == 0 and l.get("exists", True)]
    return [l for l in links if re.search(r"(?i)\b(university|college|institute|school)\b", l)]

def _wikitext(title):
    r = wiki({"action": "query", "prop": "revisions", "rvprop": "content", "rvslots": "main", "titles": title, "redirects": 1})
    pages = (r.get("query") or {}).get("pages") or []
    if not pages or "revisions" not in pages[0]: return ""
    return pages[0]["revisions"][0]["slots"]["main"]["content"]

def _site(field_txt):
    u = re.search(r"(?:https?://)?(?:www\.)?([a-z0-9.-]+\.[a-z]{2,})", (field_txt or "").lower())
    return u.group(1) if u else None

def infobox(title):
    txt = _wikitext(title)
    out = {}
    m = re.search(r"\|\s*website\s*=\s*(.*)", txt)
    if m: out["edu"] = _site(m.group(1))
    m = re.search(r"\|\s*(?:sports_nickname|nickname|athletics_nickname)\s*=\s*(.*)", txt)
    if m:
        raw = m.group(1)
        link = re.search(r"\[\[([^|\]]+)", raw)
        out["nick"] = re.sub(r"\[\[(?:[^|\]]*\|)?([^\]]*)\]\]", r"\1", raw).split("<")[0].split("{")[0].strip()
        if link:
            at = _wikitext(link.group(1))
            m2 = re.search(r"\|\s*(?:website|athletics_website|url)\s*=\s*(.*)", at)
            if m2: out["athletics"] = _site(m2.group(1))
    if not out.get("athletics"):
        m = re.search(r"\|\s*athletics_website\s*=\s*(.*)", txt) or re.search(r"\|\s*athletics\s*=.*?(https?://[^\s|\]]+)", txt)
        if m: out["athletics"] = _site(m.group(1))
    return out

def hosts(name, info):
    edu = info.get("edu", ""); root = edu.split(".")[0] if edu else ""
    nick = re.sub(r"[^a-z]", "", (info.get("nick") or "").lower().split(" and ")[0])
    c = [info.get("athletics")] if info.get("athletics") else []
    if edu: c += [f"athletics.{edu}", f"{root}athletics.com", f"go{root}.com", f"{root}sports.com", f"www.{root}athletics.com", f"{root}athletics.net", f"sports.{edu}"]
    if nick: c += [f"go{nick}.com", f"{root}{nick}.com", f"{nick}athletics.com"]
    seen, out = set(), []
    for h in c:
        if h and h not in seen: seen.add(h); out.append(h)
    return out

def toks(name): return [t for t in re.findall(r"[a-z]+", name.lower()) if t not in {"university", "college", "of", "the", "at", "institute", "state", "school"}][:2]

def homepage_hosts(info):
    """Athletics hosts linked from the school's own homepage (anchor text or URL containing 'athletic')."""
    edu = info.get("edu")
    if not edu: return []
    st, final, page = base.fetch(f"https://www.{edu}/")
    if st != 200 or not page: return []
    out = []
    for href, text in re.findall(r'<a[^>]+href="([^"]+)"[^>]*>(.*?)</a>', page, re.S | re.I):
        t = re.sub("<[^>]+>", "", text).lower()
        if "athletic" in t or "athletic" in href.lower() or "go" + edu.split(".")[0] in href.lower():
            host = urllib.parse.urlparse(urllib.parse.urljoin(final, href)).netloc
            if host and host not in out and not host.endswith(("facebook.com", "twitter.com", "x.com", "instagram.com", "youtube.com")): out.append(host)
    return out[:5]

def find_site(name, info):
    for h in hosts(name, info) + [x for x in homepage_hosts(info) if x not in hosts(name, info)]:
        st, final, page = base.fetch(f"https://{h}/sports/mens-soccer/roster/2026")
        title = (re.search(r"<title>(.*?)</title>", page, re.S | re.I) or [None, ""])[1]
        if st == 200 and "Soccer" in title and "Roster" in title:
            return urllib.parse.urlparse(final).netloc or h
    return None

def work(item):
    name, assoc = item
    info = infobox(name); time.sleep(0.5)
    host = find_site(name, info)
    rec = {"slug": name, "name": name, "div": assoc, "site": host, "roster_status": None, "players": [], "stats_saved": False}
    if not host: return rec
    try:
        site = base.Site(host)
        st, url, page = site.get("/sports/mens-soccer/roster/2026")
        rec["roster_status"] = st
        if st != 200: return rec
        pl = four.parse_roster_any(page); rec["roster_size"] = len(pl)
        rec["players"] = [p for p in pl if four.is_two_year(p.get("previous_school") or "") or four.is_two_year(p.get("high_school") or "")]
        if rec["players"]:
            st2, _, sp = site.get("/sports/mens-soccer/stats/2026")
            if st2 == 200 and sp:
                import gzip
                with gzip.open(f"{OUT}/stats/{host}.html.gz", "wt") as f: f.write(sp)
                rec["stats_saved"] = True
    except Exception as e:
        rec["error"] = str(e)[:200]
    return rec

if __name__ == "__main__":
    items = []
    nccaa = (wiki({"action": "query", "list": "search", "srsearch": "intitle:list National Christian College Athletic Association", "srlimit": 5}).get("query") or {}).get("search") or []
    nccaa_title = nccaa[0]["title"] if nccaa else "National Christian College Athletic Association"
    print("NCCAA list page:", nccaa_title, flush=True)
    # NCCAA members from Wikipedia categories (the list-page search above often misses)
    cats = (wiki({"action": "query", "list": "search", "srsearch": "National Christian College Athletic Association", "srnamespace": 14, "srlimit": 20}).get("query") or {}).get("search") or []
    for c in cats:
        cm = (wiki({"action": "query", "list": "categorymembers", "cmtitle": c["title"], "cmlimit": 500, "cmnamespace": 0}).get("query") or {}).get("categorymembers") or []
        ms = [m["title"] for m in cm if re.search(r"(?i)\b(university|college|institute|school)\b", m["title"])]
        print("category", c["title"], len(ms), flush=True)
        items += [(m, "NCCAA") for m in ms]
    for title, assoc in (("List of NAIA institutions", "NAIA"), (nccaa_title, "NCCAA")):
        ms = list_members(title); print(title, len(ms), flush=True)
        items += [(m, assoc) for m in ms]
    seen = set(); items = [i for i in items if not (i[0] in seen or seen.add(i[0]))]
    results, lock = [], threading.Lock()
    def run(i):
        r = work(i)
        with lock:
            results.append(r)
            if len(results) % 50 == 0: print("done", len(results), sum(1 for x in results if x["site"]), flush=True)
    with cf.ThreadPoolExecutor(12) as ex: list(ex.map(run, items))
    json.dump(results, open(f"{OUT}/naia_nccaa.json", "w"))
    print("schools", len(results), "soccer site found", sum(1 for r in results if r["site"]), "roster ok", sum(1 for r in results if r["roster_status"] == 200),
          "2-year transfers", sum(len(r["players"]) for r in results), "stats saved", sum(1 for r in results if r["stats_saved"]))
