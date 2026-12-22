"""Find NCCAA men's soccer member schools from thenccaa.org (public pages, robots.txt honoured)."""
import re, os, time, json, urllib.request, urllib.robotparser, urllib.parse
UA = "SoccerPerformanceLab-research/0.2 (+https://github.com/poacherowen9/soccer-analyst-pro)"
os.makedirs("out", exist_ok=True)
rp = urllib.robotparser.RobotFileParser("https://thenccaa.org/robots.txt"); rp.read()
def get(u):
    if not rp.can_fetch(UA, u): print("robots disallow", u); return 0, ""
    try:
        r = urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": UA}), timeout=60)
        return r.status, r.read().decode("utf8", "ignore")
    except Exception as e:
        print("ERR", u, e); return 0, ""
st, home = get("https://thenccaa.org/sports/mens-soccer"); time.sleep(2)
cands = set(re.findall(r'href="(/[^"#?]*(?:standings|members|schools|teams|directory|stats)[^"#]*)"', home, re.I))
cands |= {"/sports/mens-soccer/standings", "/standings.aspx?path=msoc", "/sports/2025/7/1/members.aspx"}
print("candidates", sorted(cands)[:40])
names = {}
for c in sorted(cands)[:25]:
    st, h = get(urllib.parse.urljoin("https://thenccaa.org", c)); time.sleep(2)
    print("PAGE", st, c, len(h))
    for href, txt in re.findall(r'<a[^>]+href="(https?://[^"]+)"[^>]*>(.*?)</a>', h, re.S):
        t = re.sub(r"<[^>]+>|\s+", " ", txt).strip()
        host = urllib.parse.urlparse(href).netloc
        if t and len(t) > 3 and "thenccaa" not in host and not re.search(r"facebook|twitter|instagram|youtube|sidearm|x\.com|apple|google|tiktok", host):
            names[t] = href
    for t in re.findall(r'<td[^>]*>\s*(?:<[^>]+>\s*)*([A-Z][A-Za-z.&\' -]+(?:University|College|Institute)[A-Za-z.&\' -]*)', h):
        names.setdefault(t.strip(), "")
json.dump(names, open("out/nccaa_schools.json", "w"), indent=1)
print(len(names)); [print(k, v) for k, v in list(names.items())[:120]]
