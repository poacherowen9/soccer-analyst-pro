'use strict';

const assert = require('node:assert/strict');
const clustering = require('../video-team-clustering.js');

const red = [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const blue = [0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const mixed = [0.5, 0.5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const tracks = [
  { id: 'T1', observations: 4, appearance: red },
  { id: 'T2', observations: 5, appearance: red },
  { id: 'T3', observations: 6, appearance: red },
  { id: 'T4', observations: 4, appearance: blue },
  { id: 'T5', observations: 5, appearance: blue },
  { id: 'T6', observations: 7, appearance: blue },
  { id: 'T7', observations: 3, appearance: mixed }
];
const result = clustering.clusterAppearanceTeams(tracks);
assert.equal(result.status, 'suggestions_available');
assert.equal(result.clusterCounts.A, 3);
assert.equal(result.clusterCounts.B, 3);
assert.equal(result.assignments.length, 6);
assert.deepEqual(result.ambiguousTrackIds, ['T7']);
assert.ok(result.clusterSeparation >= 0.25);
assert.ok(result.assignments.every(item => ['A', 'B'].includes(item.cluster)));
assert.ok(result.assignments.some(item => item.trackletId === 'T1' && item.cluster === 'A'));
assert.ok(result.assignments.some(item => item.trackletId === 'T4' && item.cluster === 'B'));

const applied = clustering.buildTeamAssignments(result, 'A',
  { T1: 'opp', T99: 'ours' }, { T1: 'coach', T99: 'coach' });
assert.equal(applied.teams.T1, 'opp', 'coach-entered labels must never be overwritten');
assert.equal(applied.sources.T1, 'coach');
assert.equal(applied.teams.T2, 'ours');
assert.equal(applied.teams.T4, 'opp');
assert.equal(applied.sources.T2, 'appearance-suggestion');
assert.ok(applied.preservedCoachLabels.includes('T1'));
assert.throws(() => clustering.buildTeamAssignments(result, 'C'), /selected home cluster/);

const tooFew = clustering.clusterAppearanceTeams(tracks.slice(0, 3));
assert.equal(tooFew.status, 'insufficient_evidence');
const sameKit = clustering.clusterAppearanceTeams([
  { id: 'A', observations: 3, appearance: red },
  { id: 'B', observations: 4, appearance: red },
  { id: 'C', observations: 5, appearance: red },
  { id: 'D', observations: 6, appearance: red }
]);
assert.equal(sameKit.status, 'insufficient_separation');
const sparse = clustering.clusterAppearanceTeams([
  { id: 'A', observations: 3, appearance: red },
  { id: 'B', observations: 4, appearance: red },
  { id: 'C', observations: 5, appearance: blue }
]);
assert.equal(sparse.status, 'insufficient_evidence');
assert.throws(() => clustering.clusterAppearanceTeams(tracks, { minTracklets: 1 }), /minTracklets/);

console.log('Appearance-based team grouping tests passed.');
