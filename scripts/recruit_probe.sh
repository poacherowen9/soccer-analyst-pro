#!/usr/bin/env bash
set -u
mkdir -p out
UA="SoccerPerformanceLab-research/0.1 (+https://github.com/poacherowen9/soccer-analyst-pro)"
get(){ curl -sSL -A "$UA" -D "out/$1.hdr" -o "out/$1" -w "$1 %{http_code} %{size_download} %{content_type}\n" "$2" >> out/status.txt; sleep 3; }
get robots.txt https://www.njcaa.org/robots.txt
get team_stats.html "https://www.njcaa.org/teams/407790050776974638/msoc/2026-27/div1/stats?tenant=405079646493738444"
get team_stats2.html "https://njcaa.org/sports/teams/407466471413777636/statistics?team=407466471413777636&sport=msoc&season=2026-27&view=overview"
get rankings.html "https://www.njcaa.org/sports/rankings?sport=msoc&season=2026-27&division=div1"
get stats_d1.html "https://www.njcaa.org/sports/msoc/2026-27/div1/stats"
get leaders_d1.html "https://www.njcaa.org/sports/stats?sport=msoc&season=2026-27&division=div1"
get teams_d1.html "https://www.njcaa.org/sports/msoc/2026-27/div1/teams"
cat out/status.txt
