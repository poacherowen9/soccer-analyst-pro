"""Collect NJCAA men's soccer player season stats from njcaa.org's public stats feed
(the same open endpoint the NJCAA website loads its stats pages from; no key used)."""
import json, time, urllib.request, os
UA = "SoccerPerformanceLab-research/0.2 (+https://github.com/poacherowen9/soccer-analyst-pro)"
URL = "https://public-graphql-api.ardorsportshub.com/public/graphql"
TENANT = "404933495157163011"
os.makedirs("out/raw", exist_ok=True)
Q = """query S($tenantId: ID!, $season: String!, $sport: String!, $division: String,
  $playerOffset: Int, $playerLimit: Int) {
  seasonStats(tenantId: $tenantId, season: $season, sport: $sport, division: $division,
    playerOffset: $playerOffset, playerLimit: $playerLimit, includePlayers: true,
    includeGames: false, useRegionLeaders: false) {
    season sport statColumns { key label } schoolCount playerTotal playerOffset playerLimit source
    schools { school teamId tenantId totals
      players { playerId name number position year height weight hometown highSchool rosterStatus active stats } }
  } }"""
def gql(v):
    body = json.dumps({"query": Q, "variables": v}).encode()
    req = urllib.request.Request(URL, data=body, headers={"content-type": "application/json", "User-Agent": UA})
    for attempt in range(3):
        try:
            return json.loads(urllib.request.urlopen(req, timeout=120).read())
        except Exception as e:
            err = str(e); time.sleep(10)
    return {"errors": [{"message": err}]}
summary = []
for season in ["2026-27", "2025-26", "2024-25"]:
    for div in ["div1", "div2", "div3"]:
        off, page = 0, 0
        while True:
            r = gql({"tenantId": TENANT, "season": season, "sport": "msoc", "division": div, "playerOffset": off, "playerLimit": 500})
            time.sleep(2)
            fn = f"out/raw/{season}_{div}_{page}.json"
            json.dump(r, open(fn, "w"))
            ss = (r.get("data") or {}).get("seasonStats") or {}
            n = sum(len(s.get("players") or []) for s in ss.get("schools") or [])
            summary.append(f"{season} {div} page{page} schools={ss.get('schoolCount')} total={ss.get('playerTotal')} got={n} err={str(r.get('errors'))[:200]}")
            print(summary[-1], flush=True)
            tot = ss.get("playerTotal") or 0
            off += 500; page += 1
            if not n or off >= tot or page > 20:
                break
