#!/usr/bin/env bash
set -u
mkdir -p out
UA="SoccerPerformanceLab-research/0.2 (+https://github.com/poacherowen9/soccer-analyst-pro)"
get(){ curl -sSL -A "$UA" -o "out/$1" -w "$1 %{http_code} %{size_download}\n" "$2" >> out/status.txt; sleep 3; }
get ncaa_robots.txt https://stats.ncaa.org/robots.txt
get ncaa_rankings.html "https://stats.ncaa.org/rankings/change_sport_year_div"
get ncaa_team.html "https://stats.ncaa.org/teams/history?org_id=193&sport_code=MSO"
get ncaacom_stats.html "https://www.ncaa.com/stats/soccer-men/d1/current/individual/5"
get naia_robots.txt https://naiastats.prestosports.com/robots.txt
cat out/status.txt
