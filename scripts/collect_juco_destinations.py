#!/usr/bin/env python3
"""Find where 2-year men's soccer players went next, from the 2-year colleges' own public pages.

For each school in juco_soccer_schools.csv that runs a Sidearm site, read the men's soccer news
archive/RSS for signing or commitment stories, plus any "where are they now" / alumni / next-level
page linked from the men's soccer pages. robots.txt and crawl delays are honoured (base.Site).
Output: out/destinations.json (raw headlines and page text; parsed later).
"""
import concurrent.futures as cf, csv, json, os, re, sys, threading
sys.path.insert(0, os.path.dirname(__file__))
import collect_juco_soccer_stats as base

OUT = sys.argv[1] if len(sys.argv) > 1 else "out"
SIGN = re.compile(r"(?i)\b(sign(s|ed|ing)?\b|commit(s|ted|ment)?\b|transfer(s|red)?\b|next level|letter of intent|NLI\b|"
                  r"continue (his|their) (career|playing)|four-year|4-year|where are they now|alumni|signees?|moving on)")
SPECIAL = re.compile(r"(?i)(where are they now|alumni|next level|transfers?|signees|commitments|placement|four[- ]year|4[- ]year|former players)")
ARCHIVES = ["/rss.aspx?path=msoc", "/sports/mens-soccer/archives", "/sports/mens-soccer/archives?season=2025-26",
            "/sports/mens-soccer/archives?season=2026-27", "/archives.aspx?path=msoc"]

def is_signing_headline(t: str) -> bool:
    return bool(SIGN.search(t or ""))

def links(page, host):
    out = []
    for href, txt in re.findall(r'<a[^>]+href="([^"]+)"[^>]*>(.*?)</a>', page, re.S):
        t = base._text(txt)
        if href.startswith("/"): href = f"https://{host}{href}"
        out.append((t, href))
    for t, href in re.findall(r"<item>.*?<title>(.*?)</title>.*?<link>(.*?)</link>", page, re.S):
        out.append((base._text(t.replace("<![CDATA[", "").replace("]]>", "")), href.strip()))
    return out

def work(row):
    status, host, note = base.discover(row)
    rec = {"school": row["school"], "league": row["league"], "host": host, "headlines": [], "pages": {}}
    if not host: return rec
    site = base.Site(host)
    seen = set()
    for path in ARCHIVES + ["/sports/mens-soccer", "/sports/mens-soccer/roster"]:
        st, url, page = site.get(path)
        if st != 200 or not page: continue
        for t, href in links(page, host):
            if host not in href or href in seen: continue
            if ("/news/" in href or "/stories/" in href or "rss" in path) and is_signing_headline(t):
                seen.add(href); rec["headlines"].append([t, href])
            elif SPECIAL.search(t) and "/sports/mens-soccer" in href and "/news/" not in href:
                seen.add(href); rec["headlines"].append([t, href])
    for t, href in rec["headlines"][:40]:
        path = href.split(host, 1)[1]
        st, url, page = site.get(path)
        if st == 200 and page:
            body = re.search(r"(?is)<article.*?</article>", page)
            rec["pages"][href] = base._text(body.group(0) if body else page)[:20000]
    return rec

if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    rows = list(csv.DictReader(open(os.path.join(os.path.dirname(__file__), "juco_soccer_schools.csv"))))
    res, lock = [], threading.Lock()
    def run(r):
        try: x = work(r)
        except Exception as e: x = {"school": r["school"], "error": str(e)[:200], "headlines": [], "pages": {}}
        with lock:
            res.append(x)
            if len(res) % 25 == 0: print("done", len(res), sum(1 for y in res if y.get("host")), sum(len(y["headlines"]) for y in res), flush=True)
    with cf.ThreadPoolExecutor(12) as ex: list(ex.map(run, rows))
    json.dump(res, open(f"{OUT}/destinations.json", "w"))
    print("schools", len(res), "sites", sum(1 for y in res if y.get("host")), "headlines", sum(len(y["headlines"]) for y in res),
          "pages", sum(len(y["pages"]) for y in res))
