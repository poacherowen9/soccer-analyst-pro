'use strict';

(function (root) {
  const FORMAT = 'soccer-performance-lab-anonymous-ball-tracklets';
  const VERSION = 2;
  const MAX_TRACKLETS = 10000;
  const MAX_ACTIVE_TRACKLETS = 25;

  function validBox(box) {
    return !!box && typeof box === 'object' && !Array.isArray(box) &&
      Number.isFinite(box.xmin) && Number.isFinite(box.ymin) &&
      Number.isFinite(box.xmax) && Number.isFinite(box.ymax) &&
      box.xmin >= 0 && box.ymin >= 0 && box.xmax <= 1 && box.ymax <= 1 &&
      box.xmax > box.xmin && box.ymax > box.ymin;
  }
  function center(box) {
    return { x: (box.xmin + box.xmax) / 2, y: (box.ymin + box.ymax) / 2 };
  }
  function diagonal(box) {
    return Math.max(0.005, Math.hypot(box.xmax - box.xmin, box.ymax - box.ymin));
  }
  function assignment(costs, unmatchedCost) {
    const rows = costs.length, cols = Math.max(0, ...costs.map(row => row.length)), n = rows + cols;
    if (!n) return [];
    const matrix = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => {
      if (i < rows && j < cols) return Number.isFinite(costs[i]?.[j]) ? costs[i][j] : 1e6;
      if (i < rows && j >= cols) return unmatchedCost;
      return 0;
    }));
    const u = Array(n + 1).fill(0), v = Array(n + 1).fill(0), p = Array(n + 1).fill(0), way = Array(n + 1).fill(0);
    for (let i = 1; i <= n; i++) {
      p[0] = i;
      let j0 = 0;
      const minv = Array(n + 1).fill(Infinity), used = Array(n + 1).fill(false);
      do {
        used[j0] = true;
        const i0 = p[j0];
        let delta = Infinity, j1 = 0;
        for (let j = 1; j <= n; j++) if (!used[j]) {
          const cur = matrix[i0 - 1][j - 1] - u[i0] - v[j];
          if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
          if (minv[j] < delta) { delta = minv[j]; j1 = j; }
        }
        for (let j = 0; j <= n; j++) {
          if (used[j]) { u[p[j]] += delta; v[j] -= delta; }
          else minv[j] -= delta;
        }
        j0 = j1;
      } while (p[j0] !== 0);
      do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0 !== 0);
    }
    const result = Array(rows).fill(-1);
    for (let j = 1; j <= n; j++) {
      const row = p[j] - 1, col = j - 1;
      if (row >= 0 && row < rows && col < cols && matrix[row][col] < unmatchedCost) result[row] = col;
    }
    return result;
  }
  function createState() {
    return {
      format: FORMAT, version: VERSION, nextId: 1, lastTimestampSeconds: null,
      active: [], completed: [],
      stats: { frames: 0, acceptedBallDetections: 0, lowConfidenceDetections: 0,
        malformedDetections: 0, ambiguousDetections: 0, unassignedDetections: 0, overloadedFrames: 0 }
    };
  }
  function updateState(state, input, options = {}) {
    if (!state || state.format !== FORMAT || state.version !== VERSION ||
        !Number.isSafeInteger(state.nextId) || state.nextId < 1 || state.nextId > MAX_TRACKLETS + 1 ||
        !Array.isArray(state.active) || !Array.isArray(state.completed) ||
        state.active.length + state.completed.length > MAX_TRACKLETS || !state.stats ||
        (state.lastTimestampSeconds !== null && (!Number.isFinite(state.lastTimestampSeconds) || state.lastTimestampSeconds < 0)) ||
        !input || !Array.isArray(input.detections) || !Number.isFinite(input.timestampSeconds)) {
      throw new TypeError('Invalid anonymous ball tracking state or frame');
    }
    const timestamp = input.timestampSeconds;
    if (input.cameraShift !== undefined && (!input.cameraShift || typeof input.cameraShift !== 'object' || typeof input.cameraShift.accepted !== 'boolean')) {
      throw new TypeError('Invalid camera motion estimate');
    }
    const cameraShift = input.cameraShift?.accepted ? { dx: input.cameraShift.dx, dy: input.cameraShift.dy } : { dx: 0, dy: 0 };
    if (!Number.isFinite(cameraShift.dx) || !Number.isFinite(cameraShift.dy) ||
        Math.abs(cameraShift.dx) > 0.25 || Math.abs(cameraShift.dy) > 0.25) throw new RangeError('Invalid normalized camera motion estimate');
    if (timestamp < 0 || (state.lastTimestampSeconds !== null && timestamp <= state.lastTimestampSeconds)) {
      throw new RangeError('Ball sample timestamps must be strictly increasing');
    }
    const settings = {
      maxGapSeconds: options.maxGapSeconds ?? 1.25,
      minConfidence: options.minConfidence ?? 0.15,
      startConfidence: options.startConfidence ?? 0.4,
      ambiguityMargin: options.ambiguityMargin ?? 0.12,
      unmatchedCost: options.unmatchedCost ?? 0.65,
      maxScreenDistance: options.maxScreenDistance ?? 0.25,
      maxScaleRatio: options.maxScaleRatio ?? 4
    };
    for (const [key, min, max] of [
      ['maxGapSeconds', 0.05, 10], ['minConfidence', 0, 1], ['startConfidence', 0, 1],
      ['ambiguityMargin', 0, 1], ['unmatchedCost', 0.01, 1],
      ['maxScreenDistance', 0.02, 1], ['maxScaleRatio', 1, 10]
    ]) {
      if (!Number.isFinite(settings[key]) || settings[key] < min || settings[key] > max) {
        throw new RangeError('Invalid ball tracking option: ' + key);
      }
    }
    if (settings.startConfidence < settings.minConfidence) throw new RangeError('startConfidence cannot be below minConfidence');

    const detections = input.detections.map((raw, index) => {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { raw, index, valid: false, reason: 'malformed_detection' };
      if (String(raw.label || '').toLowerCase() !== 'sports ball') return { raw: { ...raw }, index, valid: false, reason: 'not_ball' };
      if (!validBox(raw.box) || !Number.isFinite(raw.score) || raw.score < 0 || raw.score > 1) {
        return { raw: { ...raw }, index, valid: false, reason: 'malformed_detection' };
      }
      if (raw.score < settings.minConfidence) return { raw: { ...raw, associationStatus: 'low_confidence_unassigned' }, index, valid: false, reason: 'low_confidence' };
      return { raw: { ...raw, box: { ...raw.box } }, index, valid: true, high: raw.score >= settings.startConfidence, reason: null };
    });

    const expired = state.active.filter(track => timestamp - track.lastTimestampSeconds > settings.maxGapSeconds);
    state.completed.push(...expired);
    let active = state.active.filter(track => timestamp - track.lastTimestampSeconds <= settings.maxGapSeconds);
    const candidates = detections.filter(item => item.valid);
    const usedTracks = new Set(), usedDetections = new Set(), ambiguous = new Set();
    if (active.length > MAX_ACTIVE_TRACKLETS) {
      candidates.forEach(item => {
        item.raw.associationStatus = 'assignment_overload_unassigned';
        usedDetections.add(item.index);
      });
      state.stats.overloadedFrames++;
    } else if (active.length && candidates.length) {
      const geometry = active.map(track => candidates.map(item => {
        const dt = timestamp - track.lastTimestampSeconds;
        const previous = center(track.lastBox);
        const predicted = { x: previous.x + track.velocity.x * dt + cameraShift.dx, y: previous.y + track.velocity.y * dt + cameraShift.dy };
        const current = center(item.raw.box);
        const distance = Math.hypot(current.x - predicted.x, current.y - predicted.y);
        const relativeDistance = distance;
        const scaleRatio = Math.max(diagonal(track.lastBox), diagonal(item.raw.box)) /
          Math.max(0.005, Math.min(diagonal(track.lastBox), diagonal(item.raw.box)));
        const plausible = relativeDistance <= settings.maxScreenDistance && scaleRatio <= settings.maxScaleRatio;
        return { plausible, relativeDistance, scaleRatio,
          cost: plausible ? relativeDistance / settings.maxScreenDistance * 0.8 +
            (scaleRatio - 1) / Math.max(0.01, settings.maxScaleRatio - 1) * 0.2 : 1e6 };
      }));
      const costs = geometry.map(row => row.map(item => item.plausible ? item.cost : 1e6));
      const assignedColumns = assignment(costs, settings.unmatchedCost);
      const ambiguousTrackIds = new Set(), ambiguousDetectionIndices = new Set();
      assignedColumns.forEach((column, row) => {
        if (column < 0) return;
        const chosen = costs[row][column];
        const competingDetectionCost = Math.min(Infinity, ...costs[row].filter((_, index) => index !== column));
        const competingTrackCost = Math.min(Infinity, ...costs.map((values, index) => index === row ? Infinity : values[column]));
        const near = competing => Number.isFinite(competing) && competing < settings.unmatchedCost &&
          Math.abs(competing - chosen) <= settings.ambiguityMargin;
        if (!near(competingDetectionCost) && !near(competingTrackCost)) return;
        ambiguousDetectionIndices.add(candidates[column].index);
        ambiguousTrackIds.add(active[row].id);
        candidates.forEach((candidate, candidateIndex) => {
          if (candidateIndex !== column && costs[row][candidateIndex] < settings.unmatchedCost &&
              Math.abs(costs[row][candidateIndex] - chosen) <= settings.ambiguityMargin) {
            ambiguousDetectionIndices.add(candidate.index);
          }
        });
        active.forEach((track, trackIndex) => {
          if (trackIndex !== row && costs[trackIndex][column] < settings.unmatchedCost &&
              Math.abs(costs[trackIndex][column] - chosen) <= settings.ambiguityMargin) {
            ambiguousTrackIds.add(track.id);
          }
        });
      });
      for (const item of candidates) {
        if (!ambiguousDetectionIndices.has(item.index)) continue;
        delete item.raw.trackletId;
        item.raw.associationStatus = 'ambiguous_unassigned';
        usedDetections.add(item.index);
        ambiguous.add(item.index);
      }
      ambiguousTrackIds.forEach(id => usedTracks.add(id));

      assignedColumns.forEach((column, row) => {
        if (column < 0) return;
        const track = active[row], item = candidates[column];
        if (ambiguousTrackIds.has(track.id) || usedTracks.has(track.id) || usedDetections.has(item.index)) return;
        const pair = geometry[row][column];
        const previous = center(track.lastBox), next = center(item.raw.box);
        const dt = Math.max(0.001, timestamp - track.lastTimestampSeconds);
        const measured = { x: (next.x - previous.x - cameraShift.dx) / dt, y: (next.y - previous.y - cameraShift.dy) / dt };
        track.velocity = { x: track.velocity.x * 0.5 + measured.x * 0.5, y: track.velocity.y * 0.5 + measured.y * 0.5 };
        track.lastBox = { ...item.raw.box };
        track.lastTimestampSeconds = timestamp;
        track.observations++;
        item.raw.trackletId = track.id;
        item.raw.associationStatus = 'provisional_ball_match';
        item.raw.relativeCenterDistance = Number(pair.relativeDistance.toFixed(3));
        item.raw.boxScaleRatio = Number(pair.scaleRatio.toFixed(3));
        usedTracks.add(track.id);
        usedDetections.add(item.index);
      });
    }

    for (const item of candidates) {
      if (usedDetections.has(item.index)) continue;
      if (item.high) {
        if (active.length >= MAX_ACTIVE_TRACKLETS) {
          item.raw.associationStatus = 'tracklet_capacity_unassigned';
          continue;
        }
        if (state.nextId > MAX_TRACKLETS) throw new RangeError('Ball tracklet count exceeds the configured memory bound');
        const id = 'B' + state.nextId++;
        active.push({ id, firstTimestampSeconds: timestamp, lastTimestampSeconds: timestamp,
          firstBox: { ...item.raw.box }, lastBox: { ...item.raw.box }, velocity: { x: 0, y: 0 }, observations: 1 });
        item.raw.trackletId = id;
        item.raw.associationStatus = 'new_anonymous_ball_tracklet';
      } else {
        item.raw.associationStatus = 'low_confidence_unassigned';
      }
    }
    state.stats.acceptedBallDetections += candidates.length;
    state.stats.lowConfidenceDetections += detections.filter(item => item.reason === 'low_confidence').length;
    state.stats.malformedDetections += detections.filter(item => item.reason === 'malformed_detection').length;
    state.stats.ambiguousDetections += ambiguous.size;
    state.stats.unassignedDetections += candidates.filter(item => !item.raw.trackletId).length;
    state.stats.frames++;
    state.active = active;
    state.lastTimestampSeconds = timestamp;
    return { state, detections: detections.map(item => ({ ...item.raw, reviewReason: item.reason })),
      activeTrackletCount: active.length, expiredTrackletCount: expired.length,
      evidenceStatus: 'anonymous_screen_space_ball_tracklets_only' };
  }
  function finalize(state) {
    if (!state || state.format !== FORMAT || state.version !== VERSION ||
        !Array.isArray(state.active) || !Array.isArray(state.completed)) throw new TypeError('Invalid anonymous ball tracking state');
    return [...state.completed, ...state.active].map(track => ({
      ...track, durationSeconds: track.lastTimestampSeconds - track.firstTimestampSeconds,
      identityStatus: 'anonymous_ball_tracklet', coordinateSpace: 'normalized_screen_space',
      physicalDistanceAvailable: false, eventInferenceAvailable: false
    }));
  }
  const api = { FORMAT, VERSION, MAX_TRACKLETS, MAX_ACTIVE_TRACKLETS, createState, updateState, finalize, assignment };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SoccerVideoAnonymousBallTracklets = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
