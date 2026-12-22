#!/usr/bin/env bash
set -u
mkdir -p out
python3 scripts/collect_juco_destinations.py out > out/log.txt 2>&1; tail -5 out/log.txt
