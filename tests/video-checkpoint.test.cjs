'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const checkpoint = require('../video-checkpoint.js');
const plan = { totalFrames: 11, frameDurationUs: 40000, framesPerChunk: 4 };
const fingerprint = 'a'.repeat(64);
const make = count => checkpoint.serializeCheckpoint(plan, fingerprint, count);
const validate = text => checkpoint.validateCheckpoint(text, plan, fingerprint);
const edit = (count, change) => {
  const parsed = JSON.parse(make(count));
  change(parsed);
  return JSON.stringify(parsed);
};

assert.equal(checkpoint.planSignature({ framesPerChunk: 4, totalFrames: 11, frameDurationUs: 40000 }), checkpoint.planSignature(plan));
assert.deepEqual(validate(make(0)), { nextChunkIndex: 0, chunkCount: 3, allChunksClaimedComplete: false });
assert.deepEqual(validate(make(2)), { nextChunkIndex: 2, chunkCount: 3, allChunksClaimedComplete: false });
assert.deepEqual(validate(make(3)), { nextChunkIndex: 3, chunkCount: 3, allChunksClaimedComplete: true });
assert.equal(make(2), make(2));
assert.deepEqual(JSON.parse(make(3)).completedChunks[2], {
  index: 2, startFrame: 8, endFrame: 11, startTimeUs: 320000, endTimeUs: 440000
});
const resumed = validate(make(2));
const visited = [];
for (let index = resumed.nextChunkIndex; index < resumed.chunkCount; index++) visited.push(index);
assert.deepEqual(visited, [2], 'resume begins after the completed prefix');

assert.throws(() => validate('{'));
assert.throws(() => validate(make(1) + ' '), /canonical/);
assert.throws(() => validate(make(0).replace('"version":1', '"version":1,"version":1')), /canonical/);
assert.throws(() => validate(edit(1, value => { value.version = 2; })), /version/);
assert.throws(() => validate(edit(1, value => { delete value.version; })), /shape/);
assert.throws(() => validate(edit(1, value => { value.extra = true; })), /shape/);
assert.throws(() => validate(edit(1, value => { value.version = '1'; })), /version/);
assert.throws(() => validate(edit(1, value => { value.sourceFingerprint = 'b'.repeat(64); })), /fingerprint/);
assert.throws(() => checkpoint.validateCheckpoint(make(1), plan, 'b'.repeat(64)), /fingerprint/);
assert.throws(() => validate(edit(1, value => { value.planSignature += ' '; })), /signature/);
assert.throws(() => checkpoint.validateCheckpoint(make(1), { ...plan, framesPerChunk: 3 }, fingerprint), /signature/);
assert.throws(() => validate(edit(2, value => { value.nextChunkIndex = 1; })), /Inconsistent/);
for (const value of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1, '1', null]) {
  assert.throws(() => validate(edit(1, data => { data.nextChunkIndex = value; })), /index/);
}
assert.throws(() => validate(edit(2, value => { value.completedChunks[1] = value.completedChunks[0]; })), /order/);
assert.throws(() => validate(edit(2, value => { value.completedChunks.reverse(); })), /order/);
for (const [field, value] of [
  ['index', -1], ['index', Number.MAX_SAFE_INTEGER + 1], ['index', 0.5],
  ['startFrame', 1], ['endFrame', 3], ['endFrame', 12],
  ['startTimeUs', -1], ['endTimeUs', 0], ['endTimeUs', 160001],
  ['startTimeUs', null], ['endTimeUs', '160000']
]) {
  assert.throws(() => validate(edit(1, data => { data.completedChunks[0][field] = value; })), undefined, field);
}
assert.throws(() => validate(edit(2, data => { data.completedChunks[1].startFrame = 3; })), /boundary/);
assert.throws(() => validate(edit(2, data => { data.completedChunks[1].startFrame = 5; })), /boundary/);
assert.throws(() => validate(edit(1, data => { data.completedChunks[0].extra = 1; })), /shape/);
assert.throws(() => validate(edit(1, data => { delete data.completedChunks[0].startFrame; })), /shape/);
assert.throws(() => validate(edit(1, data => { data.completedChunks[0].endTimeUs = Infinity; })), /endTimeUs/);
assert.throws(() => validate(edit(1, data => { data.completedChunks[0].startTimeUs = NaN; })), /startTimeUs/);
assert.throws(() => validate('x'.repeat(checkpoint.MAX_BYTES + 1)), /byte limit/);
assert.throws(() => validate('é'.repeat(checkpoint.MAX_BYTES / 2 + 1)), /byte limit/);
for (const bad of [NaN, Infinity, -Infinity, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, '1']) {
  assert.throws(() => checkpoint.serializeCheckpoint(plan, fingerprint, bad));
  assert.throws(() => checkpoint.planSignature({ ...plan, totalFrames: bad }));
}
assert.throws(() => checkpoint.planSignature({ ...plan, extra: 1 }), /shape/);
assert.throws(() => checkpoint.planSignature({ ...plan, frameDurationUs: Number.MAX_SAFE_INTEGER }), /duration/);
assert.throws(() => checkpoint.planSignature({ totalFrames: 1025, framesPerChunk: 1, frameDurationUs: 1 }), /chunk limit/);
assert.throws(() => checkpoint.planSignature({ ...plan, totalFrames: checkpoint.MAX_FRAMES + 1 }), /totalFrames/);
assert.throws(() => checkpoint.serializeCheckpoint(plan, 'https://example.test/video', 0), /fingerprint/);
assert.throws(() => checkpoint.serializeCheckpoint(plan, fingerprint, 4), /count/);
const largestPlan = { totalFrames: checkpoint.MAX_CHUNKS, framesPerChunk: 1, frameDurationUs: 1 };
assert.equal(checkpoint.validateCheckpoint(checkpoint.serializeCheckpoint(largestPlan, fingerprint, checkpoint.MAX_CHUNKS), largestPlan, fingerprint).allChunksClaimedComplete, true);
const browserContext = vm.createContext({ TextEncoder });
vm.runInContext('Object.hasOwn = undefined', browserContext);
vm.runInContext(fs.readFileSync(require.resolve('../video-checkpoint.js'), 'utf8'), browserContext);
assert.equal(vm.runInContext("SoccerVideoCheckpoint.planSignature({totalFrames:1, frameDurationUs:1, framesPerChunk:1})", browserContext), '{"totalFrames":1,"frameDurationUs":1,"framesPerChunk":1}');
console.log('Checkpoint validation tests passed.');
