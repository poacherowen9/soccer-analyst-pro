"""Fetch NJCAA 2026 box scores (public feed njcaa.org game pages use) for teams whose season stats are incomplete."""
import json, time, urllib.request, os
UA = "SoccerPerformanceLab-research/0.2 (+https://github.com/poacherowen9/soccer-analyst-pro)"
G = "https://public-graphql-api.ardorsportshub.com/public/graphql"; T = "404933495157163011"
os.makedirs("out/box", exist_ok=True)
Q = """query B($tenantId: ID!, $gameId: ID!) {
  getGame(tenantId: $tenantId, id: $gameId) { id homeTeamId awayTeamId date homeTeamName awayTeamName homeScore awayScore status hasBoxscore }
  gameBoxscoreDetails(tenantId: $tenantId, gameId: $gameId) { gameId hasBoxscore teams { teamSeasonId tenantId homeAway name score stats } players { playerId number name position team stats } } }"""
def gql(v):
    req = urllib.request.Request(G, data=json.dumps({"query": Q, "variables": v}).encode(), headers={"User-Agent": UA, "content-type": "application/json"})
    for i in range(3):
        try: return json.loads(urllib.request.urlopen(req, timeout=60).read())
        except Exception as e: err = str(e); time.sleep(5)
    return {"errors": [err]}
targets = json.load(open("scripts/njcaa_box_targets.json"))
seen, n, ok = set(), 0, 0
t0 = time.time()
for t in targets:
    for gid in t["games"]:
        if gid in seen: continue
        seen.add(gid)
        copies = []
        for ten in (t.get("tenants") or []) or [T]:
            r2 = gql({"tenantId": ten, "gameId": gid}); time.sleep(0.25)
            if ((r2.get("data") or {}).get("gameBoxscoreDetails") or {}).get("players"): copies.append({"tenant": ten, "r": r2})
        r = copies[0]["r"] if copies else {}
        for i, c in enumerate(copies[1:], 1):
            json.dump({"school": t["school"], "gameId": gid, "r": c["r"]}, open(f"out/box/{gid}_{i}.json", "w"))
        json.dump({"school": t["school"], "gameId": gid, "r": r}, open(f"out/box/{gid}.json", "w"))
        n += 1; ok += bool(((r.get("data") or {}).get("gameBoxscoreDetails") or {}).get("players"))
        if n <= 3 or n % 200 == 0: print(n, ok, t["school"], str(r)[:200], round(time.time() - t0), flush=True)
        time.sleep(0.5)
print("games", n, "with player box", ok)
