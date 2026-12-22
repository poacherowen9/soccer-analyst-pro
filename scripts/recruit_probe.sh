#!/usr/bin/env bash
set -u
mkdir -p out/t
UA="SoccerPerformanceLab-research/0.1 (+https://github.com/poacherowen9/soccer-analyst-pro)"
curl -sSL -A "$UA" -o out/site.json https://www.njcaa.org/data/site.json
python3 - <<'PY' > out/remote.txt
import json,re
s=open('out/site.json').read()
print('\n'.join(sorted(set(re.findall(r'https?://[^"\s]+', s)))))
PY
# fetch any remoteEntry / js referenced, then follow js imports one level deep (two passes)
grep -E '\.js|remoteEntry|manifest' out/remote.txt > out/js.txt || true
for pass in 1 2 3; do
  while read u; do f="out/t/$(echo "$u" | md5sum | cut -c1-10)_$(basename "${u%%\?*}")"; [ -f "$f" ] && continue; curl -sSL -A "$UA" -o "$f" "$u"; echo "$u -> $f" >> out/fetched.txt; sleep 0.3; done < out/js.txt
  for f in out/t/*; do base=$(grep -E "^.* -> $f$" out/fetched.txt | head -1 | sed 's/ -> .*//'); dir="${base%/*}"; grep -oE '"\./[A-Za-z0-9_./-]+\.js"' "$f" | tr -d '"' | sed "s#^\./#$dir/#"; done | sort -u > out/js2.txt
  cat out/js2.txt >> out/js.txt; sort -u -o out/js.txt out/js.txt
done
wc -l out/js.txt; ls out/t | wc -l
