"""Fetch the NJCAA site template code to find the archive-stats query."""
import json, re, urllib.request, os
UA = "SoccerPerformanceLab-research/0.2 (+https://github.com/poacherowen9/soccer-analyst-pro)"
os.makedirs("out", exist_ok=True)
def get(u): return urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": UA}), timeout=60).read().decode("utf-8", "replace")
site = json.loads(get("https://www.njcaa.org/data/site.json"))
man_url = site["remoteEntry"]; base = man_url.rsplit("/", 1)[0]
m = json.loads(get(man_url))
for e in m["exposes"]:
    if e["name"] == "SiteTemplate":
        for p in e["assets"]["js"]["sync"]:
            open("out/SiteTemplate.js", "w").write(get(f"{base}/{p}"))
s = open("out/SiteTemplate.js").read()
for name in ["n1e", "i1e", "o1e"]:
    for mm in re.finditer(r"(async )?function %s\(" % name, s):
        open(f"out/{name}.txt", "w").write(s[mm.start(): mm.start() + 6000])
qs = sorted(set(re.findall(r"query (\w+)", s)))
open("out/queries.txt", "w").write("\n".join(qs))
for q in qs:
    if re.search(r"(?i)archiv|histor|generation", q):
        i = s.find("query " + q); open(f"out/q_{q}.txt", "w").write(s[i - 3000: i + 3000])
print(len(s), [q for q in qs if re.search(r"(?i)archiv|histor|generation", q)])
