#!/usr/bin/env bash
set -u
mkdir -p out
python3 scripts/collect_naia_nccaa_transfers.py out > out/log.txt 2>&1; tail -20 out/log.txt
