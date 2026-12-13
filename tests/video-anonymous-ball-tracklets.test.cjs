'use strict';

const assert = require('node:assert/strict');
const tracker = require('../video-anonymous-ball-tracklets.js');
const box = (x, y = 0.4, w = 0.02, h = 0.02) => ({ xmin: x, ymin: y, xmax: x + w, ymax: y + h });

let state = tracker.createState();
let first = tracker.updateState(state, {
  timestampSeconds: 0,
  detections: [
    { label: 'person', score: 0.99, box: box(0.1) },
    { label: 'sports ball', score: 0.95, box: box(0.4) },
    { label: 'sports ball', score: 0.05, box: box(0.7) }
  ]
});
state = first.state;
assert.equal(first.detections[0].trackletId, undefined, 'people must not enter ball tracking');
assert.equal(first.detections[1].trackletId, 'B1');
assert.equal(first.detections[1].associationStatus, 'new_anonymous_ball_tracklet');
assert.equal(first.detections[2].associationStatus, 'low_confidence_unassigned');

const second = tracker.updateState(state, {
  timestampSeconds: 1,
  detections: [{ label: 'sports ball', score: 0.9, box: box(0.405) }]
});
state = second.state;
assert.equal(second.detections[0].trackletId, 'B1');
assert.equal(second.detections[0].associationStatus, 'provisional_ball_match');
assert.equal(tracker.finalize(state)[0].identityStatus, 'anonymous_ball_tracklet');
assert.equal(tracker.finalize(state)[0].physicalDistanceAvailable, false);
const farResult = tracker.updateState(structuredClone(state), {
  timestampSeconds: 1.5,
  detections: [{ label: 'sports ball', score: 0.9, box: box(0.9) }]
});
assert.equal(farResult.detections[0].trackletId, 'B2',
  'a ball displaced beyond the screen-space gate must not inherit the previous anonymous ID');

const ambiguousSeed = tracker.updateState(tracker.createState(), {
  timestampSeconds: 0,
  detections: [
    { label: 'sports ball', score: 0.9, box: box(0.4) },
    { label: 'sports ball', score: 0.9, box: box(0.405) }
  ]
}).state;
const ambiguous = tracker.updateState(ambiguousSeed, {
  timestampSeconds: 0.5,
  detections: [{ label: 'sports ball', score: 0.9, box: box(0.4025) }]
});
assert.equal(ambiguous.detections[0].associationStatus, 'ambiguous_unassigned',
  'one ball between two similarly plausible tracks must not be assigned arbitrarily');
assert.ok(ambiguous.state.active.every(track => track.observations === 1),
  'ambiguous ball evidence must not advance either competing track');


const ambiguousOverwriteSeed = tracker.updateState(tracker.createState(), {
  timestampSeconds: 0,
  detections: [
    { label: 'sports ball', score: 0.9, box: box(0.20) },
    { label: 'sports ball', score: 0.9, box: box(0.27) }
  ]
}).state;
const ambiguousOverwrite = tracker.updateState(ambiguousOverwriteSeed, {
  timestampSeconds: 0.5,
  detections: [
    { label: 'sports ball', score: 0.9, box: box(0.20) },
    { label: 'sports ball', score: 0.9, box: box(0.32) }
  ]
});
assert.equal(ambiguousOverwrite.detections[0].associationStatus, 'ambiguous_unassigned',
  'a later ambiguity must not overwrite a previously committed match while retaining its tracklet ID');
assert.equal(ambiguousOverwrite.detections[0].trackletId, undefined);
assert.ok(ambiguousOverwrite.state.active.every(track => track.observations === 1),
  'tracks involved in a cross-row ambiguity must not advance before ambiguity is resolved');

const unmatchedSquareSeed = tracker.updateState(tracker.createState(), {
  timestampSeconds: 0,
  detections: [
    { label: 'sports ball', score: 0.9, box: box(0.30, 0.30) },
    { label: 'sports ball', score: 0.9, box: box(0.50, 0.30) }
  ]
}).state;
const unmatchedSquare = tracker.updateState(unmatchedSquareSeed, {
  timestampSeconds: 0.5,
  detections: [
    { label: 'sports ball', score: 0.9, box: box(0.30, 0.30) },
    { label: 'sports ball', score: 0.9, box: box(0.30, 0.50) }
  ]
});
assert.equal(unmatchedSquare.detections[0].trackletId, 'B1',
  'the zero-cost match must be retained when another track has no plausible continuation');
assert.equal(unmatchedSquare.detections[1].trackletId, 'B3',
  'a square assignment must leave the implausible continuation unmatched rather than cross-assigning it');
assert.equal(unmatchedSquare.state.active.find(track => track.id === 'B2').observations, 1,
  'the unmatched track must not be advanced by a forced square assignment');


const ambiguousOverwriteSeed = tracker.updateState(tracker.createState(), {
  timestampSeconds: 0,
  detections: [
    { label: 'sports ball', score: 0.9, box: box(0.20) },
    { label: 'sports ball', score: 0.9, box: box(0.27) }
  ]
}).state;
const ambiguousOverwrite = tracker.updateState(ambiguousOverwriteSeed, {
  timestampSeconds: 0.5,
  detections: [
    { label: 'sports ball', score: 0.9, box: box(0.20) },
    { label: 'sports ball', score: 0.9, box: box(0.32) }
  ]
});
assert.equal(ambiguousOverwrite.detections[0].associationStatus, 'ambiguous_unassigned',
  'a later ambiguity must not overwrite a previously committed match while retaining its tracklet ID');
assert.equal(ambiguousOverwrite.detections[0].trackletId, undefined);
assert.ok(ambiguousOverwrite.state.active.every(track => track.observations === 1),
  'tracks involved in a cross-row ambiguity must not advance before ambiguity is resolved');

const unmatchedSquareSeed = tracker.updateState(tracker.createState(), {
  timestampSeconds: 0,
  detections: [
    { label: 'sports ball', score: 0.9, box: box(0.30, 0.30) },
    { label: 'sports ball', score: 0.9, box: box(0.50, 0.30) }
  ]
}).state;
const unmatchedSquare = tracker.updateState(unmatchedSquareSeed, {
  timestampSeconds: 0.5,
  detections: [
    { label: 'sports ball', score: 0.9, box: box(0.30, 0.30) },
    { label: 'sports ball', score: 0.9, box: box(0.30, 0.50) }
  ]
});
assert.equal(unmatchedSquare.detections[0].trackletId, 'B1',
  'the zero-cost match must be retained when another track has no plausible continuation');
assert.equal(unmatchedSquare.detections[1].trackletId, 'B3',
  'a square assignment must leave the implausible continuation unmatched rather than cross-assigning it');
assert.equal(unmatchedSquare.state.active.find(track => track.id === 'B2').observations, 1,
  'the unmatched track must not be advanced by a forced square assignment');

const afterGap = tracker.updateState(state, {
  timestampSeconds: 3,
  detections: [{ label: 'sports ball', score: 0.9, box: box(0.405) }]
});
assert.equal(afterGap.detections[0].trackletId, 'B2',
  'a gap beyond the configured short tracking window must start a new anonymous tracklet');
assert.equal(afterGap.expiredTrackletCount, 1);

const bounded = tracker.updateState(tracker.createState(), {
  timestampSeconds: 0,
  detections: Array.from({ length: tracker.MAX_ACTIVE_TRACKLETS + 1 }, (_, index) => ({
    label: 'sports ball', score: 0.9,
    box: box(index * 0.035)
  }))
});
assert.equal(bounded.state.active.length, tracker.MAX_ACTIVE_TRACKLETS);
assert.equal(bounded.detections.at(-1).associationStatus, 'tracklet_capacity_unassigned',
  'new ball tracks must respect the active tracklet memory bound');

assert.throws(() => tracker.updateState(state, { timestampSeconds: 1, detections: [] }), /strictly increasing/);
assert.throws(() => tracker.updateState(tracker.createState(), { timestampSeconds: 0, detections: [] }, { maxGapSeconds: 0 }), /maxGapSeconds/);

const cameraBallSeed = tracker.updateState(tracker.createState(), {
  timestampSeconds: 0,
  detections: [{ label: 'sports ball', score: 0.9, box: box(0.4) }]
}).state;
const cameraBallMatch = tracker.updateState(cameraBallSeed, {
  timestampSeconds: 1,
  cameraShift: { accepted: true, dx: 0.05, dy: 0 },
  detections: [{ label: 'sports ball', score: 0.9, box: box(0.45) }]
});
assert.equal(cameraBallMatch.detections[0].trackletId, 'B1');
assert.ok(Math.abs(cameraBallMatch.state.active[0].velocity.x) < 1e-9,
  'accepted camera translation must be removed from ball motion velocity');

assert.equal(tracker.assignment([[0.64, 0.64], [0.64, 0.64]], 0.65).filter(index => index >= 0).length, 1,
  'ball assignment must prefer one costly match plus one unmatched track over two costly matches');

const reviewSeed = tracker.updateState(tracker.createState(), {
  timestampSeconds: 0,
  detections: [
    { label: 'sports ball', score: 0.9, box: box(0.2) },
    { label: 'sports ball', score: 0.9, box: box(0.27) }
  ]
}).state;
const reviewNext = tracker.updateState(reviewSeed, {
  timestampSeconds: 0.5,
  detections: [
    { label: 'sports ball', score: 0.9, box: box(0.2) },
    { label: 'sports ball', score: 0.9, box: box(0.32) }
  ]
});
assert.ok(reviewNext.detections.every(item =>
  item.associationStatus !== 'ambiguous_unassigned' || item.trackletId === undefined),
  'an ambiguous detection must not retain an ID assigned earlier in the same frame');

const unmatchedSeed = tracker.updateState(tracker.createState(), {
  timestampSeconds: 0,
  detections: [
    { label: 'sports ball', score: 0.9, box: box(0.30, 0.30) },
    { label: 'sports ball', score: 0.9, box: box(0.50, 0.30) }
  ]
}).state;
const unmatchedNext = tracker.updateState(unmatchedSeed, {
  timestampSeconds: 0.5,
  detections: [
    { label: 'sports ball', score: 0.9, box: box(0.30, 0.30) },
    { label: 'sports ball', score: 0.9, box: box(0.30, 0.50) }
  ]
});
assert.equal(unmatchedNext.detections[0].trackletId, 'B1');
assert.equal(unmatchedNext.detections[1].trackletId, 'B3',
  'a weak competing match must remain a new track rather than advancing B2');
assert.equal(unmatchedNext.state.active.find(track => track.id === 'B2').observations, 1);

console.log('Anonymous ball tracklet tests passed.');
