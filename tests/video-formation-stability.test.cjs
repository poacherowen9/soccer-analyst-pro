'use strict';

const assert = require('node:assert/strict');
const stability = require('../video-formation-stability.js');
const frame = (timestamp, formation = '4-4-2', phase = 'In possession') => ({ timestamp, formation, phase });

const regular = stability.summarizeStableFormationRuns([
  frame(0), frame(1), frame(2), frame(3)
]);
assert.equal(regular.episodes, 1);
assert.equal(regular.stableFrames, 4);
assert.equal(regular.runs[0].maxSampleGapSeconds, 1);
assert.equal(regular.cadenceCompatible, true);

const boundary = stability.summarizeStableFormationRuns([frame(0), frame(4.05), frame(8.1)]);
assert.equal(boundary.episodes, 1, 'a gap at the configured threshold remains eligible');

const sparse = stability.summarizeStableFormationRuns([frame(0), frame(10), frame(20)]);
assert.equal(sparse.episodes, 0, 'widely spaced samples must not establish a stable formation');
assert.equal(sparse.transientFrames, 3);
assert.equal(sparse.cadenceCompatible, false);
assert.equal(sparse.maxSampleGapSeconds, 10);

const sustained = stability.summarizeStableFormationRuns(Array.from({ length: 31 }, (_, index) => frame(index)));
assert.equal(sustained.sustainedEpisodes, 1);
assert.equal(sustained.sustainedRuns[0].durationSeconds, 30);
assert.equal(sustained.sustainedRuns[0].maxSampleGapSeconds, 1);

const longSpanSparse = stability.summarizeStableFormationRuns([frame(0), frame(10), frame(20), frame(30), frame(40)]);
assert.equal(longSpanSparse.sustainedEpisodes, 0,
  'a 40-second span with 10-second gaps must not be described as a sustained formation');

const changedPhase = stability.summarizeStableFormationRuns([
  frame(0, '4-4-2', 'In possession'),
  frame(1, '4-4-2', 'In possession'),
  frame(2, '4-4-2', 'Out of possession'),
  frame(3, '4-4-2', 'Out of possession'),
  frame(4, '4-4-2', 'Out of possession')
]);
assert.equal(changedPhase.episodes, 1);
assert.equal(changedPhase.runs[0].phase, 'Out of possession');

const missing = stability.summarizeStableFormationRuns([
  frame(0), frame(1), frame(2, null), frame(3), frame(4), frame(5)
]);
assert.equal(missing.episodes, 1, 'missing formation samples must break continuity rather than be bridged');
assert.equal(missing.runs[0].start, 3);

const duplicate = stability.summarizeStableFormationRuns([frame(0), frame(1), frame(1), frame(2), frame(3)]);
assert.equal(duplicate.episodes, 1, 'duplicate timestamps must break a run');
assert.equal(duplicate.runs[0].start, 1);

assert.throws(() => stability.summarizeStableFormationRuns([], { maxSampleGapSeconds: 0 }), /maxSampleGapSeconds/);
assert.throws(() => stability.summarizeStableFormationRuns([], { maxSampleGapSeconds: 31 }), /maxSampleGapSeconds/);

console.log('Formation temporal stability tests passed.');
