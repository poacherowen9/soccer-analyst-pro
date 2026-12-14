#!/usr/bin/env python3
"""Post-processing and export for the one-click auto-tracking pipeline.

Standard library only, so it can be tested in CI without numpy/OpenCV.

Input positions are in metres on a 105 x 68 m pitch as seen on screen:
x = 0 (left goal line) .. 105 (right goal line), y = 0 (far touchline) .. 68 (near touchline).

The website's tracking importer expects a portrait pitch: x across the width and y along
the length, both 0..1 (or 0..100). Its formation analyser asks which direction "our" team
attacks. To make that one setting correct for the whole match, rows are rotated so the
home team always attacks toward y = 0 ("Toward top of coordinate map") in every half.
"""

import csv
import math
from collections import defaultdict

PITCH_LENGTH = 105.0
PITCH_WIDTH = 68.0
CSV_HEADER = ["timestamp", "player_id", "team", "x", "y", "jersey", "role", "source_tracklet_id"]
EXPORT_TEAMS = ("home", "away")


def stitch_tracks(tracks, team, max_gap=2.5):
    """Join broken tracks of the same player.

    tracks: {track_id: [(t, x, y), ...]} sorted by t. team: {track_id: team}.
    When one track ends and another of the same team starts within max_gap seconds and
    close enough to have been reached at sprint speed, they are treated as one player.
    Returns {track_id: root_track_id}.
    """
    spans = {t: (pts[0][0], pts[-1][0], pts[0][1:3], pts[-1][1:3]) for t, pts in tracks.items() if pts}
    parent = {t: t for t in spans}

    def root(t):
        while parent[t] != t:
            parent[t] = parent[parent[t]]
            t = parent[t]
        return t

    ends = sorted(spans, key=lambda t: spans[t][1])
    starts = sorted(spans, key=lambda t: spans[t][0])
    used = set()
    for a in ends:
        team_a, end_a, pos_a = team.get(a), spans[a][1], spans[a][3]
        if team_a not in EXPORT_TEAMS:
            continue
        best, best_dist = None, float("inf")
        for b in starts:
            start_b = spans[b][0]
            if start_b <= end_a or b in used or team.get(b) != team_a or root(b) == root(a):
                continue
            if start_b - end_a > max_gap:
                break
            dt = start_b - end_a
            dist = math.dist(pos_a, spans[b][2])
            if dist < 3 + 7 * dt and dist < best_dist:
                best, best_dist = b, dist
        if best is not None:
            parent[root(best)] = root(a)
            used.add(best)
    return {t: root(t) for t in spans}


def fill_ball_gaps(ball, sample_times, max_gap=1.0):
    """Linearly interpolate the ball at sample_times that fall inside gaps of at most max_gap seconds."""
    out = dict(ball)
    known = sorted(ball)
    if len(known) < 2:
        return out
    j = 0
    for t in sorted(sample_times):
        if t in out:
            continue
        while j < len(known) - 2 and known[j + 1] < t:
            j += 1
        a, b = known[j], known[j + 1]
        if a < t < b and b - a <= max_gap:
            f = (t - a) / (b - a)
            out[t] = tuple(ball[a][k] + f * (ball[b][k] - ball[a][k]) for k in range(2))
    return out


def period_of(t, half2_start):
    return 2 if half2_start is not None and t >= half2_start else 1


def infer_home_attacks_right(positions, track_meta, half2_start=None):
    """Decide, per half, whether home attacks toward the right of the screen.

    Uses goalkeepers when identified (a keeper stands in the half his team defends), else the
    team centroids (each team's average position leans toward its own half). Returns {period: bool}.
    """
    sums = defaultdict(lambda: [0.0, 0])
    for t, tid, x, _ in positions:
        meta = track_meta.get(tid) or {}
        tm, role = meta.get("team"), meta.get("role", "")
        if tm not in EXPORT_TEAMS:
            continue
        p = period_of(t, half2_start)
        key = (p, tm, "gk" if role == "goalkeeper" else "all")
        sums[key][0] += x
        sums[key][1] += 1
    mean = {k: v[0] / v[1] for k, v in sums.items() if v[1]}
    result = {}
    for p in (1, 2):
        if (p, "home", "gk") in mean:
            result[p] = mean[(p, "home", "gk")] < PITCH_LENGTH / 2
        elif (p, "away", "gk") in mean:
            result[p] = mean[(p, "away", "gk")] > PITCH_LENGTH / 2
        elif (p, "home", "all") in mean and (p, "away", "all") in mean:
            result[p] = mean[(p, "home", "all")] < mean[(p, "away", "all")]
    if 1 in result and 2 not in result:
        result[2] = not result[1]
    if 2 in result and 1 not in result:
        result[1] = not result[2]
    result.setdefault(1, True)
    result.setdefault(2, False)
    return result


def to_app_coordinates(x, y, home_attacks_right):
    """Metres (landscape, as seen on screen) -> website portrait 0..1 with home attacking toward y = 0."""
    u, v = x / PITCH_LENGTH, y / PITCH_WIDTH
    if home_attacks_right:          # rotate 90 deg anticlockwise: screen right becomes up
        return v, 1 - u
    return 1 - v, u                 # rotate 90 deg clockwise: screen left becomes up


def sample_times(times, interval):
    """Keep the first timestamp in each `interval`-second bucket (all of them if interval <= 0)."""
    if not interval or interval <= 0:
        return sorted(set(times))
    kept, last = [], None
    for t in sorted(set(times)):
        bucket = math.floor(t / interval)
        if bucket != last:
            kept.append(t)
            last = bucket
    return kept


def build_tracking_rows(positions, ball, track_meta, half2_start=None, interval=2.0,
                        home_attacks_right=None, margin=0.02):
    """Build rows for the website's standard tracking CSV.

    positions: [(t, track_id, x_m, y_m)]. ball: {t: (x_m, y_m)}.
    track_meta: {track_id: {"team": "home"|"away"|..., "label": str, "role": str}}.
    Only home/away tracks are exported (the importer rejects other team values); referees and
    unclassified tracks are counted in the returned stats instead.
    """
    if home_attacks_right is None:
        home_attacks_right = infer_home_attacks_right(positions, track_meta, half2_start)
    keep = set(sample_times([p[0] for p in positions] + list(ball), interval))
    stats = {"player_rows": 0, "ball_rows": 0, "skipped_non_team": 0, "skipped_outside": 0}
    by_time = defaultdict(list)
    for t, tid, x, y in positions:
        if t in keep:
            by_time[t].append((tid, x, y))
    rows = [list(CSV_HEADER)]
    for t in sorted(keep):
        har = home_attacks_right[period_of(t, half2_start)]
        seen = set()
        for tid, x, y in sorted(by_time.get(t, []), key=lambda r: str(r[0])):
            meta = track_meta.get(tid) or {}
            if meta.get("team") not in EXPORT_TEAMS:
                stats["skipped_non_team"] += 1
                continue
            label = meta.get("label") or str(tid)
            if label in seen:
                continue
            ax, ay = to_app_coordinates(x, y, har)
            if not (-margin <= ax <= 1 + margin and -margin <= ay <= 1 + margin):
                stats["skipped_outside"] += 1
                continue
            seen.add(label)
            rows.append([round(t, 2), label, meta["team"], f"{min(1, max(0, ax)):.5f}", f"{min(1, max(0, ay)):.5f}",
                         "", meta.get("role", ""), str(tid)])
            stats["player_rows"] += 1
        if t in ball:
            ax, ay = to_app_coordinates(ball[t][0], ball[t][1], har)
            if -margin <= ax <= 1 + margin and -margin <= ay <= 1 + margin:
                rows.append([round(t, 2), "ball", "ball", f"{min(1, max(0, ax)):.5f}", f"{min(1, max(0, ay)):.5f}",
                             "", "ball", "ball"])
                stats["ball_rows"] += 1
    stats["timestamps"] = len(keep)
    stats["home_attacks_right"] = {str(k): v for k, v in home_attacks_right.items()}
    return rows, stats


def write_csv(rows, path):
    with open(path, "w", newline="", encoding="utf-8") as fh:
        csv.writer(fh).writerows(rows)


def label_tracks(track_points, team, roles=None, min_points=1):
    """Name tracks H1, H2… / A1… / Ref 1… by how long they were seen. Returns {track_id: meta}."""
    roles = roles or {}
    prefix = {"home": "H", "away": "A", "ref": "Ref "}
    counters, meta = defaultdict(int), {}
    for tid in sorted(track_points, key=lambda t: (-len(track_points[t]), str(t))):
        if len(track_points[tid]) < min_points:
            continue
        tm = team.get(tid, "unknown")
        counters[tm] += 1
        meta[tid] = {"team": tm, "label": f"{prefix.get(tm, '?')}{counters[tm]}", "role": roles.get(tid, "")}
    return meta
