'use strict';

const assert = require('node:assert/strict');
const planner = require('../video-sample-planner.js');

const plan = planner.createPlan({
  durationSeconds: 12,
  startSeconds: 2,
  endSeconds: 10,
  targetFps: 2,
  chunkSeconds: 5
});
assert.equal(plan.totalFrames, 16);
assert.equal(plan.frameDurationUs, 500000);
assert.equal(plan.framesPerChunk, 10);
assert.equal(plan.chunkCount, 2);
assert.deepEqual(plan.checkpointPlan, {
  totalFrames: 16,
  frameDurationUs: 500000,
  framesPerChunk: 10
});

const first = planner.getChunk(plan, 0);
const second = planner.getChunk(plan, 1);
assert.equal(first.samples.length, 10);
assert.equal(second.samples.length, 6);
assert.equal(first.samples[0].timestampUs, 2000000);
assert.equal(first.samples.at(-1).timestampUs, 6500000);
assert.equal(second.samples[0].timestampUs, 7000000);
assert.equal(second.samples.at(-1).timestampUs, 9500000);
assert.deepEqual(planner.remainingChunks(plan, 0), [0, 1]);
assert.deepEqual(planner.remainingChunks(plan, 1), [1]);
assert.deepEqual(planner.remainingChunks(plan, 2), []);

assert.throws(() => planner.createPlan(null), /settings/);
assert.throws(() => planner.createPlan({ durationSeconds: Infinity, targetFps: 1 }), /finite/);
assert.throws(() => planner.createPlan({ durationSeconds: 10, targetFps: 0 }), /between/);
assert.throws(() => planner.createPlan({ durationSeconds: 10, targetFps: 11 }), /between/);
assert.throws(() => planner.createPlan({ durationSeconds: 10, targetFps: 1, chunkSeconds: 4 }), /between/);
assert.throws(() => planner.createPlan({ durationSeconds: 10, startSeconds: 8, endSeconds: 7, targetFps: 1 }), /interval/);
assert.throws(() => planner.createPlan({ durationSeconds: 100000000, targetFps: 10 }), /totalFrames/);
assert.throws(() => planner.getChunk(plan, -1), /chunk index/);
assert.throws(() => planner.getChunk(plan, 2), /chunk index/);
assert.throws(() => planner.remainingChunks(plan, 3), /completedCount/);
assert.throws(() => planner.assertPlan({ ...plan, chunkCount: 99 }), /inconsistent/);
assert.throws(() => planner.assertPlan({ ...plan, startTimeUs: 0 }), /timing fields/);
assert.throws(() => planner.assertPlan({ ...plan, targetFps: 4 }), /timing fields/);
assert.throws(() => planner.assertPlan({ ...plan, checkpointPlan: { ...plan.checkpointPlan, extra: true } }), /inconsistent/);

console.log('Video sample planner tests passed.');
