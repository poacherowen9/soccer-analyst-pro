'use strict';

(function (root) {
  const FORMAT = 'soccer-performance-lab-anonymous-tracklets';
  const VERSION = 4;
  const MAX_TRACKLETS = 50000;
  const MAX_ASSIGNMENT_TRACKS = 100;

  function finite(value, name) {
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError('Invalid ' + name);
    return value;
  }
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
  function iou(a, b) {
    const x1 = Math.max(a.xmin, b.xmin), y1 = Math.max(a.ymin, b.ymin);
    const x2 = Math.min(a.xmax, b.xmax), y2 = Math.min(a.ymax, b.ymax);
    const intersection = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
    const areaA = (a.xmax - a.xmin) * (a.ymax - a.ymin);
    const areaB = (b.xmax - b.xmin) * (b.ymax - b.ymin);
    return intersection / Math.max(0.0001, areaA + areaB - intersection);
  }
  function geometry(predicted, detected, options) {
    const a = { w: Math.max(0.001, predicted.xmax - predicted.xmin), h: Math.max(0.001, predicted.ymax - predicted.ymin) };
    const b = { w: Math.max(0.001, detected.xmax - detected.xmin), h: Math.max(0.001, detected.ymax - detected.ymin) };
    const ca = center(predicted), cb = center(detected);
    const diagonalA = Math.hypot(a.w, a.h), diagonalB = Math.hypot(b.w, b.h);
    const reference = Math.max(0.006, (diagonalA + diagonalB) / 2);
    const centerDistance = Math.hypot(ca.x - cb.x, ca.y - cb.y);
    const relativeDistance = centerDistance / reference;
    const widthRatio = Math.max(a.w, b.w) / Math.min(a.w, b.w);
    const heightRatio = Math.max(a.h, b.h) / Math.min(a.h, b.h);
    const scaleRatio = Math.max(widthRatio, heightRatio);
    const scalePenalty = Math.min(1, Math.log(scaleRatio) / Math.log(3));
    const overlap = iou(predicted, detected);
    const plausible = relativeDistance <= options.maxRelativeDistance &&
      scaleRatio <= options.maxScaleRatio && (overlap >= 0.01 || relativeDistance <= 1.8);
    return {
      plausible, overlap, centerDistance, relativeDistance, scaleRatio,
      scalePenalty,
      cost: relativeDistance * 0.45 + (1 - overlap) * 0.35 + scalePenalty * 0.2
    };
  }
  function validAppearance(value) {
    return Array.isArray(value) && value.length === 12 &&
      value.every(item => Number.isFinite(item) && item >= 0 && item <= 1) &&
      Math.abs(value.reduce((sum, item) => sum + item, 0) - 1) <= 0.001;
  }
  function appearanceDistance(a, b) {
    if (!validAppearance(a) || !validAppearance(b)) return null;
    const coefficient = a.reduce((sum, value, index) => sum + Math.sqrt(value * b[index]), 0);
    return Math.sqrt(Math.max(0, 1 - Math.min(1, coefficient)));
  }
  function blendAppearance(previous, current) {
    if (!validAppearance(current)) return validAppearance(previous) ? previous.slice() : null;
    if (!validAppearance(previous)) return current.slice();
    const blended = previous.map((value, index) => value * 0.8 + current[index] * 0.2);
    const total = blended.reduce((sum, value) => sum + value, 0);
    return total > 0 ? blended.map(value => value / total) : current.slice();
  }
  function motionConsistency(track, detectedBox, timestamp) {
    const velocity = track.velocity || { x: 0, y: 0 };
    const speed = Math.hypot(velocity.x, velocity.y);
    const previous = center(track.lastBox), next = center(detectedBox);
    const dt = Math.max(0.001, timestamp - track.lastTimestampSeconds);
    const dx = next.x - previous.x, dy = next.y - previous.y;
    const distance = Math.hypot(dx, dy), observedSpeed = distance / dt;
    if (speed < 0.008 || observedSpeed < 0.008) return { alignment: null, penalty: 0 };
    const alignment = Math.max(-1, Math.min(1, (velocity.x * dx + velocity.y * dy) / (speed * Math.max(0.0001, distance))));
    const weight = Math.min(0.12, speed * 0.8);
    return { alignment, penalty: ((1 - alignment) / 2) * weight };
  }
  function minimumCostAssignment(costs, unmatchedCost) {
    const rows = costs.length, cols = Math.max(0, ...costs.map(row => row.length)), n = rows + cols;
    if (!n) return [];
    const matrix = Array.from({ length: n }, (_, i) =>
      Array.from({ length: n }, (_, j) => {
        if (i < rows && j < cols) return Number.isFinite(costs[i]?.[j]) ? costs[i][j] : 1e6;
        if (i < rows && j >= cols) return unmatchedCost;
        return 0;
      })
    );
    const u = Array(n + 1).fill(0), v = Array(n + 1).fill(0);
    const p = Array(n + 1).fill(0), way = Array(n + 1).fill(0);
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
      do {
        const j1 = way[j0];
        p[j0] = p[j1];
        j0 = j1;
      } while (j0 !== 0);
    }
    const result = Array(rows).fill(-1);
    for (let j = 1; j <= n; j++) {
      const row = p[j] - 1, col = j - 1;
      if (row >= 0 && row < rows && col < cols && matrix[row][col] < unmatchedCost) result[row] = col;
    }
    return result;
  }
  function ambiguity(costs, rowIndex, columnIndex, margin, unmatchedCost) {
    const chosen = Number(costs?.[rowIndex]?.[columnIndex]);
    if (!Number.isFinite(chosen) || chosen >= unmatchedCost) return { ambiguous: false, competingDetectionCost: null, competingTrackCost: null };
    const row = costs[rowIndex] || [], column = costs.map(values => values?.[columnIndex]);
    const competingDetectionCost = Math.min(Infinity, ...row.filter((value, index) => index !== columnIndex).map(Number).filter(Number.isFinite));
    const competingTrackCost = Math.min(Infinity, ...column.filter((value, index) => index !== rowIndex).map(Number).filter(Number.isFinite));
    const near = value => Number.isFinite(value) && value < unmatchedCost && Math.abs(value - chosen) <= margin;
    return {
      ambiguous: near(competingDetectionCost) || near(competingTrackCost),
      competingDetectionCost: Number.isFinite(competingDetectionCost) ? Number(competingDetectionCost.toFixed(4)) : null,
      competingTrackCost: Number.isFinite(competingTrackCost) ? Number(competingTrackCost.toFixed(4)) : null
    };
  }
  function createState() {
    return {
      format: FORMAT, version: VERSION, nextId: 1,
      lastTimestampSeconds: null, active: [], completed: [],
      stats: { frames: 0, acceptedPersonDetections: 0, malformedDetections: 0, lowConfidenceDetections: 0, ambiguousDetections: 0, unassignedDetections: 0, overloadedFrames: 0, appearanceAssistedMatches: 0, geometryOnlyMatches: 0 }
    };
  }
  function restoreState(input) {
    if (!input || typeof input !== 'object' || input.format !== FORMAT || input.version !== VERSION ||
        !Number.isSafeInteger(input.nextId) || input.nextId < 1 ||
        !Array.isArray(input.active) || !Array.isArray(input.completed) ||
        !input.stats || typeof input.stats !== 'object') throw new TypeError('Invalid anonymous tracklet state');
    const state = JSON.parse(JSON.stringify(input));
    const ids = new Set();
    if (input.active.length + input.completed.length > MAX_TRACKLETS || input.nextId > MAX_TRACKLETS + 1) {
      throw new RangeError('Tracklet state exceeds the configured memory bound');
    }
    let maxId = 0;
    const allTracks = [...state.active, ...state.completed];
    for (const track of allTracks) {
      if (!track || typeof track.id !== 'string' || !/^T[1-9][0-9]*$/.test(track.id) ||
          ids.has(track.id) || !validBox(track.firstBox) || !validBox(track.lastBox) ||
          !Number.isFinite(track.firstTimestampSeconds) || !Number.isFinite(track.lastTimestampSeconds) ||
          track.lastTimestampSeconds < track.firstTimestampSeconds ||
          !Number.isSafeInteger(track.observations) || track.observations < 1 ||
          !track.velocity || !Number.isFinite(track.velocity.x) || !Number.isFinite(track.velocity.y) ||
          (track.appearance !== undefined && track.appearance !== null && !validAppearance(track.appearance))) {
        throw new TypeError('Invalid tracklet record');
      }
      ids.add(track.id);
      maxId = Math.max(maxId, Number(track.id.slice(1)));
    }
    if (state.nextId <= maxId || (allTracks.length > 0 && state.lastTimestampSeconds === null) ||
        (state.lastTimestampSeconds !== null &&
          (!Number.isFinite(state.lastTimestampSeconds) || state.lastTimestampSeconds < 0 ||
           allTracks.some(track => track.lastTimestampSeconds > state.lastTimestampSeconds)))) {
      throw new TypeError('Inconsistent tracklet state sequence');
    }
    for (const key of ['frames', 'acceptedPersonDetections', 'malformedDetections', 'lowConfidenceDetections', 'ambiguousDetections', 'unassignedDetections', 'overloadedFrames', 'appearanceAssistedMatches', 'geometryOnlyMatches']) {
      if (!Number.isSafeInteger(state.stats[key]) || state.stats[key] < 0) throw new TypeError('Invalid tracklet statistics');
    }
    return state;
  }
  function assertRuntimeState(state) {
    if (!state || typeof state !== 'object' || state.format !== FORMAT || state.version !== VERSION ||
        !Number.isSafeInteger(state.nextId) || state.nextId < 1 || state.nextId > MAX_TRACKLETS + 1 ||
        !Array.isArray(state.active) || !Array.isArray(state.completed) ||
        state.active.length + state.completed.length > MAX_TRACKLETS ||
        !state.stats || typeof state.stats !== 'object' ||
        (state.lastTimestampSeconds !== null && (!Number.isFinite(state.lastTimestampSeconds) || state.lastTimestampSeconds < 0))) {
      throw new TypeError('Invalid anonymous tracklet runtime state');
    }
    for (const track of state.active) {
      if (!track || typeof track.id !== 'string' || !validBox(track.firstBox) || !validBox(track.lastBox) ||
          !Number.isFinite(track.firstTimestampSeconds) || !Number.isFinite(track.lastTimestampSeconds) ||
          !track.velocity || !Number.isFinite(track.velocity.x) || !Number.isFinite(track.velocity.y) ||
          !Number.isSafeInteger(track.observations) || track.observations < 1 ||
          (track.appearance !== undefined && track.appearance !== null && !validAppearance(track.appearance)) ||
          (state.lastTimestampSeconds !== null && track.lastTimestampSeconds > state.lastTimestampSeconds)) {
        throw new TypeError('Invalid active tracklet runtime record');
      }
    }
    return state;
  }
  function updateState(inputState, input, options = {}) {
    const state = assertRuntimeState(inputState);
    if (!input || typeof input !== 'object' || !Array.isArray(input.detections)) throw new TypeError('Frame detections are required');
    const timestamp = finite(input.timestampSeconds, 'timestampSeconds');
    if (input.cameraShift !== undefined && (!input.cameraShift || typeof input.cameraShift !== 'object' || typeof input.cameraShift.accepted !== 'boolean')) {
      throw new TypeError('Invalid camera motion estimate');
    }
    const cameraShift = input.cameraShift?.accepted ? {
      dx: finite(input.cameraShift.dx, 'cameraShift.dx'), dy: finite(input.cameraShift.dy, 'cameraShift.dy')
    } : { dx: 0, dy: 0 };
    if (Math.abs(cameraShift.dx) > 0.25 || Math.abs(cameraShift.dy) > 0.25) throw new RangeError('Camera motion estimate exceeds the normalized screen bound');
    if (timestamp < 0 || (state.lastTimestampSeconds !== null && timestamp <= state.lastTimestampSeconds)) {
      throw new RangeError('Frame timestamps must be strictly increasing');
    }
    const settings = {
      maxGapSeconds: options.maxGapSeconds ?? 4.05,
      minConfidence: options.minConfidence ?? 0.3,
      startConfidence: options.startConfidence ?? 0.35,
      ambiguityMargin: options.ambiguityMargin ?? 0.08,
      unmatchedCost: options.unmatchedCost ?? 0.5,
      maxRelativeDistance: options.maxRelativeDistance ?? 2.8,
      maxScaleRatio: options.maxScaleRatio ?? 2.6
    };
    for (const [name, min, max] of [
      ['maxGapSeconds', 0.001, 120], ['minConfidence', 0, 1], ['startConfidence', 0, 1],
      ['ambiguityMargin', 0, 1], ['unmatchedCost', 0.01, 1],
      ['maxRelativeDistance', 0.1, 20], ['maxScaleRatio', 1, 10]
    ]) {
      finite(settings[name], name);
      if (settings[name] < min || settings[name] > max) throw new RangeError('Invalid ' + name);
    }
    if (settings.startConfidence < settings.minConfidence) throw new RangeError('startConfidence cannot be below minConfidence');

    const detections = input.detections.map((raw, index) => {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { raw, index, valid: false, reason: 'not_object' };
      const label = String(raw.label || raw.class || '').toLowerCase();
      if (label !== 'person') return { raw: { ...raw }, index, valid: false, reason: 'not_person' };
      if (!validBox(raw.box) || !Number.isFinite(raw.score) || raw.score < 0 || raw.score > 1 ||
          (raw.appearance !== undefined && raw.appearance !== null && !validAppearance(raw.appearance))) {
        return { raw: { ...raw }, index, valid: false, reason: 'invalid_detection' };
      }
      if (raw.score < settings.minConfidence) {
        return { raw: { ...raw, associationStatus: 'low_confidence_unassigned' }, index, valid: false, reason: 'low_confidence' };
      }
      return { raw: { ...raw, box: { ...raw.box }, ...(validAppearance(raw.appearance) ? { appearance: raw.appearance.slice() } : {}) }, index, valid: true, high: raw.score >= settings.startConfidence, reason: null };
    });

    const expired = state.active.filter(track => timestamp - track.lastTimestampSeconds > settings.maxGapSeconds);
    state.completed.push(...expired);
    let active = state.active.filter(track => timestamp - track.lastTimestampSeconds <= settings.maxGapSeconds);
    const usedTrackIds = new Set(), usedDetectionIndices = new Set(), ambiguousIndices = new Set();

    function matchStage(highStage) {
      const candidates = detections.filter(item => item.valid && item.high === highStage && !usedDetectionIndices.has(item.index));
      const candidateTracks = active.filter(track => !usedTrackIds.has(track.id));
      if (!candidates.length || !candidateTracks.length) return;
      // Bound work before constructing the track-by-detection cost matrix.
      // Above this threshold, abstain instead of allocating an unbounded matrix.
      if (candidateTracks.length > MAX_ASSIGNMENT_TRACKS) {
        candidates.forEach(item => {
          item.raw.associationStatus = 'assignment_overload_unassigned';
          usedDetectionIndices.add(item.index);
        });
        state.stats.overloadedFrames++;
        return;
      }
      const allGeometryRows = candidateTracks.map(track => candidates.map(item => {
        const dt = Math.max(0, timestamp - track.lastTimestampSeconds);
        const predicted = {
          xmin: track.lastBox.xmin + track.velocity.x * dt + cameraShift.dx,
          xmax: track.lastBox.xmax + track.velocity.x * dt + cameraShift.dx,
          ymin: track.lastBox.ymin + track.velocity.y * dt + cameraShift.dy,
          ymax: track.lastBox.ymax + track.velocity.y * dt + cameraShift.dy
        };
        return geometry(predicted, item.raw.box, settings);
      }));
      const selectedRows = allGeometryRows.map((row, index) => ({ track: candidateTracks[index], geometry: row }))
        .filter(entry => entry.geometry.some(item => item.plausible));
      const availableTracks = selectedRows.map(entry => entry.track);
      const geometryRows = selectedRows.map(entry => entry.geometry);
      if (!availableTracks.length) return;
      const motionRows = availableTracks.map(track => candidates.map(item => motionConsistency(track, item.raw.box, timestamp)));
      const costs = availableTracks.map((track, row) => candidates.map((item, col) => {
        const g = geometryRows[row][col];
        const appearanceDelta = appearanceDistance(track.appearance, item.raw.appearance);
        const appearancePenalty = appearanceDelta === null ? 0 : appearanceDelta * 0.14;
        return g.plausible ? g.cost + motionRows[row][col].penalty + appearancePenalty : 1e6;
      }));
      const assignment = minimumCostAssignment(costs, settings.unmatchedCost);
      const ambiguousTrackIds = new Set(), ambiguousDetectionIndices = new Set();
      assignment.forEach((candidateIndex, trackIndex) => {
        if (candidateIndex < 0) return;
        const amb = ambiguity(costs, trackIndex, candidateIndex, settings.ambiguityMargin, settings.unmatchedCost);
        if (!amb.ambiguous) return;
        const chosen = costs[trackIndex][candidateIndex];
        const track = availableTracks[trackIndex], item = candidates[candidateIndex];
        ambiguousDetectionIndices.add(item.index);
        ambiguousTrackIds.add(track.id);
        candidates.forEach((candidate, column) => {
          if (column !== candidateIndex && costs[trackIndex][column] < settings.unmatchedCost &&
              Math.abs(costs[trackIndex][column] - chosen) <= settings.ambiguityMargin) {
            ambiguousDetectionIndices.add(candidate.index);
          }
        });
        availableTracks.forEach((otherTrack, row) => {
          if (row !== trackIndex && costs[row][candidateIndex] < settings.unmatchedCost &&
              Math.abs(costs[row][candidateIndex] - chosen) <= settings.ambiguityMargin) {
            ambiguousTrackIds.add(otherTrack.id);
          }
        });
      });
      for (const candidate of candidates) {
        if (!ambiguousDetectionIndices.has(candidate.index)) continue;
        delete candidate.raw.trackletId;
        candidate.raw.associationStatus = 'ambiguous_unassigned';
        ambiguousIndices.add(candidate.index);
        usedDetectionIndices.add(candidate.index);
      }
      ambiguousTrackIds.forEach(id => usedTrackIds.add(id));

      assignment.forEach((candidateIndex, trackIndex) => {
        if (candidateIndex < 0) return;
        const track = availableTracks[trackIndex], item = candidates[candidateIndex];
        if (ambiguousTrackIds.has(track.id) || usedTrackIds.has(track.id) || usedDetectionIndices.has(item.index)) return;
        const g = geometryRows[trackIndex][candidateIndex];
        const previous = center(track.lastBox), next = center(item.raw.box);
        const dt = Math.max(0.001, timestamp - track.lastTimestampSeconds);
        const measured = { x: (next.x - previous.x - cameraShift.dx) / dt, y: (next.y - previous.y - cameraShift.dy) / dt };
        track.velocity = {
          x: track.velocity.x * 0.55 + measured.x * 0.45,
          y: track.velocity.y * 0.55 + measured.y * 0.45
        };
        track.lastBox = { ...item.raw.box };
        track.appearance = blendAppearance(track.appearance, item.raw.appearance);
        track.lastTimestampSeconds = timestamp;
        track.observations++;
        item.raw.trackletId = track.id;
        item.raw.associationStatus = 'provisional_match';
        const appearanceDelta = appearanceDistance(track.appearance, item.raw.appearance);
        if (appearanceDelta === null) {
          state.stats.geometryOnlyMatches++;
          item.raw.associationCue = 'geometry_and_motion_only';
        } else {
          state.stats.appearanceAssistedMatches++;
          item.raw.associationCue = 'geometry_motion_and_upper_body_colour';
          item.raw.appearanceDistance = Number(appearanceDelta.toFixed(4));
        }
        item.raw.associationCost = Number(costs[trackIndex][candidateIndex].toFixed(4));
        item.raw.relativeCenterDistance = Number(g.relativeDistance.toFixed(4));
        item.raw.boxScaleRatio = Number(g.scaleRatio.toFixed(4));
        item.raw.motionAlignment = motionRows[trackIndex][candidateIndex].alignment;
        usedDetectionIndices.add(item.index);
        usedTrackIds.add(track.id);
      });
    }
    matchStage(true);
    matchStage(false);

    for (const item of detections) {
      if (!item.valid) continue;
      if (item.raw.associationStatus === 'ambiguous_unassigned') continue;
      if (usedDetectionIndices.has(item.index)) continue;
      if (item.high) {
        if (state.nextId > MAX_TRACKLETS) throw new RangeError('Tracklet count exceeds the configured memory bound');
        const id = 'T' + state.nextId++;
        active.push({
          id,
          firstTimestampSeconds: timestamp,
          lastTimestampSeconds: timestamp,
          firstBox: { ...item.raw.box },
          lastBox: { ...item.raw.box },
          velocity: { x: 0, y: 0 },
          ...(validAppearance(item.raw.appearance) ? { appearance: item.raw.appearance.slice() } : {}),
          observations: 1
        });
        item.raw.trackletId = id;
        item.raw.associationStatus = 'new_anonymous_tracklet';
      } else {
        item.raw.associationStatus = 'low_confidence_unassigned';
      }
    }
    state.stats.acceptedPersonDetections += detections.filter(item => item.valid).length;
    state.stats.lowConfidenceDetections += detections.filter(item => item.valid && !item.high || !item.valid && item.reason === 'low_confidence').length;
    state.stats.malformedDetections += detections.filter(item => !item.valid && item.reason === 'invalid_detection').length;
    state.stats.ambiguousDetections += ambiguousIndices.size;
    state.stats.unassignedDetections += detections.filter(item =>
      (item.valid && !item.raw.trackletId) || (!item.valid && item.reason === 'low_confidence')
    ).length;
    state.stats.frames++;
    state.active = active;
    state.lastTimestampSeconds = timestamp;
    return {
      state,
      detections: detections.map(item => ({ ...item.raw, reviewReason: item.reason })),
      activeTrackletCount: active.length,
      expiredTrackletCount: expired.length,
      evidenceStatus: 'anonymous_screen_space_tracklets_only'
    };
  }
  function finalize(inputState) {
    const state = restoreState(inputState);
    return [...state.completed, ...state.active].map(track => ({
      ...track,
      durationSeconds: track.lastTimestampSeconds - track.firstTimestampSeconds,
      identityStatus: 'unassigned_tracklet',
      rosterIdentity: null,
      coordinateSpace: 'normalized_screen_space',
      physicalDistanceAvailable: false,
      performanceRatingAvailable: false
    }));
  }
  const api = { FORMAT, VERSION, MAX_TRACKLETS, MAX_ASSIGNMENT_TRACKS, createState, restoreState, updateState, finalize, intersectionOverUnion: iou, minimumCostAssignment, validAppearance, appearanceDistance };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SoccerVideoAnonymousTracklets = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
