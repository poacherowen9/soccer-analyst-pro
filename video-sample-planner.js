'use strict';

(function (root) {
  const FORMAT = 'soccer-performance-lab-video-sample-plan';
  const VERSION = 1;
  const MAX_FRAMES = 10000000;
  const MAX_CHUNKS = 1024;

  function finite(value, name) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new TypeError(name + ' must be a finite number');
    }
    return value;
  }

  function integer(value, name, min, max = Number.MAX_SAFE_INTEGER) {
    if (!Number.isSafeInteger(value) || value < min || value > max) {
      throw new RangeError('Invalid ' + name);
    }
    return value;
  }

  function createPlan(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw new TypeError('Plan settings are required');
    }
    const durationSeconds = finite(input.durationSeconds, 'durationSeconds');
    const targetFps = finite(input.targetFps, 'targetFps');
    const chunkSeconds = finite(input.chunkSeconds ?? 30, 'chunkSeconds');
    const startSeconds = finite(input.startSeconds ?? 0, 'startSeconds');
    const endSeconds = finite(input.endSeconds ?? durationSeconds, 'endSeconds');

    if (durationSeconds <= 0 || startSeconds < 0 || endSeconds <= startSeconds ||
        endSeconds > durationSeconds || endSeconds > Number.MAX_SAFE_INTEGER / 1000000) {
      throw new RangeError('The selected interval must be inside the video duration');
    }
    if (targetFps < 0.1 || targetFps > 10) {
      throw new RangeError('targetFps must be between 0.1 and 10');
    }
    if (chunkSeconds < 5 || chunkSeconds > 120) {
      throw new RangeError('chunkSeconds must be between 5 and 120');
    }

    const frameDurationUs = Math.round(1000000 / targetFps);
    integer(frameDurationUs, 'frameDurationUs', 1);
    const startTimeUs = Math.round(startSeconds * 1000000);
    const endTimeUs = Math.round(endSeconds * 1000000);
    const durationUs = endTimeUs - startTimeUs;
    if (!Number.isSafeInteger(durationUs) || durationUs <= 0) {
      throw new RangeError('Selected duration is outside safe integer range');
    }

    const totalFrames = Math.ceil(durationUs / frameDurationUs);
    integer(totalFrames, 'totalFrames', 1, MAX_FRAMES);
    const framesPerChunk = Math.max(1, Math.floor(chunkSeconds * 1000000 / frameDurationUs));
    const chunkCount = Math.ceil(totalFrames / framesPerChunk);
    integer(chunkCount, 'chunkCount', 1, MAX_CHUNKS);

    const checkpointPlan = Object.freeze({ totalFrames, frameDurationUs, framesPerChunk });
    return Object.freeze({
      format: FORMAT,
      version: VERSION,
      durationUs: Math.round(durationSeconds * 1000000),
      startTimeUs,
      endTimeUs,
      targetFps,
      chunkSeconds,
      totalFrames,
      frameDurationUs,
      framesPerChunk,
      chunkCount,
      checkpointPlan
    });
  }

  function assertPlan(plan) {
    if (!plan || typeof plan !== 'object' || plan.format !== FORMAT || plan.version !== VERSION) {
      throw new TypeError('A valid video sample plan is required');
    }
    const totalFrames = integer(plan.totalFrames, 'totalFrames', 1, MAX_FRAMES);
    const frameDurationUs = integer(plan.frameDurationUs, 'frameDurationUs', 1);
    const framesPerChunk = integer(plan.framesPerChunk, 'framesPerChunk', 1, MAX_FRAMES);
    const durationUs = integer(plan.durationUs, 'durationUs', 1);
    const startTimeUs = integer(plan.startTimeUs, 'startTimeUs', 0, durationUs - 1);
    const endTimeUs = integer(plan.endTimeUs, 'endTimeUs', startTimeUs + 1, durationUs);
    const targetFps = finite(plan.targetFps, 'targetFps');
    const chunkSeconds = finite(plan.chunkSeconds, 'chunkSeconds');
    if (targetFps < 0.1 || targetFps > 10 || Math.round(1000000 / targetFps) !== frameDurationUs ||
        chunkSeconds < 5 || chunkSeconds > 120 ||
        Math.max(1, Math.floor(chunkSeconds * 1000000 / frameDurationUs)) !== framesPerChunk ||
        Math.ceil((endTimeUs - startTimeUs) / frameDurationUs) !== totalFrames) {
      throw new TypeError('Plan timing fields are inconsistent');
    }
    const chunkCount = Math.ceil(totalFrames / framesPerChunk);
    integer(chunkCount, 'chunkCount', 1, MAX_CHUNKS);
    if (plan.chunkCount !== chunkCount || !plan.checkpointPlan ||
        Object.keys(plan.checkpointPlan).length !== 3 ||
        plan.checkpointPlan.totalFrames !== totalFrames ||
        plan.checkpointPlan.frameDurationUs !== frameDurationUs ||
        plan.checkpointPlan.framesPerChunk !== framesPerChunk) {
      throw new TypeError('Plan fields are inconsistent');
    }
    return { totalFrames, frameDurationUs, framesPerChunk, chunkCount, durationUs, startTimeUs, endTimeUs };
  }

  function getChunk(plan, index) {
    const p = assertPlan(plan);
    integer(index, 'chunk index', 0, p.chunkCount - 1);
    const startFrame = index * p.framesPerChunk;
    const endFrame = Math.min(startFrame + p.framesPerChunk, p.totalFrames);
    const samples = [];
    for (let frameIndex = startFrame; frameIndex < endFrame; frameIndex++) {
      const relativeTimeUs = frameIndex * p.frameDurationUs;
      const timestampUs = plan.startTimeUs + relativeTimeUs;
      if (!Number.isSafeInteger(timestampUs) || timestampUs >= plan.endTimeUs) break;
      samples.push(Object.freeze({
        sampleIndex: frameIndex,
        timestampUs,
        timestampSeconds: timestampUs / 1000000,
        chunkIndex: index
      }));
    }
    return Object.freeze({
      chunkIndex: index,
      startFrame,
      endFrame,
      samples: Object.freeze(samples)
    });
  }

  function remainingChunks(plan, completedCount) {
    const p = assertPlan(plan);
    integer(completedCount, 'completedCount', 0, p.chunkCount);
    return Object.freeze(Array.from({ length: p.chunkCount - completedCount }, (_, i) => i + completedCount));
  }

  const api = { FORMAT, VERSION, MAX_FRAMES, MAX_CHUNKS, createPlan, getChunk, remainingChunks, assertPlan };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SoccerVideoSamplePlanner = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
