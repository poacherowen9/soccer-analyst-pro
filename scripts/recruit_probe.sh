#!/usr/bin/env bash
set -u
mkdir -p out
UA="SoccerPerformanceLab-research/0.2 (+https://github.com/poacherowen9/soccer-analyst-pro)"
get(){ curl -sSL -A "$UA" -o "out/$1" -w "$1 %{http_code} %{size_download}\n" "$2" >> out/status.txt; sleep 2; }
get ivc.html "https://ivclasers.com/sports/msoc/2025-26/teams"
get marin.html "https://athletics.marin.edu/sports/msoc/2025-26/teams"
get pcc.html "https://pcclancers.com/sports/msoc/2025-26/teams"
get cabrillo.html "https://athletics.cabrillo.edu/sports/msoc/2024-25/teams/cabrillo"
get nccaa.html "https://thenccaa.org/sports/mens-soccer"
get nccaa_robots.txt "https://thenccaa.org/robots.txt"
for f in out/*.html; do echo "$f $(grep -c 'Human Verification\|awswaf\|challenge' $f)" >> out/status.txt; done
cat out/status.txt
