"""Pull NJCAA men's soccer game results (2025 archive + 2026 live), national polls and awards
from the public data njcaa.org's own pages load."""
import json, gzip, time, urllib.request, urllib.parse, os
UA = "SoccerPerformanceLab-research/0.2 (+https://github.com/poacherowen9/soccer-analyst-pro)"
G = "https://public-graphql-api.ardorsportshub.com/public/graphql"
T = "404933495157163011"
os.makedirs("out/x", exist_ok=True)
def http(u, data=None, h=None):
    req = urllib.request.Request(u, data=data, headers={"User-Agent": UA, "accept-encoding": "gzip", **(h or {})})
    for i in range(3):
        try:
            with urllib.request.urlopen(req, timeout=180) as r:
                b = r.read()
                if b[:2] == b"\x1f\x8b": b = gzip.decompress(b)
                return json.loads(b)
        except Exception as e:
            err = str(e); time.sleep(10)
    return {"errors": [err]}
def gql(q, v): return http(G, json.dumps({"query": q, "variables": v}).encode(), {"content-type": "application/json"})
def save(name, obj): json.dump(obj, open(f"out/x/{name}.json", "w"))
GAMES = "gameId date opponent opponentTeamId opponentTenantId homeAway teamScore oppScore result isNeutralSite seasonPhase isPostseason isTournament isAssociation isRegion isConference"
QG = """query S($tenantId: ID!, $season: String!, $sport: String!, $division: String) {
  seasonStats(tenantId: $tenantId, season: $season, sport: $sport, division: $division, includePlayers: false, includeGames: true, useRegionLeaders: false) {
    schoolCount schools { school teamId tenantId totals games { %s } } } }""" % GAMES
for div in ["div1", "div2", "div3"]:
    r = gql(QG, {"tenantId": T, "season": "2026-27", "sport": "msoc", "division": div}); save(f"games_2026_{div}", r)
    print("games 2026", div, str(r)[:150], flush=True); time.sleep(2)
    cursor, page = None, 0
    while page < 40:
        p = {"tenant_id": T, "season": "2025-26", "sport": "msoc", "sport_id": "14", "gender_id": "1", "include_players": "false",
             "include_games": "true", "division": div, "limit": "50"}
        if cursor: p["cursor"] = cursor
        r = http("https://api.ardorsportshub.com/tenant/stats?" + urllib.parse.urlencode(p)); save(f"games_2025_{div}_{page}", r)
        print("games 2025", div, page, len(r.get("schools") or []), r.get("hasMore"), flush=True); page += 1; time.sleep(2)
        if r.get("hasMore") and r.get("nextCursor"): cursor = r["nextCursor"]
        else: break
QP = """query P($tenantId: ID!, $seasonId: ID!, $sportId: ID!, $genderId: ID, $limit: Int) {
  publishedPolls(tenantId: $tenantId, seasonId: $seasonId, sportId: $sportId, genderId: $genderId, limit: $limit) {
    published publication { title divisionCode genderCode publishedAt }
    results { rank displayOrder ranked teamSeasonId teamTenantId teamName points firstPlaceVotes previousRank record } } }"""
for sid in ["26", "27"]:
    r = gql(QP, {"tenantId": T, "seasonId": sid, "sportId": "14", "genderId": "1", "limit": 200}); save(f"polls_{sid}", r)
    print("polls", sid, str(r)[:200], flush=True); time.sleep(2)
QA = """query A($tenantId: ID!, $sport: String!, $season: String, $kind: String, $limit: Int, $cursor: String) {
  tenantAwards(tenantId: $tenantId, sport: $sport, season: $season, kind: $kind, limit: $limit, cursor: $cursor) {
    tenantId sport season nextCursor honors { kind honorId awardId title designation designationName week division pubdate
      playerName schoolTenantId schoolName regionId regionName source season sportCode } } }"""
for season in ["2025-26", "2026-27"]:
    cursor, page = None, 0
    while page < 60:
        r = gql(QA, {"tenantId": T, "sport": "msoc", "season": season, "limit": 200, "cursor": cursor}); save(f"awards_{season}_{page}", r)
        a = (r.get("data") or {}).get("tenantAwards") or {}
        print("awards", season, page, len(a.get("honors") or []), str(r.get("errors"))[:200], flush=True); page += 1; time.sleep(2)
        cursor = a.get("nextCursor")
        if not cursor: break
