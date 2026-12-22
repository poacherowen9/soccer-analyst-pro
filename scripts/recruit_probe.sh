#!/usr/bin/env bash
set -u
mkdir -p out
UA="SoccerPerformanceLab-research/0.1 (+https://github.com/poacherowen9/soccer-analyst-pro)"
curl -sSL -A "$UA" -o out/index.js https://www.njcaa.org/assets/index-CbEmpKFi.js
# also any lazily loaded chunks referenced by the bundle
grep -oE '"(\./|/assets/)[A-Za-z0-9_.-]+\.js"' out/index.js | tr -d '"' | sed 's#^\./#/assets/#' | sort -u | head -150 > out/chunks.txt
mkdir -p out/chunks
while read c; do curl -sSL -A "$UA" -o "out/chunks/$(basename $c)" "https://www.njcaa.org$c"; sleep 0.5; done < out/chunks.txt
ls -la out out/chunks | head; wc -l out/chunks.txt
