"""Probe: read njcaa.org's public site config and test its public stats data feed."""
import json, re, urllib.request, os
UA = "SoccerPerformanceLab-research/0.2 (+https://github.com/poacherowen9/soccer-analyst-pro)"
os.makedirs("out", exist_ok=True)
def get(u):
    return urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": UA}), timeout=60).read().decode()
site = json.loads(get("https://www.njcaa.org/data/site.json"))
found = {}
def walk(o, p=""):
    if isinstance(o, dict):
        for k, v in o.items():
            if isinstance(v, str) and ("graphql" in k.lower() or "graphql" in v.lower() or "apikey" in k.lower() or k.lower() == "tenantid"):
                found[p + k] = v
            walk(v, p + k + ".")
    elif isinstance(o, list):
        for v in o: walk(v, p)
walk(site)
open("out/config_keys.json", "w").write(json.dumps(found, indent=1))
print(json.dumps({k: (v[:60] + "...") for k, v in found.items()}, indent=1))
tenant = site.get("tenantId")
urls = [v for k, v in found.items() if v.startswith("http") and "graphql" in v]
keys = [v for k, v in found.items() if "key" in k.lower()]
Q = """query($tenantId: ID!) { listTenantSeasons(tenantId: $tenantId) { current seasons { seasonId season current } } }"""
for u in urls:
    for key in [None] + keys:
        h = {"content-type": "application/json", "User-Agent": UA}
        if key: h["x-api-key"] = key
        try:
            r = urllib.request.urlopen(urllib.request.Request(u, data=json.dumps({"query": Q, "variables": {"tenantId": tenant}}).encode(), headers=h), timeout=60).read().decode()
            print("OK", u, bool(key), r[:300])
            open("out/seasons.json", "w").write(r)
        except Exception as e:
            print("ERR", u, bool(key), str(e)[:120])
