'use strict';

(function () {
  const byId = id => document.getElementById(id);
  const fileInput = byId('file');
  const video = byId('vid');
  const runButton = byId('runFullMatchRunner');
  const pauseButton = byId('pauseFullMatchRunner');
  const cancelButton = byId('cancelFullMatchRunner');
  const clearButton = byId('clearFullMatchRunnerData');
  const status = byId('fullMatchRunnerStatus');
  const results = byId('fullMatchRunnerResults');
  if (!fileInput || !video || !runButton || !pauseButton || !cancelButton || !clearButton || !status || !results) return;

  let controller = null;
  let paused = false;
  let pauseResolvers = [];
  let active = false;
  let modelLoading = false;
  let lastResult = null;
  let lastPlan = null;
  let lastVideoObjectUrl = null;

  function setStatus(message, error = false) {
    status.textContent = message;
    status.style.color = error ? 'var(--danger, #b42318)' : '';
  }
  function waitWithAbort(promise, signal) {
    if (!signal) return Promise.resolve(promise);
    if (signal.aborted) return Promise.reject(new DOMException('Analysis cancelled', 'AbortError'));
    return new Promise((resolve, reject) => {
      const onAbort = () => { signal.removeEventListener('abort', onAbort); reject(new DOMException('Analysis cancelled', 'AbortError')); };
      signal.addEventListener('abort', onAbort, { once: true });
      Promise.resolve(promise).then(value => { signal.removeEventListener('abort', onAbort); resolve(value); }, error => {
        signal.removeEventListener('abort', onAbort); reject(error);
      });
    });
  }
  function localSourceReady() {
    const file = fileInput.files && fileInput.files[0];
    const selectedObjectUrl = typeof videoObject !== 'undefined' ? videoObject : '';
    return !!file && typeof video.currentSrc === 'string' &&
      video.currentSrc.startsWith('blob:') && video.currentSrc === selectedObjectUrl && Number.isFinite(video.duration) &&
      video.duration > 0 && video.readyState >= 2;
  }
  function refreshAvailability() {
    runButton.disabled = active || modelLoading || !localSourceReady();
    if (!active && !fileInput.files?.length) {
      setStatus('Choose a local video file first. Embedded and remote video links are not supported by this sequential runner.');
    } else if (!active && fileInput.files?.length && !localSourceReady()) {
      setStatus('Waiting for the local video to finish loading and decode its first frame.');
    } else if (!active && localSourceReady()) {
      setStatus('Local video ready. Choose a sample interval and run the sequential analysis.');
    }
  }
  function resumePausedWork() {
    paused = false;
    pauseButton.textContent = 'Pause';
    const waiting = pauseResolvers.splice(0);
    waiting.forEach(resolve => resolve());
  }
  function waitWhilePaused() {
    if (!paused) return Promise.resolve();
    return new Promise(resolve => pauseResolvers.push(resolve));
  }
  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  function downloadSummary(result) {
    const payload = {
      format: 'soccer-performance-lab-sequential-video-summary',
      version: 1,
      exportedAt: new Date().toISOString(),
      scope: 'Sampled generic person/sports-ball detections and provisional anonymous screen-space tracklets. No roster identity, events, possession, formations or physical metrics are inferred.',
      result
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    downloadBlob(blob, 'sequential-video-analysis-summary.json');
  }
  async function downloadDetailed() {
    if (!lastResult || !lastPlan) return;
    let store = null;
    try {
      store = await window.SoccerVideoAnalysisRunner.openLocalStore();
      const blob = await window.SoccerVideoAnalysisRunner.exportRunData(store, lastResult, lastPlan);
      downloadBlob(blob, 'sequential-video-analysis-detections.json');
      setStatus('Detailed sampled detections and provisional tracklet assignments exported.');
    } catch (error) {
      setStatus('Could not export detailed detections: ' + (error?.message || error), true);
    } finally {
      if (store) store.close();
    }
  }
  async function openTacticalReview() {
    if (!lastResult || !lastPlan) return;
    if (!localSourceReady() || videoObject !== lastVideoObjectUrl) {
      setStatus('Reload the same local video before opening tactical review.', true);
      return;
    }
    let store = null;
    try {
      setStatus('Preparing local sampled detections for manual tracklet review and pitch calibration…');
      store = await window.SoccerVideoAnalysisRunner.openLocalStore();
      const blob = await window.SoccerVideoAnalysisRunner.exportRunData(store, lastResult, lastPlan);
      const payload = JSON.parse(await blob.text());
      const observations = Array.isArray(payload.observations) ? payload.observations : [];
      const metadata = payload.metadata || {};
      const frames = observations.map((observation, frameIndex) => {
        const width = Number(observation.width) || 0, height = Number(observation.height) || 0;
        const detections = (observation.detections || []).map(detection => {
          const box = detection.box && width > 0 && height > 0 ? {
            xmin: detection.box.xmin / width * 100,
            ymin: detection.box.ymin / height * 100,
            xmax: detection.box.xmax / width * 100,
            ymax: detection.box.ymax / height * 100
          } : null;
          return {
            ...detection,
            box,
            trackletId: detection.label === 'person' ? detection.trackletId || null : detection.ballTrackletId || null
          };
        }).filter(detection => detection.box);
        return {
          frameIndex,
          sec: Number(observation.decodedTimestampUs) / 1000000,
          width, height,
          sampleStatus: observation.sampleStatus,
          detections
        };
      });
      const trackMap = new Map((metadata.tracklets || []).map(track => [track.id, { ...track, role: 'person', observations: [] }]));
      frames.forEach((frame, frameIndex) => {
        frame.detections.forEach(detection => {
          if (detection.label !== 'person' || !detection.trackletId || !trackMap.has(detection.trackletId)) return;
          trackMap.get(detection.trackletId).observations.push({
            frameIndex,
            timestampSeconds: frame.sec,
            boxPercent: detection.box,
            confidence: detection.score,
            role: 'person',
            associationMethod: detection.associationStatus || 'unknown',
            associationCost: detection.associationCost ?? null,
            relativeCenterDistance: detection.relativeCenterDistance ?? null,
            boxScaleRatio: detection.boxScaleRatio ?? null,
            associationAmbiguous: detection.associationStatus === 'ambiguous_unassigned'
          });
        });
      });
      window.splSampledFrames = frames;
      window.splDetectionTracks = [...trackMap.values()].map(track => {
        track.observations.sort((a, b) => a.frameIndex - b.frameIndex);
        const first = track.observations[0], last = track.observations[track.observations.length - 1];
        return {
          ...track,
          firstSec: first?.timestampSeconds ?? track.firstTimestampSeconds,
          lastSec: last?.timestampSeconds ?? track.lastTimestampSeconds,
          firstFrameIndex: first?.frameIndex ?? null,
          lastFrameIndex: last?.frameIndex ?? null,
          lastBox: last?.boxPercent ?? null,
          velocity: { x: (track.velocity?.x || 0) * 100, y: (track.velocity?.y || 0) * 100 }
        };
      });
      window.splDetectionCameraShifts = observations.map(observation => {
        const shift = observation.cameraShift || {};
        return {
          dxPercent: shift.accepted ? shift.dx * 100 : 0,
          dyPercent: shift.accepted ? shift.dy * 100 : 0,
          confidence: Number(shift.confidence) || 0,
          accepted: shift.accepted === true,
          cost: shift.cost ?? null
        };
      });
      window.splTrackletRoles = {};
      window.splTrackletTeams = {};
      window.splTrackletTeamSources = {};
      window.splTrackletAssignments = {};
      window.splTrackletCustomLabels = {};
      window.splPitchCalibrationPoints = [];
      window.splPitchCalibration = null;
      window.splBallTracklets = metadata.ballTracklets || [];
      window.splDetectionComplete = true;
      window.splRunnerVideoObjectUrl = lastVideoObjectUrl;
      window.splRunnerSourceFingerprint = lastResult.sourceFingerprint;
      if (typeof window.renderTrackletReview !== 'function' || typeof window.populatePitchCalibrationFrames !== 'function') {
        throw new Error('The manual tracklet review and pitch calibration panels are unavailable on this page.');
      }
      window.renderTrackletReview();
      if (typeof window.renderDetectedFrameGallery === 'function') window.renderDetectedFrameGallery();
      window.populatePitchCalibrationFrames();
      const review = document.getElementById('trackletReview');
      if (review && typeof review.scrollIntoView === 'function') review.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setStatus('Loaded ' + frames.length + ' sampled frames and ' + window.splDetectionTracks.length +
        ' anonymous person tracklets into manual review. Assign teams/players, then calibrate the pitch before using tactical outputs.');
    } catch (error) {
      setStatus('Could not prepare tactical review: ' + (error?.message || error), true);
    } finally {
      if (store) store.close();
    }
  }

  function renderResult(result) {
    results.replaceChildren();
    const rows = [
      ['Sample interval', result.sampleIntervalSeconds + ' seconds'],
      ['Sample window', result.sampleStartSeconds + 's to ' + result.sampleEndSeconds + 's'],
      ['Processed samples', result.processedSamples + ' / ' + result.expectedSamples],
      ['Inference coverage', Math.round(result.inferenceCoverage * 100) + '%'],
      ['Timestamp sources', Object.entries(result.timestampSourceCounts || {}).map(([source, count]) => source + ': ' + count).join(' • ') || 'Not available'],
      ['Unique decoded timestamps', result.uniqueTimestampSamples],
      ['Duplicate frames skipped', result.duplicateDecodedSamples],
      ['Timestamp-rejected samples', result.timestampRejectedSamples],
      ['Person detections', result.personDetections],
      ['Sports-ball detections', result.ballDetections],
      ['Anonymous person tracklets', result.trackletCount],
      ['Anonymous ball tracklets', result.ballTrackletCount],
      ['Ball tracking evidence', result.ballTrackingStatus === 'provisional_anonymous_screen_space_ball_tracklets' ? 'Provisional screen-space only, 1-second sampling' : 'Not attempted: sampling interval too wide'],
      ['Camera motion compensation', result.cameraMotionStats?.accepted + ' / ' + result.cameraMotionStats?.attempted + ' accepted low-resolution shifts'],
      ['Ambiguous ball associations', result.ballTrackingStats?.ambiguousDetections ?? 0],
      ['Unassigned ball detections', result.ballTrackingStats?.unassignedDetections ?? 0],
      ['Tracklet evidence', 'Provisional screen-space only'],
      ['Roster identity', 'Not established'],
      ['Physical distance / speed', 'Not available']
    ];
    const table = document.createElement('table');
    table.className = 'data-table';
    rows.forEach(([label, value]) => {
      const row = document.createElement('tr');
      const heading = document.createElement('th');
      const cell = document.createElement('td');
      heading.textContent = label;
      cell.textContent = String(value);
      row.append(heading, cell);
      table.appendChild(row);
    });
    results.appendChild(table);
    if (Array.isArray(result.tracklets) && result.tracklets.length) {
      const heading = document.createElement('h4');
      heading.className = 'title';
      heading.textContent = 'Provisional anonymous tracklets';
      results.appendChild(heading);
      const list = document.createElement('ul');
      result.tracklets.slice(0, 200).forEach(track => {
        const item = document.createElement('li');
        const summary = document.createElement('span');
        summary.textContent = track.id + ' • ' + track.observations + ' sampled observation(s) • ' +
          Number(track.durationSeconds || 0).toFixed(1) + ' seconds observed • identity unassigned ';
        const reviewButton = document.createElement('button');
        reviewButton.type = 'button';
        reviewButton.className = 'btn';
        reviewButton.textContent = 'View first appearance';
        reviewButton.addEventListener('click', async () => {
          if (!localSourceReady() || videoObject !== lastVideoObjectUrl) {
            setStatus('Reload the original local video file before reviewing this tracklet.', true);
            return;
          }
          try {
            video.pause();
            const timing = await window.SoccerVideoAnalysisRunner.seekVideo(video, track.firstTimestampSeconds);
            setStatus('Showing ' + track.id + ' first appearance at ' + timing.actualTime.toFixed(3) + ' seconds. Review visually; this ID is not a player identity.');
          } catch (error) {
            setStatus('Could not seek to tracklet appearance: ' + (error?.message || error), true);
          }
        });
        item.append(summary, reviewButton);
        list.appendChild(item);
      });
      results.appendChild(list);
      if (result.tracklets.length > 200) {
        const more = document.createElement('p');
        more.className = 'hint';
        more.textContent = 'Showing first 200 of ' + result.tracklets.length + ' tracklets. The summary JSON export contains all tracklets.';
        results.appendChild(more);
      }
    }
    if (Array.isArray(result.ballTracklets) && result.ballTracklets.length) {
      const heading = document.createElement('h4');
      heading.className = 'title';
      heading.textContent = 'Provisional anonymous ball tracklets';
      results.appendChild(heading);
      const list = document.createElement('ul');
      result.ballTracklets.slice(0, 100).forEach(track => {
        const item = document.createElement('li');
        const summary = document.createElement('span');
        summary.textContent = track.id + ' • ' + track.observations + ' sampled ball observation(s) • ' +
          Number(track.durationSeconds || 0).toFixed(1) + ' seconds observed • anonymous only ';
        const reviewButton = document.createElement('button');
        reviewButton.type = 'button';
        reviewButton.className = 'btn';
        reviewButton.textContent = 'View ball first appearance';
        reviewButton.addEventListener('click', async () => {
          if (!localSourceReady() || videoObject !== lastVideoObjectUrl) {
            setStatus('Reload the original local video file before reviewing this ball tracklet.', true);
            return;
          }
          try {
            video.pause();
            const timing = await window.SoccerVideoAnalysisRunner.seekVideo(video, track.firstTimestampSeconds);
            setStatus('Showing ' + track.id + ' first ball appearance at ' + timing.actualTime.toFixed(3) + ' seconds. Review visually; this ID is not a verified ball path.');
          } catch (error) {
            setStatus('Could not seek to ball appearance: ' + (error?.message || error), true);
          }
        });
        item.append(summary, reviewButton);
        list.appendChild(item);
      });
      results.appendChild(list);
      if (result.ballTracklets.length > 100) {
        const more = document.createElement('p');
        more.className = 'hint';
        more.textContent = 'Showing first 100 of ' + result.ballTracklets.length + ' ball tracklets. The summary JSON export contains all ball tracklets.';
        results.appendChild(more);
      }
    }
    const note = document.createElement('p');
    note.className = 'hint';
    note.textContent = 'This is a sampled review aid, not a complete match report. Generic COCO detections can miss distant or occluded players and balls. Tracklet IDs are provisional and must not be treated as player identities. No passes, shots, tackles, possession phases or formations are automatically verified.';
    results.appendChild(note);
    const exportButton = document.createElement('button');
    exportButton.type = 'button';
    exportButton.className = 'btn';
    exportButton.textContent = 'Download summary JSON';
    exportButton.addEventListener('click', () => downloadSummary(result));
    results.appendChild(exportButton);
    const detailedButton = document.createElement('button');
    detailedButton.type = 'button';
    detailedButton.className = 'btn';
    detailedButton.textContent = 'Download detailed sampled detections';
    detailedButton.addEventListener('click', downloadDetailed);
    results.appendChild(detailedButton);
    const tacticalButton = document.createElement('button');
    tacticalButton.type = 'button';
    tacticalButton.className = 'btn';
    tacticalButton.textContent = 'Open manual tactical review and pitch calibration';
    tacticalButton.addEventListener('click', openTacticalReview);
    results.appendChild(tacticalButton);
  }

  async function run() {
    if (active) return;
    if (!localSourceReady()) {
      setStatus('Select a local video file and wait until it is ready before running analysis.', true);
      return;
    }
    const file = fileInput.files[0];
    const intervalSeconds = Number(byId('runnerSampleInterval').value);
    const chunkSeconds = Number(byId('runnerChunkSeconds').value);
    if (![1, 2, 4, 10].includes(intervalSeconds) || ![15, 30, 60].includes(chunkSeconds)) {
      setStatus('Choose a supported sample interval and chunk size.', true);
      return;
    }

    active = true;
    paused = false;
    controller = new AbortController();
    pauseResolvers = [];
    runButton.disabled = true;
    pauseButton.disabled = false;
    cancelButton.disabled = false;
    clearButton.disabled = true;
    pauseButton.textContent = 'Pause';
    results.replaceChildren();
    video.pause();

    let store = null;
    const lockedControls = ['file', 'url', 'loadUrl', 'capture', 'saveEvent', 'sampleFrames'].map(byId).filter(Boolean);
    const previousControlStates = lockedControls.map(control => control.disabled);
    const previousVideoControls = video.controls;
    const previousPointerEvents = video.style.pointerEvents;
    lockedControls.forEach(control => { control.disabled = true; });
    video.controls = false;
    video.style.pointerEvents = 'none';
    try {
      if (!window.SoccerVideoAnalysisRunner || !window.SoccerVideoSamplePlanner) {
        throw new Error('The sequential video processing modules did not load.');
      }
      if (!window.splDetectionPipeline) {
        setStatus('Loading the pinned free RF-DETR Nano model/runtime in this browser. User footage remains local…');
        const loadModel = window.loadDetectionModel;
        if (typeof loadModel !== 'function') throw new Error('The existing on-device detector loader is unavailable.');
        modelLoading = true;
        const modelLoadPromise = Promise.resolve().then(loadModel);
        modelLoadPromise.finally(() => {
          modelLoading = false;
          if (!active) runButton.disabled = !localSourceReady();
        }).catch(() => {});
        await waitWithAbort(modelLoadPromise, controller.signal);
      }
      const pipe = window.splDetectionPipeline;
      const normalize = window.normalizeFootballDetection;
      if (typeof pipe !== 'function' || typeof normalize !== 'function') {
        throw new Error('The on-device detector is not ready. Load the free detector and retry.');
      }
      const plan = window.SoccerVideoSamplePlanner.createPlan({
        durationSeconds: video.duration,
        targetFps: 1 / intervalSeconds,
        chunkSeconds
      });
      store = await window.SoccerVideoAnalysisRunner.openLocalStore();
      const result = await window.SoccerVideoAnalysisRunner.runVideoAnalysis({
        video,
        file,
        plan,
        store,
        signal: controller.signal,
        modelVersion: 'onnx-community/rfdetr_nano-ONNX@eae21cee0687a91bcf9fa071605c48d7705d2d91',
        runtimeVersion: '@huggingface/transformers@3.8.1/' + (window.splDetectionDevice || 'wasm'),
        runnerVersion: 4,
        inferenceSettings: { threshold: 0.1, percentage: true, device: window.splDetectionDevice || 'wasm' },
        inferFrame: async frame => {
          const image = frame.canvas.toDataURL('image/jpeg', 0.82);
          const raw = await pipe(image, { threshold: 0.1, percentage: true });
          const detections = (Array.isArray(raw) ? raw : []).map(normalize).filter(Boolean).map(detection => ({
            label: detection.label,
            score: detection.score,
            box: {
              xmin: detection.box.xmin / 100 * frame.width,
              ymin: detection.box.ymin / 100 * frame.height,
              xmax: detection.box.xmax / 100 * frame.width,
              ymax: detection.box.ymax / 100 * frame.height
            }
          }));
          return { detections };
        },
        trackingOptions: { maxGapSeconds: 4.05, minConfidence: 0.3, ambiguityMargin: 0.08 },
        onProgress(progress) {
          if (progress.status === 'paused') {
            setStatus('Paused after ' + progress.completedSamples + ' of ' + progress.totalSamples + ' samples. Resume to continue.');
          } else if (progress.status === 'running') {
            const current = progress.currentTimestampSeconds === undefined ? '' :
              ' • at ' + Math.floor(progress.currentTimestampSeconds / 60) + ':' + String(Math.floor(progress.currentTimestampSeconds % 60)).padStart(2, '0');
            setStatus('Processing ' + progress.completedSamples + ' / ' + progress.totalSamples +
              ' samples • ' + progress.completedChunks + ' / ' + progress.totalChunks + ' chunks' + current);
          }
        },
        isPaused: () => paused,
        waitWhilePaused
      });
      lastResult = result;
      lastPlan = plan;
      lastVideoObjectUrl = videoObject;
      renderResult(result);
      setStatus('Sequential analysis complete. ' + result.processedSamples + ' samples processed; ' +
        result.trackletCount + ' provisional tracklets. Results and checkpoints remain in this browser.');
    } catch (error) {
      if (error && error.name === 'AbortError') {
        setStatus(modelLoading
          ? 'Analysis cancelled. The browser model initialization cannot be interrupted and is still running; Run will be available when it finishes.'
          : 'Cancelled. Fully completed chunks remain in local browser storage and can be resumed with the same file, model, runtime and settings.');
      } else {
        setStatus('Sequential analysis stopped: ' + (error?.message || error), true);
      }
    } finally {
      if (store) store.close();
      resumePausedWork();
      active = false;
      controller = null;
      pauseButton.disabled = true;
      cancelButton.disabled = true;
      clearButton.disabled = false;
      runButton.disabled = modelLoading || !localSourceReady();
      lockedControls.forEach((control, index) => { control.disabled = previousControlStates[index]; });
      video.controls = previousVideoControls;
      video.style.pointerEvents = previousPointerEvents;
    }
  }

  runButton.addEventListener('click', run);
  pauseButton.addEventListener('click', () => {
    if (!active) return;
    if (paused) resumePausedWork();
    else {
      paused = true;
      pauseButton.textContent = 'Resume';
      setStatus('Pause requested. The current inference/sample will finish before the runner pauses.');
    }
  });
  clearButton.addEventListener('click', async () => {
    if (active) return;
    if (!window.confirm('Delete all locally stored sequential video detections, tracklets and checkpoints from this browser? This does not delete your original video file.')) return;
    clearButton.disabled = true;
    try {
      await window.SoccerVideoAnalysisRunner.clearLocalStore();
      results.replaceChildren();
      lastResult = null;
      lastPlan = null;
      lastVideoObjectUrl = null;
      setStatus('All local sequential analysis data and checkpoints have been cleared from this browser.');
    } catch (error) {
      setStatus('Could not clear local analysis data: ' + (error?.message || error), true);
    } finally {
      clearButton.disabled = false;
    }
  });
  cancelButton.addEventListener('click', () => {
    if (!controller) return;
    controller.abort();
    resumePausedWork();
  });
  fileInput.addEventListener('change', refreshAvailability);
  video.addEventListener('loadedmetadata', refreshAvailability);
  video.addEventListener('loadeddata', refreshAvailability);
  refreshAvailability();
})();
