'use strict';

const assert = require('node:assert/strict');
const tracker = require('../video-anonymous-tracklets.js');
const box = (x, y = 0.2, w = 0.1, h = 0.3) => ({ xmin: x, ymin: y, xmax: x + w, ymax: y + h });

let state = tracker.createState();
let result = tracker.updateState(state, {
  timestampSeconds: 0,
  detections: [
    { label: 'person', score: 0.95, box: box(0.1) },
    { label: 'sports ball', score: 0.99, box: box(0.5) },
    { label: 'person', score: 2, box: box(0.7) },
    { label: 'person', score: 0.2, box: box(0.85) }
  ]
});
state = result.state;
assert.equal(result.activeTrackletCount, 1);
assert.equal(result.detections[0].trackletId, 'T1');
assert.equal(result.detections[1].trackletId, undefined, 'non-person objects must not become player tracklets');
assert.equal(result.detections[2].trackletId, undefined, 'invalid scores must not be tracked');
assert.equal(result.detections[3].trackletId, undefined, 'low-confidence people must remain unassigned');
assert.equal(result.detections[3].associationStatus, 'low_confidence_unassigned');
assert.equal(state.stats.malformedDetections, 1);
assert.equal(state.stats.lowConfidenceDetections, 1);
assert.equal(state.stats.acceptedPersonDetections, 1);

result = tracker.updateState(state, {
  timestampSeconds: 0.5,
  detections: [{ label: 'person', score: 0.9, box: box(0.105) }]
});
state = result.state;
assert.equal(result.detections[0].trackletId, 'T1');
assert.equal(state.active[0].observations, 2);

const restored = tracker.restoreState(JSON.parse(JSON.stringify(state)));
result = tracker.updateState(restored, {
  timestampSeconds: 4,
  detections: [{ label: 'person', score: 0.9, box: box(0.8) }]
}, { maxGapSeconds: 2.5 });
state = result.state;
assert.equal(result.expiredTrackletCount, 1);
assert.equal(result.detections[0].trackletId, 'T2', 'long gaps must not imply identity continuity');
const final = tracker.finalize(state);
assert.equal(final.length, 2);
assert.ok(final.every(track => track.identityStatus === 'unassigned_tracklet'));
assert.ok(final.every(track => track.physicalDistanceAvailable === false));

let ambiguityState = tracker.updateState(tracker.createState(), {
  timestampSeconds: 0,
  detections: [{ label: 'person', score: 0.9, box: box(0.2) }]
}).state;
const ambiguous = tracker.updateState(ambiguityState, {
  timestampSeconds: 0.5,
  detections: [
    { label: 'person', score: 0.9, box: box(0.2) },
    { label: 'person', score: 0.9, box: box(0.205) }
  ]
}, { ambiguityMargin: 0.1 });
assert.ok(ambiguous.detections.every(item => item.associationStatus === 'ambiguous_unassigned'));
assert.equal(ambiguous.state.stats.ambiguousDetections, 2, 'both sides of an ambiguous assignment must be withheld');

let twoTracks = tracker.updateState(tracker.createState(), {
  timestampSeconds: 0,
  detections: [
    { label: 'person', score: 0.9, box: box(0.2) },
    { label: 'person', score: 0.9, box: box(0.205) }
  ]
}).state;
const competingTracks = tracker.updateState(twoTracks, {
  timestampSeconds: 0.5,
  detections: [{ label: 'person', score: 0.9, box: box(0.202) }]
}, { ambiguityMargin: 0.1 });
assert.equal(competingTracks.detections[0].associationStatus, 'ambiguous_unassigned');
assert.equal(competingTracks.detections[0].trackletId, undefined, 'ambiguous person detections must never retain a provisional ID');
assert.ok(competingTracks.state.active.every(track => track.observations === 1), 'neither competing identity may be advanced by an ambiguous detection');

let lowState = tracker.updateState(tracker.createState(), {
  timestampSeconds: 0,
  detections: [{ label: 'person', score: 0.9, box: box(0.1) }]
}).state;
const recoveredLow = tracker.updateState(lowState, {
  timestampSeconds: 0.5,
  detections: [{ label: 'person', score: 0.2, box: box(0.105) }]
}, { minConfidence: 0.1, startConfidence: 0.35 });
assert.equal(recoveredLow.detections[0].trackletId, 'T1', 'low-confidence detections may recover an existing track');
assert.equal(recoveredLow.state.nextId, 2, 'low-confidence detections must not start new tracklets');
assert.equal(recoveredLow.state.stats.lowConfidenceDetections, 1);
assert.equal(recoveredLow.state.stats.acceptedPersonDetections, 2);

let overloadSeed = tracker.updateState(tracker.createState(), {
  timestampSeconds: 0,
  detections: [{ label: 'person', score: 0.9, box: box(0.2) }]
}).state;
const overloadState = {
  ...overloadSeed,
  nextId: tracker.MAX_ASSIGNMENT_TRACKS + 2,
  active: Array.from({ length: tracker.MAX_ASSIGNMENT_TRACKS + 1 }, (_, index) => ({
    ...overloadSeed.active[0],
    id: 'T' + (index + 1)
  }))
};
const overloadResult = tracker.updateState(overloadState, {
  timestampSeconds: 0.5,
  detections: [{ label: 'person', score: 0.9, box: box(0.2) }]
});
assert.equal(overloadResult.detections[0].associationStatus, 'assignment_overload_unassigned');
assert.equal(overloadResult.detections[0].trackletId, undefined);
assert.equal(overloadResult.state.stats.overloadedFrames, 1,
  'assignment must abstain before allocating a matrix above the configured track bound');

assert.throws(() => tracker.updateState(state, { timestampSeconds: 4, detections: [] }), /strictly increasing/);
assert.throws(() => tracker.restoreState({ ...state, nextId: 0 }), /Invalid anonymous/);
assert.throws(() => tracker.updateState(tracker.createState(), { timestampSeconds: 0, detections: [] }, { maxGapSeconds: -1 }), /maxGapSeconds/);

let cameraState = tracker.updateState(tracker.createState(), {
  timestampSeconds: 0,
  detections: [{ label: 'person', score: 0.9, box: box(0.1) }]
}).state;
const cameraMatched = tracker.updateState(cameraState, {
  timestampSeconds: 1,
  cameraShift: { accepted: true, dx: 0.05, dy: 0 },
  detections: [{ label: 'person', score: 0.9, box: box(0.15) }]
});
assert.equal(cameraMatched.detections[0].trackletId, 'T1');
assert.ok(Math.abs(cameraMatched.state.active[0].velocity.x) < 1e-9,
  'accepted camera translation must be removed from person motion velocity');

const redAppearance = [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const blueAppearance = [0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
let appearanceState = tracker.updateState(tracker.createState(), {
  timestampSeconds: 0,
  detections: [
    { label: 'person', score: 0.9, box: box(0.2), appearance: redAppearance },
    { label: 'person', score: 0.9, box: box(0.3), appearance: blueAppearance }
  ]
}).state;
const appearanceMatched = tracker.updateState(appearanceState, {
  timestampSeconds: 0.5,
  detections: [
    { label: 'person', score: 0.9, box: box(0.245), appearance: redAppearance },
    { label: 'person', score: 0.9, box: box(0.255), appearance: blueAppearance }
  ]
});
assert.equal(appearanceMatched.detections[0].trackletId, 'T1',
  'shirt appearance should help preserve a track when two players pass close together');
assert.equal(appearanceMatched.detections[1].trackletId, 'T2',
  'appearance-assisted association should preserve the second nearby track');
assert.equal(appearanceMatched.state.stats.appearanceAssistedMatches, 2);
assert.equal(appearanceMatched.detections[0].associationCue, 'geometry_motion_and_upper_body_colour');
assert.ok(tracker.appearanceDistance(redAppearance, blueAppearance) > 0.9);
const malformedAppearance = tracker.updateState(tracker.createState(), {
  timestampSeconds: 0,
  detections: [{ label: 'person', score: 0.9, box: box(0.2), appearance: [1, 0] }]
});
assert.equal(malformedAppearance.detections[0].reviewReason, 'invalid_detection',
  'malformed appearance vectors must be excluded from tracking');

assert.deepEqual(tracker.minimumCostAssignment([[0, 0.49], [0.49, 1e6]], 0.5), [0, -1],
  'person assignment must prefer one costly match plus one unmatched track over two costly matches');

console.log('Anonymous tracklet tests passed.');
