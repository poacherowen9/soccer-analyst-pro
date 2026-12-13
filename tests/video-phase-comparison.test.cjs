'use strict';

const assert = require('node:assert/strict');
const comparison = require('../video-phase-comparison.js');

function samples(phase, formation, count, confidence = 'High') {
  return Array.from({ length: count }, (_, index) => ({
    timestamp: index, phase, formation, confidence
  }));
}
const result = comparison.compareFormationsByPossession([
  {
    team: 'ours', teamLabel: 'Our team',
    samples: [
      ...samples('In possession', '4-3-3', 2),
      ...samples('Estimated in possession', '4-3-3', 1, 'Moderate'),
      ...samples('Out of possession', '4-4-2', 2),
      ...samples('Estimated out of possession', '4-4-2', 1, 'Moderate'),
      ...samples('Phase not confirmed', '3-5-2', 5)
    ]
  },
  {
    team: 'opp', teamLabel: 'Opponent',
    samples: [
      ...samples('In possession', '4-2-3-1', 3),
      ...samples('Out of possession', '4-2-3-1', 3)
    ]
  },
  {
    team: 'sparse', teamLabel: 'Sparse team',
    samples: [
      ...samples('In possession', '4-3-3', 2),
      ...samples('Out of possession', '4-4-2', 1)
    ]
  }
]);
assert.equal(result.comparisonReadyTeams, 2);
assert.equal(result.insufficientTeams, 1);
assert.equal(result.teams[0].comparison, 'different_dominant_shapes');
assert.equal(result.teams[0].inPossession.dominantFormation, '4-3-3');
assert.equal(result.teams[0].outOfPossession.dominantFormation, '4-4-2');
assert.equal(result.teams[0].inPossession.sampleCount, 3);
assert.equal(result.teams[0].inPossession.explicitSamples, 2);
assert.equal(result.teams[0].inPossession.estimatedSamples, 1);
assert.equal(result.teams[0].inPossession.confidence, 'Mixed');
assert.equal(result.teams[0].inPossession.confidenceCoverage, 1);
assert.equal(result.teams[0].inPossession.ungradedSamples, 0);
const ungraded = comparison.compareFormationsByPossession([{
  team: 'ungraded',
  samples: [
    ...samples('In possession', '4-3-3', 3, 'Not established'),
    ...samples('Out of possession', '4-4-2', 3, 'Not recorded')
  ]
}]).teams[0];
assert.equal(ungraded.inPossession.confidence, 'Not available');
assert.equal(ungraded.inPossession.confidenceCoverage, 0);
assert.equal(ungraded.inPossession.ungradedSamples, 3);
assert.equal(ungraded.outOfPossession.confidence, 'Not available');
const partialGrades = comparison.compareFormationsByPossession([{
  team: 'partial',
  samples: [
    ...samples('In possession', '4-3-3', 2, 'High'),
    { phase: 'In possession', formation: '4-3-3', confidence: 'Not established' },
    ...samples('Out of possession', '4-4-2', 3, 'Moderate')
  ]
}]).teams[0];
assert.equal(partialGrades.inPossession.confidence, 'High',
  'ungraded samples must not dilute the grade among samples with a confidence label');
assert.equal(partialGrades.inPossession.confidenceCoverage, 2 / 3);
assert.equal(partialGrades.inPossession.ungradedSamples, 1);
assert.equal(result.teams[1].comparison, 'same_dominant_shape');
assert.equal(result.teams[2].comparison, 'insufficient_evidence');
assert.equal(result.teams[2].outOfPossession.status, 'insufficient_samples');
assert.equal(comparison.phaseKind('Phase not confirmed'), null);
assert.throws(() => comparison.compareFormationsByPossession([], { minSamplesPerPhase: 0 }), /minSamplesPerPhase/);
assert.throws(() => comparison.compareFormationsByPossession([], { minDominantShare: 0.5 }), /minDominantShare/);
const split = comparison.compareFormationsByPossession([{
  team: 'split',
  samples: [
    ...samples('In possession', '4-3-3', 2),
    ...samples('In possession', '4-2-3-1', 2),
    ...samples('Out of possession', '4-4-2', 3)
  ]
}]).teams[0];
assert.equal(split.inPossession.leadingFormation, '4-2-3-1',
  'ties use a stable alphabetical leader for diagnostics only');
assert.equal(split.inPossession.dominantFormation, null,
  'a 50/50 split must not be reported as a dominant formation');
assert.equal(split.inPossession.status, 'no_clear_dominant_shape');
assert.equal(split.comparison, 'insufficient_evidence',
  'in/out comparison must not claim a shape change when one phase has no clear dominant shape');
assert.equal(split.outOfPossession.dominantFormation, '4-4-2');

console.log('In/out-of-possession formation comparison tests passed.');
