#!/usr/bin/env bash
set -u
mkdir -p out
UA="SoccerPerformanceLab-research/0.1 (+https://github.com/poacherowen9/soccer-analyst-pro)"
get(){ curl -sSL -A "$UA" -o "out/$1" -w "$1 %{http_code} %{size_download}\n" "$2" >> out/status.txt; sleep 3; }
get csi_robots.txt https://athletics.csi.edu/robots.txt
get csi_2025.html https://athletics.csi.edu/sports/mens-soccer/stats/2025
get nwcc_2025.html https://nwccrangers.com/sports/mens-soccer/stats/2025
get monroe.html https://www.monroeumustangs.com/sports/mens-soccer/stats
get cccsca_saddleback.html https://cccsca.prestosports.com/sports/msoc/2024-25/teams/saddleback
get region9.html https://region9.prestosports.com/sports/msoc/D1/2024-25/teams/northwestcollege
get cccneb.html https://cccneb.prestosports.com/sports/msoc/2024-25/teams
cat out/status.txt
