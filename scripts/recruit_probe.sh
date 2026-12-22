#!/usr/bin/env bash
set -u
mkdir -p out
UA="SoccerPerformanceLab-research/0.1 (+https://github.com/poacherowen9/soccer-analyst-pro)"
get(){ curl -sSL -A "$UA" -o "out/$1" -w "$1 %{http_code} %{size_download}\n" "$2" >> out/status.txt; sleep 2; }
get iccac_team.html https://iccac.org/sports/msoc/2025-26/teams/iowawesterncommunitycollege
get iccac_robots.txt https://iccac.org/robots.txt
get accac_team.html https://www.accac.org/sports/msoc/2025-26/teams/mesacommunitycollege
get fcsaa_team.html https://www.thefcsaasports.com/sports/msoc/2025-26/teams/easternfloridastatecollege
get iowalakes.html https://iowalakesathletics.com/sports/msoc/2025-26/teams
get apache.html https://apacheathletics.com/sports/msoc/2025-26/teams
get jccc.html https://www.jcccathletics.com/sports/msoc/2025-26/teams/johnsoncountycommunitycollege
get cccaasports.html https://www.cccaasports.org/sports/msoc/2025-26/teams
get hinds.html https://sports.hindscc.edu/sports/mens-soccer/stats/2026
get hinds_roster.html https://sports.hindscc.edu/sports/mens-soccer/roster/2026
cat out/status.txt
