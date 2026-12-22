#!/usr/bin/env bash
set -u
mkdir -p out/stats
python3 - <<'PY' > out/log.txt 2>&1
import sys, json; sys.path.insert(0, 'scripts'); sys.argv = ['x', 'out']
import collect_naia_nccaa_transfers as c
names = ["Toccoa Falls College", "Alice Lloyd College", "Pensacola Christian College", "Boyce College",
         "Central Christian College of the Bible", "Grace Christian University", "Faith Baptist Bible College",
         "Southwestern Adventist University", "Johnson University", "Mid-Atlantic Christian University",
         "Crown College (Minnesota)", "Ecclesia College", "Kentucky Christian University", "Ozark Christian College",
         "Manhattan Christian College", "Bob Jones University", "Welch College", "Emmaus Bible College"]
res = [c.work((n, "NCCAA")) for n in names]
json.dump(res, open('out/naia_nccaa.json', 'w'))
for r in res: print(r['name'], r['site'], r['roster_status'], len(r['players']), r['stats_saved'])
PY
cat out/log.txt
