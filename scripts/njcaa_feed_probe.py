"""Collect NJCAA men's soccer 2025 (archived season) player stats from the archive reader
that njcaa.org's own pages use (api.ardorsportshub.com/tenant/stats, public, no key)."""
import json, gzip, time, urllib.request, urllib.parse, os
UA = "SoccerPerformanceLab-research/0.2 (+https://github.com/poacherowen9/soccer-analyst-pro)"
os.makedirs("out/archive", exist_ok=True)
def get(u):
    req = urllib.request.Request(u, headers={"User-Agent": UA, "accept": "application/json", "accept-encoding": "gzip"})
    for i in range(3):
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                b = r.read()
                if r.headers.get("Content-Encoding") == "gzip" or b[:2] == b"\x1f\x8b": b = gzip.decompress(b)
                return json.loads(b)
        except Exception as e:
            err = e; time.sleep(10)
    raise err
for div in ["div1", "div2", "div3"]:
    cursor, off, page = None, 0, 0
    while page < 200:
        p = {"tenant_id": "404933495157163011", "season": "2025-26", "sport": "msoc", "sport_id": "14", "gender_id": "1",
             "include_players": "true", "include_games": "false", "division": div, "player_offset": str(off),
             "player_limit": "500", "limit": "50"}
        if cursor: p["cursor"] = cursor
        r = get("https://api.ardorsportshub.com/tenant/stats?" + urllib.parse.urlencode(p))
        json.dump(r, open(f"out/archive/{div}_{page}.json", "w"))
        np_ = sum(len(s.get("players") or []) for s in r.get("schools") or []) + len(r.get("players") or [])
        print(div, page, "schools", len(r.get("schools") or []), "players", np_, "hasMore", r.get("hasMore"), "hasMorePlayers", r.get("hasMorePlayers"), "total", r.get("playerTotal"), flush=True)
        page += 1; time.sleep(2)
        if r.get("hasMore") and r.get("nextCursor"):
            cursor = r["nextCursor"]
        if r.get("hasMorePlayers"):
            off = r.get("nextPlayerOffset") or off + 500
        if not r.get("hasMore") and not r.get("hasMorePlayers"):
            break
