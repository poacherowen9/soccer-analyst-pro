#!/usr/bin/env bash
# Temporary probe: saves robots.txt and sample pages so the collector can be written against real markup.
set -u
mkdir -p out
UA="SoccerPerformanceLab-research/0.1 (+https://github.com/poacherowen9/soccer-analyst-pro)"
get(){ curl -sSL -A "$UA" -o "out/$1" -w "$1 %{http_code} %{size_download}\n" "$2" >> out/status.txt; sleep 2; }
get njcaa_robots.txt https://njcaa.prestosports.com/robots.txt
get cccaa_robots.txt https://cccaa.prestosports.com/robots.txt
get njcaa_d1_2025_players.html https://njcaa.prestosports.com/sports/msoc/2025-26/div1/players
get njcaa_d1_2026_players.html https://njcaa.prestosports.com/sports/msoc/2026-27/div1/players
get njcaa_d1_2025_leaders.html https://njcaa.prestosports.com/sports/msoc/2025-26/div1/leaders
get njcaa_d1_2025_teams.html https://njcaa.prestosports.com/sports/msoc/2025-26/div1/teams
get cccaa_2025_teams.html https://cccaa.prestosports.com/sports/msoc/2025-26/teams
get cccaa_2025_players.html https://cccaa.prestosports.com/sports/msoc/2025-26/players
get cccaa_2024_merritt.html https://cccaa.prestosports.com/sports/msoc/2024-25/teams/merritt
cat out/status.txt
