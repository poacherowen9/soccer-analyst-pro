import json, time, urllib.request, os
UA = "SoccerPerformanceLab-research/0.2 (+https://github.com/poacherowen9/soccer-analyst-pro)"
G = "https://public-graphql-api.ardorsportshub.com/public/graphql"; T = "404933495157163011"
os.makedirs("out/aw", exist_ok=True)
def gql(q, v):
    req = urllib.request.Request(G, data=json.dumps({"query": q, "variables": v}).encode(), headers={"User-Agent": UA, "content-type": "application/json"})
    try: return json.loads(urllib.request.urlopen(req, timeout=120).read())
    except Exception as e: return {"errors": [str(e)]}
QA = """query A($tenantId: ID!, $sport: String!, $season: String, $kind: String, $limit: Int, $cursor: String) {
  tenantAwards(tenantId: $tenantId, sport: $sport, season: $season, kind: $kind, limit: $limit, cursor: $cursor) {
    season nextCursor honors { kind honorId title designationName division pubdate playerName schoolName regionName source season } } }"""
for label, v in [("none", {}), ("2026", {"season": "2026"}), ("2026-27aa", {"season": "2026-27", "kind": "all_america"}), ("2026-27", {"season": "2026-27"})]:
    cursor, page, tot = None, 0, []
    while page < 40:
        r = gql(QA, {"tenantId": T, "sport": "msoc", "limit": 200, "cursor": cursor, **v})
        a = (r.get("data") or {}).get("tenantAwards") or {}
        tot += a.get("honors") or []
        page += 1; cursor = a.get("nextCursor"); time.sleep(1)
        if not cursor: break
    json.dump(tot, open(f"out/aw/{label}.json", "w"))
    seasons = {}
    for h in tot: seasons[h.get("season")] = seasons.get(h.get("season"), 0) + 1
    print(label, len(tot), seasons, str(r.get("errors"))[:200], flush=True)
