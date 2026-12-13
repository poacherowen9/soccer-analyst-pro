'use strict';

const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');
assert.ok(globalThis.crypto?.subtle, 'Node runtime must expose Web Crypto');
const planner = require('../video-sample-planner.js');
const runner = require('../video-analysis-runner.js');

const validAppearance = [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const appearanceValidation = runner.validateInference({ detections: [{
  label: 'person', score: 0.9, box: { xmin: 1, ymin: 1, xmax: 20, ymax: 30 }, appearance: validAppearance
}] }, 100, 100);
assert.deepEqual(appearanceValidation.detections[0].appearance, validAppearance);
const noAppearance = runner.validateInference({ detections: [{
  label: 'person', score: 0.9, box: { xmin: 1, ymin: 1, xmax: 20, ymax: 30 }, appearance: null
}] }, 100, 100);
assert.equal(noAppearance.detections[0].appearance, undefined, 'unavailable appearance data must not invalidate a valid detection');
assert.throws(() => runner.validateInference({ detections: [{
  label: 'person', score: 0.9, box: { xmin: 1, ymin: 1, xmax: 20, ymax: 30 }, appearance: [1, 0]
}] }, 100, 100), /appearance descriptor/);

class FakeVideo extends EventTarget {
  constructor(duration) {
    super();
    this.duration = duration;
    this.currentTime = 0;
    this.currentSrc = 'blob:https://local.test/video';
    this.readyState = 2;
    this.videoWidth = 640;
    this.videoHeight = 360;
    this.error = null;
  }
  set currentTime(value) {
    this._currentTime = value;
    queueMicrotask(() => this.dispatchEvent(new Event('seeked')));
  }
  get currentTime() { return this._currentTime || 0; }
}

class PresentedVideo extends FakeVideo {
  constructor(duration) { super(duration); this.nextCallbackId = 1; }
  requestVideoFrameCallback(callback) {
    const id = this.nextCallbackId++;
    queueMicrotask(() => callback(0, { mediaTime: this.currentTime }));
    return id;
  }
  cancelVideoFrameCallback() {}
}

function memoryStore() {
  const records = new Map();
  return {
    records,
    async get(key) { return records.get(key) ? structuredClone(records.get(key)) : null; },
    async put(record) { records.set(record.key, structuredClone(record)); }
  };
}
function frame() {
  return {
    width: 640,
    height: 360,
    canvas: { getContext: () => ({ drawImage() {} }) }
  };
}
function baseOptions(overrides = {}) {
  const file = new Blob([new Uint8Array(128 * 1024)], { type: 'video/mp4' });
  const plan = planner.createPlan({ durationSeconds: 2, targetFps: 1, chunkSeconds: 5 });
  const video = new FakeVideo(2);
  const store = memoryStore();
  let inferenceCalls = 0;
  return {
    file, plan, video, store,
    get inferenceCalls() { return inferenceCalls; },
    options: {
      file, plan, video, store, cryptoProvider: webcrypto,
      modelVersion: 'model@sha256:abc', runtimeVersion: 'runtime@1.2.3',
      captureFrame: async () => frame(),
      inferFrame: async (_frame, provenance) => {
        inferenceCalls++;
        return { detections: [{
          label: 'person', score: 0.9,
          box: { xmin: 10, ymin: 10, xmax: 30, ymax: 80 },
          appearance: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
        }, {
          label: 'sports ball', score: 0.9,
          box: { xmin: 60, ymin: 50, xmax: 64, ymax: 55 }
        }], provenance };
      },
      ...overrides
    }
  };
}

(async () => {
  const setup = baseOptions();
  const presented = new PresentedVideo(2);
  const presentedTiming = await runner.seekVideo(presented, 0.5);
  assert.equal(presentedTiming.actualTime, 0.5);
  assert.equal(presentedTiming.timestampSource, 'request-video-frame-callback');

  const first = await runner.runVideoAnalysis(setup.options);
  assert.equal(first.status, 'complete');
  assert.equal(first.processedSamples, 2);
  assert.equal(first.expectedSamples, 2);
  assert.equal(first.processedFrameCoverage, 1);
  assert.equal(first.personDetections, 2);
  assert.equal(first.ballDetections, 2);
  assert.equal(first.ballTrackletCount, 1);
  assert.equal(first.ballTrackingStatus, 'provisional_anonymous_screen_space_ball_tracklets');
  assert.equal(first.trackletStatus, 'provisional_anonymous_screen_space_tracklets');
  assert.equal(first.trackletCount, 1);
  assert.equal(first.tracklets[0].identityStatus, 'unassigned_tracklet');
  assert.equal(first.tracklets[0].physicalDistanceAvailable, false);
  assert.equal(first.identityStatus, 'not_established');
  assert.equal(first.performanceRatingStatus, 'insufficient_evidence');
  assert.equal(setup.inferenceCalls, 2);
  const storedChunk = [...setup.store.records.values()].find(record => Number.isInteger(record.chunkIndex));
  assert.equal(storedChunk.observations[0].detections[0].trackletId, 'T1');
  assert.equal(storedChunk.observations[0].detections[0].associationStatus, 'new_anonymous_tracklet');
  assert.equal(storedChunk.observations[0].detections[0].appearance.length, 12,
    'player appearance evidence must survive local chunk storage and tracking replay');
  assert.equal(storedChunk.observations[1].detections[0].trackletId, 'T1');
  assert.equal(storedChunk.observations[1].detections[0].associationStatus, 'provisional_match');
  assert.equal(storedChunk.observations[0].detections[1].ballTrackletId, 'B1');
  assert.equal(storedChunk.observations[1].detections[1].ballTrackletId, 'B1');
  assert.equal(storedChunk.observations[1].detections[1].ballAssociationStatus, 'provisional_ball_match');
  const detailedExport = await runner.exportRunData(setup.store, first, setup.options.plan, { cryptoProvider: webcrypto });
  const detailedPayload = JSON.parse(await detailedExport.text());
  assert.equal(detailedPayload.observations.length, 2);
  assert.equal(detailedPayload.observations[0].detections[0].trackletId, 'T1');
  assert.equal(detailedPayload.observations[1].detections[0].associationStatus, 'provisional_match');
  assert.equal(detailedPayload.observations[1].detections[1].ballTrackletId, 'B1');
  assert.equal(detailedPayload.metadata.ballTracklets.length, 1);

  const resumed = await runner.runVideoAnalysis(setup.options);
  assert.equal(resumed.status, 'complete');
  assert.equal(setup.inferenceCalls, 2, 'completed chunks must not be inferred again');

  const changedModel = await runner.runVideoAnalysis({
    ...setup.options, modelVersion: 'model@sha256:def'
  });
  assert.notEqual(changedModel.settingsSignature, first.settingsSignature);
  assert.equal(setup.inferenceCalls, 4, 'a changed model must not reuse old detections');

  const changedSourceFile = new Blob([new Uint8Array(128 * 1024).fill(23)], { type: 'video/mp4' });
  const changedSourceVideo = new FakeVideo(2);
  const changedSource = await runner.runVideoAnalysis({
    ...setup.options,
    file: changedSourceFile,
    video: changedSourceVideo
  });
  assert.notEqual(changedSource.sourceFingerprint, first.sourceFingerprint,
    'different video bytes must produce a different source fingerprint');
  assert.equal(changedSource.settingsSignature, first.settingsSignature,
    'the source-isolation test must keep detector and processing settings identical');
  assert.equal(setup.inferenceCalls, 6,
    'a different video must trigger fresh inference even when model and settings match');

  const abort = new AbortController();
  abort.abort();
  await assert.rejects(
    runner.runVideoAnalysis({ ...setup.options, store: memoryStore(), signal: abort.signal }),
    error => error.name === 'AbortError'
  );

  const hungController = new AbortController();
  let inferenceStarted;
  const inferenceStartedPromise = new Promise(resolve => { inferenceStarted = resolve; });
  const hungInference = baseOptions({
    signal: hungController.signal,
    inferFrame: () => {
      inferenceStarted();
      return new Promise(() => {});
    }
  });
  const hungRun = runner.runVideoAnalysis(hungInference.options);
  await inferenceStartedPromise;
  hungController.abort();
  await assert.rejects(hungRun, error => error.name === 'AbortError',
    'cancellation must release the runner even if inference never settles');

  const remoteSource = baseOptions();
  remoteSource.video.currentSrc = 'https://example.com/video.mp4';
  await assert.rejects(runner.runVideoAnalysis(remoteSource.options), /Blob URL/);

  const pauseAbort = new AbortController();
  const abortWhilePaused = baseOptions({
    signal: pauseAbort.signal,
    isPaused: () => true,
    waitWhilePaused: () => { pauseAbort.abort(); return new Promise(() => {}); }
  });
  await assert.rejects(runner.runVideoAnalysis(abortWhilePaused.options), error => error.name === 'AbortError');

  const crash = baseOptions();
  const crashController = new AbortController();
  const crashRecords = new Map();
  let abortAfterChunk = true;
  const crashStore = {
    async get(key) { return crashRecords.get(key) ? structuredClone(crashRecords.get(key)) : null; },
    async put(record) {
      crashRecords.set(record.key, structuredClone(record));
      if (Number.isInteger(record.chunkIndex) && abortAfterChunk) { abortAfterChunk = false; crashController.abort(); }
    }
  };
  await assert.rejects(runner.runVideoAnalysis({
    ...crash.options, store: crashStore, signal: crashController.signal
  }), error => error.name === 'AbortError');
  const storedCheckpoint = [...crashRecords.values()].find(record => record.checkpointText);
  assert.ok(storedCheckpoint, 'initial checkpoint must be durable before chunk work');
  assert.equal(JSON.parse(storedCheckpoint.checkpointText).nextChunkIndex, 0, 'interrupted chunk must not be marked complete');
  const recovered = await runner.runVideoAnalysis({ ...crash.options, store: crashStore });
  assert.equal(recovered.status, 'complete', 'orphan chunk must be safely reprocessed after interruption');

  const badDetector = baseOptions({
    inferFrame: async () => ({ detections: [{ label: 'person', score: 2, box: { xmin: 0, ymin: 0, xmax: 1, ymax: 1 } }] })
  });
  await assert.rejects(runner.runVideoAnalysis(badDetector.options), /invalid detection/);

  const quota = baseOptions({
    store: { async get() { return null; }, async put() { throw new Error('QuotaExceededError'); } }
  });
  await assert.rejects(runner.runVideoAnalysis(quota.options), /QuotaExceededError/);

  const tamperedChunk = baseOptions();
  await runner.runVideoAnalysis(tamperedChunk.options);
  const chunkRecord = [...tamperedChunk.store.records.values()].find(record => Number.isInteger(record.chunkIndex));
  chunkRecord.observations[0].detections[0].score = 0.1;
  tamperedChunk.store.records.set(chunkRecord.key, chunkRecord);
  await assert.rejects(runner.runVideoAnalysis(tamperedChunk.options), /integrity/);

  const tampered = baseOptions();
  const complete = await runner.runVideoAnalysis(tampered.options);
  const checkpointRecord = [...tampered.store.records.values()].find(record => record.checkpointText);
  checkpointRecord.settingsSignature = '0'.repeat(64);
  tampered.store.records.set(checkpointRecord.key, checkpointRecord);
  await assert.rejects(runner.runVideoAnalysis(tampered.options), /binding/);

  const changedInterval = baseOptions();
  const partialPlan = planner.createPlan({ durationSeconds: 2, startSeconds: 0.5, endSeconds: 1.5, targetFps: 1, chunkSeconds: 5 });
  const originalPlan = planner.createPlan({ durationSeconds: 2, startSeconds: 0, endSeconds: 1, targetFps: 1, chunkSeconds: 5 });
  assert.notDeepEqual(partialPlan, originalPlan, 'different intervals must produce distinct run bindings');

  class CoarseVideo extends FakeVideo {
    set currentTime(value) { this._currentTime = Math.min(this.duration - 0.001, Math.round(value)); queueMicrotask(() => this.dispatchEvent(new Event('seeked'))); }
    get currentTime() { return this._currentTime || 0; }
  }
  const coarse = baseOptions();
  const coarsePlan = planner.createPlan({ durationSeconds: 2, targetFps: 2, chunkSeconds: 5 });
  const coarseVideo = new CoarseVideo(2);
  let coarseCalls = 0;
  const coarseResult = await runner.runVideoAnalysis({
    ...coarse.options, video: coarseVideo, plan: coarsePlan, store: memoryStore(),
    inferFrame: async () => { coarseCalls++; return { detections: [] }; }
  });
  assert.equal(coarseResult.expectedSamples, 4);
  assert.equal(coarseResult.timestampRejectedSamples, 2);
  assert.equal(coarseResult.duplicateDecodedSamples, 1);
  assert.equal(coarseResult.inferredSamples, 1);
  assert.equal(coarseCalls, 1, 'out-of-tolerance and duplicate timestamps must not be inferred');

  const wideBallSampling = baseOptions();
  const wideBallPlan = planner.createPlan({ durationSeconds: 2, targetFps: 0.5, chunkSeconds: 5 });
  const wideBallStore = memoryStore();
  const wideBallResult = await runner.runVideoAnalysis({
    ...wideBallSampling.options, plan: wideBallPlan, store: wideBallStore
  });
  assert.equal(wideBallResult.ballTrackingStatus, 'not_attempted_sampling_interval_too_wide');
  assert.equal(wideBallResult.ballTrackletCount, 0);
  const wideBallChunk = [...wideBallStore.records.values()].find(record => Number.isInteger(record.chunkIndex));
  assert.equal(wideBallChunk.observations[0].detections[1].ballAssociationStatus, 'insufficient_temporal_resolution',
    'the runner must not imply a ball path when sample cadence is too sparse');

  const capped = baseOptions({
    inferFrame: async () => ({ detections: Array.from({ length: 501 }, () => ({
      label: 'person', score: 0.5, box: { xmin: 0, ymin: 0, xmax: 1, ymax: 1 }
    })) })
  });
  await assert.rejects(runner.runVideoAnalysis(capped.options), /bounded detections/);

  console.log('Browser-local video runner tests passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
