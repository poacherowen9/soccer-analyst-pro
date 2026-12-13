'use strict';

(function (root) {
  const DEFAULT_MAX_GAP_SECONDS = 4.05;

  function summarizeStableFormationRuns(observations, options = {}) {
    const maxGap = options.maxSampleGapSeconds ?? DEFAULT_MAX_GAP_SECONDS;
    if (!Number.isFinite(maxGap) || maxGap <= 0 || maxGap > 30) {
      throw new RangeError('maxSampleGapSeconds must be greater than zero and no more than 30');
    }
    const ordered = (Array.isArray(observations) ? observations : [])
      .filter(item => item && Number.isFinite(item.timestamp) && item.timestamp >= 0 &&
        typeof item.phase === 'string' && item.phase.length > 0)
      .slice()
      .sort((a, b) => a.timestamp - b.timestamp);
    const runs = [];
    let current = [];
    function flush() {
      if (current.length) runs.push(current);
      current = [];
    }
    ordered.forEach(item => {
      const last = current[current.length - 1];
      if (!item.formation) { flush(); return; }
      const gap = last ? item.timestamp - last.timestamp : null;
      if (!last || last.phase !== item.phase || last.formation !== item.formation ||
          !Number.isFinite(gap) || gap <= 0 || gap > maxGap) {
        flush();
        current = [item];
      } else current.push(item);
    });
    flush();

    const stable = runs.filter(run => run.length >= 3);
    const details = stable.map(run => {
      const gaps = run.slice(1).map((item, index) => item.timestamp - run[index].timestamp);
      return {
        phase: run[0].phase,
        formation: run[0].formation,
        frames: run.length,
        start: run[0].timestamp,
        end: run[run.length - 1].timestamp,
        durationSeconds: run[run.length - 1].timestamp - run[0].timestamp,
        maxSampleGapSeconds: gaps.length ? Math.max(...gaps) : 0,
        frameIndices: run.map(item => item.frameIndex).filter(Number.isInteger)
      };
    });
    const sustained = details.filter(run => run.durationSeconds >= 30);
    const observedGaps = ordered.slice(1).map((item, index) => item.timestamp - ordered[index].timestamp)
      .filter(gap => Number.isFinite(gap) && gap > 0);
    return {
      stableFrames: stable.reduce((sum, run) => sum + run.length, 0),
      episodes: stable.length,
      transientFrames: runs.filter(run => run.length < 3).reduce((sum, run) => sum + run.length, 0),
      runs: details,
      sustainedEpisodes: sustained.length,
      sustainedFrames: sustained.reduce((sum, run) => sum + run.frames, 0),
      sustainedRuns: sustained,
      maxSampleGapSeconds: observedGaps.length ? Math.max(...observedGaps) : null,
      maxGapThresholdSeconds: maxGap,
      cadenceCompatible: observedGaps.length > 0 && observedGaps.every(gap => gap <= maxGap)
    };
  }

  const api = Object.freeze({ DEFAULT_MAX_GAP_SECONDS, summarizeStableFormationRuns });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SoccerVideoFormationStability = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
