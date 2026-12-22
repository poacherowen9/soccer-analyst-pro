#!/usr/bin/env bash
set -u
mkdir -p out/fy/stats out/na/stats
python3 scripts/collect_four_year_transfers.py out/fy > out/fy/log.txt 2>&1 &
python3 scripts/collect_naia_nccaa_transfers.py out/na > out/na/log.txt 2>&1 &
wait
for f in out/fy/log.txt out/na/log.txt; do tail -n 3 "$f" || true; done
exit 0
