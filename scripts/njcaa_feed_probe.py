"""Find NJCAA's archive stats reader settings (public site config) and test one archive request."""
import json, re, urllib.request, urllib.parse, os
UA = "SoccerPerformanceLab-research/0.2 (+https://github.com/poacherowen9/soccer-analyst-pro)"
os.makedirs("out", exist_ok=True)
def get(u, data=None, h=None):
    hh = {"User-Agent": UA, **(h or {})}
    return urllib.request.urlopen(urllib.request.Request(u, data=data, headers=hh), timeout=90).read().decode("utf-8", "replace")
site = json.loads(get("https://www.njcaa.org/data/site.json"))
hits = {}
def walk(o, p=""):
    if isinstance(o, dict):
        for k, v in o.items():
            if re.search(r"(?i)histor|archive|readapi|scope", k): hits[p + k] = v if not isinstance(v, (dict, list)) else json.dumps(v)[:400]
            walk(v, p + k + ".")
    elif isinstance(o, list):
        for v in o[:50]: walk(v, p)
walk(site)
print(json.dumps(hits, indent=1)[:3000])
G = "https://public-graphql-api.ardorsportshub.com/public/graphql"
q = {"query": "query($t: ID!, $s: String){ listTeamSports(tenantId: $t, season: $s){ groups { sport sportName gender sportId genderId } } }",
     "variables": {"t": "404933495157163011", "s": "2025-26"}}
r = json.loads(get(G, json.dumps(q).encode(), {"content-type": "application/json"}))
groups = [g for g in r["data"]["listTeamSports"]["groups"] if g["sport"] == "msoc"]
print("groups", groups)
base = None
for k, v in hits.items():
    if isinstance(v, str) and v.startswith("http") and re.search(r"(?i)read|histor|archive", k): base = v.rstrip("/")
print("base", base)
if base and groups:
    g = groups[0]
    params = {"tenant_id": "404933495157163011", "season": "2025-26", "sport": "msoc", "sport_id": g["sportId"], "gender_id": g["genderId"],
              "include_players": "true", "include_games": "false", "division": "div1", "player_offset": "0", "player_limit": "5", "limit": "2"}
    try:
        t = get(f"{base}/tenant/stats?{urllib.parse.urlencode(params)}", h={"accept": "application/json"})
        open("out/archive_sample.json", "w").write(t); print("archive ok", t[:1500])
    except Exception as e:
        print("archive err", e)
