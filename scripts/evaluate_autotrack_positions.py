#!/usr/bin/env python3
"""Measure auto-tracking accuracy in pitch metres against reference positions.

Compares `tracking_raw.json` from scripts/autotrack_video.py with independently measured
reference positions (for example SoccerTrack v2 pitch-space annotations or provider tracking
for the same footage), so accuracy claims come from measurement rather than inspection.

Reference CSV (metres, same orientation as the video: x 0..105 left->right on screen,
y 0..68 far->near touchline):
    timestamp,player_id,team,x,y            team: any two labels for the teams, 'ball' for the ball
Rows for referees can use team 'ref'; they are matched like players but excluded from team scoring.

Metrics (per analysed frame, players matched one-to-one by minimum total distance, gated at --gate m):
  coverage          share of reference frames that have predictions at all (pitch mapped)
  recall@R          share of reference players with a prediction within R metres
  precision@R       share of predictions within R metres of a reference player
  position error    median / mean / 90th percentile distance of gated matches
  team accuracy     after choosing the best mapping of predicted to reference team labels
  identity          per reference player: purity (share of its matches carried by its most common
                    predicted track) and fragments (number of different predicted tracks); ID switches
  ball              median error and share of reference ball frames with a prediction within 3 m

Standard library only.
"""

import argparse
import csv
import json
import math
import statistics
from collections import Counter, defaultdict


def hungarian(cost):
    """Minimum-cost assignment for a rectangular matrix (list of lists). Returns [(row, col)]."""
    n_rows = len(cost)
    n_cols = len(cost[0]) if n_rows else 0
    if not n_rows or not n_cols:
        return []
    n = max(n_rows, n_cols)
    big = max(max(r) for r in cost) + 1
    a = [[(cost[i][j] if i < n_rows and j < n_cols else big) for j in range(n)] for i in range(n)]
    u, v, p, way = [0.0] * (n + 1), [0.0] * (n + 1), [0] * (n + 1), [0] * (n + 1)
    for i in range(1, n + 1):
        p[0], j0 = i, 0
        minv, used = [math.inf] * (n + 1), [False] * (n + 1)
        while True:
            used[j0] = True
            i0, delta, j1 = p[j0], math.inf, 0
            for j in range(1, n + 1):
                if not used[j]:
                    cur = a[i0 - 1][j - 1] - u[i0] - v[j]
                    if cur < minv[j]:
                        minv[j], way[j] = cur, j0
                    if minv[j] < delta:
                        delta, j1 = minv[j], j
            for j in range(n + 1):
                if used[j]:
                    u[p[j]] += delta
                    v[j] -= delta
                else:
                    minv[j] -= delta
            j0 = j1
            if p[j0] == 0:
                break
        while True:
            j1 = way[j0]
            p[j0] = p[j1]
            j0 = j1
            if j0 == 0:
                break
    return [(p[j] - 1, j - 1) for j in range(1, n + 1) if p[j] and p[j] - 1 < n_rows and j - 1 < n_cols]


def load_reference(path):
    frames, ball = defaultdict(list), {}
    with open(path, newline="", encoding="utf-8-sig") as fh:
        for r in csv.DictReader(fh):
            t, x, y = float(r["timestamp"]), float(r["x"]), float(r["y"])
            if str(r.get("team", "")).lower() == "ball" or str(r.get("player_id", "")).lower() == "ball":
                ball[t] = (x, y)
            else:
                frames[t].append((str(r["player_id"]), str(r["team"]), x, y))
    return frames, ball


def load_prediction(path):
    raw = json.load(open(path, encoding="utf-8"))
    teams = {str(k): v.get("team", "unknown") for k, v in raw.get("tracks", {}).items()}
    frames = defaultdict(list)
    for t, tid, x, y in raw.get("positions", []):
        frames[float(t)].append((str(tid), teams.get(str(tid), "unknown"), float(x), float(y)))
    ball = {float(t): (float(x), float(y)) for t, x, y in raw.get("ball", [])}
    return frames, ball


def _nearest_time(times, t, tol):
    lo, hi = 0, len(times)
    while lo < hi:
        mid = (lo + hi) // 2
        if times[mid] < t:
            lo = mid + 1
        else:
            hi = mid
    best = None
    for k in (lo - 1, lo):
        if 0 <= k < len(times) and abs(times[k] - t) <= tol and (best is None or abs(times[k] - t) < abs(best - t)):
            best = times[k]
    return best


def evaluate(ref_frames, ref_ball, pred_frames, pred_ball, gate=5.0, radius=2.0, tol=0.11, offset=0.0):
    pred_times = sorted(pred_frames)
    pball_times = sorted(pred_ball)
    errors, matches = [], []
    ref_total = pred_total = within_ref = within_pred = 0
    covered = 0
    for t in sorted(ref_frames):
        refs = ref_frames[t]
        pt = _nearest_time(pred_times, t + offset, tol)
        ref_total += len(refs)
        if pt is None:
            continue
        covered += 1
        preds = pred_frames[pt]
        pred_total += len(preds)
        if not preds:
            continue
        cost = [[math.dist(r[2:], p[2:]) for p in preds] for r in refs]
        for i, j in hungarian(cost):
            d = cost[i][j]
            if d <= gate:
                errors.append(d)
                matches.append((t, refs[i][0], refs[i][1], preds[j][0], preds[j][1], d))
                if d <= radius:
                    within_ref += 1
                    within_pred += 1
    # team mapping: best one-to-one mapping of predicted to reference team labels
    pair = Counter((m[2], m[4]) for m in matches if m[2].lower() not in ("ref", "referee") and m[4] in ("home", "away"))
    ref_teams = sorted({k[0] for k in pair})
    best_ok, best_map = 0, {}
    if len(ref_teams) >= 1:
        for mapping in ({"home": ref_teams[0], "away": ref_teams[-1]}, {"home": ref_teams[-1], "away": ref_teams[0]}):
            ok = sum(c for (rt, pt_), c in pair.items() if mapping.get(pt_) == rt)
            if ok > best_ok:
                best_ok, best_map = ok, mapping
    team_n = sum(pair.values())
    # identity
    per_ref = defaultdict(list)
    for t, rid, _, pid, _, d in sorted(matches):
        if d <= radius:
            per_ref[rid].append(pid)
    purity, fragments, switches = [], [], 0
    for rid, seq in per_ref.items():
        c = Counter(seq)
        purity.append(c.most_common(1)[0][1] / len(seq))
        fragments.append(len(c))
        switches += sum(1 for a, b in zip(seq, seq[1:]) if a != b)
    # ball
    berr = []
    for t, b in ref_ball.items():
        pt = _nearest_time(pball_times, t + offset, tol)
        if pt is not None:
            berr.append(math.dist(b, pred_ball[pt]))

    def q(vals, p):
        if not vals:
            return None
        s = sorted(vals)
        return round(s[min(len(s) - 1, int(p * (len(s) - 1) + 0.5))], 3)

    return {
        "reference_frames": len(ref_frames),
        "coverage": round(covered / len(ref_frames), 4) if ref_frames else None,
        f"recall@{radius:g}m": round(within_ref / ref_total, 4) if ref_total else None,
        f"recall@{radius:g}m_in_mapped_frames": None if not covered else round(
            within_ref / max(1, sum(len(ref_frames[t]) for t in ref_frames if _nearest_time(pred_times, t + offset, tol) is not None)), 4),
        f"precision@{radius:g}m": round(within_pred / pred_total, 4) if pred_total else None,
        "position_error_m": {"median": q(errors, .5), "mean": round(statistics.fmean(errors), 3) if errors else None,
                             "p90": q(errors, .9), "matches": len(errors), "gate_m": gate},
        "team_accuracy": round(best_ok / team_n, 4) if team_n else None,
        "team_mapping": best_map,
        "identity": {"reference_players": len(per_ref),
                     "mean_purity": round(statistics.fmean(purity), 4) if purity else None,
                     "mean_fragments": round(statistics.fmean(fragments), 2) if fragments else None,
                     "id_switches": switches},
        "ball": {"reference_frames": len(ref_ball), "median_error_m": q(berr, .5),
                 "within_3m": round(sum(e <= 3 for e in berr) / len(ref_ball), 4) if ref_ball else None},
    }


def transform_reference(frames, ball, centre_origin=False, flip_x=False, flip_y=False):
    """Shift centre-origin metres to corner origin and/or mirror axes (to match the video orientation)."""
    def f(x, y):
        if centre_origin:
            x, y = x + 52.5, y + 34.0
        if flip_x:
            x = 105.0 - x
        if flip_y:
            y = 68.0 - y
        return x, y
    nf = {t: [(pid, tm) + f(x, y) for pid, tm, x, y in rows] for t, rows in frames.items()}
    nb = {t: f(*b) for t, b in ball.items()}
    return nf, nb


def best_orientation(ref_frames, ref_ball, pred_frames, pred_ball, centre_origin=False, **kw):
    """Try the four mirrorings and keep the one with the highest recall (reported, never hidden)."""
    best = None
    for fx in (False, True):
        for fy in (False, True):
            rf, rb = transform_reference(ref_frames, ref_ball, centre_origin, fx, fy)
            rep = evaluate(rf, rb, pred_frames, pred_ball, **kw)
            key = next(k for k in rep if k.startswith("recall@") and not k.endswith("frames"))
            score = rep[key] or 0
            if best is None or score > best[0]:
                rep["reference_orientation"] = {"centre_origin": centre_origin, "flip_x": fx, "flip_y": fy, "chosen_by": "best recall"}
                best = (score, rep)
    return best[1]


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--pred", required=True, help="tracking_raw.json from autotrack_video.py")
    p.add_argument("--truth", required=True, help="reference CSV in metres (see above)")
    p.add_argument("--out", default=None, help="write the JSON report here")
    p.add_argument("--gate", type=float, default=5.0)
    p.add_argument("--radius", type=float, default=2.0)
    p.add_argument("--time-tolerance", type=float, default=0.11)
    p.add_argument("--time-offset", type=float, default=0.0, help="seconds added to reference times to align with video time")
    p.add_argument("--centre-origin", action="store_true", help="reference metres are centred on the centre spot (e.g. SoccerNet GSR)")
    p.add_argument("--flip-x", action="store_true")
    p.add_argument("--flip-y", action="store_true")
    p.add_argument("--auto-orient", action="store_true", help="try all four mirrorings and report the best (use only when the convention is unknown)")
    a = p.parse_args(argv)
    rf, rb = load_reference(a.truth)
    pf, pb = load_prediction(a.pred)
    kw = dict(gate=a.gate, radius=a.radius, tol=a.time_tolerance, offset=a.time_offset)
    if a.auto_orient:
        report = best_orientation(rf, rb, pf, pb, a.centre_origin, **kw)
    else:
        rf, rb = transform_reference(rf, rb, a.centre_origin, a.flip_x, a.flip_y)
        report = evaluate(rf, rb, pf, pb, **kw)
        report["reference_orientation"] = {"centre_origin": a.centre_origin, "flip_x": a.flip_x, "flip_y": a.flip_y, "chosen_by": "user"}
    text = json.dumps(report, indent=2)
    if a.out:
        with open(a.out, "w", encoding="utf-8") as fh:
            fh.write(text + "\n")
    print(text)
    return report


if __name__ == "__main__":
    main()
