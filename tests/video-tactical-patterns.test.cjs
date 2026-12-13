'use strict';

const assert = require('node:assert/strict');
const { summarizeTacticalPatterns } = require('../video-tactical-patterns.js');

function frame(timestamp, { possession = 'ours', status = 'explicit', source = 'explicit',
  ours = Array.from({ length: 11 }, (_, i) => ({ x: 5 + i * 9, y: 20 + (i % 3) * 20 })),
  opp = Array.from({ length: 11 }, (_, i) => ({ x: 20 + (i % 4) * 20, y: 15 + Math.floor(i / 4) * 30 })),
  ball = { x: 50, y: 50 } } = {}) {
  return {
    timestamp, ball, possessionTeam: possession, possessionPhaseTeam: possession,
    possessionSource: source, possessionPhaseStatus: status,
    players: [
      ...ours.map((p, i) => ({ ...p, id: 'o' + i, side: 'ours' })),
      ...opp.map((p, i) => ({ ...p, id: 'a' + i, side: 'opp' }))
    ]
  };
}
const wide = Array.from({ length: 5 }, (_, i) => frame(i));
const compact = Array.from({ length: 5 }, (_, i) => frame(i + 10, {
  possession: 'opp',
  ours: Array.from({ length: 11 }, (_, j) => ({ x: 40 + (j % 4) * 5, y: 40 + Math.floor(j / 4) * 5 })),
  opp: Array.from({ length: 11 }, (_, j) => ({ x: 5 + j * 9, y: 20 + (j % 3) * 20 })),
  ball: { x: 50, y: 50 }
}));
const result = summarizeTacticalPatterns([...wide, ...compact]);
const ours = result.teams.find(team => team.team === 'ours');
assert.equal(ours.teamLabel, 'Our team');
assert.equal(result.teams.find(team => team.team === 'opp').teamLabel, 'Opponent');
assert.equal(ours.phases.in.sampleCount, 5);
assert.equal(ours.phases.in.explicitSamples, 5);
assert.equal(ours.phases.in.cues.find(cue => cue.id === 'wide_attacking_shape').status, 'repeated_cue');
assert.equal(ours.phases.out.sampleCount, 5);
assert.equal(ours.phases.out.cues.find(cue => cue.id === 'compact_defensive_shape').status, 'repeated_cue');
const insufficient = summarizeTacticalPatterns([frame(0), frame(1)], { minSamples: 3 });
assert.equal(insufficient.teams[0].phases.in.cues[0].status, 'insufficient_samples');
const estimated = summarizeTacticalPatterns(Array.from({ length: 3 }, (_, index) => frame(index, {
  source: 'ball-proximity-estimate', status: 'repeated-proximity-estimate'
})));
assert.equal(estimated.teams[0].phases.in.estimatedSamples, 3);
assert.equal(estimated.teams[0].phases.in.cues[0].status, 'repeated_cue',
  'repeated proximity estimates may contribute while remaining separately labelled');
const notConsistent = summarizeTacticalPatterns([
  frame(0), frame(1),
  ...Array.from({ length: 3 }, (_, index) => frame(index + 2, {
    ours: Array.from({ length: 11 }, (_, player) => ({
      x: 40 + (player % 4) * 5, y: 40 + Math.floor(player / 4) * 5
    }))
  }))
]);
assert.equal(notConsistent.teams[0].phases.in.cues[0].qualifyingSamples, 2);
assert.equal(notConsistent.teams[0].phases.in.cues[0].status, 'not_consistent',
  'a cue seen in fewer than 60% of eligible samples must not be reported as recurring');
const duplicateTimestamp = summarizeTacticalPatterns([
  frame(0), frame(0), frame(1), frame(2)
]);
assert.equal(duplicateTimestamp.teams[0].phases.in.sampleCount, 3,
  'duplicate timestamps must not inflate the number of tactical observations');
const excluded = summarizeTacticalPatterns([
  frame(0, { status: 'single-sample-estimate', source: 'ball-proximity-estimate' }),
  frame(1, { status: 'unknown', source: 'ball-proximity-estimate' }),
  frame(2, { ball: null }),
  frame(3, { ours: Array.from({ length: 4 }, (_, i) => ({ x: i, y: i })) })
]);
assert.equal(excluded.teams[0].phases.in.sampleCount, 0);
assert.throws(() => summarizeTacticalPatterns([], { minPlayers: 4 }), /minPlayers/);
assert.throws(() => summarizeTacticalPatterns([], { consistency: 0.5 }), /consistency/);
console.log('Video tactical pattern evidence tests passed.');
