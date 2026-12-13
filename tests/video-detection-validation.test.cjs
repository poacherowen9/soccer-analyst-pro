'use strict';

const assert = require('node:assert/strict');
const validation = require('../video-detection-validation.js');

const validPerson = {
  label: 'person', score: 0.9,
  box: { xmin: 10, ymin: 15, xmax: 20, ymax: 55 }
};
const normalized = validation.normalizeDetection(validPerson);
assert.equal(normalized.label, 'person');
assert.equal(normalized.sourceLabel, 'person');
assert.deepEqual(normalized.box, validPerson.box);
assert.equal(validation.normalizeDetection({ ...validPerson, label: 'goalkeeper' }).role, 'goalkeeper');
assert.equal(validation.normalizeDetection({ ...validPerson, label: 'sports ball' }).role, 'ball');

for (const value of [null, undefined, '', '   ', true, NaN, Infinity, -Infinity]) {
  assert.equal(validation.normalizeDetection({ ...validPerson, box: { ...validPerson.box, xmin: value } }), null,
    'missing, blank, boolean, or non-finite x coordinates must be rejected');
  assert.equal(validation.normalizeDetection({ ...validPerson, box: { ...validPerson.box, ymax: value } }), null,
    'missing, blank, boolean, or non-finite y coordinates must be rejected');
}
for (const score of [null, undefined, '', ' ', true, NaN, Infinity, -0.1, 1.01]) {
  assert.equal(validation.normalizeDetection({ ...validPerson, score }), null,
    'invalid confidence values must be rejected rather than coerced');
}
for (const [box, expectedValid] of [
  [{ xmin: -1, ymin: 0, xmax: 10, ymax: 10 }, false],
  [{ xmin: 0, ymin: 0, xmax: 101, ymax: 10 }, false],
  [{ xmin: 10, ymin: 10, xmax: 10, ymax: 20 }, false],
  [{ xmin: 0, ymin: 20, xmax: 10, ymax: 10 }, false],
  [{ xmin: 0, ymin: 0, xmax: 10, ymax: 10 }, true]
]) {
  const result = validation.normalizeDetection({ ...validPerson, box });
  assert.equal(Boolean(result), expectedValid,
    expectedValid ? 'valid boundary-aligned boxes remain accepted' : 'out-of-range or zero-area boxes must be rejected');
}
assert.equal(validation.normalizeDetection({ ...validPerson, label: 'spectator' }), null);
assert.equal(validation.normalizeDetection({ ...validPerson, box: null }), null);

const ball = { label: 'sports ball', score: 0.8, box: { xmin: 40, ymin: 40, xmax: 42, ymax: 42 } };
const duplicateBall = { ...ball, score: 0.7, box: { xmin: 40.1, ymin: 40.1, xmax: 42.1, ymax: 42.1 } };
const separatePerson = { ...validPerson, score: 0.85, box: { xmin: 40, ymin: 40, xmax: 42, ymax: 42 } };
const nms = validation.suppressDuplicates([ball, duplicateBall, separatePerson]);
assert.deepEqual(nms, [separatePerson, ball], 'NMS suppresses same-class overlaps but preserves different classes');
assert.throws(() => validation.suppressDuplicates([], -0.1), /IoU threshold/);
assert.throws(() => validation.suppressDuplicates([], 1.1), /IoU threshold/);

console.log('Detection validation tests passed.');
