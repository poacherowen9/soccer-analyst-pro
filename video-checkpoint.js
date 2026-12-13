'use strict';

(function (root) {
  const FORMAT = 'soccer-performance-lab-checkpoint';
  const MAX_BYTES = 256 * 1024;
  const MAX_CHUNKS = 1024;
  const MAX_FRAMES = 10000000;
  const encoder = new TextEncoder();

  function shape(value, keys, name) {
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
        Object.getPrototypeOf(value) !== Object.prototype ||
        Object.keys(value).length !== keys.length ||
        keys.some(key => !Object.prototype.hasOwnProperty.call(value, key))) {
      throw new TypeError('Invalid ' + name + ' shape');
    }
  }

  function integer(value, name, min, max = Number.MAX_SAFE_INTEGER) {
    if (!Number.isSafeInteger(value) || value < min || value > max) {
      throw new RangeError('Invalid ' + name);
    }
    return value;
  }

  function canonicalPlan(plan) {
    shape(plan, ['totalFrames', 'frameDurationUs', 'framesPerChunk'], 'plan');
    const totalFrames = integer(plan.totalFrames, 'totalFrames', 1, MAX_FRAMES);
    const frameDurationUs = integer(plan.frameDurationUs, 'frameDurationUs', 1);
    const framesPerChunk = integer(plan.framesPerChunk, 'framesPerChunk', 1, MAX_FRAMES);
    if (!Number.isSafeInteger(totalFrames * frameDurationUs)) throw new RangeError('Plan duration exceeds safe integer range');
    const chunkCount = Math.ceil(totalFrames / framesPerChunk);
    if (chunkCount > MAX_CHUNKS) throw new RangeError('Plan exceeds chunk limit');
    return { totalFrames, frameDurationUs, framesPerChunk };
  }

  function planSignature(plan) {
    return JSON.stringify(canonicalPlan(plan));
  }

  function sourceFingerprint(value) {
    if (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value)) {
      throw new TypeError('Invalid opaque source fingerprint');
    }
    return value;
  }

  function chunkAt(plan, index) {
    const chunkCount = Math.ceil(plan.totalFrames / plan.framesPerChunk);
    integer(index, 'chunk index', 0, chunkCount - 1);
    const startFrame = index * plan.framesPerChunk;
    const endFrame = Math.min(startFrame + plan.framesPerChunk, plan.totalFrames);
    return {
      index, startFrame, endFrame,
      startTimeUs: startFrame * plan.frameDurationUs,
      endTimeUs: endFrame * plan.frameDurationUs
    };
  }

  function byteLength(text) {
    if (typeof text !== 'string' || text.length > MAX_BYTES) throw new RangeError('Checkpoint exceeds byte limit');
    const length = encoder.encode(text).length;
    if (length > MAX_BYTES) throw new RangeError('Checkpoint exceeds byte limit');
    return length;
  }

  function serializeCheckpoint(planInput, fingerprintInput, completedCount) {
    const plan = canonicalPlan(planInput);
    const fingerprint = sourceFingerprint(fingerprintInput);
    const chunkCount = Math.ceil(plan.totalFrames / plan.framesPerChunk);
    integer(completedCount, 'completed chunk count', 0, chunkCount);
    const completedChunks = Array.from({ length: completedCount }, (_, index) => chunkAt(plan, index));
    const text = JSON.stringify({
      format: FORMAT, version: 1, sourceFingerprint: fingerprint,
      planSignature: planSignature(plan), nextChunkIndex: completedCount, completedChunks
    });
    byteLength(text);
    return text;
  }

  function validateCheckpoint(text, planInput, fingerprintInput) {
    const plan = canonicalPlan(planInput);
    const fingerprint = sourceFingerprint(fingerprintInput);
    byteLength(text);
    let checkpoint;
    try { checkpoint = JSON.parse(text); } catch { throw new TypeError('Invalid checkpoint JSON'); }
    shape(checkpoint, ['format', 'version', 'sourceFingerprint', 'planSignature', 'nextChunkIndex', 'completedChunks'], 'checkpoint');
    if (checkpoint.format !== FORMAT || checkpoint.version !== 1) throw new TypeError('Unsupported checkpoint format or version');
    if (checkpoint.sourceFingerprint !== fingerprint) throw new TypeError('Source fingerprint mismatch');
    if (checkpoint.planSignature !== planSignature(plan)) throw new TypeError('Plan signature mismatch');
    const chunkCount = Math.ceil(plan.totalFrames / plan.framesPerChunk);
    integer(checkpoint.nextChunkIndex, 'next chunk index', 0, chunkCount);
    if (!Array.isArray(checkpoint.completedChunks) || checkpoint.completedChunks.length !== checkpoint.nextChunkIndex) {
      throw new TypeError('Inconsistent completed chunks');
    }
    checkpoint.completedChunks.forEach((chunk, index) => {
      shape(chunk, ['index', 'startFrame', 'endFrame', 'startTimeUs', 'endTimeUs'], 'chunk');
      const expected = chunkAt(plan, index);
      for (const key of Object.keys(expected)) {
        integer(chunk[key], 'chunk ' + key, 0);
        if (chunk[key] !== expected[key]) throw new RangeError('Chunk boundary or order mismatch');
      }
    });
    const canonical = serializeCheckpoint(plan, fingerprint, checkpoint.nextChunkIndex);
    if (text !== canonical) throw new TypeError('Checkpoint JSON is not canonical');
    return { nextChunkIndex: checkpoint.nextChunkIndex, chunkCount, allChunksClaimedComplete: checkpoint.nextChunkIndex === chunkCount };
  }

  const api = { MAX_BYTES, MAX_CHUNKS, MAX_FRAMES, planSignature, serializeCheckpoint, validateCheckpoint };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SoccerVideoCheckpoint = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
