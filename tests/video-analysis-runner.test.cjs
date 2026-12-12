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
  assert.ok(progress.some(item => item.status === 'complete'));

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
    requestVideoFrameCallback(callback) {
      const mediaTime = Math.floor(this.currentTime * 2) / 2;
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

  console.log('Sequential local video runner tests passed.');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
