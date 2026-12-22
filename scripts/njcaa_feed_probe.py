"""Pull 2026 NJCAA men's soccer team schedules/results (public feed njcaa.org pages use)."""
import json, time, urllib.request, os
UA = "SoccerPerformanceLab-research/0.2 (+https://github.com/poacherowen9/soccer-analyst-pro)"
G = "https://public-graphql-api.ardorsportshub.com/public/graphql"; T = "404933495157163011"
os.makedirs("out/s", exist_ok=True)
def gql(q, v):
    req = urllib.request.Request(G, data=json.dumps({"query": q, "variables": v}).encode(), headers={"User-Agent": UA, "content-type": "application/json"})
    for i in range(3):
        try: return json.loads(urllib.request.urlopen(req, timeout=120).read())
        except Exception as e: err = str(e); time.sleep(8)
    return {"errors": [err]}
QT = """query S($tenantId: ID!, $season: String!, $sport: String!, $division: String) {
  seasonStats(tenantId: $tenantId, season: $season, sport: $sport, division: $division, includePlayers: false, includeGames: false, useRegionLeaders: false) {
    schools { school teamId tenantId totals } } }"""
QS = """query TS($tenantId: ID!, $teamId: ID!, $sportId: ID!, $seasonId: ID!, $genderId: ID, $limit: Int) {
  schedule(tenantId: $tenantId, teamSeasonId: $teamId, sportId: $sportId, seasonId: $seasonId, genderId: $genderId, limit: $limit) {
    games { gameId: id entryKind title date opponentName homeTeamName awayTeamName isHome homeScore awayScore status result isNeutralSite seasonPhase isPostseason isTournament isAssociation isRegion isConference } } }"""
teams = []
for div in ["div1", "div2", "div3"]:
    r = gql(QT, {"tenantId": T, "season": "2026-27", "sport": "msoc", "division": div}); time.sleep(1)
    for s in r["data"]["seasonStats"]["schools"]: teams.append((div, s))
json.dump(teams, open("out/s/teams.json", "w"))
ok = 0
for i, (div, s) in enumerate(teams):
    r = gql(QS, {"tenantId": T, "teamId": s["teamId"], "sportId": "14", "seasonId": "27", "genderId": "1", "limit": 100})
    json.dump({"div": div, "team": s, "r": r}, open(f"out/s/{i:03d}.json", "w"))
    n = len(((r.get("data") or {}).get("schedule") or {}).get("games") or [])
    ok += n > 0
    if i < 3 or i % 40 == 0: print(i, s["school"], n, str(r.get("errors"))[:150], flush=True)
    time.sleep(1)
print("teams", len(teams), "with games", ok)
