#!/usr/bin/env bash
set -u
mkdir -p out
python3 - <<'PY'
import csv, re, time, json, urllib.request, urllib.parse, ssl
UA = "SoccerPerformanceLab-research/0.2 (+https://github.com/poacherowen9/soccer-analyst-pro)"
def get(u):
    try:
        r = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': UA}), timeout=20)
        return r.status, r.geturl(), r.read(400000).decode('utf8', 'ignore')
    except urllib.error.HTTPError as e:
        return e.code, u, ''
    except Exception as e:
        return 0, u, str(e)[:80]
def kind(code, html):
    if code != 200: return f'http{code}'
    h = html.lower()
    if 'awswaf' in h or 'human verification' in h or 'cf-chl' in h: return 'blocked'
    if 'sidearm' in h: return 'sidearm'
    if 'prestosports' in h or 'presto-sport' in h: return 'presto'
    return 'other'
res = []
for s in csv.DictReader(open('scripts/juco_soccer_schools.csv')):
    if s['state'] != 'CA': continue
    edu = s['edu']; found = []
    code, url, html = get(f'https://www.{edu}/')
    time.sleep(1.5)
    for href, text in re.findall(r'<a[^>]+href="([^"]+)"[^>]*>(.*?)</a>', html, re.S | re.I):
        t = re.sub('<[^>]+>', '', text).strip().lower()
        if 'athletic' in t or 'athletic' in href.lower():
            u = urllib.parse.urljoin(url, href)
            host = urllib.parse.urlparse(u).netloc
            if host and host not in [f[0] for f in found]: found.append((host, u))
    out = {'school': s['school'], 'league': s['league'], 'home': code, 'cands': []}
    for host, u in found[:4]:
        if host.endswith(edu) and '/athletic' in u.lower() and host == urllib.parse.urlparse(url).netloc:
            out['cands'].append({'url': u, 'kind': 'page on main site'}); continue
        c2, u2, h2 = get(f'https://{host}/'); time.sleep(1.5)
        k = kind(c2, h2)
        out['cands'].append({'url': u2, 'kind': k})
        if k in ('sidearm', 'other'):
            for path in ['/sports/mens-soccer/stats/2026', '/sports/msoc/2026-27/teams']:
                c3, u3, h3 = get(f'https://{host}{path}'); time.sleep(1.5)
                out['cands'].append({'url': u3, 'kind': kind(c3, h3), 'test': path})
    res.append(out); print(json.dumps(out), flush=True)
json.dump(res, open('out/ca_probe.json', 'w'), indent=1)
PY
