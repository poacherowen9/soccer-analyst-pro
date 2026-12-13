'use strict';

(function (root) {
  const PITCH_WIDTH_METERS = 68;
  const PITCH_LENGTH_METERS = 105;
  const median = values => {
    if (!values.length) return null;
    const sorted = values.slice().sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  };
  const validPoint = point => point && Number.isFinite(Number(point.x)) &&
    Number.isFinite(Number(point.y)) && Number(point.x) >= 0 && Number(point.x) <= 100 &&
    Number(point.y) >= 0 && Number(point.y) <= 100;
  function phaseForTeam(frame, team) {
    const possessionTeam = frame.possessionPhaseTeam || (frame.possessionSource === 'explicit' ? frame.possessionTeam : '');
    const status = frame.possessionPhaseStatus;
    if (possessionTeam !== 'ours' && possessionTeam !== 'opp') return null;
    const explicit = frame.possessionSource === 'explicit' && status === 'explicit';
    const estimated = frame.possessionSource === 'ball-proximity-estimate' && status === 'repeated-proximity-estimate';
    if (!explicit && !estimated) return null;
    const inPossession = team === possessionTeam;
    return { phase: inPossession ? 'in' : 'out', evidence: explicit ? 'explicit' : 'estimated' };
  }
  function summarizeTacticalPatterns(frames, options = {}) {
    const minPlayers = options.minPlayers ?? 7;
    const minSamples = options.minSamples ?? 3;
    const consistency = options.consistency ?? 0.6;
    if (!Number.isSafeInteger(minPlayers) || minPlayers < 5 || minPlayers > 11) {
      throw new RangeError('minPlayers must be an integer from 5 to 11');
    }
    if (!Number.isSafeInteger(minSamples) || minSamples < 1 || minSamples > 1000) {
      throw new RangeError('minSamples must be an integer from 1 to 1000');
    }
    if (typeof consistency !== 'number' || !Number.isFinite(consistency) || consistency <= 0.5 || consistency > 1) {
      throw new RangeError('consistency must be greater than 0.5 and at most 1');
    }
    const buckets = {
      ours: { in: [], out: [] },
      opp: { in: [], out: [] }
    };
    const seenTimestamps = {
      ours: { in: new Set(), out: new Set() },
      opp: { in: new Set(), out: new Set() }
    };
    (Array.isArray(frames) ? frames : []).forEach(frame => {
      if (!frame || !Number.isFinite(Number(frame.timestamp)) || Number(frame.timestamp) < 0 || !validPoint(frame.ball)) return;
      ['ours', 'opp'].forEach(team => {
        const phase = phaseForTeam(frame, team);
        if (!phase) return;
        const timestampKey = String(Number(frame.timestamp));
        if (seenTimestamps[team][phase.phase].has(timestampKey)) return;
        seenTimestamps[team][phase.phase].add(timestampKey);
        const seen = new Set();
        const players = (Array.isArray(frame.players) ? frame.players : []).filter(player => {
          if (player.side !== team || !validPoint(player)) return false;
          const id = player.id == null ? '' : String(player.id).trim();
          if (id && seen.has(id)) return false;
          if (id) seen.add(id);
          return true;
        });
        if (players.length < minPlayers) return;
        const xs = players.map(p => Number(p.x)), ys = players.map(p => Number(p.y));
        const cx = xs.reduce((a, b) => a + b, 0) / xs.length;
        const cy = ys.reduce((a, b) => a + b, 0) / ys.length;
        const ball = { x: Number(frame.ball.x), y: Number(frame.ball.y) };
        const metres = (a, b) => Math.hypot((a.x - b.x) * PITCH_WIDTH_METERS / 100,
          (a.y - b.y) * PITCH_LENGTH_METERS / 100);
        const ballDistances = players.map(player => metres(player, ball));
        const nearestNeighbours = players.map((player, index) => Math.min(...players
          .filter((_, other) => other !== index).map(other => metres(player, other))));
        buckets[team][phase.phase].push({
          timestamp: Number(frame.timestamp),
          evidence: phase.evidence,
          widthMeters: (Math.max(...xs) - Math.min(...xs)) * PITCH_WIDTH_METERS / 100,
          depthMeters: (Math.max(...ys) - Math.min(...ys)) * PITCH_LENGTH_METERS / 100,
          spreadMeters: players.reduce((sum, player) => sum + metres(player, { x: cx, y: cy }), 0) / players.length,
          nearestPlayerToBallMeters: Math.min(...ballDistances),
          playersWithin12mOfBall: ballDistances.filter(distance => distance <= 12).length,
          meanNearestTeammateMeters: nearestNeighbours.reduce((sum, distance) => sum + distance, 0) / nearestNeighbours.length
        });
      });
    });
    const teams = ['ours', 'opp'].map(team => {
      const phases = {};
      ['in', 'out'].forEach(phase => {
        const samples = buckets[team][phase];
        const values = key => samples.map(sample => sample[key]);
        const medians = {
          widthMeters: median(values('widthMeters')),
          depthMeters: median(values('depthMeters')),
          spreadMeters: median(values('spreadMeters')),
          nearestPlayerToBallMeters: median(values('nearestPlayerToBallMeters')),
          playersWithin12mOfBall: median(values('playersWithin12mOfBall')),
          meanNearestTeammateMeters: median(values('meanNearestTeammateMeters'))
        };
        const cues = [];
        const addCue = (id, label, predicate, explanation) => {
          const count = samples.filter(predicate).length;
          const share = samples.length ? count / samples.length : 0;
          cues.push({ id, label, qualifyingSamples: count, share, explanation,
            status: samples.length >= minSamples && share >= consistency ? 'repeated_cue' :
              samples.length < minSamples ? 'insufficient_samples' : 'not_consistent' });
        };
        if (phase === 'in') {
          addCue('wide_attacking_shape', 'Wide in-possession shape',
            sample => sample.widthMeters >= 42, 'Team width was at least 42 metres.');
          addCue('near_ball_support', 'Multiple players near the ball',
            sample => sample.playersWithin12mOfBall >= 3, 'At least three tracked teammates were within 12 metres of the ball.');
        } else {
          addCue('compact_defensive_shape', 'Compact out-of-possession shape',
            sample => sample.widthMeters <= 35 && sample.depthMeters <= 35,
            'Team width and depth were each no more than 35 metres.');
          addCue('defensive_ball_proximity', 'Defensive proximity to the ball',
            sample => sample.nearestPlayerToBallMeters <= 8,
            'At least one tracked defender was within 8 metres of the ball. This alone does not establish a press or pressing trigger.');
        }
        phases[phase] = {
          sampleCount: samples.length,
          explicitSamples: samples.filter(sample => sample.evidence === 'explicit').length,
          estimatedSamples: samples.filter(sample => sample.evidence === 'estimated').length,
          metrics: medians,
          cues
        };
      });
      return { team, teamLabel: team === 'ours' ? 'Our team' : 'Opponent', phases };
    });
    return {
      minPlayers, minSamples, consistency,
      teams,
      note: 'These are geometric cues from calibrated sampled positions, not verified tactical actions. Only explicit or repeated-estimate possession phases are included. Missing ball positions, unclassified teams, and frames below the player threshold are excluded.'
    };
  }
  const api = Object.freeze({ summarizeTacticalPatterns });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SoccerVideoTacticalPatterns = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
