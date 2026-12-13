'use strict';

(function (root) {
  function phaseKind(value) {
    const phase = String(value || '').trim().toLowerCase();
    if (phase === 'in possession' || phase === 'estimated in possession') return 'in';
    if (phase === 'out of possession' || phase === 'estimated out of possession') return 'out';
    return null;
  }
  function confidenceGrade(counts, total) {
    const graded = counts.High + counts.Moderate + counts.Low;
    if (!total || !graded) return 'Not available';
    if (counts.High >= graded * 0.7) return 'High';
    if (counts.Moderate >= graded * 0.7) return 'Moderate';
    if (counts.Low >= graded * 0.7) return 'Low';
    return 'Mixed';
  }
  function summarizePhase(samples, kind, minSamplesPerPhase, minDominantShare) {
    const relevant = samples.filter(sample => phaseKind(sample.phase) === kind &&
      typeof sample.formation === 'string' && sample.formation.trim().length > 0);
    const byFormation = new Map();
    const confidence = { High: 0, Moderate: 0, Low: 0 };
    let explicitSamples = 0, estimatedSamples = 0;
    relevant.forEach(sample => {
      const formation = sample.formation.trim();
      byFormation.set(formation, (byFormation.get(formation) || 0) + 1);
      if (String(sample.phase).toLowerCase().startsWith('estimated ')) estimatedSamples++;
      else explicitSamples++;
      if (Object.prototype.hasOwnProperty.call(confidence, sample.confidence)) confidence[sample.confidence]++;
    });
    const leading = [...byFormation.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0] || null;
    const total = relevant.length;
    const leadingShare = total && leading ? leading[1] / total : 0;
    const dominant = leading && leadingShare >= minDominantShare ? leading : null;
    return {
      sampleCount: total,
      dominantFormation: dominant ? dominant[0] : null,
      leadingFormation: leading ? leading[0] : null,
      dominantSamples: dominant ? dominant[1] : 0,
      leadingSamples: leading ? leading[1] : 0,
      dominantShare: dominant ? leadingShare : 0,
      leadingShare,
      confidence: confidenceGrade(confidence, total),
      confidenceCounts: confidence,
      confidenceCoverage: total ? (confidence.High + confidence.Moderate + confidence.Low) / total : 0,
      ungradedSamples: total - confidence.High - confidence.Moderate - confidence.Low,
      explicitSamples,
      estimatedSamples,
      enoughEvidence: total >= minSamplesPerPhase && !!dominant,
      status: total < minSamplesPerPhase ? (total ? 'insufficient_samples' : 'no_samples')
        : dominant ? 'comparison_ready' : 'no_clear_dominant_shape'
    };
  }
  function compareFormationsByPossession(teamTimelines, options = {}) {
    const minSamplesPerPhase = options.minSamplesPerPhase ?? 3;
    const minDominantShare = options.minDominantShare ?? 0.6;
    if (!Number.isSafeInteger(minSamplesPerPhase) || minSamplesPerPhase < 1 || minSamplesPerPhase > 1000) {
      throw new RangeError('minSamplesPerPhase must be an integer between 1 and 1000');
    }
    if (typeof minDominantShare !== 'number' || !Number.isFinite(minDominantShare) ||
        minDominantShare <= 0.5 || minDominantShare > 1) {
      throw new RangeError('minDominantShare must be greater than 0.5 and at most 1');
    }
    const teams = (Array.isArray(teamTimelines) ? teamTimelines : []).map(team => {
      const samples = Array.isArray(team?.samples) ? team.samples : [];
      const inPossession = summarizePhase(samples, 'in', minSamplesPerPhase, minDominantShare);
      const outOfPossession = summarizePhase(samples, 'out', minSamplesPerPhase, minDominantShare);
      const enough = inPossession.enoughEvidence && outOfPossession.enoughEvidence;
      const comparison = !enough ? 'insufficient_evidence' :
        inPossession.dominantFormation === outOfPossession.dominantFormation ? 'same_dominant_shape' : 'different_dominant_shapes';
      return {
        team: String(team?.team || ''),
        teamLabel: String(team?.teamLabel || team?.team || 'Unlabelled team'),
        inPossession,
        outOfPossession,
        comparison,
        comparisonReady: enough
      };
    });
    return {
      minSamplesPerPhase,
      minDominantShare,
      teams,
      comparisonReadyTeams: teams.filter(team => team.comparisonReady).length,
      insufficientTeams: teams.filter(team => !team.comparisonReady).length,
      note: 'Only explicit or repeated-estimate possession phases with a valid sampled formation are compared. Estimated phases remain labelled as estimates; phase-not-confirmed samples are excluded. A dominant shape must account for at least the configured share of phase samples.'
    };
  }

  const api = Object.freeze({ phaseKind, compareFormationsByPossession });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SoccerVideoPhaseComparison = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
