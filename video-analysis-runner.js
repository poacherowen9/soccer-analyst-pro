'use strict';

(function (root) {
  const DEFAULT_TIMEOUT_MS = 15000;
  const MAX_DETECTIONS_PER_FRAME = 100;
  const MAX_CHUNK_RECORD_BYTES = 16 * 1024 * 1024;
  const DB_NAME = 'soccer-performance-lab-local-analysis';
  const DB_VERSION = 1;
  const STORE_NAME = 'chunks';

  function dependencies() {
    const fingerprint = root.SoccerVideoFingerprint || (typeof require === 'function' ? require('./video-fingerprint.js') : null);
    const checkpoint = root.SoccerVideoCheckpoint || (typeof require === 'function' ? require('./video-checkpoint.js') : null);
    const planner = root.SoccerVideoSamplePlanner || (typeof require === 'function' ? require('./video-sample-planner.js') : null);
    const tracking = root.SoccerVideoAnonymousTracklets || (typeof require === 'function' ? require('./video-anonymous-tracklets.js') : null);
    const ballTracking = root.SoccerVideoAnonymousBallTracklets || (typeof require === 'function' ? require('./video-anonymous-ball-tracklets.js') : null);
    const cameraMotion = root.SoccerVideoCameraMotion || (typeof require === 'function' ? require('./video-camera-motion.js') : null);
    if (!fingerprint || !checkpoint || !planner || !tracking || !ballTracking || !cameraMotion) throw new Error('Fingerprint, checkpoint, planner, camera-motion, and anonymous person/ball tracklet modules must be loaded first.');
    return { fingerprint, checkpoint, planner, tracking, ballTracking, cameraMotion };
  }
  function abortError() {
    const error = new Error('Video analysis cancelled');
    error.name = 'AbortError';
    return error;
  }
  function throwIfAborted(signal) {
    if (signal && signal.aborted) throw abortError();
  }
  function waitWithAbort(promise, signal) {
    if (!signal) return Promise.resolve(promise);
    throwIfAborted(signal);
    return new Promise((resolve, reject) => {
      const onAbort = () => { signal.removeEventListener('abort', onAbort); reject(abortError()); };
      signal.addEventListener('abort', onAbort, { once: true });
      Promise.resolve(promise).then(value => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      }, error => {
        signal.removeEventListener('abort', onAbort);
        reject(error);
      });
    });
  }
  function stable(value, depth = 0, seen = new Set()) {
    if (depth > 32) throw new RangeError('Processing settings exceed maximum nesting depth');
    if (value === null || typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value);
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) throw new TypeError('Processing settings must contain finite numbers');
      return JSON.stringify(value);
    }
    if (typeof value !== 'object' || seen.has(value)) throw new TypeError('Processing settings must be acyclic JSON data');
    if (Array.isArray(value)) {
      seen.add(value);
      const result = '[' + value.map(item => stable(item, depth + 1, seen)).join(',') + ']';
      seen.delete(value);
      return result;
    }
    if (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) {
      throw new TypeError('Processing settings must use plain objects');
    }
    if (Reflect.ownKeys(value).some(key => typeof key !== 'string')) throw new TypeError('Processing settings cannot contain symbol keys');
    seen.add(value);
    const keys = Object.keys(value).sort();
    const result = '{' + keys.map(key => JSON.stringify(key) + ':' + stable(value[key], depth + 1, seen)).join(',') + '}';
    seen.delete(value);
    if (result.length > 65536) throw new RangeError('Processing settings exceed 64 KiB');
    return result;
  }
  function hex(bytes) {
    return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
  }
  async function sha256Text(value, cryptoProvider) {
    if (!cryptoProvider || !cryptoProvider.subtle || typeof cryptoProvider.subtle.digest !== 'function') {
      throw new Error('Web Crypto SHA-256 is unavailable');
    }
    return hex(await cryptoProvider.subtle.digest('SHA-256', new TextEncoder().encode(value)));
  }
  function waitEvent(target, success, timeoutMs, signal, trigger) {
    return new Promise((resolve, reject) => {
      let timer;
      const cleanup = () => {
        clearTimeout(timer);
        target.removeEventListener(success, onSuccess);
        target.removeEventListener('error', onError);
        if (signal) signal.removeEventListener('abort', onAbort);
      };
      const onSuccess = event => { cleanup(); resolve(event); };
      const onError = () => { cleanup(); reject(new Error('Video decoder failed while seeking')); };
      const onAbort = () => { cleanup(); reject(abortError()); };
      target.addEventListener(success, onSuccess, { once: true });
      target.addEventListener('error', onError, { once: true });
      if (signal) signal.addEventListener('abort', onAbort, { once: true });
      timer = setTimeout(() => { cleanup(); reject(new Error('Timed out waiting for video seek')); }, timeoutMs);
      try { trigger(); } catch (error) { cleanup(); reject(error); }
    });
  }
  async function seekVideo(video, timestampSeconds, options = {}) {
    const signal = options.signal;
    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    throwIfAborted(signal);
    if (!Number.isFinite(timestampSeconds) || timestampSeconds < 0) throw new RangeError('Invalid sample timestamp');
    const target = Math.min(timestampSeconds, Math.max(0, video.duration - 0.001));
    if (video.readyState >= 2 && Math.abs(video.currentTime - target) <= 0.0005) {
      return { requestedTime: timestampSeconds, actualTime: Number(video.currentTime), timestampSource: 'already-decoded-current-time' };
    }
    if (typeof video.requestVideoFrameCallback === 'function') {
      const actualTime = await new Promise((resolve, reject) => {
        let callbackId = null, callbackPending = false, timer, seeked = false, pendingMediaTime = null;
        const cleanup = () => {
          clearTimeout(timer);
          video.removeEventListener('seeked', onSeeked);
          video.removeEventListener('error', onError);
          if (signal) signal.removeEventListener('abort', onAbort);
          if (callbackId !== null && typeof video.cancelVideoFrameCallback === 'function') {
            try { video.cancelVideoFrameCallback(callbackId); } catch {}
          }
        };
        const finish = value => { cleanup(); resolve(value); };
        const onError = () => { cleanup(); reject(new Error('Video decoder reported an error while seeking')); };
        const onAbort = () => { cleanup(); reject(abortError()); };
        const onSeeked = () => {
          seeked = true;
          if (Number.isFinite(pendingMediaTime) && Math.abs(pendingMediaTime - target) <= 0.25) {
            finish(pendingMediaTime);
          } else {
            requestFrame();
          }
        };
        const requestFrame = () => {
          if (callbackPending) return;
          callbackPending = true;
          try {
            callbackId = video.requestVideoFrameCallback((_now, metadata) => {
              callbackId = null;
              callbackPending = false;
              const mediaTime = Number(metadata && metadata.mediaTime);
              if (!Number.isFinite(mediaTime) || mediaTime < 0) {
                requestFrame();
                return;
              }
              if (seeked) finish(mediaTime);
              else {
                pendingMediaTime = mediaTime;
                requestFrame();
              }
            });
          } catch (error) { cleanup(); reject(error); }
        };
        video.addEventListener('seeked', onSeeked, { once: true });
        video.addEventListener('error', onError, { once: true });
        if (signal) signal.addEventListener('abort', onAbort, { once: true });
        timer = setTimeout(() => { cleanup(); reject(new Error('Timed out waiting for a presented video frame')); }, timeoutMs);
        requestFrame();
        try { video.currentTime = target; }
        catch (error) { cleanup(); reject(error); }
      });
      throwIfAborted(signal);
      return { requestedTime: timestampSeconds, actualTime, timestampSource: 'request-video-frame-callback' };
    }
    await waitEvent(video, 'seeked', timeoutMs, signal, () => { video.currentTime = target; });
    throwIfAborted(signal);
    if (video.error) throw new Error('Video decoder reported an error');
    const actualTime = Number(video.currentTime);
    if (!Number.isFinite(actualTime) || actualTime < 0) throw new Error('Video decoder returned an invalid media time');
    return { requestedTime: timestampSeconds, actualTime, timestampSource: 'seeked-current-time-fallback' };
  }
  function captureVideoFrame(video, canvasFactory) {
    const width = Number(video.videoWidth), height = Number(video.videoHeight);
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1 ||
        width > 8192 || height > 8192 || width * height > 12000000) {
      throw new RangeError('Video frame dimensions exceed the supported browser processing bound');
    }
    const canvas = canvasFactory ? canvasFactory() : document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { alpha: false, willReadFrequently: false });
    if (!context) throw new Error('Could not create local frame canvas');
    context.drawImage(video, 0, 0, width, height);
    return { canvas, width, height };
  }
  function openLocalStore(indexedDBProvider = root.indexedDB) {
    if (!indexedDBProvider) return Promise.reject(new Error('IndexedDB unavailable; resumable local storage cannot be used'));
    return new Promise((resolve, reject) => {
      const request = indexedDBProvider.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME, { keyPath: 'key' });
      };
      request.onsuccess = () => resolve(createIndexedDbStore(request.result));
      request.onerror = () => reject(request.error || new Error('Could not open local analysis storage'));
      request.onblocked = () => reject(new Error('Local analysis storage upgrade is blocked by another tab'));
    });
  }
  function clearLocalStore(indexedDBProvider = root.indexedDB) {
    if (!indexedDBProvider) return Promise.reject(new Error('IndexedDB unavailable'));
    return new Promise((resolve, reject) => {
      const request = indexedDBProvider.deleteDatabase(DB_NAME);
      request.onsuccess = () => resolve(true);
      request.onerror = () => reject(request.error || new Error('Could not clear local analysis storage'));
      request.onblocked = () => reject(new Error('Close other Soccer Performance Lab tabs before clearing local analysis data'));
    });
  }
  function createIndexedDbStore(db) {
    function request(method, value) {
      return new Promise((resolve, reject) => {
        let tx, req, result = null, requestComplete = false;
        try {
          tx = db.transaction(STORE_NAME, method === 'put' ? 'readwrite' : 'readonly');
          const objectStore = tx.objectStore(STORE_NAME);
          req = method === 'put' ? objectStore.put(value) : objectStore.get(value);
        } catch (error) { reject(error); return; }
        req.onsuccess = () => { result = req.result ?? null; requestComplete = true; };
        req.onerror = () => reject(req.error || new Error('Local storage request failed'));
        tx.oncomplete = () => requestComplete ? resolve(result) : reject(new Error('Local storage transaction completed without a result'));
        tx.onerror = () => reject(tx.error || new Error('Local storage transaction failed'));
        tx.onabort = () => reject(tx.error || new Error('Local storage transaction aborted'));
      });
    }
    return { get: key => request('get', key), put: record => request('put', record), close: () => db.close() };
  }
  function makeKey(fingerprint, settingsSignature, planSignature, chunkIndex) {
    return [fingerprint, settingsSignature, planSignature, chunkIndex].join(':');
  }
  function validateInference(value, frameWidth, frameHeight) {
    if (!value || typeof value !== 'object' || !Array.isArray(value.detections) ||
        value.detections.length > MAX_DETECTIONS_PER_FRAME) {
      throw new TypeError('Detector must return a bounded detections array');
    }
    const detections = value.detections.map(detection => {
      if (!detection || typeof detection !== 'object' || Array.isArray(detection)) {
        throw new TypeError('Detector returned a malformed detection');
      }
      if (typeof detection.label !== 'string' || detection.label.length < 1 || detection.label.length > 128 || !Number.isFinite(detection.score) ||
          detection.score < 0 || detection.score > 1 || !detection.box || typeof detection.box !== 'object') {
        throw new TypeError('Detector returned an invalid detection record');
      }
      const box = detection.box;
      for (const key of ['xmin', 'ymin', 'xmax', 'ymax']) {
        if (!Number.isFinite(box[key])) throw new TypeError('Detector returned invalid box coordinates');
      }
      if (box.xmax <= box.xmin || box.ymax <= box.ymin) throw new TypeError('Detector returned an inverted box');
      if (Number.isFinite(frameWidth) && Number.isFinite(frameHeight) &&
          (box.xmin < 0 || box.ymin < 0 || box.xmax > frameWidth || box.ymax > frameHeight)) {
        throw new RangeError('Detector box lies outside the source frame dimensions');
      }
      let appearance;
      if (detection.appearance !== undefined && detection.appearance !== null) {
        const descriptor = detection.appearance;
        if (!Array.isArray(descriptor) || descriptor.length !== 12 ||
            descriptor.some(item => !Number.isFinite(item) || item < 0 || item > 1) ||
            Math.abs(descriptor.reduce((sum, item) => sum + item, 0) - 1) > 0.001) {
          throw new TypeError('Detector returned an invalid player appearance descriptor');
        }
        if (detection.label === 'person') appearance = descriptor.slice();
      }
      return { label: detection.label, score: detection.score, box: { xmin: box.xmin, ymin: box.ymin, xmax: box.xmax, ymax: box.ymax },
        ...(appearance ? { appearance } : {}) };
    });
    return { detections };
  }
  async function exportRunData(store, result, plan, options = {}) {
    const { checkpoint, planner } = dependencies();
    const signal = options.signal;
    const cryptoProvider = options.cryptoProvider || root.crypto;
    if (!store || typeof store.get !== 'function') throw new TypeError('A local analysis store is required');
    if (!result || result.status !== 'complete' || typeof result.sourceFingerprint !== 'string' ||
        typeof result.settingsSignature !== 'string' || typeof result.planSignature !== 'string') {
      throw new TypeError('Only a completed, bound analysis run can be exported');
    }
    planner.assertPlan(plan);
    if (checkpoint.planSignature(plan.checkpointPlan) !== result.planSignature) {
      throw new Error('Export plan does not match the completed analysis run');
    }
    const storagePrefix = makeKey(result.sourceFingerprint, result.settingsSignature, result.planSignature, '');
    const metadata = {
      sourceFingerprint: result.sourceFingerprint,
      settingsSignature: result.settingsSignature,
      planSignature: result.planSignature,
      modelVersion: result.modelVersion,
      runtimeVersion: result.runtimeVersion,
      processedSamples: result.processedSamples,
      expectedSamples: result.expectedSamples,
      sampleIntervalSeconds: result.sampleIntervalSeconds,
      sampleStartSeconds: result.sampleStartSeconds,
      sampleEndSeconds: result.sampleEndSeconds,
      inferenceCoverage: result.inferenceCoverage,
      timestampToleranceUs: result.timestampToleranceUs,
      timestampSourceCounts: result.timestampSourceCounts,
      trackingStats: result.trackingStats,
      tracklets: result.tracklets,
      ballTrackingStatus: result.ballTrackingStatus,
      ballTrackingStats: result.ballTrackingStats,
      ballTracklets: result.ballTracklets,
      cameraMotionStatus: result.cameraMotionStatus,
      cameraMotionStats: result.cameraMotionStats,
      teamAssignments: options.teamAssignments || null
    };
    const parts = ['{"format":"soccer-performance-lab-sampled-video-analysis","version":1,"metadata":', JSON.stringify(metadata), ',"observations":['];
    let bytes = new TextEncoder().encode(parts.join('')).length;
    if (bytes > 64 * 1024 * 1024) throw new RangeError('Detailed export metadata exceeds the 64 MiB browser export limit');
    let first = true;
    for (let chunkIndex = 0; chunkIndex < plan.chunkCount; chunkIndex++) {
      throwIfAborted(signal);
      const saved = await store.get(storagePrefix + chunkIndex);
      throwIfAborted(signal);
      if (!saved || saved.chunkIndex !== chunkIndex || saved.sourceFingerprint !== result.sourceFingerprint ||
          saved.settingsSignature !== result.settingsSignature || saved.planSignature !== result.planSignature ||
          !Array.isArray(saved.observations)) throw new Error('A completed export chunk is missing or mismatched');
      const { integrityDigest, ...savedBody } = saved;
      const digest = await sha256Text(stable(savedBody), cryptoProvider);
      if (!integrityDigest || digest !== integrityDigest) throw new Error('A completed export chunk failed its integrity check');
      for (const observation of saved.observations) {
        const serialized = JSON.stringify(observation);
        const part = (first ? '' : ',') + serialized;
        bytes += new TextEncoder().encode(part).length;
        if (bytes > 64 * 1024 * 1024) throw new RangeError('Detailed export exceeds the 64 MiB browser export limit');
        parts.push(part);
        first = false;
      }
    }
    parts.push(']}');
    return new Blob(parts, { type: 'application/json' });
  }

  async function runVideoAnalysis(options) {
    const { fingerprint, checkpoint, planner, tracking, ballTracking, cameraMotion } = dependencies();
    if (!options || typeof options !== 'object') throw new TypeError('Runner options are required');
    const {
      video, file, plan, inferFrame, store, signal,
      onProgress = () => {}, isPaused = () => false, waitWhilePaused = async () => {},
      captureFrame = captureVideoFrame, canvasFactory, cryptoProvider = root.crypto,
      modelVersion, runtimeVersion, inferenceSettings = {}, trackingOptions = {}, runnerVersion = 1,
      timeoutMs = DEFAULT_TIMEOUT_MS, timestampToleranceUs = 250000
    } = options;
    if (!video || typeof video.addEventListener !== 'function') throw new TypeError('A browser video element is required');
    const mediaUrl = video.currentSrc || video.src || '';
    if (typeof mediaUrl !== 'string' || !mediaUrl.startsWith('blob:')) throw new TypeError('Video must be loaded from a browser-local Blob URL');
    if (!file || typeof file.slice !== 'function') throw new TypeError('A local Blob or File is required');
    if (typeof inferFrame !== 'function') throw new TypeError('A local inference adapter is required');
    if (!store || typeof store.get !== 'function' || typeof store.put !== 'function') throw new TypeError('A local checkpoint store is required');
    if (!modelVersion || typeof modelVersion !== 'string' || modelVersion.length > 256 ||
        !runtimeVersion || typeof runtimeVersion !== 'string' || runtimeVersion.length > 256) {
      throw new TypeError('Pinned modelVersion and runtimeVersion strings are required');
    }
    if (!Number.isSafeInteger(runnerVersion) || runnerVersion < 1) throw new RangeError('runnerVersion must be a positive integer');
    if (!Number.isFinite(video.duration) || video.duration <= 0 ||
        Math.abs(video.duration - plan.durationUs / 1000000) > 0.25) {
      throw new Error('Loaded video duration does not match the sample plan');
    }
    planner.assertPlan(plan);
    if (!Number.isSafeInteger(timestampToleranceUs) || timestampToleranceUs < 0 || timestampToleranceUs > 2000000) {
      throw new RangeError('timestampToleranceUs must be an integer from 0 to 2000000');
    }
    throwIfAborted(signal);

    const sourceFingerprint = await fingerprint.fingerprintSource(file, { signal });
    const ballTrackingOptions = { maxGapSeconds: 1.25, minConfidence: 0.15, startConfidence: 0.4, ambiguityMargin: 0.12 };
    const ballTrackingEnabled = plan.frameDurationUs <= 1050000;
    const cameraMotionOptions = { width: cameraMotion.WIDTH, height: cameraMotion.HEIGHT, maxCost: 24, minConfidence: 0.06 };
    const settings = { runnerVersion, modelVersion, runtimeVersion, trackingVersion: tracking.VERSION, trackingOptions,
      ballTrackingVersion: ballTracking.VERSION, ballTrackingOptions, ballTrackingEnabled,
      cameraMotionVersion: cameraMotion.VERSION, cameraMotionOptions, inferenceSettings, timestampToleranceUs, plan };
    const settingsSignature = await sha256Text(stable(settings), cryptoProvider);
    const planSignature = checkpoint.planSignature(plan.checkpointPlan);
    const checkpointKey = 'checkpoint:' + makeKey(sourceFingerprint, settingsSignature, planSignature, 'all');
    const storagePrefix = makeKey(sourceFingerprint, settingsSignature, planSignature, '');
    let record = await store.get(checkpointKey);
    throwIfAborted(signal);
    let checkpointText;
    if (record) {
      if (record.sourceFingerprint !== sourceFingerprint || record.settingsSignature !== settingsSignature ||
          record.planSignature !== planSignature || record.runnerVersion !== runnerVersion ||
          record.modelVersion !== modelVersion || record.runtimeVersion !== runtimeVersion) {
        throw new Error('Stored run binding does not match source, model, runtime, settings, or plan');
      }
      checkpointText = record.checkpointText;
      checkpoint.validateCheckpoint(checkpointText, plan.checkpointPlan, sourceFingerprint);
    } else {
      checkpointText = checkpoint.serializeCheckpoint(plan.checkpointPlan, sourceFingerprint, 0);
      record = { key: checkpointKey, sourceFingerprint, settingsSignature, planSignature, runnerVersion, modelVersion, runtimeVersion, checkpointText };
      await store.put(record);
      throwIfAborted(signal);
    }
    let validated = checkpoint.validateCheckpoint(checkpointText, plan.checkpointPlan, sourceFingerprint);
    const completedCount = validated.nextChunkIndex;
    let completedSamples = 0;
    let uniqueTimestampSamples = 0;
    let duplicateDecodedSamples = 0;
    let inferredSamples = 0;
    let timestampRejectedSamples = 0;
    let lastTimestampUs = null;
    const timestampSourceCounts = {};
    const detectionsSummary = { person: 0, sportsBall: 0 };
    let previousCameraEdge = null;
    const cameraMotionStats = { attempted: 0, accepted: 0, rejected: 0 };
    for (let index = 0; index < completedCount; index++) {
      const saved = await store.get(storagePrefix + index);
      throwIfAborted(signal);
      if (!saved || saved.chunkIndex !== index || saved.sourceFingerprint !== sourceFingerprint ||
          saved.settingsSignature !== settingsSignature || saved.planSignature !== planSignature ||
          !Array.isArray(saved.observations)) {
        throw new Error('Checkpoint claims a missing or mismatched completed chunk');
      }
      const expected = planner.getChunk(plan, index);
      if (saved.observations.length !== expected.samples.length) throw new Error('Stored chunk sample count mismatch');
      const { integrityDigest, ...savedBody } = saved;
      const savedIntegrity = await sha256Text(stable(savedBody), cryptoProvider);
      if (!saved.integrityDigest || saved.integrityDigest !== savedIntegrity) throw new Error('Stored chunk integrity check failed');
      if (index === completedCount - 1) previousCameraEdge = saved.cameraEdgeTail ? cameraMotion.validateEdgeMap(saved.cameraEdgeTail) : null;
      saved.observations.forEach((observation, offset) => {
        const sample = expected.samples[offset];
        if (!observation || observation.sampleIndex !== sample.sampleIndex ||
            observation.requestedTimestampUs !== sample.timestampUs ||
            !Number.isSafeInteger(observation.decodedTimestampUs) || observation.decodedTimestampUs < 0 ||
            typeof observation.timestampSource !== 'string' ||
            !Number.isSafeInteger(observation.timestampDriftUs) ||
            observation.timestampDriftUs !== observation.decodedTimestampUs - observation.requestedTimestampUs ||
            (observation.duplicateDecodedFrame && observation.sampleStatus !== 'duplicate_decoded_frame') ||
            (!observation.duplicateDecodedFrame && observation.sampleStatus === 'duplicate_decoded_frame') ||
            (observation.sampleStatus === 'inferred' && Math.abs(observation.timestampDriftUs) > timestampToleranceUs) ||
            (observation.sampleStatus === 'timestamp_out_of_tolerance' && Math.abs(observation.timestampDriftUs) <= timestampToleranceUs) ||
            !['inferred', 'timestamp_out_of_tolerance', 'duplicate_decoded_frame'].includes(observation.sampleStatus) ||
            typeof observation.duplicateDecodedFrame !== 'boolean' || !Array.isArray(observation.detections)) {
          throw new Error('Stored chunk contains invalid sample provenance');
        }
        observation.detections = validateInference({ detections: observation.detections }, observation.width, observation.height).detections;
      });
      completedSamples += saved.observations.length;
      for (const observation of saved.observations) {
        timestampSourceCounts[observation.timestampSource] = (timestampSourceCounts[observation.timestampSource] || 0) + 1;
        if (observation.duplicateDecodedFrame) {
          if (lastTimestampUs === null || observation.decodedTimestampUs > lastTimestampUs) throw new Error('Stored duplicate timestamp provenance is inconsistent');
          duplicateDecodedSamples++;
        } else {
          if (lastTimestampUs !== null && observation.decodedTimestampUs <= lastTimestampUs) throw new Error('Stored frame timestamps are not strictly increasing');
          uniqueTimestampSamples++;
          lastTimestampUs = observation.decodedTimestampUs;
          if (observation.sampleStatus === 'inferred') inferredSamples++;
          if (observation.sampleStatus === 'timestamp_out_of_tolerance') timestampRejectedSamples++;
        }
        if (observation.cameraShift?.attempted) {
          cameraMotionStats.attempted++;
          if (observation.cameraShift.accepted) cameraMotionStats.accepted++;
          else cameraMotionStats.rejected++;
        }
        for (const detection of observation.detections || []) {
          if (detection.label === 'person') detectionsSummary.person++;
          if (detection.label === 'sports ball') detectionsSummary.sportsBall++;
        }
      }
    }
    onProgress({ status: 'running', completedSamples, totalSamples: plan.totalFrames, completedChunks: completedCount, totalChunks: plan.chunkCount });

    for (let chunkIndex = completedCount; chunkIndex < plan.chunkCount; chunkIndex++) {
      throwIfAborted(signal);
      while (isPaused()) {
        onProgress({ status: 'paused', completedSamples, totalSamples: plan.totalFrames, completedChunks: chunkIndex, totalChunks: plan.chunkCount });
        await waitWithAbort(waitWhilePaused(), signal);
        throwIfAborted(signal);
      }
      const chunk = planner.getChunk(plan, chunkIndex);
      const observations = [];
      for (const sample of chunk.samples) {
        throwIfAborted(signal);
        while (isPaused()) {
          onProgress({ status: 'paused', completedSamples, totalSamples: plan.totalFrames, completedChunks: chunkIndex, totalChunks: plan.chunkCount });
          await waitWithAbort(waitWhilePaused(), signal);
          throwIfAborted(signal);
        }
        const timing = await seekVideo(video, sample.timestampSeconds, { signal, timeoutMs });
        const decodedTimestampUs = Math.round(timing.actualTime * 1000000);
        const duplicateDecodedFrame = lastTimestampUs !== null && decodedTimestampUs <= lastTimestampUs;
        const timestampDriftUs = decodedTimestampUs - sample.timestampUs;
        let detections = [];
        let sampleStatus = duplicateDecodedFrame ? 'duplicate_decoded_frame' : 'timestamp_out_of_tolerance';
        let cameraShift = { format: cameraMotion.FORMAT, version: cameraMotion.VERSION, attempted: false, accepted: false, dx: 0, dy: 0, confidence: 0, cost: null, reason: 'sample_not_decoded' };
        let dimensions = { width: Number(video.videoWidth) || 0, height: Number(video.videoHeight) || 0 };
        if (!duplicateDecodedFrame) {
          uniqueTimestampSamples++;
          lastTimestampUs = decodedTimestampUs;
          if (Math.abs(timestampDriftUs) <= timestampToleranceUs) {
          const frame = await captureFrame(video, canvasFactory);
          dimensions = { width: frame.width, height: frame.height };
          const currentCameraEdge = cameraMotion.extractEdgeMap(frame.canvas);
          if (currentCameraEdge && previousCameraEdge) {
            cameraShift = cameraMotion.estimateShift(previousCameraEdge, currentCameraEdge);
            cameraMotionStats.attempted++;
            if (cameraShift.accepted) cameraMotionStats.accepted++;
            else cameraMotionStats.rejected++;
          } else {
            cameraShift = { format: cameraMotion.FORMAT, version: cameraMotion.VERSION, attempted: false, accepted: false, dx: 0, dy: 0, confidence: 0, cost: null, reason: currentCameraEdge ? 'initial_reference_frame' : 'edge_extraction_unavailable' };
          }
          previousCameraEdge = currentCameraEdge || null;
          const inference = validateInference(await waitWithAbort(inferFrame(frame, {
            sampleIndex: sample.sampleIndex, chunkIndex,
            requestedTimestampUs: sample.timestampUs,
            decodedTimestampUs,
            timestampSource: timing.timestampSource,
            coordinateSpace: 'source-video-pixels', signal
          }), signal), frame.width, frame.height);
          throwIfAborted(signal);
          detections = inference.detections;
          sampleStatus = 'inferred';
          inferredSamples++;
          for (const detection of detections) {
            if (detection.label === 'person') detectionsSummary.person++;
            if (detection.label === 'sports ball') detectionsSummary.sportsBall++;
          }
          } else {
            timestampRejectedSamples++;
          }
        } else {
          duplicateDecodedSamples++;
        }
        timestampSourceCounts[timing.timestampSource] = (timestampSourceCounts[timing.timestampSource] || 0) + 1;
        observations.push({
          sampleIndex: sample.sampleIndex,
          requestedTimestampUs: sample.timestampUs,
          decodedTimestampUs,
          timestampDriftUs,
          timestampSource: timing.timestampSource,
          sampleStatus,
          duplicateDecodedFrame,
          cameraShift,
          width: dimensions.width,
          height: dimensions.height,
          detections
        });
        completedSamples++;
        onProgress({ status: 'running', completedSamples, totalSamples: plan.totalFrames, completedChunks: chunkIndex, totalChunks: plan.chunkCount, currentTimestampSeconds: timing.actualTime });
      }
      const chunkRecord = {
        key: storagePrefix + chunkIndex,
        sourceFingerprint,
        settingsSignature,
        planSignature,
        chunkIndex,
        observations,
        cameraEdgeTail: previousCameraEdge
      };
      const serializedBytes = new TextEncoder().encode(stable(chunkRecord)).length;
      if (serializedBytes > MAX_CHUNK_RECORD_BYTES) throw new RangeError('Chunk output exceeds the local storage size bound');
      chunkRecord.integrityDigest = await sha256Text(stable(chunkRecord), cryptoProvider);
      await store.put(chunkRecord);
      throwIfAborted(signal);
      checkpointText = checkpoint.serializeCheckpoint(plan.checkpointPlan, sourceFingerprint, chunkIndex + 1);
      record = { ...record, checkpointText, updatedAt: new Date().toISOString() };
      await store.put(record);
      throwIfAborted(signal);
    }

    const complete = completedSamples === plan.totalFrames && validated.chunkCount === plan.chunkCount;
    let trackingState = tracking.createState();
    let ballTrackingState = ballTracking.createState();
    if (complete) {
      for (let chunkIndex = 0; chunkIndex < plan.chunkCount; chunkIndex++) {
        throwIfAborted(signal);
        const saved = await store.get(storagePrefix + chunkIndex);
        throwIfAborted(signal);
        const { integrityDigest, ...savedBody } = saved;
        const verifiedDigest = await sha256Text(stable(savedBody), cryptoProvider);
        if (!integrityDigest || integrityDigest !== verifiedDigest) throw new Error('Stored chunk changed before tracklet replay');
        for (let offset = 0; offset < saved.observations.length; offset++) {
          const observation = saved.observations[offset];
          if (observation.duplicateDecodedFrame || observation.sampleStatus !== 'inferred') {
            observation.detections = observation.detections.map(detection => ({
              ...detection, trackletId: null, associationStatus: 'not_processed_timestamp',
              ...(detection.label === 'sports ball' ? { ballTrackletId: null, ballAssociationStatus: 'not_processed_timestamp' } : {})
            }));
            continue;
          }
          const normalized = [], sourceIndices = [];
          observation.detections.forEach((detection, detectionIndex) => {
            const box = {
              xmin: detection.box.xmin / observation.width,
              ymin: detection.box.ymin / observation.height,
              xmax: detection.box.xmax / observation.width,
              ymax: detection.box.ymax / observation.height
            };
            if (box.xmin < 0 || box.ymin < 0 || box.xmax > 1 || box.ymax > 1) {
              observation.detections[detectionIndex] = {
                ...detection, trackletId: null, associationStatus: 'invalid_for_tracking'
              };
              return;
            }
            normalized.push({ label: detection.label, score: detection.score, box, ...(Array.isArray(detection.appearance) ? { appearance: detection.appearance } : {}) });
            sourceIndices.push(detectionIndex);
          });
          const update = tracking.updateState(trackingState, {
            timestampSeconds: observation.decodedTimestampUs / 1000000,
            detections: normalized,
            cameraShift: observation.cameraShift
          }, trackingOptions);
          trackingState = update.state;
          sourceIndices.forEach((sourceIndex, index) => {
            const assignment = update.detections[index];
            observation.detections[sourceIndex] = {
              ...observation.detections[sourceIndex],
              trackletId: assignment.trackletId || null,
              associationStatus: assignment.associationStatus || assignment.reviewReason || 'unassigned'
            };
          });
          const ballSourceIndices = [], normalizedBalls = [];
          observation.detections.forEach((detection, detectionIndex) => {
            if (detection.label !== 'sports ball') return;
            if (!ballTrackingEnabled) {
              observation.detections[detectionIndex] = {
                ...detection, ballTrackletId: null, ballAssociationStatus: 'insufficient_temporal_resolution'
              };
              return;
            }
            const box = {
              xmin: detection.box.xmin / observation.width,
              ymin: detection.box.ymin / observation.height,
              xmax: detection.box.xmax / observation.width,
              ymax: detection.box.ymax / observation.height
            };
            if (box.xmin < 0 || box.ymin < 0 || box.xmax > 1 || box.ymax > 1) {
              observation.detections[detectionIndex] = {
                ...detection, ballTrackletId: null, ballAssociationStatus: 'invalid_for_ball_tracking'
              };
              return;
            }
            normalizedBalls.push({ label: detection.label, score: detection.score, box });
            ballSourceIndices.push(detectionIndex);
          });
          if (ballTrackingEnabled) {
            const ballUpdate = ballTracking.updateState(ballTrackingState, {
              timestampSeconds: observation.decodedTimestampUs / 1000000,
              detections: normalizedBalls,
              cameraShift: observation.cameraShift
            }, ballTrackingOptions);
            ballTrackingState = ballUpdate.state;
            ballSourceIndices.forEach((sourceIndex, index) => {
              const assignment = ballUpdate.detections[index];
              observation.detections[sourceIndex] = {
                ...observation.detections[sourceIndex],
                ballTrackletId: assignment.trackletId || null,
                ballAssociationStatus: assignment.associationStatus || assignment.reviewReason || 'unassigned'
              };
            });
          }
        }
        const { integrityDigest: ignoredDigest, ...updatedBody } = saved;
        const serializedBytes = new TextEncoder().encode(stable(updatedBody)).length;
        if (serializedBytes > MAX_CHUNK_RECORD_BYTES) throw new RangeError('Tracked chunk output exceeds the local storage size bound');
        saved.integrityDigest = await sha256Text(stable(updatedBody), cryptoProvider);
        await store.put(saved);
        throwIfAborted(signal);
      }
    }
    const tracks = complete ? tracking.finalize(trackingState) : [];
    const ballTracks = complete && ballTrackingEnabled ? ballTracking.finalize(ballTrackingState) : [];
    const result = {
      status: complete ? 'complete' : 'incomplete',
      sourceFingerprint,
      settingsSignature,
      planSignature,
      modelVersion,
      runtimeVersion,
      processedSamples: completedSamples,
      expectedSamples: plan.totalFrames,
      sampleIntervalSeconds: plan.frameDurationUs / 1000000,
      sampleStartSeconds: plan.startTimeUs / 1000000,
      sampleEndSeconds: plan.endTimeUs / 1000000,
      processedFrameCoverage: plan.totalFrames ? completedSamples / plan.totalFrames : 0,
      inferredSamples,
      inferenceCoverage: plan.totalFrames ? inferredSamples / plan.totalFrames : 0,
      timestampRejectedSamples,
      timestampToleranceUs,
      uniqueTimestampSamples,
      duplicateDecodedSamples,
      timestampSourceCounts,
      personDetections: detectionsSummary.person,
      ballDetections: detectionsSummary.sportsBall,
      trackletCount: tracks.length,
      tracklets: tracks,
      trackingStats: trackingState.stats,
      ballTrackletCount: ballTracks.length,
      ballTracklets: ballTracks,
      ballTrackingStats: ballTrackingState.stats,
      ballTrackingStatus: complete ? (ballTrackingEnabled ? 'provisional_anonymous_screen_space_ball_tracklets' : 'not_attempted_sampling_interval_too_wide') : 'not_available_until_complete',
      cameraMotionStatus: cameraMotionStats.attempted ? 'heuristic_low_resolution_global_translation' : 'not_available',
      cameraMotionStats,
      trackletStatus: complete ? 'provisional_anonymous_screen_space_tracklets' : 'not_available_until_complete',
      identityStatus: 'not_established',
      performanceRatingStatus: 'insufficient_evidence',
      physicalDistanceAvailable: false
    };
    onProgress(result);
    return result;
  }

  const api = { openLocalStore, clearLocalStore, createIndexedDbStore, seekVideo, captureVideoFrame, runVideoAnalysis, exportRunData, validateInference, makeKey };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SoccerVideoAnalysisRunner = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
