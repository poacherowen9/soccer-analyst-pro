'use strict';

/*
 * Local, sequential browser-video processing runner.
 * Detection/tracking are injected adapters: this module never labels a detection
 * as a roster identity and never uploads video or frames.
 */
(function (root) {
  const DEFAULT_TIMEOUT_MS = 15000;
  const STORAGE_DB = 'soccer-performance-lab-local-analysis';
  const STORAGE_VERSION = 1;
  const STORAGE_STORE = 'video-chunks';

  function abortError() {
    const error = new Error('Video processing was cancelled.');
    error.name = 'AbortError';
    return error;
  }

  function throwIfAborted(signal) {
    if (signal?.aborted) throw abortError();
  }

  function waitForEvent(target, successEvent, failureEvents, timeoutMs, signal) {
    return new Promise((resolve, reject) => {
      let timer;
      const clean = () => {
        clearTimeout(timer);
        target.removeEventListener(successEvent, onSuccess);
        for (const [name] of failureEvents) target.removeEventListener(name, onFailure);
        signal?.removeEventListener('abort', onAbort);
      };
      const onSuccess = event => { clean(); resolve(event); };
      const onFailure = event => {
        clean();
        reject(new Error(event?.message || 'Video decoder failed while seeking.'));
      };
      const onAbort = () => { clean(); reject(abortError()); };
      target.addEventListener(successEvent, onSuccess, { once: true });
      for (const [name] of failureEvents) target.addEventListener(name, onFailure, { once: true });
      signal?.addEventListener('abort', onAbort, { once: true });
      timer = setTimeout(() => {
        clean();
        reject(new Error('Timed out waiting for video decoder event: ' + successEvent));
      }, timeoutMs);
    });
  }

  async function waitForPresentedVideoFrame(video, target, options = {}) {
    const signal = options.signal, timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    throwIfAborted(signal);
    if (typeof video.requestVideoFrameCallback !== 'function') {
      return { mediaTime: Number(video.currentTime), source: 'video-current-time-fallback' };
    }
    return new Promise((resolve, reject) => {
      let callbackId = null, timer;
      const cleanup = () => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        if (callbackId !== null && typeof video.cancelVideoFrameCallback === 'function') {
          try { video.cancelVideoFrameCallback(callbackId); } catch {}
        }
      };
      const onAbort = () => { cleanup(); reject(abortError()); };
      const request = () => {
        try {
          callbackId = video.requestVideoFrameCallback((_now, metadata) => {
            const mediaTime = Number(metadata?.mediaTime);
            cleanup();
            resolve({ mediaTime: Number.isFinite(mediaTime) ? mediaTime : Number(video.currentTime), source: Number.isFinite(mediaTime) ? 'request-video-frame-callback' : 'video-current-time-fallback' });
          });
        } catch (error) { cleanup(); reject(error); }
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      timer = setTimeout(() => { cleanup(); reject(new Error('Timed out waiting for the decoded video frame to be presented.')); }, timeoutMs);
      request();
    });
  }

  async function seekVideo(video, timestampSeconds, options = {}) {
    const signal = options.signal;
    throwIfAborted(signal);
    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    // requestVideoFrameCallback.mediaTime may identify the preceding decoded frame.
    // Permit at most one source-frame interval; use 24 fps when the browser exposes no rate.
    const sourceFrameRate = Number(options.sourceFrameRate ?? video.frameRate);
    const effectiveFrameRate = Number.isFinite(sourceFrameRate) && sourceFrameRate > 0 ? sourceFrameRate : 24;
    const frameTimeToleranceSeconds = (1 / effectiveFrameRate) + 0.005;
    const target = Math.min(Math.max(0, timestampSeconds), Math.max(0, video.duration - 0.001));
    const alreadyDecoded = Math.abs(video.currentTime - target) < 0.0005 && video.readyState >= 2;
    if (!alreadyDecoded) {
      const wait = waitForEvent(video, 'seeked', [['error']], timeoutMs, signal);
      video.currentTime = target;
      await wait;
    }
    throwIfAborted(signal);
    if (video.error) throw new Error('Video decoder reported an error.');
    const presented = alreadyDecoded
      ? { mediaTime: Number(video.currentTime), source: 'already-decoded-current-time' }
      : await waitForPresentedVideoFrame(video, target, { signal, timeoutMs });
    throwIfAborted(signal);
    if (video.error) throw new Error('Video decoder reported an error.');
    if (!Number.isFinite(presented.mediaTime) || presented.mediaTime < 0 ||
        presented.mediaTime > video.duration ||
        Math.abs(presented.mediaTime - target) > frameTimeToleranceSeconds) {
      throw new Error('Presented video frame timestamp is outside the source-frame tolerance for the requested sample.');
    }
    return { requestedTime: timestampSeconds, actualTime: presented.mediaTime, timestampSource: presented.source, seekPositionSeconds: Number(video.currentTime) };
  }

  function captureVideoFrame(video, canvasFactory) {
    const canvas = canvasFactory ? canvasFactory() : document.createElement('canvas');
    const width = video.videoWidth;
    const height = video.videoHeight;
    if (!width || !height) throw new Error('Video has no decoded frame dimensions.');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { alpha: false, willReadFrequently: false });
    if (!context) throw new Error('Could not create a local video frame canvas.');
    context.drawImage(video, 0, 0, width, height);
    return { canvas, width, height };
  }

  async function sha256File(file, cryptoProvider = globalThis.crypto, chunkBytes = 4 * 1024 * 1024, signal) {
    if (!file || typeof file.slice !== 'function' || !Number.isFinite(file.size) || file.size <= 0) throw new TypeError('A non-empty local video File is required.');
    if (!cryptoProvider?.subtle?.digest) throw new Error('This browser does not support local SHA-256 hashing.');
    if (!Number.isInteger(chunkBytes) || chunkBytes < 65536) throw new RangeError('Hash chunk size must be at least 64 KiB.');
    // WebCrypto has no streaming digest API. Hash bounded file slices, then hash
    // their ordered digest manifest. This is content-bound and memory-bounded,
    // but deliberately is NOT represented as the SHA-256 of the raw whole file.
    const chunkDigests = [];
    for (let offset = 0; offset < file.size; offset += chunkBytes) {
      throwIfAborted(signal);
      const bytes = await file.slice(offset, Math.min(file.size, offset + chunkBytes)).arrayBuffer();
      const digest = await cryptoProvider.subtle.digest('SHA-256', bytes);
      chunkDigests.push(Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join(''));
    }
    const manifest = JSON.stringify({
      algorithm: 'sha256-chunk-manifest-v1',
      size: file.size,
      chunkBytes,
      chunkDigests
    });
    const finalDigest = await cryptoProvider.subtle.digest('SHA-256', new TextEncoder().encode(manifest));
    return Array.from(new Uint8Array(finalDigest), byte => byte.toString(16).padStart(2, '0')).join('');
  }

  function openLocalStore(indexedDBProvider = globalThis.indexedDB) {
    if (!indexedDBProvider) return Promise.reject(new Error('IndexedDB is unavailable; local resumable storage cannot be enabled.'));
    return new Promise((resolve, reject) => {
      const request = indexedDBProvider.open(STORAGE_DB, STORAGE_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORAGE_STORE)) db.createObjectStore(STORAGE_STORE, { keyPath: 'key' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Could not open local analysis storage.'));
    });
  }

  function createIndexedDbStore(db) {
    function transaction(mode, operation) {
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORAGE_STORE, mode);
        const store = tx.objectStore(STORAGE_STORE);
        let result;
        try { result = operation(store); } catch (error) { reject(error); return; }
        tx.oncomplete = () => resolve(result?.result);
        tx.onerror = () => reject(tx.error || new Error('Local checkpoint transaction failed.'));
        tx.onabort = () => reject(tx.error || new Error('Local checkpoint transaction was aborted.'));
      });
    }
    return {
      get(key) {
        return new Promise((resolve, reject) => {
          const tx = db.transaction(STORAGE_STORE, 'readonly');
          const request = tx.objectStore(STORAGE_STORE).get(key);
          request.onsuccess = () => resolve(request.result || null);
          request.onerror = () => reject(request.error);
        });
      },
      put(record) { return transaction('readwrite', store => store.put(record)); },
      listChunks(videoSha256, planKey) {
        return new Promise((resolve, reject) => {
          const tx = db.transaction(STORAGE_STORE, 'readonly');
          const request = tx.objectStore(STORAGE_STORE).getAll();
          request.onsuccess = () => resolve((request.result || []).filter(item => item.videoSha256 === videoSha256 && item.planKey === planKey && Number.isInteger(item.chunkIndex)).sort((a, b) => a.chunkIndex - b.chunkIndex));
          request.onerror = () => reject(request.error);
        });
      },
      close() { db.close(); }
    };
  }

  function stableStringify(value) {
    if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']';
    if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + stableStringify(value[key])).join(',') + '}';
    return JSON.stringify(value);
  }

  async function sha256Text(value, cryptoProvider = globalThis.crypto) {
    if (!cryptoProvider?.subtle?.digest) throw new Error('This browser does not support SHA-256 processing signatures.');
    const digest = await cryptoProvider.subtle.digest('SHA-256', new TextEncoder().encode(String(value)));
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  }

  function makeStorageKey(videoSha256, planKey, chunkIndex) {
    return [videoSha256, planKey, chunkIndex].join(':');
  }

  function validInference(inference) {
    if (inference === null) return true;
    if (typeof inference !== 'object' || Array.isArray(inference)) return false;
    if (inference.detections == null) return true;
    if (!Array.isArray(inference.detections)) return false;
    return inference.detections.every(detection => {
      const box = detection?.box;
      return detection && ['person', 'sports ball'].includes(detection.label) &&
        typeof detection.score === 'number' && Number.isFinite(detection.score) && detection.score >= 0 && detection.score <= 1 &&
        box && ['xmin', 'ymin', 'xmax', 'ymax'].every(key => typeof box[key] === 'number' && Number.isFinite(box[key])) &&
        box.xmin >= 0 && box.ymin >= 0 && box.xmax <= 100 && box.ymax <= 100 &&
        box.xmax > box.xmin && box.ymax > box.ymin;
    });
  }

  function validateStoredChunk(record, chunk, videoSha256, plan, videoDuration, sourceFrameRate, previousTime) {
    const invalid = () => { throw new Error('Stored checkpoint chunk ' + chunk.chunkIndex + ' is corrupt or incompatible. Restart or recover this run.'); };
    if (!record || record.key !== makeStorageKey(videoSha256, plan.planKey, chunk.chunkIndex) ||
        record.videoSha256 !== videoSha256 || record.planKey !== plan.planKey ||
        record.chunkIndex !== chunk.chunkIndex || record.firstSampleIndex !== chunk.firstSampleIndex ||
        record.sampleCount !== chunk.sampleCount || !Array.isArray(record.observations) ||
        record.observations.length !== chunk.sampleCount) invalid();

    const counts = { uniqueTimestampSampleCount: 0, duplicateDecodedSampleCount: 0, personDetectionCount: 0, ballDetectionCount: 0 };
    const sources = {};
    let trackedFrames = 0, lastTrackedTime = null, ambiguousDetections = 0;
    for (let i = 0; i < chunk.sampleCount; i++) {
      const observation = record.observations[i], sample = chunk.samples[i];
      if (!observation || observation.sampleIndex !== sample.sampleIndex ||
          observation.requestedTimestampSeconds !== sample.timestampSeconds ||
          typeof observation.decodedTimestampSeconds !== 'number' || !Number.isFinite(observation.decodedTimestampSeconds) ||
          observation.decodedTimestampSeconds < 0 || observation.decodedTimestampSeconds > videoDuration ||
          !['already-decoded-current-time', 'video-current-time-fallback', 'request-video-frame-callback'].includes(observation.timestampSource) ||
          typeof observation.duplicateDecodedFrame !== 'boolean') invalid();
      const target = Math.min(Math.max(0, sample.timestampSeconds), Math.max(0, videoDuration - 0.001));
      if (Math.abs(observation.decodedTimestampSeconds - target) > 1 / sourceFrameRate + 0.005 ||
          (previousTime !== null && observation.decodedTimestampSeconds < previousTime - 0.0001)) invalid();
      const duplicate = previousTime !== null && observation.decodedTimestampSeconds <= previousTime + 0.0001;
      if (observation.duplicateDecodedFrame !== duplicate) invalid();
      const inference = observation.inference;
      if (!validInference(inference)) invalid();
      const detections = inference?.detections;
      if (duplicate && (inference?.skippedReason !== 'duplicate-presented-frame-timestamp' || !Array.isArray(detections) || detections.length)) invalid();
      if (duplicate) counts.duplicateDecodedSampleCount++;
      else { counts.uniqueTimestampSampleCount++; previousTime = observation.decodedTimestampSeconds; }
      if (!duplicate && Array.isArray(detections)) { trackedFrames++; lastTrackedTime = observation.decodedTimestampSeconds; }
      sources[observation.timestampSource] = (sources[observation.timestampSource] || 0) + 1;
      for (const detection of detections || []) {
        if (detection?.label === 'person') {
          counts.personDetectionCount++;
          if (detection.associationAmbiguous) ambiguousDetections++;
        }
        if (detection?.label === 'sports ball') counts.ballDetectionCount++;
      }
    }
    for (const [field, count] of Object.entries(counts)) {
      if (record[field] !== undefined && record[field] !== count) invalid();
    }
    if (record.timestampSourceCounts !== undefined &&
        (!record.timestampSourceCounts || typeof record.timestampSourceCounts !== 'object' ||
         Array.isArray(record.timestampSourceCounts) || stableStringify(record.timestampSourceCounts) !== stableStringify(sources))) invalid();
    return { counts, sources, previousTime, trackedFrames, lastTrackedTime, ambiguousDetections };
  }

  async function runVideoAnalysis(options) {
    const {
      video, file, plan, engine, inferFrame, onProgress = () => {},
      signal, isPaused = () => false, waitWhilePaused = async () => {},
      store, captureFrame = captureVideoFrame, timeoutMs = DEFAULT_TIMEOUT_MS, cryptoProvider = globalThis.crypto, trackingEngine = null, trackingOptions = {}, modelVersion = 'unspecified-model', runtimeVersion = 'unspecified-runtime', runnerVersion = 2, inferenceSettings = {}
    } = options || {};
    if (!video || typeof video.addEventListener !== 'function') throw new TypeError('A browser video element is required.');
    if (!engine || typeof engine.getChunk !== 'function' || typeof engine.remainingChunks !== 'function') throw new TypeError('The video processing planner is required.');
    if (typeof inferFrame !== 'function') throw new TypeError('A local frame inference adapter is required.');
    if (!store || typeof store.get !== 'function' || typeof store.put !== 'function') throw new TypeError('A local checkpoint store is required.');
    if (trackingEngine && (typeof trackingEngine.createState !== 'function' || typeof trackingEngine.updateState !== 'function' || typeof trackingEngine.finalize !== 'function')) throw new TypeError('A compatible streaming tracking engine is required.');
    if (!Number.isFinite(video.duration) || video.duration <= 0) throw new Error('Wait until video metadata has loaded before processing.');
    if (Math.abs(video.duration - plan.durationSeconds) > 0.25) throw new Error('The loaded video duration does not match the processing plan.');
    const declaredSourceFrameRate = Number(options.sourceFrameRate ?? video.frameRate);
    const sourceFrameRate = Number.isFinite(declaredSourceFrameRate) && declaredSourceFrameRate > 0 ? declaredSourceFrameRate : 24;

    const videoSha256 = await sha256File(file, cryptoProvider, 4 * 1024 * 1024, signal);
    const processingSignature = await sha256Text(stableStringify({ runnerVersion, modelVersion, runtimeVersion, trackingEngineVersion: trackingEngine?.version ?? null, trackingOptions, inferenceSettings, sourceFrameRate }), cryptoProvider);
    const effectivePlan = { ...plan, basePlanKey: plan.planKey, planKey: plan.planKey + ':' + processingSignature };
    const checkpointKey = 'checkpoint:' + videoSha256 + ':' + effectivePlan.planKey;
    let checkpoint = await store.get(checkpointKey);
    if (checkpoint && (checkpoint.key !== checkpointKey || !Array.isArray(checkpoint.completedChunkIndices) ||
        engine.validateCheckpoint(effectivePlan, videoSha256, checkpoint).valid !== true)) {
      throw new Error('Stored checkpoint is corrupt or does not match this video and processing plan. Restart or recover this run.');
    }
    if (!checkpoint) checkpoint = engine.createCheckpoint(effectivePlan, videoSha256, []);
    const orderedCompleted = [...checkpoint.completedChunkIndices].sort((a, b) => a - b);
    if (orderedCompleted.some((index, position) => index !== position)) throw new Error('Stored checkpoint chunks are not a contiguous prefix.');
    if (checkpoint.completedChunkIndices.some((index, position) => index !== orderedCompleted[position])) throw new Error('Stored checkpoint chunks are out of order. Restart or recover this run.');
    if (orderedCompleted.length && !Number.isFinite(checkpoint.lastDecodedTimestampSeconds)) throw new Error('Stored checkpoint is missing its last decoded timestamp.');
    if (!orderedCompleted.length && checkpoint.lastDecodedTimestampSeconds != null) throw new Error('Empty checkpoint has an unexpected timestamp. Restart or recover this run.');
    if (trackingEngine && checkpoint.completedChunkIndices.length && (checkpoint.trackingEngineVersion !== trackingEngine.version || !checkpoint.trackingState)) throw new Error('The saved run has no compatible tracking checkpoint. Restart this run to build tracklets from the beginning.');
    if (trackingEngine && checkpoint.trackingEngineVersion && checkpoint.trackingEngineVersion !== trackingEngine.version) throw new Error('The saved tracking checkpoint was created by a different tracker version.');
    let trackingState = trackingEngine ? (checkpoint.trackingState ? trackingEngine.restoreState(checkpoint.trackingState) : trackingEngine.createState()) : null;

    const totalSamples = plan.sampleCount;
    let completedSamples = 0, uniqueTimestampSamples = 0, duplicateDecodedSamples = 0, personDetections = 0, ballDetections = 0;
    const timestampSourceCounts = {};
    let lastDecodedTimestampSeconds = Number.isFinite(checkpoint.lastDecodedTimestampSeconds) ? checkpoint.lastDecodedTimestampSeconds : null;
    const completedChunks = new Set(checkpoint.completedChunkIndices);
    if (completedChunks.size !== checkpoint.completedChunkIndices.length) throw new Error('Stored checkpoint contains duplicate chunks. Restart or recover this run.');
    let restoredLastTime = null, restoredTrackedFrames = 0, restoredLastTrackedTime = null, restoredAmbiguousDetections = 0;
    for (const index of orderedCompleted) {
      const saved = await store.get(makeStorageKey(videoSha256, effectivePlan.planKey, index));
      const validated = validateStoredChunk(saved, engine.getChunk(effectivePlan, index), videoSha256, effectivePlan, video.duration, sourceFrameRate, restoredLastTime);
      restoredLastTime = validated.previousTime;
      restoredTrackedFrames += validated.trackedFrames;
      restoredAmbiguousDetections += validated.ambiguousDetections;
      if (validated.lastTrackedTime !== null) restoredLastTrackedTime = validated.lastTrackedTime;
      completedSamples += saved.sampleCount;
      uniqueTimestampSamples += validated.counts.uniqueTimestampSampleCount;
      Object.entries(validated.sources).forEach(([source, count]) => { timestampSourceCounts[source] = (timestampSourceCounts[source] || 0) + count; });
      duplicateDecodedSamples += validated.counts.duplicateDecodedSampleCount;
      personDetections += validated.counts.personDetectionCount;
      ballDetections += validated.counts.ballDetectionCount;
    }
    if (completedChunks.size && restoredLastTime !== lastDecodedTimestampSeconds) throw new Error('Stored checkpoint timestamp does not match its chunks. Restart or recover this run.');
    if (trackingState?.format === 'soccer-performance-lab-tracklet-state' &&
        (trackingState.stats.frames !== restoredTrackedFrames || trackingState.stats.detections !== personDetections ||
         trackingState.stats.ambiguousAssociations !== restoredAmbiguousDetections ||
         trackingState.lastTimestampSeconds !== restoredLastTrackedTime)) {
      throw new Error('Stored tracking checkpoint does not match its chunks. Restart or recover this run.');
    }
    onProgress({ status: 'running', completedSamples, totalSamples, completedChunks: completedChunks.size, totalChunks: plan.chunkCount, coverage: totalSamples ? completedSamples / totalSamples : 0 });

    for (const chunkIndex of engine.remainingChunks(effectivePlan, checkpoint)) {
      throwIfAborted(signal);
      while (isPaused()) {
        onProgress({ status: 'paused', completedSamples, totalSamples, completedChunks: completedChunks.size, totalChunks: plan.chunkCount });
        await waitWhilePaused();
        throwIfAborted(signal);
      }

      const chunk = engine.getChunk(effectivePlan, chunkIndex);
      const observations = [];
      for (const sample of chunk.samples) {
        throwIfAborted(signal);
        while (isPaused()) {
          onProgress({ status: 'paused', completedSamples, totalSamples, completedChunks: completedChunks.size, totalChunks: plan.chunkCount });
          await waitWhilePaused();
          throwIfAborted(signal);
        }
        const timing = await seekVideo(video, sample.timestampSeconds, { signal, timeoutMs, sourceFrameRate });
        if (lastDecodedTimestampSeconds !== null && timing.actualTime < lastDecodedTimestampSeconds - 0.0001) {
          throw new Error('Presented video frame timestamps moved backwards.');
        }
        timestampSourceCounts[timing.timestampSource] = (timestampSourceCounts[timing.timestampSource] || 0) + 1;
        const duplicateDecodedFrame = lastDecodedTimestampSeconds !== null && timing.actualTime <= lastDecodedTimestampSeconds + 0.0001;
        let frame = null, inference = null;
        if (duplicateDecodedFrame) {
          duplicateDecodedSamples++;
          inference = { detections: [], skippedReason: 'duplicate-presented-frame-timestamp' };
        } else {
          frame = await captureFrame(video);
          throwIfAborted(signal);
          inference = await inferFrame(frame, {
            sampleIndex: sample.sampleIndex,
            chunkIndex,
            requestedTimestampSeconds: sample.timestampSeconds,
            decodedTimestampSeconds: timing.actualTime,
            timestampSource: timing.timestampSource,
            sourceDurationSeconds: plan.durationSeconds,
            videoSha256,
            coordinateSpace: 'captured-frame-pixels'
          });
          throwIfAborted(signal);
          if (!validInference(inference ?? null)) throw new Error('Frame inference returned malformed detections. No checkpoint was saved for this chunk.');
          if (trackingEngine && Array.isArray(inference?.detections)) {
            const tracked = trackingEngine.updateState(trackingState, { timestampSeconds: timing.actualTime, detections: inference.detections }, trackingOptions);
            trackingState = tracked.state;
            inference = { ...inference, detections: tracked.detections, tracking: { activeTrackletCount: tracked.activeTrackletCount, expiredTrackletCount: tracked.expiredTrackletCount } };
          }
          lastDecodedTimestampSeconds = timing.actualTime;
          uniqueTimestampSamples++;
        }
        observations.push({
          sampleIndex: sample.sampleIndex,
          requestedTimestampSeconds: sample.timestampSeconds,
          decodedTimestampSeconds: timing.actualTime,
          timestampSource: timing.timestampSource,
          duplicateDecodedFrame,
          width: frame?.width ?? video.videoWidth,
          height: frame?.height ?? video.videoHeight,
          inference: inference ?? null
        });
        completedSamples++;
        onProgress({ status: 'running', completedSamples, totalSamples, completedChunks: completedChunks.size, totalChunks: plan.chunkCount, currentChunk: chunkIndex, currentTimestampSeconds: timing.actualTime, coverage: totalSamples ? completedSamples / totalSamples : 0 });
      }

      const uniqueTimestampSampleCount = observations.filter(item => !item.duplicateDecodedFrame).length;
      const chunkTimestampSourceCounts = observations.reduce((counts, item) => { counts[item.timestampSource] = (counts[item.timestampSource] || 0) + 1; return counts; }, {});
      const duplicateDecodedSampleCount = observations.length - uniqueTimestampSampleCount;
      const personDetectionCount = observations.reduce((sum, item) => sum + (item.inference?.detections || []).filter(d => d?.label === 'person').length, 0);
      const ballDetectionCount = observations.reduce((sum, item) => sum + (item.inference?.detections || []).filter(d => d?.label === 'sports ball').length, 0);
      const chunkRecord = {
        key: makeStorageKey(videoSha256, effectivePlan.planKey, chunkIndex),
        videoSha256,
        planKey: effectivePlan.planKey,
        chunkIndex,
        firstSampleIndex: chunk.firstSampleIndex,
        sampleCount: chunk.sampleCount,
        uniqueTimestampSampleCount,
        timestampSourceCounts: chunkTimestampSourceCounts,
        duplicateDecodedSampleCount,
        personDetectionCount,
        ballDetectionCount,
        observations
      };
      throwIfAborted(signal);
      await store.put(chunkRecord);
      throwIfAborted(signal);
      personDetections += personDetectionCount;
      ballDetections += ballDetectionCount;
      checkpoint = engine.completeChunk(effectivePlan, videoSha256, checkpoint, chunkIndex);
      if (trackingEngine) {
        checkpoint.trackingEngineVersion = trackingEngine.version;
        checkpoint.trackingState = trackingState;
      }
      checkpoint.lastDecodedTimestampSeconds = lastDecodedTimestampSeconds;
      checkpoint.updatedAt = new Date().toISOString();
      await store.put({ key: checkpointKey, ...checkpoint });
      throwIfAborted(signal);
      completedChunks.add(chunkIndex);
      onProgress({ status: 'running', completedSamples, totalSamples, completedChunks: completedChunks.size, totalChunks: plan.chunkCount, coverage: totalSamples ? completedSamples / totalSamples : 0 });
    }

    const complete = completedChunks.size === plan.chunkCount && completedSamples === totalSamples;
    const trackingSummary = trackingEngine ? trackingEngine.finalize(trackingState) : null;
    const tracklets = trackingSummary?.tracks || [];
    const trackletMetrics = trackingSummary ? {
      averageCoverageSeconds: tracklets.length ? tracklets.reduce((sum, track) => sum + (Number(track.coverageSeconds) || 0), 0) / tracklets.length : null,
      averagePathLengthImagePercent: tracklets.length ? tracklets.reduce((sum, track) => sum + (Number(track.pathLengthPercent) || 0), 0) / tracklets.length : null,
      averageSpeedImagePercentPerSecond: tracklets.length ? tracklets.reduce((sum, track) => sum + (Number(track.averageSpeedPercentPerSecond) || 0), 0) / tracklets.length : null,
      ambiguousAssociationRate: trackingSummary.stats?.detections > 0 ? trackingSummary.stats.ambiguousAssociations / trackingSummary.stats.detections : null,
      ambiguousAssociationRateScope: 'match_level_valid_person_detections',
      coordinateSpace: 'screen-space',
      physicalDistanceAvailable: false
    } : null;
    const result = {
      status: complete ? 'complete' : 'incomplete',
      videoSha256,
      planKey: effectivePlan.planKey,
      basePlanKey: plan.planKey,
      processingSignature,
      modelVersion,
      runtimeVersion,
      runnerVersion,
      inferenceSettings,
      processedSamples: completedSamples,
      expectedSamples: totalSamples,
      processedFrameCoverage: totalSamples ? completedSamples / totalSamples : 0,
      uniqueTimestampSamples,
      timestampSourceCounts,
      duplicateDecodedSamples,
      personDetections,
      ballDetections,
      trackletCount: tracklets.length || (trackingSummary ? 0 : null),
      trackletMetrics,
      tracklets,
      trackingStats: trackingSummary?.stats ?? null,
      processedCadenceFps: plan.targetFps,
      chunkCount: plan.chunkCount,
      completedChunkCount: completedChunks.size,
      identityStatus: 'not_established_by_frame_runner',
      trackingStatus: trackingEngine ? 'provisional_tracklets_not_roster_identity' : 'not_performed_by_frame_runner',
      performanceRatingStatus: 'insufficient_evidence'
    };
    onProgress(result);
    return result;
  }

  const api = { seekVideo, waitForPresentedVideoFrame, captureVideoFrame, sha256File, sha256Text, stableStringify, openLocalStore, createIndexedDbStore, makeStorageKey, runVideoAnalysis };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SoccerVideoAnalysisRunner = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
