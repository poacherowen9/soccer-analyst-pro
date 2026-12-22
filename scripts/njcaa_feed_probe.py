import json, urllib.request, os
UA = "SoccerPerformanceLab-research/0.2 (+https://github.com/poacherowen9/soccer-analyst-pro)"
os.makedirs("out", exist_ok=True)
def get(u): return urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": UA}), timeout=60).read().decode("utf-8", "replace")
site = json.loads(get("https://www.njcaa.org/data/site.json"))
base = site["remoteEntry"].rsplit("/", 1)[0]; m = json.loads(get(site["remoteEntry"]))
for e in m["exposes"]:
    if e["name"] == "SiteTemplate":
        for p in e["assets"]["js"]["sync"]: open("out/SiteTemplate.js", "w").write(get(f"{base}/{p}"))
