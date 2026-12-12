'use strict';
const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');
const planner = require('../video-processing-engine.js');
const runner = require('../video-analysis-runner.js');
const tracking = require('../video-tracking-engine.js');

class FakeVideo extends EventTarget {
  constructor(duration) {
    super();
    this.duration = duration;
    this.videoWidth = 1920;
    this.videoHeight = 1080;
    this.readyState = 2;
    this.error = null;
    this._currentTime = 0;
  }
  get currentTime() { return this._currentTime; }
  set currentTime(value) {
    this._currentTime = value;
    queueMicrotask(() => this.dispatchEvent(new Event('seeked')));
  }
}

(async () => {
  const bytes = new Uint8Array(160 * 1024);
  for (let i = 0; i < bytes.length; i++) bytes[i] = i % 251;
  const file = new Blob([bytes], { type: 'video/mp4' });
  const firstFingerprint = await runner.sha256File(file, webcrypto);
  assert.match(firstFingerprint, /^[a-f0-9]{64}$/);
  const changed = new Blob([bytes.slice(0, -1), new Uint8Array([99])], { type: 'video/mp4' });
  assert.notEqual(await runner.sha256File(changed, webcrypto), firstFingerprint);

  const plan = planner.createPlan({ durationSeconds: 2, targetFps: 1, chunkSeconds: 5 });
  const video = new FakeVideo(2);
  const records = new Map();
  const store = {
    async get(key) { return records.get(key) || null; },
    async put(record) { records.set(record.key, structuredClone(record)); }
  };
  const seen = [];
  const progress = [];
  const options = {
    video, file, plan, engine: planner, trackingEngine: tracking, store, cryptoProvider: webcrypto, modelVersion: 'test-model-v1', runtimeVersion: 'test-runtime-v1', inferenceSettings: { threshold: .1 },
    captureFrame: async () => ({ width: 1920, height: 1080 }),
    inferFrame: async (_frame, provenance) => {
      seen.push(provenance);
      return { detections: provenance.sampleIndex === 0 ? [{ label: 'person', score: .9, box: { xmin: 10, ymin: 10, xmax: 20, ymax: 40 } }, { label: 'sports ball', score: .8, box: { xmin: 40, ymin: 40, xmax: 43, ymax: 43 } }] : [{ label: 'person', score: .9, box: { xmin: 11, ymin: 10, xmax: 21, ymax: 40 } }] };
    },
    onProgress: item => progress.push(item)
  };

  const result = await runner.runVideoAnalysis(options);
  assert.equal(result.status, 'complete');
  assert.equal(result.processedSamples, 2);
  assert.equal(result.expectedSamples, 2);
  assert.equal(result.processedFrameCoverage, 1);
  assert.deepEqual(result.timestampSourceCounts, { 'already-decoded-current-time': 1, 'video-current-time-fallback': 1 });
  assert.equal(result.personDetections, 2);
  assert.equal(result.ballDetections, 1);
  assert.equal(result.trackletCount, 1);
  assert.equal(result.trackingStatus, 'provisional_tracklets_not_roster_identity');
  assert.equal(result.performanceRatingStatus, 'insufficient_evidence');
  assert.equal(result.identityStatus, 'not_established_by_frame_runner');
  assert.deepEqual(seen.map(item => item.sampleIndex), [0, 1]);
  assert.deepEqual(seen.map(item => item.requestedTimestampSeconds), [0, 1]);
  assert.ok(seen.every(item => item.videoSha256 === firstFingerprint));
  assert.ok(seen.every(item => item.coordinateSpace === 'captured-frame-pixels'));
  assert.ok(progress.some(item => item.status === 'complete'));

  const ambiguousRecords = new Map();
  const ambiguousPlan = planner.createPlan({ durationSeconds: 2, targetFps: 1, chunkSeconds: 5 });
  const ambiguousResult = await runner.runVideoAnalysis({
    video: new FakeVideo(2), file, plan: ambiguousPlan, engine: planner, trackingEngine: tracking,
    store: { async get(key) { return ambiguousRecords.get(key) || null; }, async put(record) { ambiguousRecords.set(record.key, structuredClone(record)); } },
    cryptoProvider: webcrypto, signal: undefined,
    captureFrame: async () => ({ width: 1920, height: 1080 }),
    inferFrame: async (_frame, provenance) => ({ detections: [
      { label: 'person', score: .95, box: { xmin: 30, ymin: 10, xmax: 40, ymax: 40 } },
      { label: 'person', score: .95, box: { xmin: 30, ymin: 10, xmax: 40, ymax: 40 } }
    ] })
  });
  assert.equal(ambiguousResult.trackletMetrics.ambiguousAssociationRate, .5,
    'match-level ambiguity rate must use ambiguous valid-person detections, not unavailable per-track rates');
  assert.equal(ambiguousResult.trackletMetrics.ambiguousAssociationRateScope, 'match_level_valid_person_detections');
  assert.ok(ambiguousResult.tracklets.every(track => track.ambiguousRate === null),
    'unattributable per-track ambiguity must remain unavailable rather than being converted to zero');
  const ambiguousCheckpoint = [...ambiguousRecords.entries()].find(([key]) => key.startsWith('checkpoint:'));
  const corruptAmbiguity = structuredClone(ambiguousCheckpoint[1]);
  corruptAmbiguity.trackingState.stats.ambiguousAssociations = 0;
  assert.doesNotThrow(() => tracking.restoreState(corruptAmbiguity.trackingState), 'the corrupted total remains internally plausible');
  ambiguousRecords.set(ambiguousCheckpoint[0], corruptAmbiguity);
  await assert.rejects(runner.runVideoAnalysis({
    video: new FakeVideo(2), file, plan: ambiguousPlan, engine: planner, trackingEngine: tracking,
    store: { async get(key) { return ambiguousRecords.get(key) || null; }, async put(record) { ambiguousRecords.set(record.key, structuredClone(record)); } },
    cryptoProvider: webcrypto, inferFrame: async () => ({ detections: [] })
  }), /tracking checkpoint does not match/);
  ambiguousRecords.set(ambiguousCheckpoint[0], ambiguousCheckpoint[1]);

  const repeated = await runner.runVideoAnalysis(options);
  assert.equal(repeated.status, 'complete');
  assert.equal(repeated.personDetections, 2);
  assert.equal(repeated.ballDetections, 1);
  assert.equal(repeated.trackletCount, 1);
  assert.equal(seen.length, 2, 'completed chunk must not be processed again on resume');
  const changedModelResult = await runner.runVideoAnalysis({ ...options, modelVersion: 'test-model-v2' });
  assert.notEqual(changedModelResult.planKey, result.planKey, 'changing the model revision must create a new checkpoint namespace');
  assert.equal(changedModelResult.modelVersion, 'test-model-v2');
  assert.equal(seen.length, 4, 'changed model revision must not reuse old model detections');

  class LowFrameRateVideo extends FakeVideo {
    constructor(duration) { super(duration); this.frameRate = 2; }
    requestVideoFrameCallback(callback) {
      const mediaTime = Math.max(0, Math.floor(this.currentTime * 2 - 0.001) / 2);
      queueMicrotask(() => callback(0, { mediaTime }));
      return 1;
    }
    cancelVideoFrameCallback() {}
  }
  const lowRatePlan = planner.createPlan({ durationSeconds: 2, targetFps: 5, chunkSeconds: 5 });
  const lowRateVideo = new LowFrameRateVideo(2);
  const lowRateRecords = new Map();
  const lowRateStore = {
    async get(key) { return lowRateRecords.get(key) || null; },
    async put(record) { lowRateRecords.set(record.key, structuredClone(record)); }
  };
  let lowRateInferenceCalls = 0;
  const lowRateResult = await runner.runVideoAnalysis({
    video: lowRateVideo, file, plan: lowRatePlan, engine: planner, trackingEngine: tracking,
    store: lowRateStore, cryptoProvider: webcrypto,
    captureFrame: async () => ({ width: 640, height: 360 }),
    inferFrame: async () => { lowRateInferenceCalls++; return { detections: [] }; }
  });
  assert.equal(lowRateResult.processedSamples, 10);
  assert.equal(lowRateResult.uniqueTimestampSamples, 4);
  assert.equal(lowRateResult.duplicateDecodedSamples, 6);
  assert.equal(lowRateResult.timestampSourceCounts['request-video-frame-callback'], 9);
  assert.equal(lowRateInferenceCalls, 4, 'duplicate presented frames must not be inferred twice');


  const hashAbortController = new AbortController();
  const abortingCrypto = { subtle: { digest: async (algorithm, bytes) => {
    const digest = await webcrypto.subtle.digest(algorithm, bytes);
    hashAbortController.abort();
    return digest;
  } } };
  await assert.rejects(
    runner.sha256File(file, abortingCrypto, 64 * 1024, hashAbortController.signal),
    error => error.name === 'AbortError'
  );

  const pausePlan = planner.createPlan({ durationSeconds: 2, targetFps: 1, chunkSeconds: 5 });
  const pauseVideo = new FakeVideo(2), pauseRecords = new Map();
  const pauseStore = { async get(key) { return pauseRecords.get(key) || null; }, async put(record) { pauseRecords.set(record.key, structuredClone(record)); } };
  let paused = false, releasePause, pauseOnce = true;
  let pauseReached;
  const reachedPause = new Promise(resolve => { pauseReached = resolve; });
  const pauseRun = runner.runVideoAnalysis({
    video: pauseVideo, file, plan: pausePlan, engine: planner, store: pauseStore, cryptoProvider: webcrypto,
    captureFrame: async () => ({ width: 640, height: 360 }),
    inferFrame: async () => { if (pauseOnce) { paused = true; pauseOnce = false; } return { detections: [] }; },
    isPaused: () => paused,
    waitWhilePaused: () => new Promise(resolve => { releasePause = () => { paused = false; resolve(); }; pauseReached(); })
  });
  await reachedPause;
  assert.equal(paused, true);
  releasePause();
  const pauseResult = await pauseRun;
  assert.equal(pauseResult.status, 'complete', 'a paused run must resume from its current chunk and finish');

  const cancelController = new AbortController();
  const cancelVideo = new FakeVideo(2), cancelRecords = new Map();
  const cancelStore = { async get(key) { return cancelRecords.get(key) || null; }, async put(record) { cancelRecords.set(record.key, structuredClone(record)); } };
  let cancelPaused = false, cancelWaitStarted;
  const cancelReachedPause = new Promise(resolve => { cancelWaitStarted = resolve; });
  const cancelRun = runner.runVideoAnalysis({
    video: cancelVideo, file, plan: pausePlan, engine: planner, store: cancelStore, cryptoProvider: webcrypto,
    signal: cancelController.signal, captureFrame: async () => ({ width: 640, height: 360 }),
    inferFrame: async () => { cancelPaused = true; return { detections: [] }; },
    isPaused: () => cancelPaused,
    waitWhilePaused: () => new Promise(resolve => {
      cancelWaitStarted();
      cancelController.signal.addEventListener('abort', () => { cancelPaused = false; resolve(); }, { once: true });
    })
  });
  await cancelReachedPause;
  cancelController.abort();
  await assert.rejects(cancelRun, error => error.name === 'AbortError');

  const multiPlan = planner.createPlan({ durationSeconds: 12, targetFps: 1, chunkSeconds: 5 });
  const persistentRecords = new Map();
  const reopenStore = () => ({
    async get(key) { const value = persistentRecords.get(key); return value ? structuredClone(value) : null; },
    async put(record) { persistentRecords.set(record.key, structuredClone(record)); }
  });
  const multiSeen = [];
  const interruption = new AbortController();
  const multiOptions = {
    video: new FakeVideo(12), file, plan: multiPlan, engine: planner, trackingEngine: tracking,
    store: reopenStore(), cryptoProvider: webcrypto, signal: interruption.signal,
    captureFrame: async () => ({ width: 640, height: 360 }),
    inferFrame: async (_frame, provenance) => {
      multiSeen.push(provenance.sampleIndex);
      if (provenance.sampleIndex === 6) interruption.abort();
      return { detections: [{ label: 'person', score: .9, box: { xmin: 10, ymin: 10, xmax: 20, ymax: 40 } }] };
    }
  };
  await assert.rejects(runner.runVideoAnalysis(multiOptions), error => error.name === 'AbortError');
  const savedCheckpoint = [...persistentRecords.values()].find(record => record.key.startsWith('checkpoint:'));
  assert.deepEqual(savedCheckpoint.completedChunkIndices, [0]);
  assert.equal(savedCheckpoint.trackingState.tracks[0].observationCount, 5);
  const resumedMulti = await runner.runVideoAnalysis({
    ...multiOptions, video: new FakeVideo(12), store: reopenStore(), signal: undefined,
    inferFrame: async (_frame, provenance) => {
      multiSeen.push(provenance.sampleIndex);
      return { detections: [{ label: 'person', score: .9, box: { xmin: 10, ymin: 10, xmax: 20, ymax: 40 } }] };
    }
  });
  assert.deepEqual(multiSeen, [0, 1, 2, 3, 4, 5, 6, 5, 6, 7, 8, 9, 10, 11]);
  assert.equal(resumedMulti.processedSamples, 12);
  assert.equal(resumedMulti.tracklets[0].observationCount, 12);
  const savedObservations = [...persistentRecords.values()].filter(record => Number.isInteger(record.chunkIndex))
    .sort((a, b) => a.chunkIndex - b.chunkIndex).flatMap(record => record.observations);
  assert.deepEqual(savedObservations.map(item => item.sampleIndex), Array.from({ length: 12 }, (_, i) => i));
  assert.ok(savedObservations.every(item => item.inference.detections[0].trackletId === 'T1'));
  assert.equal(resumedMulti.tracklets[0].rosterIdentity, null);
  const checkpointEntry = [...persistentRecords.entries()].find(([key]) => key.startsWith('checkpoint:'));
  const originalCheckpoint = structuredClone(checkpointEntry[1]);
  persistentRecords.set(checkpointEntry[0], { ...originalCheckpoint, completedChunkIndices: [0, 2] });
  await assert.rejects(runner.runVideoAnalysis({ ...multiOptions, video: new FakeVideo(12), store: reopenStore(), signal: undefined }), /contiguous prefix/);
  persistentRecords.set(checkpointEntry[0], { ...originalCheckpoint, lastDecodedTimestampSeconds: null });
  await assert.rejects(runner.runVideoAnalysis({ ...multiOptions, video: new FakeVideo(12), store: reopenStore(), signal: undefined }), /missing its last decoded timestamp/);
  for (const indices of [[0, 0], [1, 0, 2], [0, 1, 3], [0, 1, 1.5]]) {
    persistentRecords.set(checkpointEntry[0], { ...originalCheckpoint, completedChunkIndices: indices });
    await assert.rejects(runner.runVideoAnalysis({ ...multiOptions, video: new FakeVideo(12), store: reopenStore(), signal: undefined }), /checkpoint/i);
  }
  persistentRecords.set(checkpointEntry[0], { ...originalCheckpoint, key: 'wrong' });
  await assert.rejects(runner.runVideoAnalysis({ ...multiOptions, video: new FakeVideo(12), store: reopenStore(), signal: undefined }), /checkpoint/i);
  const missingIndices = structuredClone(originalCheckpoint);
  delete missingIndices.completedChunkIndices;
  persistentRecords.set(checkpointEntry[0], missingIndices);
  await assert.rejects(runner.runVideoAnalysis({ ...multiOptions, video: new FakeVideo(12), store: reopenStore(), signal: undefined }), /checkpoint is corrupt/);
  for (const mutate of [
    state => { state.stats.frames++; },
    state => { state.stats.detections++; },
    state => { state.lastTimestampSeconds += 1; }
  ]) {
    const changed = structuredClone(originalCheckpoint);
    mutate(changed.trackingState);
    persistentRecords.set(checkpointEntry[0], changed);
    await assert.rejects(runner.runVideoAnalysis({ ...multiOptions, video: new FakeVideo(12), store: reopenStore(), signal: undefined }), /tracking checkpoint does not match/);
  }
  persistentRecords.set(checkpointEntry[0], originalCheckpoint);

  const firstChunkEntry = [...persistentRecords.entries()].find(([, record]) => record.chunkIndex === 0);
  const originalChunk = structuredClone(firstChunkEntry[1]);
  const resumeOptions = { ...multiOptions, video: new FakeVideo(12), store: reopenStore(), signal: undefined };
  const corruptions = [
    ['key', chunk => { chunk.key += 'x'; }],
    ['video fingerprint', chunk => { chunk.videoSha256 = 'f'.repeat(64); }],
    ['plan key', chunk => { chunk.planKey += 'x'; }],
    ['chunk index', chunk => { chunk.chunkIndex = 1; }],
    ['first sample', chunk => { chunk.firstSampleIndex = 1; }],
    ['sample count', chunk => { chunk.sampleCount++; }],
    ['observation length', chunk => { chunk.observations.pop(); }],
    ['sample index', chunk => { chunk.observations[0].sampleIndex = 2; }],
    ['requested timestamp', chunk => { chunk.observations[0].requestedTimestampSeconds = .25; }],
    ['decoded timestamp', chunk => { chunk.observations[0].decodedTimestampSeconds = NaN; }],
    ['timestamp drift', chunk => { chunk.observations[1].decodedTimestampSeconds = 1.5; }],
    ['timestamp source', chunk => { chunk.observations[0].timestampSource = 'unknown'; }],
    ['duplicate marker', chunk => { chunk.observations[1].duplicateDecodedFrame = true; }],
    ['detection shape', chunk => { chunk.observations[0].inference.detections = 'person'; }],
    ['null detection', chunk => { chunk.observations[0].inference.detections[0] = null; }],
    ['unsupported label', chunk => { chunk.observations[0].inference.detections[0].label = 'car'; }],
    ['missing confidence', chunk => { delete chunk.observations[0].inference.detections[0].score; }],
    ['non-numeric confidence', chunk => { chunk.observations[0].inference.detections[0].score = '0.9'; }],
    ['non-finite confidence', chunk => { chunk.observations[0].inference.detections[0].score = NaN; }],
    ['confidence range', chunk => { chunk.observations[0].inference.detections[0].score = 1.1; }],
    ['missing box', chunk => { delete chunk.observations[0].inference.detections[0].box; }],
    ['non-finite coordinate', chunk => { chunk.observations[0].inference.detections[0].box.xmin = Infinity; }],
    ['non-numeric coordinate', chunk => { chunk.observations[0].inference.detections[0].box.xmin = true; }],
    ['outside box', chunk => { chunk.observations[0].inference.detections[0].box.xmax = 101; }],
    ['empty box', chunk => { chunk.observations[0].inference.detections[0].box.xmax = 10; }],
    ['unique count', chunk => { chunk.uniqueTimestampSampleCount--; }],
    ['duplicate count', chunk => { chunk.duplicateDecodedSampleCount++; }],
    ['person count', chunk => { chunk.personDetectionCount++; }],
    ['ball count', chunk => { chunk.ballDetectionCount++; }],
    ['source counts', chunk => { chunk.timestampSourceCounts['video-current-time-fallback']++; }],
    ['unknown source count', chunk => { chunk.timestampSourceCounts.unknown = 0; }],
    ['missing source count', chunk => { delete chunk.timestampSourceCounts['video-current-time-fallback']; }],
    ['null legacy aggregate', chunk => { chunk.personDetectionCount = null; }]
  ];
  for (const [description, corrupt] of corruptions) {
    const changed = structuredClone(originalChunk);
    corrupt(changed);
    persistentRecords.set(firstChunkEntry[0], changed);
    await assert.rejects(runner.runVideoAnalysis(resumeOptions), /chunk 0 is corrupt or incompatible/, description);
  }
  persistentRecords.set(firstChunkEntry[0], originalChunk);
  persistentRecords.set(checkpointEntry[0], { ...originalCheckpoint, lastDecodedTimestampSeconds: 10 });
  await assert.rejects(runner.runVideoAnalysis(resumeOptions), /timestamp does not match/);
  persistentRecords.set(checkpointEntry[0], originalCheckpoint);
  const legacyChunk = structuredClone(originalChunk);
  delete legacyChunk.uniqueTimestampSampleCount;
  delete legacyChunk.duplicateDecodedSampleCount;
  delete legacyChunk.personDetectionCount;
  delete legacyChunk.ballDetectionCount;
  delete legacyChunk.timestampSourceCounts;
  persistentRecords.set(firstChunkEntry[0], legacyChunk);
  const legacyResult = await runner.runVideoAnalysis(resumeOptions);
  assert.equal(legacyResult.personDetections, 12, 'missing legacy aggregates are reconstructed from observations');
  persistentRecords.set(firstChunkEntry[0], originalChunk);

  const errorRecords = new Map();
  const errorStore = {
    async get(key) { return errorRecords.get(key) || null; },
    async put(record) { errorRecords.set(record.key, structuredClone(record)); }
  };
  const errorPlan = planner.createPlan({ durationSeconds: 4, targetFps: 1, chunkSeconds: 5 });
  const errorOptions = {
    video: new FakeVideo(4), file, plan: errorPlan, engine: planner, trackingEngine: tracking, store: errorStore, cryptoProvider: webcrypto,
    captureFrame: async () => ({ width: 640, height: 360 }),
    inferFrame: async (_frame, p) => [null, { detections: null, error: 'unavailable' }, { detections: [], error: 'failed' }, { detections: [] }][p.sampleIndex]
  };
  await runner.runVideoAnalysis(errorOptions);
  const errorResult = await runner.runVideoAnalysis({ ...errorOptions, video: new FakeVideo(4) });
  assert.equal(errorResult.processedSamples, 4, 'null, error and empty inference records remain resumable');
  const malformedStore = { async get() { return null; }, async put() { assert.fail('invalid inference must not be persisted'); } };
  await assert.rejects(runner.runVideoAnalysis({ ...errorOptions, video: new FakeVideo(4), store: malformedStore,
    inferFrame: async () => ({ detections: [{ label: 'person' }] }) }), /malformed detections/);

  const durationRecords = new Map();
  const durationStore = {
    async get(key) { return durationRecords.get(key) || null; },
    async put(record) { durationRecords.set(record.key, structuredClone(record)); }
  };
  const durationOptions = {
    video: new FakeVideo(1.8), file, plan: planner.createPlan({ durationSeconds: 2, targetFps: 10, chunkSeconds: 5 }),
    engine: planner, store: durationStore, cryptoProvider: webcrypto,
    captureFrame: async () => ({ width: 640, height: 360 }), inferFrame: async () => ({ detections: [] })
  };
  await runner.runVideoAnalysis(durationOptions);
  const durationResumed = await runner.runVideoAnalysis({ ...durationOptions, video: new FakeVideo(1.8) });
  assert.equal(durationResumed.processedSamples, 20, 'resume validates against the video duration used for seeking');

  class BoundaryVideo extends FakeVideo {
    constructor(duration) { super(duration); this.frameRate = 2; }
    requestVideoFrameCallback(callback) {
      const time = Math.max(0, Math.floor(this.currentTime * 2 - 0.001) / 2);
      queueMicrotask(() => callback(0, { mediaTime: time })); return 1;
    }
    cancelVideoFrameCallback() {}
  }
  const boundaryPlan = planner.createPlan({ durationSeconds: 6, targetFps: 5, chunkSeconds: 5 });
  const boundaryRecords = new Map(), boundaryAbort = new AbortController(), boundarySeen = [];
  const boundaryStore = {
    async get(key) { return boundaryRecords.get(key) || null; },
    async put(record) { boundaryRecords.set(record.key, structuredClone(record)); }
  };
  const boundaryOptions = {
    video: new BoundaryVideo(6), file, plan: boundaryPlan, engine: planner, trackingEngine: tracking,
    store: boundaryStore, cryptoProvider: webcrypto, signal: boundaryAbort.signal,
    captureFrame: async () => ({ width: 640, height: 360 }),
    inferFrame: async (_frame, p) => { boundarySeen.push(p.sampleIndex); return { detections: [] }; },
    onProgress: p => { if (p.completedChunks === 1) boundaryAbort.abort(); }
  };
  await assert.rejects(runner.runVideoAnalysis(boundaryOptions), error => error.name === 'AbortError');
  const boundaryResult = await runner.runVideoAnalysis({ ...boundaryOptions, video: new BoundaryVideo(6), signal: undefined, onProgress: () => {} });
  const boundaryChunk = [...boundaryRecords.values()].find(record => record.chunkIndex === 1);
  assert.equal(boundaryChunk.observations[0].sampleIndex, 25);
  assert.equal(boundaryChunk.observations[0].duplicateDecodedFrame, true);
  assert.ok(!boundarySeen.includes(25), 'a repeated frame across the resume boundary must not be inferred again');
  assert.equal(boundaryResult.uniqueTimestampSamples + boundaryResult.duplicateDecodedSamples, 30);
  const boundaryOriginal = structuredClone(boundaryChunk);
  const corruptedBoundary = structuredClone(boundaryChunk);
  corruptedBoundary.observations[0].duplicateDecodedFrame = false;
  boundaryRecords.set(boundaryChunk.key, corruptedBoundary);
  await assert.rejects(runner.runVideoAnalysis({ ...boundaryOptions, video: new BoundaryVideo(6), signal: undefined, onProgress: () => {} }), /chunk 1 is corrupt/);
  boundaryRecords.set(boundaryChunk.key, boundaryOriginal);
  const boundaryCheckpoint = [...boundaryRecords.values()].find(record => record.key.startsWith('checkpoint:'));
  const boundaryCheckpointOriginal = structuredClone(boundaryCheckpoint);
  const nearDuplicateChunk = structuredClone(boundaryOriginal);
  nearDuplicateChunk.observations.at(-1).decodedTimestampSeconds -= .00005;
  boundaryRecords.set(boundaryChunk.key, nearDuplicateChunk);
  await runner.runVideoAnalysis({ ...boundaryOptions, video: new BoundaryVideo(6), signal: undefined, onProgress: () => {} });
  boundaryCheckpoint.lastDecodedTimestampSeconds = nearDuplicateChunk.observations.at(-1).decodedTimestampSeconds;
  assert.notEqual(boundaryCheckpoint.lastDecodedTimestampSeconds, boundaryCheckpointOriginal.lastDecodedTimestampSeconds);
  boundaryRecords.set(boundaryCheckpoint.key, boundaryCheckpoint);
  await assert.rejects(runner.runVideoAnalysis({ ...boundaryOptions, video: new BoundaryVideo(6), signal: undefined, onProgress: () => {} }), /timestamp does not match/);
  boundaryRecords.set(boundaryCheckpoint.key, boundaryCheckpointOriginal);
  boundaryRecords.set(boundaryChunk.key, boundaryOriginal);

  for (const failCheckpoint of [false, true]) {
    const records = new Map();
    let failed = false;
    const failingStore = {
      async get(key) { return records.get(key) || null; },
      async put(record) {
        if (!failed && record.key.startsWith('checkpoint:') === failCheckpoint) {
          failed = true;
          throw Object.assign(new Error('quota exceeded'), { name: 'QuotaExceededError' });
        }
        records.set(record.key, structuredClone(record));
      }
    };
    const opts = { ...multiOptions, video: new FakeVideo(12), store: failingStore, signal: undefined,
      inferFrame: async () => ({ detections: [] }) };
    await assert.rejects(runner.runVideoAnalysis(opts), /quota exceeded/);
    assert.equal([...records.keys()].filter(key => key.startsWith('checkpoint:')).length, 0);
    const recovered = await runner.runVideoAnalysis({ ...opts, video: new FakeVideo(12) });
    assert.equal(recovered.processedSamples, 12);
    assert.deepEqual([...records.values()].filter(record => Number.isInteger(record.chunkIndex))
      .sort((a, b) => a.chunkIndex - b.chunkIndex).flatMap(record => record.observations.map(item => item.sampleIndex)),
    Array.from({ length: 12 }, (_, i) => i));
  }

  class PendingSeekVideo extends FakeVideo {
    set currentTime(value) { this._currentTime = value; }
    get currentTime() { return this._currentTime; }
  }
  const seekAbort = new AbortController();
  const pendingSeek = runner.seekVideo(new PendingSeekVideo(2), 1, { signal: seekAbort.signal });
  seekAbort.abort();
  await assert.rejects(pendingSeek, error => error.name === 'AbortError');
  class DecoderErrorVideo extends PendingSeekVideo {
    set currentTime(value) { this._currentTime = value; queueMicrotask(() => this.dispatchEvent(new Event('error'))); }
    get currentTime() { return this._currentTime; }
  }
  await assert.rejects(runner.seekVideo(new DecoderErrorVideo(2), 1), /decoder failed/);
  class MismatchedVideo extends FakeVideo {
    requestVideoFrameCallback(callback) { queueMicrotask(() => callback(0, { mediaTime: 0 })); return 1; }
    cancelVideoFrameCallback() {}
  }
  await assert.rejects(runner.seekVideo(new MismatchedVideo(10), 5), /outside the source-frame tolerance/);
  class MissingMediaTimeVideo extends FakeVideo {
    requestVideoFrameCallback(callback) { queueMicrotask(() => callback(0, {})); return 1; }
    cancelVideoFrameCallback() {}
  }
  const missingMediaTime = await runner.seekVideo(new MissingMediaTimeVideo(10), 5);
  assert.equal(missingMediaTime.timestampSource, 'video-current-time-fallback', 'missing callback mediaTime must not be mislabeled as frame-callback evidence');
  class OutOfToleranceVideo extends FakeVideo {
    requestVideoFrameCallback(callback) { queueMicrotask(() => callback(0, { mediaTime: 4.5 })); return 1; }
    cancelVideoFrameCallback() {}
  }
  await assert.rejects(runner.seekVideo(new OutOfToleranceVideo(10), 5), /outside the source-frame tolerance/);
  const acceptedLowRate = await runner.seekVideo(new LowFrameRateVideo(10), 5);
  assert.equal(acceptedLowRate.actualTime, 4.5, 'a frame within one declared source-frame interval may be accepted');
  class BackwardsVideo extends FakeVideo {
    requestVideoFrameCallback(callback) {
      const time = this.currentTime === 1 ? 1.4 : this.currentTime === 2 ? 1.2 : this.currentTime;
      queueMicrotask(() => callback(0, { mediaTime: time })); return 1;
    }
    cancelVideoFrameCallback() {}
  }
  await assert.rejects(runner.runVideoAnalysis({ ...multiOptions, video: new BackwardsVideo(12), sourceFrameRate: 1,
    store: { async get() { return null; }, async put() {} }, signal: undefined,
    inferFrame: async () => ({ detections: [] }) }), /moved backwards/);

  console.log('Sequential local video runner tests passed.');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
