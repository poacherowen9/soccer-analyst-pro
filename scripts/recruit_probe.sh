#!/usr/bin/env bash
set -u
mkdir -p out
UA="SoccerPerformanceLab-research/0.2 (+https://github.com/poacherowen9/soccer-analyst-pro)"
get(){ curl -sSL -A "$UA" -o "out/$1" -w "$1 %{http_code} %{size_download}\n" "$2" >> out/status.txt; sleep 2; }
get ncaacom_robots.txt https://www.ncaa.com/robots.txt
get d1_team.html "https://www.ncaa.com/stats/soccer-men/d1/current/team/575"
get d2_team.html "https://www.ncaa.com/stats/soccer-men/d2/current/team/575"
get school.html "https://www.ncaa.com/schools/memphis"
get sidearm_roster.html "https://gotigersgo.com/sports/mens-soccer/roster/2026"
cat out/status.txt
