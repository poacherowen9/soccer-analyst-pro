#!/usr/bin/env bash
set -u
mkdir -p out/tpl
UA="SoccerPerformanceLab-research/0.1 (+https://github.com/poacherowen9/soccer-analyst-pro)"
B=https://media.ardorsportshub.com/_assets/site-template/releases/99f34bf6ec782f4cc52c0e46e3cda49babfe9d48
while read p; do curl -sSL -A "$UA" -o "out/tpl/$(basename $p)" "$B/$p"; sleep 0.2; done < scripts/recruit_tpl_js.txt
# try a few static stats asset names for men's soccer
M=https://media.ardorsportshub.com/404933495157163011/templates/njcaa/assets
for n in stats-msoc-2026-27-di stats-msoc-2026-27-div1 stats-msoc-2025-26-di stats-msoc-2026-27-d1; do curl -sSL -A "$UA" -o "out/$n.json" -w "$n %{http_code} %{size_download}\n" "$M/$n.json" >> out/status.txt; done
cat out/status.txt
