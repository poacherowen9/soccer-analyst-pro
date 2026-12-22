"""Fetch United Soccer Coaches award pages (public) and any Junior College All-Region PDFs they link to."""
import re, os, time, urllib.request, urllib.robotparser
UA = "SoccerPerformanceLab-research/0.2 (+https://github.com/poacherowen9/soccer-analyst-pro)"
os.makedirs("out/usc", exist_ok=True)
rp = urllib.robotparser.RobotFileParser("https://unitedsoccercoaches.org/robots.txt"); rp.read()
def get(u):
    if not rp.can_fetch(UA, u): print("robots disallow", u); return 0, b""
    try:
        r = urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": UA}), timeout=60)
        return r.status, r.read()
    except Exception as e:
        print("ERR", u, e); return 0, b""
pages = ["https://unitedsoccercoaches.org/?p=60868"]
st, b = get("https://unitedsoccercoaches.org/category/college"); time.sleep(2)
html = b.decode("utf8", "ignore")
for u in re.findall(r'href="(https://unitedsoccercoaches\.org/[^"]*(?:award-winners|all-region)[^"]*)"', html, re.I):
    if u not in pages: pages.append(u)
seen = set()
for p in pages[:15]:
    st, b = get(p); time.sleep(2); h = b.decode("utf8", "ignore")
    print("PAGE", st, p, len(h))
    for href, txt in re.findall(r'<a[^>]+href="([^"]+)"[^>]*>(.*?)</a>', h, re.S):
        if re.search(r"(?i)(junior|jc|juco|two-year)", href + txt) and re.search(r"(?i)all-region|region", href + txt) and href not in seen:
            seen.add(href); print("  LINK", href, re.sub("<[^>]+>", "", txt).strip()[:60])
            if href.lower().endswith(".pdf") or "uploads" in href:
                st2, b2 = get(href); time.sleep(2)
                if st2 == 200: open("out/usc/" + href.rsplit("/", 1)[-1], "wb").write(b2)
            else:
                st2, b2 = get(href); time.sleep(2)
                if st2 == 200:
                    open("out/usc/" + re.sub(r"[^a-z0-9]+", "_", href.lower())[-80:] + ".html", "wb").write(b2)
                    for pdf in re.findall(r'href="([^"]+\.pdf)"', b2.decode("utf8", "ignore")):
                        st3, b3 = get(pdf); time.sleep(2)
                        if st3 == 200: open("out/usc/" + pdf.rsplit("/", 1)[-1], "wb").write(b3); print("    PDF", pdf)
