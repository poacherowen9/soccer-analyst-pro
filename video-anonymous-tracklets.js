'use strict';

(function (root) {
  const FORMAT = 'soccer-performance-lab-anonymous-tracklets';
  const VERSION = 1;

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
    return intersection / (areaA + areaB - intersection);
  }
  function distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
  function createState() {
    return {
      format: FORMAT, version: VERSION, nextId: 1,
      lastTimestampSeconds: null, active: [], completed: [],
      stats: { frames: 0, acceptedPersonDetections: 0, malformedDetections: 0, lowConfidenceDetections: 0, ambiguousDetections: 0, unassignedDetections: 0 }
    };
  }
  function restoreState(input) {
    if (!input || typeof input !== 'object' || input.format !== FORMAT || input.version !== VERSION ||
        !Number.isSafeInteger(input.nextId) || input.nextId < 1 ||
        !Array.isArray(input.active) || !Array.isArray(input.completed) ||
        !input.stats || typeof input.stats !== 'object') throw new TypeError('Invalid anonymous tracklet state');
    const state = JSON.parse(JSON.stringify(input));
    const ids = new Set();
    let maxId = 0;
    for (const track of [...state.active, ...state.completed]) {
      if (!track || typeof track.id !== 'string' || !/^T[1-9][0-9]*$/.test(track.id) ||
          ids.has(track.id) || !validBox(track.lastBox) ||
          !validBox(track.firstBox) || !Number.isFinite(track.firstTimestampSeconds) ||
          !Number.isFinite(track.lastTimestampSeconds) || track.lastTimestampSeconds < track.firstTimestampSeconds ||
          !Number.isSafeInteger(track.observations) || track.observations < 1) {
        throw new TypeError('Invalid tracklet record');
      }
      ids.add(track.id);
      maxId = Math.max(maxId, Number(track.id.slice(1)));
    }
    const allTracks = [...state.active, ...state.completed];
    if (state.nextId <= maxId || (allTracks.length > 0 && state.lastTimestampSeconds === null) ||
        (state.lastTimestampSeconds !== null &&
        (!Number.isFinite(state.lastTimestampSeconds) || state.lastTimestampSeconds < 0 ||
         allTracks.some(track => track.lastTimestampSeconds > state.lastTimestampSeconds)))) {
      throw new TypeError('Inconsistent tracklet state sequence');
    }
    for (const key of ['frames', 'acceptedPersonDetections', 'malformedDetections', 'lowConfidenceDetections', 'ambiguousDetections', 'unassignedDetections']) {
      if (!Number.isSafeInteger(state.stats[key]) || state.stats[key] < 0) throw new TypeError('Invalid tracklet statistics');
    }
    return state;
  }
  function updateState(inputState, input, options = {}) {
    const state = restoreState(inputState);
    if (!input || typeof input !== 'object' || !Array.isArray(input.detections)) throw new TypeError('Frame detections are required');
    const timestamp = finite(input.timestampSeconds, 'timestampSeconds');
    if (timestamp < 0 || (state.lastTimestampSeconds !== null && timestamp <= state.lastTimestampSeconds)) {
      throw new RangeError('Frame timestamps must be strictly increasing');
    }
    const maxGap = options.maxGapSeconds ?? 2.5;
    const ambiguityMargin = options.ambiguityMargin ?? 0.08;
    const maxCenterDistance = options.maxCenterDistance ?? 0.08;
    const minConfidence = options.minConfidence ?? 0.3;
    for (const [value, name, min] of [[maxGap, 'maxGapSeconds', 0.001], [ambiguityMargin, 'ambiguityMargin', 0], [maxCenterDistance, 'maxCenterDistance', 0.001], [minConfidence, 'minConfidence', 0]]) {
      finite(value, name);
      if (value < min || (name !== 'maxGapSeconds' && value > 1)) throw new RangeError('Invalid ' + name);
    }

    const detections = input.detections.map((raw, index) => {
      if (!raw || typeof raw !== 'object') return { raw, index, valid: false, reason: 'not_object' };
      const label = String(raw.label || raw.class || '').toLowerCase();
      if (label !== 'person') return { raw: { ...raw }, index, valid: false, reason: 'not_person' };
      if (!validBox(raw.box) || !Number.isFinite(raw.score) || raw.score < 0 || raw.score > 1) {
        return { raw: { ...raw }, index, valid: false, reason: 'invalid_detection' };
      }
      if (raw.score < minConfidence) {
        return { raw: { ...raw, associationStatus: 'low_confidence_unassigned' }, index, valid: false, reason: 'low_confidence' };
      }
      return { raw: { ...raw, box: { ...raw.box } }, index, valid: true, reason: null };
    });

    const expired = state.active.filter(track => timestamp - track.lastTimestampSeconds > maxGap);
    state.completed.push(...expired);
    const active = state.active.filter(track => timestamp - track.lastTimestampSeconds <= maxGap);
    const candidates = [];
    const perDetection = new Map(), perTrack = new Map();
    for (let ti = 0; ti < active.length; ti++) {
      const track = active[ti];
      for (const item of detections) {
        if (!item.valid) continue;
        const overlap = iou(track.lastBox, item.raw.box);
        const movement = distance(center(track.lastBox), center(item.raw.box));
        const cost = 0.65 * (1 - overlap) + 0.35 * Math.min(1, movement / maxCenterDistance);
        if (overlap > 0 || movement <= maxCenterDistance) {
          const pair = { ti, di: item.index, cost };
          candidates.push(pair);
          if (!perDetection.has(pair.di)) perDetection.set(pair.di, []);
          if (!perTrack.has(pair.ti)) perTrack.set(pair.ti, []);
          perDetection.get(pair.di).push(pair);
          perTrack.get(pair.ti).push(pair);
        }
      }
    }
    const ambiguousDetections = new Set();
    for (const list of perDetection.values()) {
      list.sort((a, b) => a.cost - b.cost || a.ti - b.ti);
      if (list.length > 1 && list[1].cost - list[0].cost <= ambiguityMargin) ambiguousDetections.add(list[0].di);
    }
    for (const list of perTrack.values()) {
      list.sort((a, b) => a.cost - b.cost || a.di - b.di);
      if (list.length > 1 && list[1].cost - list[0].cost <= ambiguityMargin) {
        ambiguousDetections.add(list[0].di);
        ambiguousDetections.add(list[1].di);
      }
    }
    const usedTracks = new Set(), usedDetections = new Set();
    candidates.sort((a, b) => a.cost - b.cost || a.ti - b.ti || a.di - b.di);
    for (const pair of candidates) {
      if (pair.cost >= 0.9 || ambiguousDetections.has(pair.di) ||
          usedTracks.has(pair.ti) || usedDetections.has(pair.di)) continue;
      const track = active[pair.ti], detection = detections[pair.di];
      track.lastBox = { ...detection.raw.box };
      track.lastTimestampSeconds = timestamp;
      track.observations++;
      detection.raw.trackletId = track.id;
      detection.raw.associationStatus = 'provisional_match';
      usedTracks.add(pair.ti);
      usedDetections.add(pair.di);
    }
    for (const item of detections) {
      if (!item.valid) continue;
      if (ambiguousDetections.has(item.index)) {
        item.raw.associationStatus = 'ambiguous_unassigned';
        state.stats.ambiguousDetections++;
      } else if (!usedDetections.has(item.index)) {
        const track = {
          id: 'T' + state.nextId++,
          firstTimestampSeconds: timestamp,
          lastTimestampSeconds: timestamp,
          firstBox: { ...item.raw.box },
          lastBox: { ...item.raw.box },
          observations: 1
        };
        active.push(track);
        item.raw.trackletId = track.id;
        item.raw.associationStatus = 'new_anonymous_tracklet';
      }
      state.stats.acceptedPersonDetections++;
    }
    state.stats.frames++;
    state.stats.malformedDetections += detections.filter(item => !item.valid && item.reason === 'invalid_detection').length;
    state.stats.lowConfidenceDetections += detections.filter(item => item.reason === 'low_confidence').length;
    state.stats.unassignedDetections += detections.filter(item => (item.valid && !item.raw.trackletId) || item.reason === 'low_confidence').length;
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
  const api = { FORMAT, VERSION, createState, restoreState, updateState, finalize, intersectionOverUnion: iou };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SoccerVideoAnonymousTracklets = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
