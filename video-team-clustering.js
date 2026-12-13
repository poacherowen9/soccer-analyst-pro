'use strict';

(function (root) {
  function validDescriptor(value) {
    return Array.isArray(value) && value.length === 12 &&
      value.every(item => Number.isFinite(item) && item >= 0 && item <= 1) &&
      Math.abs(value.reduce((sum, item) => sum + item, 0) - 1) <= 0.001;
  }
  function distance(a, b) {
    if (!validDescriptor(a) || !validDescriptor(b)) return null;
    const coefficient = a.reduce((sum, value, index) => sum + Math.sqrt(value * b[index]), 0);
    return Math.sqrt(Math.max(0, 1 - Math.min(1, coefficient)));
  }
  function medoidDescriptor(tracks) {
    const values = tracks.map(track => track.appearance).filter(validDescriptor);
    if (!values.length) return null;
    let best = values[0], bestCost = Infinity;
    values.forEach(candidate => {
      const cost = values.reduce((sum, other) => sum + (candidate === other ? 0 : distance(candidate, other)), 0);
      if (cost < bestCost) { best = candidate; bestCost = cost; }
    });
    return best.slice();
  }
  function clusterAppearanceTeams(input, options = {}) {
    const minTracklets = options.minTracklets ?? 4;
    const minClusterSize = options.minClusterSize ?? 2;
    const minCentroidSeparation = options.minCentroidSeparation ?? 0.25;
    const minAssignmentMargin = options.minAssignmentMargin ?? 0.04;
    const maxWithinClusterDistance = options.maxWithinClusterDistance ?? 0.45;
    for (const [name, value, min, max] of [
      ['minTracklets', minTracklets, 2, 5000],
      ['minClusterSize', minClusterSize, 1, 2500],
      ['minCentroidSeparation', minCentroidSeparation, 0, 1],
      ['minAssignmentMargin', minAssignmentMargin, 0, 1],
      ['maxWithinClusterDistance', maxWithinClusterDistance, 0, 1]
    ]) {
      if (!Number.isFinite(value) || value < min || value > max || (name === 'minTracklets' || name === 'minClusterSize') && !Number.isInteger(value)) {
        throw new RangeError('Invalid ' + name);
      }
    }
    const tracks = (Array.isArray(input) ? input : []).filter(track =>
      track && typeof track.id === 'string' && Number(track.observations) >= 2 && validDescriptor(track.appearance));
    if (tracks.length < minTracklets) return { status: 'insufficient_evidence', reason: 'At least ' + minTracklets + ' tracklets with two or more observations and valid appearance samples are required.', eligibleTracklets: tracks.length, assignments: [], ambiguousTrackIds: [] };

    let seedA = 0, seedB = 1, farthest = -1;
    for (let i = 0; i < tracks.length; i++) for (let j = i + 1; j < tracks.length; j++) {
      const separation = distance(tracks[i].appearance, tracks[j].appearance);
      if (separation > farthest) { farthest = separation; seedA = i; seedB = j; }
    }
    if (farthest < minCentroidSeparation) {
      return { status: 'insufficient_separation', reason: 'The sampled shirt-colour signatures are too similar to separate two teams reliably.', eligibleTracklets: tracks.length, clusterSeparation: farthest, assignments: [], ambiguousTrackIds: [] };
    }
    let centroids = [tracks[seedA].appearance.slice(), tracks[seedB].appearance.slice()];
    let labels = Array(tracks.length).fill(-1);
    for (let iteration = 0; iteration < 12; iteration++) {
      const nextLabels = tracks.map(track => distance(track.appearance, centroids[0]) <= distance(track.appearance, centroids[1]) ? 0 : 1);
      if (nextLabels.every((value, index) => value === labels[index])) break;
      labels = nextLabels;
      centroids = [0, 1].map(cluster => medoidDescriptor(tracks.filter((_, index) => labels[index] === cluster)));
      if (centroids.some(value => !value)) {
        return { status: 'insufficient_cluster_support', reason: 'Two distinct supported shirt-colour groups could not be formed.', eligibleTracklets: tracks.length, assignments: [], ambiguousTrackIds: [] };
      }
    }
    const clusterCounts = [labels.filter(label => label === 0).length, labels.filter(label => label === 1).length];
    if (clusterCounts.some(count => count < minClusterSize)) {
      return { status: 'insufficient_cluster_support', reason: 'Each proposed team group needs at least ' + minClusterSize + ' supporting tracklets.', eligibleTracklets: tracks.length, clusterCounts, assignments: [], ambiguousTrackIds: [] };
    }
    const separation = distance(centroids[0], centroids[1]);
    if (separation < minCentroidSeparation) {
      return { status: 'insufficient_separation', reason: 'The two proposed shirt-colour groups are not sufficiently distinct.', eligibleTracklets: tracks.length, clusterSeparation: separation, clusterCounts, assignments: [], ambiguousTrackIds: [] };
    }
    const assignments = [], ambiguousTrackIds = [];
    tracks.forEach((track, index) => {
      const distances = centroids.map(centroid => distance(track.appearance, centroid));
      const cluster = distances[0] <= distances[1] ? 0 : 1;
      const best = distances[cluster], second = distances[1 - cluster];
      if (best > maxWithinClusterDistance || second - best < minAssignmentMargin) {
        ambiguousTrackIds.push(track.id);
        return;
      }
      assignments.push({ trackletId: track.id, cluster: cluster === 0 ? 'A' : 'B', distance: Number(best.toFixed(4)), margin: Number((second - best).toFixed(4)) });
    });
    const confidentCounts = {
      A: assignments.filter(item => item.cluster === 'A').length,
      B: assignments.filter(item => item.cluster === 'B').length
    };
    if (confidentCounts.A < minClusterSize || confidentCounts.B < minClusterSize) {
      return { status: 'insufficient_cluster_support', reason: 'Too few tracklets remain confidently assigned to both shirt-colour groups after ambiguous samples are withheld.', eligibleTracklets: tracks.length, clusterCounts: confidentCounts, assignments: [], ambiguousTrackIds };
    }
    return {
      status: 'suggestions_available',
      reason: 'Two provisional appearance groups were found. The coach must choose which group is our team and review every suggestion.',
      eligibleTracklets: tracks.length,
      clusterSeparation: Number(separation.toFixed(4)),
      clusterCounts: confidentCounts,
      assignments,
      ambiguousTrackIds
    };
  }

  function buildTeamAssignments(result, ourCluster, existingTeams = {}, existingSources = {}) {
    if (!result || result.status !== 'suggestions_available' || !['A', 'B'].includes(ourCluster)) {
      throw new TypeError('A valid appearance grouping and selected home cluster are required');
    }
    const teams = { ...existingTeams }, sources = { ...existingSources }, applied = [], preservedCoachLabels = [];
    result.assignments.forEach(item => {
      if (sources[item.trackletId] === 'coach') {
        preservedCoachLabels.push(item.trackletId);
        return;
      }
      teams[item.trackletId] = item.cluster === ourCluster ? 'ours' : 'opp';
      sources[item.trackletId] = 'appearance-suggestion';
      applied.push(item.trackletId);
    });
    return { teams, sources, applied, preservedCoachLabels };
  }

  const api = Object.freeze({ clusterAppearanceTeams, buildTeamAssignments, appearanceDistance: distance, validDescriptor });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SoccerVideoTeamClustering = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
