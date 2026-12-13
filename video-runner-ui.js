'use strict';

(function () {
  const byId = id => document.getElementById(id);
  const fileInput = byId('file');
  const video = byId('vid');
  const runButton = byId('runFullMatchRunner');
  const pauseButton = byId('pauseFullMatchRunner');
  const cancelButton = byId('cancelFullMatchRunner');
  const clearButton = byId('clearFullMatchRunnerData');
  const prepareFormationButton = byId('prepareFullMatchFormationReview');
  const analyzeFormationButton = byId('analyzeFullMatchFormations');
  const downloadFormationReportButton = byId('downloadFullMatchFormationReport');
  const formationStatus = byId('fullMatchFormationStatus');
  const formationAssignments = byId('fullMatchFormationAssignments');
  const status = byId('fullMatchRunnerStatus');
  const results = byId('fullMatchRunnerResults');
  if (!fileInput || !video || !runButton || !pauseButton || !cancelButton || !clearButton || !prepareFormationButton || !analyzeFormationButton || !downloadFormationReportButton || !formationStatus || !formationAssignments || !status || !results) return;

  let controller = null;
  let paused = false;
  let pauseResolvers = [];
  let active = false;
  let modelLoading = false;
  let lastResult = null;
  let lastPlan = null;
  let lastVideoObjectUrl = null;
  let lastAssignmentKey = null;
  let assignmentSaveChain = Promise.resolve();
  let formationPrepared = false;
  let lastFormationAnalysis = null;

  function setStatus(message, error = false) {
    status.textContent = message;
    status.style.color = error ? 'var(--danger, #b42318)' : '';
  }
  function waitWithAbort(promise, signal) {
    if (!signal) return Promise.resolve(promise);
    if (signal.aborted) return Promise.reject(new DOMException('Analysis cancelled', 'AbortError'));
    return new Promise((resolve, reject) => {
      const onAbort = () => { signal.removeEventListener('abort', onAbort); reject(new DOMException('Analysis cancelled', 'AbortError')); };
      signal.addEventListener('abort', onAbort, { once: true });
      Promise.resolve(promise).then(value => { signal.removeEventListener('abort', onAbort); resolve(value); }, error => {
        signal.removeEventListener('abort', onAbort); reject(error);
      });
    });
  }
  function localSourceReady() {
    const file = fileInput.files && fileInput.files[0];
    const selectedObjectUrl = typeof videoObject !== 'undefined' ? videoObject : '';
    return !!file && typeof video.currentSrc === 'string' &&
      video.currentSrc.startsWith('blob:') && video.currentSrc === selectedObjectUrl && Number.isFinite(video.duration) &&
      video.duration > 0 && video.readyState >= 2;
  }
  function refreshAvailability() {
    runButton.disabled = active || modelLoading || !localSourceReady();
    prepareFormationButton.disabled = active || !lastResult || !localSourceReady() || videoObject !== lastVideoObjectUrl;
    analyzeFormationButton.disabled = !formationPrepared || !window.splPitchCalibration;
    if (!active && !fileInput.files?.length) {
      setStatus('Choose a local video file first. Embedded and remote video links are not supported by this sequential runner.');
    } else if (!active && fileInput.files?.length && !localSourceReady()) {
      setStatus('Waiting for the local video to finish loading and decode its first frame.');
    } else if (!active && localSourceReady()) {
      setStatus('Local video ready. Choose a sample interval and run the sequential analysis.');
    }
  }
  function resumePausedWork() {
    paused = false;
    pauseButton.textContent = 'Pause';
    const waiting = pauseResolvers.splice(0);
    waiting.forEach(resolve => resolve());
  }
  function waitWhilePaused() {
    if (!paused) return Promise.resolve();
    return new Promise(resolve => pauseResolvers.push(resolve));
  }
  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  function downloadSummary(result) {
    const payload = {
      format: 'soccer-performance-lab-sequential-video-summary',
      version: 1,
      exportedAt: new Date().toISOString(),
      scope: 'Sampled generic person/sports-ball detections and provisional anonymous screen-space tracklets. No roster identity, events, possession, formations or physical metrics are inferred.',
      result
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    downloadBlob(blob, 'sequential-video-analysis-summary.json');
  }
  async function downloadDetailed() {
    if (!lastResult || !lastPlan) return;
    let store = null;
    try {
      store = await window.SoccerVideoAnalysisRunner.openLocalStore();
      const blob = await window.SoccerVideoAnalysisRunner.exportRunData(store, lastResult, lastPlan, { teamAssignments: currentTeamAssignments() });
      downloadBlob(blob, 'sequential-video-analysis-detections.json');
      setStatus('Detailed sampled detections and provisional tracklet assignments exported.');
    } catch (error) {
      setStatus('Could not export detailed detections: ' + (error?.message || error), true);
    } finally {
      if (store) store.close();
    }
  }
  function escapeReportText(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
  }
  window.splEscapeReportText = escapeReportText;
  function downloadCoachOverview(result) {
    const camera = result.cameraMotionStats || {};
    const ball = result.ballTrackingStats || {};
    const trackletGradeCounts = { consistent: 0, reviewRecommended: 0, limited: 0, unclassified: 0 };
    const trackletFlagCounts = new Map();
    let trackletsWithReviewFlags = 0;
    if (Array.isArray(result.tracklets) && typeof window.splTrackletQualitySummary === 'function') {
      result.tracklets.forEach(track => {
        try {
          const quality = window.splTrackletQualitySummary(track);
          const grade = quality?.evidenceGrade;
          if (grade === 'consistent sampled detections') trackletGradeCounts.consistent++;
          else if (grade === 'review recommended') trackletGradeCounts.reviewRecommended++;
          else if (grade === 'limited evidence') trackletGradeCounts.limited++;
          else trackletGradeCounts.unclassified++;
          const flags = typeof window.splTrackletReviewFlags === 'function' ? window.splTrackletReviewFlags(quality) : [];
          if (flags.length) trackletsWithReviewFlags++;
          flags.forEach(flag => trackletFlagCounts.set(flag, (trackletFlagCounts.get(flag) || 0) + 1));
        } catch (error) {
          trackletGradeCounts.unclassified++;
        }
      });
    } else {
      trackletGradeCounts.unclassified = Array.isArray(result.tracklets) ? result.tracklets.length : 0;
    }
    const trackletEvidenceSummary = Array.isArray(result.tracklets)
      ? 'Consistent: ' + trackletGradeCounts.consistent + '; review recommended: ' + trackletGradeCounts.reviewRecommended +
        '; limited evidence: ' + trackletGradeCounts.limited + '; unclassified: ' + trackletGradeCounts.unclassified
      : 'Not available';
    const commonTrackletFlags = [...trackletFlagCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5);
    const trackletFlagSummary = commonTrackletFlags.length
      ? commonTrackletFlags.map(([flag, count]) => flag + ' (' + count + ')').join('; ')
      : 'No review flags recorded';
    const rows = [
      ['Video sample window', (result.sampleStartSeconds ?? 0) + 's to ' + (result.sampleEndSeconds ?? 0) + 's'],
      ['Sampling interval', (result.sampleIntervalSeconds ?? 'Not recorded') + ' seconds'],
      ['Processed samples', (result.processedSamples ?? 0) + ' / ' + (result.expectedSamples ?? 0)],
      ['Timestamp sources', Object.entries(result.timestampSourceCounts || {}).map(([source, count]) => source + ': ' + count).join(' • ') || 'Not recorded'],
      ['Unique decoded timestamps', result.uniqueTimestampSamples ?? 'Not recorded'],
      ['Duplicate frames skipped', result.duplicateDecodedSamples ?? 'Not recorded'],
      ['Timestamp-rejected samples', result.timestampRejectedSamples ?? 'Not recorded'],
      ['Timestamp acceptance tolerance', Number.isFinite(result.timestampToleranceUs) ? (result.timestampToleranceUs / 1000).toFixed(1) + ' ms' : 'Not recorded'],
      ['Inference coverage', Number.isFinite(result.inferenceCoverage) ? Math.round(result.inferenceCoverage * 100) + '%' : 'Not available'],
      ['Person detections', result.personDetections ?? 0],
      ['Sports-ball detections', result.ballDetections ?? 0],
      ['Anonymous person tracklets', result.trackletCount ?? (result.tracklets || []).length],
      ['Appearance-assisted person matches', result.trackingStats?.appearanceAssistedMatches ?? 0],
      ['Geometry-only person matches', result.trackingStats?.geometryOnlyMatches ?? 0],
      ['Tracklet evidence grades', trackletEvidenceSummary],
      ['Tracklets with review flags', trackletsWithReviewFlags],
      ['Most common tracklet review flags', trackletFlagSummary],
      ['Anonymous ball tracklets', result.ballTrackletCount ?? (result.ballTracklets || []).length],
      ['Accepted camera-shift estimates', (camera.accepted ?? 0) + ' / ' + (camera.attempted ?? 0)],
      ['Ambiguous ball associations', ball.ambiguousDetections ?? 'Not recorded'],
      ['Unassigned ball detections', ball.unassignedDetections ?? 'Not recorded'],
      ['Source content fingerprint (SHA-256)', /^[a-f0-9]{64}$/.test(result.sourceFingerprint || '') ? result.sourceFingerprint : 'Not available'],
      ['Processing settings signature (SHA-256)', /^[a-f0-9]{64}$/.test(result.settingsSignature || '') ? result.settingsSignature : 'Not available'],
      ['Model', result.modelVersion || 'Not recorded'],
      ['Runtime', result.runtimeVersion || 'Not recorded']
    ];
    const tableRows = rows.map(([label, value]) =>
      '<tr><th scope="row">' + escapeReportText(label) + '</th><td>' + escapeReportText(value) + '</td></tr>'
    ).join('');
    const qualityNotes = [];
    const coverage = Number(result.inferenceCoverage);
    if (Number.isFinite(coverage) && coverage < 0.9) {
      qualityNotes.push('Inference coverage is below 90%. Interpret all downstream summaries cautiously.');
    }
    const cameraAttempts = Number(camera.attempted) || 0;
    const cameraAccepted = Number(camera.accepted) || 0;
    if (cameraAttempts > 0 && cameraAccepted / cameraAttempts < 0.5) {
      qualityNotes.push('Fewer than half of attempted camera-shift estimates were accepted. Camera movement may reduce track continuity.');
    }
    if (Number(result.sampleIntervalSeconds) > 1) {
      qualityNotes.push('Sampling interval exceeds one second. Fast actions and brief player movements may be missed.');
    }
    if (Number(result.processedSamples) < Number(result.expectedSamples)) {
      qualityNotes.push('Not all planned samples were processed. This report covers only the successfully processed samples.');
    }
    if (Number(result.timestampRejectedSamples) > 0) {
      qualityNotes.push('One or more decoded samples were rejected because their timestamps were invalid or non-increasing. Temporal coverage may be incomplete.');
    }
    if (Number(result.duplicateDecodedSamples) > 0) {
      qualityNotes.push('Duplicate decoded frames were skipped to avoid counting the same timestamp more than once.');
    }
    if (!(Number(result.trackletCount) > 0)) {
      qualityNotes.push('No anonymous person tracklets were produced. Player-level review is unavailable for this run.');
    }
    const qualitySection = '<h2>Data-quality checks</h2>' +
      (qualityNotes.length
        ? '<ul>' + qualityNotes.map(note => '<li>' + escapeReportText(note) + '</li>').join('') + '</ul>'
        : '<p>No threshold-based processing warnings were triggered.</p>') +
      '<p>These checks do not establish complete tracking or tactical accuracy.</p>';
    const formation = lastFormationAnalysis;
    const formationShapes = Array.isArray(formation?.teamShapes) ? formation.teamShapes : [];
    const formationRows = formationShapes.map(shape => '<tr><td>' + escapeReportText(shape.teamLabel || shape.team || 'Unlabelled team') +
      '</td><td>' + escapeReportText(shape.phase || 'Phase not confirmed') +
      '</td><td>' + escapeReportText(shape.formation || 'Not available') +
      '</td><td>' + escapeReportText(shape.count ?? 0) + ' / ' + escapeReportText(shape.eligible ?? 0) +
      '</td><td>' + (shape.share !== null && shape.share !== undefined && Number.isFinite(Number(shape.share)) ? Number(shape.share).toFixed(1) + '%' : 'Not available') +
      '</td><td>' + escapeReportText(shape.confidence || 'Not recorded') +
      '</td><td>High ' + escapeReportText(shape.evidence?.High ?? 0) + ', Moderate ' + escapeReportText(shape.evidence?.Moderate ?? 0) + ', Low ' + escapeReportText(shape.evidence?.Low ?? 0) +
      '</td><td>' + escapeReportText(shape.consistentFrames ?? 0) +
      '</td><td>' + escapeReportText(shape.consistentRuns ?? 0) + ' / ' + escapeReportText(shape.sustainedRuns ?? 0) +
      '</td><td>' + (shape.longestSustained !== null && shape.longestSustained !== undefined && Number.isFinite(Number(shape.longestSustained)) ? Number(shape.longestSustained).toFixed(1) + 's' : 'Not available') +
      '</td><td>' + (shape.largestStableGapSeconds !== null && shape.largestStableGapSeconds !== undefined && Number.isFinite(Number(shape.largestStableGapSeconds)) ? Number(shape.largestStableGapSeconds).toFixed(2) + 's' : 'Not established') +
      '</td></tr>').join('');
    const phaseComparisonRows = (formation?.phaseComparison?.teams || []).map(team => {
      const phaseCell = phase => {
        const graded = Number(phase.confidenceCounts?.High || 0) +
          Number(phase.confidenceCounts?.Moderate || 0) + Number(phase.confidenceCounts?.Low || 0);
        const confidenceCoverage = Number.isFinite(Number(phase.confidenceCoverage))
          ? (Number(phase.confidenceCoverage) * 100).toFixed(1) + '% confidence-labelled'
          : 'confidence coverage unavailable';
        const evidence = Number(phase.sampleCount || 0) + ' samples, ' + graded + ' confidence-labelled, ' +
          Number(phase.ungradedSamples || 0) + ' ungraded';
        const shapeLabel = phase.dominantFormation
          ? escapeReportText(phase.dominantFormation) + ' (' + evidence + ', ' +
            (Number(phase.dominantShare) * 100).toFixed(1) + '% dominant share, ' + escapeReportText(phase.confidence) + ')'
          : phase.leadingFormation
            ? 'No clear dominant shape; leading sample: ' + escapeReportText(phase.leadingFormation) +
              ' (' + (Number(phase.leadingShare) * 100).toFixed(1) + '% of samples; ' + evidence + ')'
            : 'Not established (' + evidence + ')';
        return shapeLabel + ' • ' + confidenceCoverage;
      };
      const comparisonLabel = team.comparison === 'different_dominant_shapes' ? 'Different dominant shapes'
        : team.comparison === 'same_dominant_shape' ? 'Same dominant shape'
        : team.inPossession.status === 'no_clear_dominant_shape' || team.outOfPossession.status === 'no_clear_dominant_shape'
          ? 'No clear dominant shape' : 'Insufficient evidence';
      return '<tr><td>' + escapeReportText(team.teamLabel || team.team) +
        '</td><td>' + phaseCell(team.inPossession) +
        '</td><td>Explicit ' + Number(team.inPossession.explicitSamples || 0) + ' · Estimated ' + Number(team.inPossession.estimatedSamples || 0) +
        '</td><td>' + phaseCell(team.outOfPossession) +
        '</td><td>Explicit ' + Number(team.outOfPossession.explicitSamples || 0) + ' · Estimated ' + Number(team.outOfPossession.estimatedSamples || 0) +
        '</td><td>' + comparisonLabel + '</td></tr>';
    }).join('');
    const phaseComparisonSection = '<h3>With-ball vs without-ball formation comparison</h3>' +
      '<p>' + escapeReportText(formation?.phaseComparison?.note || 'No phase-comparison evidence is available.') +
      ' At least ' + Number(formation?.phaseComparison?.minSamplesPerPhase ?? 3) +
      ' valid formation samples and a ' +
      (Number(formation?.phaseComparison?.minDominantShare ?? 0.6) * 100).toFixed(0) +
      '% leading-shape share are required in each phase.</p>' +
      (phaseComparisonRows
        ? '<div class="table-wrap"><table><caption>Dominant sampled shapes by possession phase</caption><thead><tr><th scope="col">Team</th><th scope="col">In possession</th><th scope="col">In-possession evidence</th><th scope="col">Out of possession</th><th scope="col">Out-of-possession evidence</th><th scope="col">Comparison</th></tr></thead><tbody>' + phaseComparisonRows + '</tbody></table></div>'
        : '<p>No explicit or repeated-estimate phase samples were available for comparison.</p>');
    const tacticalPatternRows = (formation?.tacticalPatterns?.teams || []).flatMap(team =>
      ['in', 'out'].flatMap(phase => {
        const data = team.phases?.[phase];
        if (!data) return [];
        return (data.cues || []).map(cue => '<tr><td>' + escapeReportText(team.teamLabel || team.team) +
          '</td><td>' + (phase === 'in' ? 'In possession' : 'Out of possession') +
          '</td><td>' + escapeReportText(cue.label) +
          '</td><td>' + Number(cue.qualifyingSamples || 0) + ' / ' + Number(data.sampleCount || 0) +
          ' (' + (Number(cue.share || 0) * 100).toFixed(1) + '%)' +
          '</td><td>' + escapeReportText(String(cue.status || 'not assessed').replace(/_/g, ' ')) +
          '</td><td>' + escapeReportText(cue.explanation || '') + '</td></tr>');
      })
    ).join('');
    const tacticalPhaseMetricRows = (formation?.tacticalPatterns?.teams || []).flatMap(team =>
      ['in', 'out'].map(phase => {
        const data = team.phases?.[phase];
        const metrics = data?.metrics || {};
        const metric = value => value === null || value === undefined || !Number.isFinite(Number(value))
          ? 'Not available' : Number(value).toFixed(1);
        return '<tr><td>' + escapeReportText(team.teamLabel || team.team) +
          '</td><td>' + (phase === 'in' ? 'In possession' : 'Out of possession') +
          '</td><td>' + Number(data?.sampleCount || 0) +
          '</td><td>' + Number(data?.explicitSamples || 0) + ' / ' + Number(data?.estimatedSamples || 0) +
          '</td><td>' + metric(metrics.widthMeters) +
          '</td><td>' + metric(metrics.depthMeters) +
          '</td><td>' + metric(metrics.spreadMeters) +
          '</td><td>' + metric(metrics.nearestPlayerToBallMeters) +
          '</td><td>' + metric(metrics.playersWithin12mOfBall) + '</td></tr>';
      })
    ).join('');
    const tacticalPatternSection = '<h3>Repeated tactical shape cues</h3>' +
      '<p>' + escapeReportText(formation?.tacticalPatterns?.note || 'No tactical cue evidence is available.') +
      ' A cue requires at least ' + Number(formation?.tacticalPatterns?.minSamples ?? 3) +
      ' eligible samples and consistency in ' +
      (Number(formation?.tacticalPatterns?.consistency ?? 0.6) * 100).toFixed(0) +
      '% of the phase observations. Distances are approximate pitch metres.</p>' +
      '<div class="table-wrap"><table><caption>Median team shape and ball-proximity metrics</caption><thead><tr><th scope="col">Team</th><th scope="col">Phase</th><th scope="col">Eligible samples</th><th scope="col">Explicit / estimated</th><th scope="col">Width (m)</th><th scope="col">Depth (m)</th><th scope="col">Spread (m)</th><th scope="col">Nearest player to ball (m)</th><th scope="col">Players within 12m</th></tr></thead><tbody>' + tacticalPhaseMetricRows + '</tbody></table></div>' +
      (tacticalPatternRows
        ? '<div class="table-wrap"><table><caption>Geometric cues from calibrated sampled positions</caption><thead><tr><th scope="col">Team</th><th scope="col">Phase</th><th scope="col">Cue</th><th scope="col">Qualifying samples</th><th scope="col">Evidence status</th><th scope="col">Definition</th></tr></thead><tbody>' + tacticalPatternRows + '</tbody></table></div>'
        : '<p>No eligible phase samples are available for tactical shape cues.</p>');
    const formationTimelineRows = (formation?.teamTimelines || []).flatMap(team =>
      (team.samples || []).map(sample => ({ ...sample, teamLabel: team.teamLabel || team.team || 'Unlabelled team' }))
    ).sort((a, b) => Number(a.timestamp) - Number(b.timestamp) || String(a.teamLabel).localeCompare(String(b.teamLabel)))
      .map(sample => '<tr><td>' + escapeReportText(Number.isFinite(Number(sample.timestamp)) ? Number(sample.timestamp).toFixed(2) + 's' : 'Not available') +
        '</td><td>' + escapeReportText(sample.teamLabel) +
        '</td><td>' + escapeReportText(sample.phase || 'Phase not confirmed') +
        '</td><td>' + escapeReportText(sample.formation || 'Not established') +
        '</td><td>' + escapeReportText(sample.confidence || 'Not recorded') +
        '</td><td>' + escapeReportText(sample.temporalEvidenceStatus || 'Not established') + '</td></tr>').join('');
    const formationTimelineSection = '<h3>Formation timeline by sample</h3>' +
      (formationTimelineRows
        ? '<div class="table-wrap"><table><caption>Timestamped team shape observations</caption><thead><tr><th scope="col">Sample time</th><th scope="col">Team</th><th scope="col">Possession phase</th><th scope="col">Estimated shape</th><th scope="col">Geometry confidence</th><th scope="col">Temporal evidence</th></tr></thead><tbody>' + formationTimelineRows + '</tbody></table></div>'
        : '<p>No timestamped formation samples were available.</p>');
    const formationCadenceCaution = formation?.temporalCadence && formation.temporalCadence.compatible === false
      ? '<p><strong>Sampling cadence caution:</strong> the largest observed sample gap exceeds the stable-run threshold. Formation observations should be treated as isolated snapshots, not persistent team shapes.</p>'
      : '';
    const formationTemporalCaution = Number(formation?.frameCount) < 5
      ? '<p><strong>Temporal evidence caution:</strong> Only ' + escapeReportText(formation.frameCount ?? 0) +
        ' sampled frames were reviewed. Temporal persistence is not established; even a high geometry confidence grade describes spatial fit, not tactical certainty.</p>'
      : '';
    const formationSection = formation
      ? '<h2>Coach-assisted formation review</h2><p>Reviewed ' +
        escapeReportText(formation.frameCount ?? 0) + ' sampled frames and identified ' +
        escapeReportText(formationShapes.length) +
        ' team/phase shape pattern(s). These are sample-based geometric observations, not a definitive tactical verdict.</p>' +
        formationTemporalCaution + formationCadenceCaution +
        '<p>Sampling cadence: largest observed gap ' +
        (formation.temporalCadence?.maxSampleGapSeconds !== null && formation.temporalCadence?.maxSampleGapSeconds !== undefined
          ? Number(formation.temporalCadence.maxSampleGapSeconds).toFixed(2) + ' seconds'
          : 'not available') + '; stable-run gap threshold ' +
        Number(formation.temporalCadence?.thresholdSeconds ?? 4.05).toFixed(2) +
        ' seconds. Cadence compatible: ' + (formation.temporalCadence?.compatible ? 'yes' : 'no') +
        '. A stable run requires at least three same-phase, same-shape samples inside that gap threshold.</p>' +
        '<p>Possession evidence: explicit labels ' + escapeReportText(formation.explicitFrames ?? 0) + ', repeated proximity-estimated phase samples ' + escapeReportText(formation.phaseEstimated ?? 0) + ', isolated estimates ' + escapeReportText(formation.singleEstimateFrames ?? 0) + ', contested samples ' + escapeReportText(formation.contestedFrames ?? 0) + ', and otherwise unconfirmed samples ' + escapeReportText(formation.unconfirmedFrames ?? 0) + '.</p>' +
        (formationRows ? '<div class="table-wrap"><table class="formation-table"><caption>Coach-reviewed sample-based formation evidence</caption><thead><tr><th scope="col">Team</th><th scope="col">Possession phase</th><th scope="col">Estimated shape</th><th scope="col">Shape samples / eligible</th><th scope="col">Sample share</th><th scope="col">Geometry confidence</th><th scope="col">Evidence grades</th><th scope="col">Consistent frames</th><th scope="col">Consistent / sustained runs</th><th scope="col">Longest sustained run</th><th scope="col">Largest gap within stable run</th></tr></thead><tbody>' + formationRows + '</tbody></table></div>' : '<p>No valid 11-player shape patterns were recorded.</p>')
        + phaseComparisonSection
        + tacticalPatternSection
        + formationTimelineSection
      : '<h2>Formation review</h2><p>Not completed. Run the coach-assisted formation review and calibrate the pitch to add this section.</p>';
    const html = '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1"><title>Full-match sampled analysis report</title>' +
      '<style>body{font:16px/1.5 system-ui,sans-serif;max-width:900px;margin:40px auto;padding:0 20px;color:#17212b}' +
      'h1,h2{line-height:1.2}table{border-collapse:collapse;width:100%;margin:20px 0}th,td{text-align:left;padding:10px;border-bottom:1px solid #d8dee5}' +
      'th{background:#f5f7f9}th[scope="row"]{width:42%}.table-wrap{max-width:100%;overflow-x:auto}.formation-table{min-width:760px}.notice{padding:14px;background:#f5f7f9;border-left:4px solid #64748b}' +
      'small{color:#52606d}</style></head><body><h1>Full-match sampled analysis report</h1>' +
      '<p><small>Generated ' + escapeReportText(new Date().toLocaleString()) +
      ' • Browser-local analysis • Experimental sampled evidence</small></p>' +
      '<h2>Match processing overview</h2><table><caption>Sampled video processing metrics</caption><tbody>' + tableRows + '</tbody></table>' + qualitySection + formationSection +
      '<h2>Interpretation and limitations</h2><div class="notice"><p>This report summarizes sampled detections and provisional anonymous tracklets. It does not establish player identities, complete player tracking, verified ball trajectories, passes, shots, tackles, possession, or physical distance and speed.</p>' +
      '<p>Camera-motion values are low-resolution global-translation estimates only. Rotation, zoom, perspective, and residual movement may remain. Generic person and sports-ball detectors can miss distant, occluded, or visually ambiguous objects.</p>' +
      '<p>Upper-body colour histograms are weak association cues that may be affected by lighting, shadows, occlusion, camera quality or similar kits. They do not establish player identity, team membership or tactical role.</p><p>Use tracklet IDs as review references, not player identities. Formation conclusions require coach-entered team/role labels and pitch calibration, and remain sample-based estimates.</p></div>' +
      '<p>Original video and analysis data remain in the user\'s browser. This exported report contains summary metrics only.</p></body></html>';
    downloadBlob(new Blob([html], { type: 'text/html;charset=utf-8' }), 'full-match-sampled-analysis-report.html');
  }

  function renderResult(result) {
    results.replaceChildren();
    const rows = [
      ['Sample interval', result.sampleIntervalSeconds + ' seconds'],
      ['Sample window', result.sampleStartSeconds + 's to ' + result.sampleEndSeconds + 's'],
      ['Processed samples', result.processedSamples + ' / ' + result.expectedSamples],
      ['Inference coverage', Math.round(result.inferenceCoverage * 100) + '%'],
      ['Timestamp sources', Object.entries(result.timestampSourceCounts || {}).map(([source, count]) => source + ': ' + count).join(' • ') || 'Not available'],
      ['Unique decoded timestamps', result.uniqueTimestampSamples],
      ['Duplicate frames skipped', result.duplicateDecodedSamples],
      ['Timestamp-rejected samples', result.timestampRejectedSamples],
      ['Person detections', result.personDetections],
      ['Sports-ball detections', result.ballDetections],
      ['Anonymous person tracklets', result.trackletCount],
      ['Anonymous ball tracklets', result.ballTrackletCount],
      ['Ball tracking evidence', result.ballTrackingStatus === 'provisional_anonymous_screen_space_ball_tracklets' ? 'Provisional screen-space only, 1-second sampling' : 'Not attempted: sampling interval too wide'],
      ['Camera motion compensation', result.cameraMotionStats?.accepted + ' / ' + result.cameraMotionStats?.attempted + ' accepted low-resolution shifts'],
      ['Ambiguous ball associations', result.ballTrackingStats?.ambiguousDetections ?? 0],
      ['Unassigned ball detections', result.ballTrackingStats?.unassignedDetections ?? 0],
      ['Tracklet evidence', 'Provisional screen-space only'],
      ['Roster identity', 'Not established'],
      ['Physical distance / speed', 'Not available']
    ];
    const table = document.createElement('table');
    table.className = 'data-table';
    rows.forEach(([label, value]) => {
      const row = document.createElement('tr');
      const heading = document.createElement('th');
      const cell = document.createElement('td');
      heading.textContent = label;
      cell.textContent = String(value);
      row.append(heading, cell);
      table.appendChild(row);
    });
    results.appendChild(table);
    if (Array.isArray(result.tracklets) && result.tracklets.length) {
      const heading = document.createElement('h4');
      heading.className = 'title';
      heading.textContent = 'Provisional anonymous tracklets';
      results.appendChild(heading);
      const list = document.createElement('ul');
      result.tracklets.slice(0, 200).forEach(track => {
        const item = document.createElement('li');
        const summary = document.createElement('span');
        summary.textContent = track.id + ' • ' + track.observations + ' sampled observation(s) • ' +
          Number(track.durationSeconds || 0).toFixed(1) + ' seconds observed • identity unassigned ';
        const reviewButton = document.createElement('button');
        reviewButton.type = 'button';
        reviewButton.className = 'btn';
        reviewButton.textContent = 'View first appearance';
        reviewButton.addEventListener('click', async () => {
          if (!localSourceReady() || videoObject !== lastVideoObjectUrl) {
            setStatus('Reload the original local video file before reviewing this tracklet.', true);
            return;
          }
          try {
            video.pause();
            const timing = await window.SoccerVideoAnalysisRunner.seekVideo(video, track.firstTimestampSeconds);
            setStatus('Showing ' + track.id + ' first appearance at ' + timing.actualTime.toFixed(3) + ' seconds. Review visually; this ID is not a player identity.');
          } catch (error) {
            setStatus('Could not seek to tracklet appearance: ' + (error?.message || error), true);
          }
        });
        item.append(summary, reviewButton);
        list.appendChild(item);
      });
      results.appendChild(list);
      if (result.tracklets.length > 200) {
        const more = document.createElement('p');
        more.className = 'hint';
        more.textContent = 'Showing first 200 of ' + result.tracklets.length + ' tracklets. The summary JSON export contains all tracklets.';
        results.appendChild(more);
      }
    }
    if (Array.isArray(result.ballTracklets) && result.ballTracklets.length) {
      const heading = document.createElement('h4');
      heading.className = 'title';
      heading.textContent = 'Provisional anonymous ball tracklets';
      results.appendChild(heading);
      const list = document.createElement('ul');
      result.ballTracklets.slice(0, 100).forEach(track => {
        const item = document.createElement('li');
        const summary = document.createElement('span');
        summary.textContent = track.id + ' • ' + track.observations + ' sampled ball observation(s) • ' +
          Number(track.durationSeconds || 0).toFixed(1) + ' seconds observed • anonymous only ';
        const reviewButton = document.createElement('button');
        reviewButton.type = 'button';
        reviewButton.className = 'btn';
        reviewButton.textContent = 'View ball first appearance';
        reviewButton.addEventListener('click', async () => {
          if (!localSourceReady() || videoObject !== lastVideoObjectUrl) {
            setStatus('Reload the original local video file before reviewing this ball tracklet.', true);
            return;
          }
          try {
            video.pause();
            const timing = await window.SoccerVideoAnalysisRunner.seekVideo(video, track.firstTimestampSeconds);
            setStatus('Showing ' + track.id + ' first ball appearance at ' + timing.actualTime.toFixed(3) + ' seconds. Review visually; this ID is not a verified ball path.');
          } catch (error) {
            setStatus('Could not seek to ball appearance: ' + (error?.message || error), true);
          }
        });
        item.append(summary, reviewButton);
        list.appendChild(item);
      });
      results.appendChild(list);
      if (result.ballTracklets.length > 100) {
        const more = document.createElement('p');
        more.className = 'hint';
        more.textContent = 'Showing first 100 of ' + result.ballTracklets.length + ' ball tracklets. The summary JSON export contains all ball tracklets.';
        results.appendChild(more);
      }
    }
    const note = document.createElement('p');
    note.className = 'hint';
    note.textContent = 'This is a sampled review aid, not a complete match report. Generic COCO detections can miss distant or occluded players and balls. Tracklet IDs are provisional and must not be treated as player identities. No passes, shots, tackles, possession phases or formations are automatically verified.';
    results.appendChild(note);
    const exportButton = document.createElement('button');
    exportButton.type = 'button';
    exportButton.className = 'btn';
    exportButton.textContent = 'Download summary JSON';
    exportButton.addEventListener('click', () => downloadSummary(result));
    results.appendChild(exportButton);
    const detailedButton = document.createElement('button');
    detailedButton.type = 'button';
    detailedButton.className = 'btn';
    detailedButton.textContent = 'Download detailed sampled detections';
    detailedButton.addEventListener('click', downloadDetailed);
    results.appendChild(detailedButton);
    const coachReportButton = document.createElement('button');
    coachReportButton.type = 'button';
    coachReportButton.className = 'btn';
    coachReportButton.textContent = 'Download readable match report';
    coachReportButton.addEventListener('click', () => downloadCoachOverview(result));
    results.appendChild(coachReportButton);
  }

  function formationAssignmentKey() {
    return lastResult ? 'formation-assignments:' + lastResult.sourceFingerprint + ':' + lastResult.settingsSignature : null;
  }
  function currentTeamAssignments() {
    return {
      teams: window.splTrackletTeams || {},
      roles: window.splTrackletRoles || {},
      labels: window.splTrackletCustomLabels || {},
      players: window.splTrackletAssignments || {},
      teamSources: window.splTrackletTeamSources || {}
    };
  }
  function saveFormationAssignments() {
    if (!lastResult) return Promise.resolve();
    const sourceFingerprint = lastResult.sourceFingerprint;
    const settingsSignature = lastResult.settingsSignature;
    const key = 'formation-assignments:' + sourceFingerprint + ':' + settingsSignature;
    const assignments = JSON.parse(JSON.stringify(currentTeamAssignments()));
    assignmentSaveChain = assignmentSaveChain.catch(() => {}).then(async () => {
      const store = await window.SoccerVideoAnalysisRunner.openLocalStore();
      try {
        await store.put({
          key,
          sourceFingerprint,
          settingsSignature,
          assignments
        });
      } finally { store.close(); }
    });
    return assignmentSaveChain;
  }
  window.splSaveFormationAssignments = saveFormationAssignments;
  function invalidateFormationAnalysis() {
    lastFormationAnalysis = null;
    window.splFullMatchFormationAnalysis = null;
    downloadFormationReportButton.disabled = true;
    analyzeFormationButton.disabled = !formationPrepared || !window.splPitchCalibration;
  }
  function formationReadinessSummary(tracks, teams, frameCount, calibrationReady) {
    const assignedByTeam = {
      ours: tracks.filter(track => teams[track.id] === 'ours').length,
      opp: tracks.filter(track => teams[track.id] === 'opp').length
    };
    const roles = window.splTrackletRoles || {};
    const goalkeepers = ['ours', 'opp'].filter(team =>
      tracks.some(track => teams[track.id] === team && roles[track.id] === 'goalkeeper')
    ).length;
    return [
      { label: 'Sampled frames', detail: tracks.length ? frameCount + ' frames available' : 'No usable person tracklets', ready: frameCount >= 2 },
      { label: 'Team labels', detail: 'Our team ' + assignedByTeam.ours + ' · Opponent ' + assignedByTeam.opp + ' tracklets assigned', ready: assignedByTeam.ours > 0 && assignedByTeam.opp > 0 },
      { label: 'Goalkeeper roles', detail: goalkeepers + ' of 2 teams have a coach-labelled goalkeeper', ready: goalkeepers === 2 },
      { label: 'Pitch calibration', detail: calibrationReady ? 'Four-corner calibration saved' : 'Save four visible pitch corners', ready: calibrationReady }
    ];
  }
  window.splFormationReadinessSummary = formationReadinessSummary;
  function refreshFormationReadiness() {
    const panel = byId('fullMatchFormationReadiness');
    if (!panel || !formationPrepared) return;
    const tracks = (lastResult?.tracklets || []).filter(track => track.observations > 0);
    const teams = window.splTrackletTeams || {};
    const checks = formationReadinessSummary(tracks, teams, window.splSampledFrames.length, !!window.splPitchCalibration);
    panel.replaceChildren();
    const heading = document.createElement('h4');
    heading.className = 'title';
    heading.textContent = 'Formation review readiness';
    panel.appendChild(heading);
    const list = document.createElement('ul');
    list.style.cssText = 'margin:6px 0 0;padding-left:20px';
    checks.forEach(check => {
      const item = document.createElement('li');
      item.textContent = (check.ready ? 'Ready: ' : 'Needed: ') + check.label + ' · ' + check.detail;
      item.style.color = check.ready ? 'var(--success, #18794e)' : 'var(--muted, #64748b)';
      list.appendChild(item);
    });
    panel.appendChild(list);
    const note = document.createElement('p');
    note.className = 'hint';
    note.textContent = checks.every(check => check.ready)
      ? 'Prerequisites are present. The analyzer still needs exactly 11 calibrated player positions and an identifiable goalkeeper for each team in a frame; review coverage before interpreting any shape.'
      : 'Complete the items above. Team labels are coach-entered and the formation output remains a sample-based geometric review, not an automatic tactical verdict.';
    panel.appendChild(note);
    analyzeFormationButton.disabled = !checks.every(check => check.ready);
  }
  function renderFormationAssignments() {
    formationAssignments.replaceChildren();
    const tracks = (lastResult?.tracklets || []).filter(track => track.observations > 0);
    const heading = document.createElement('h4');
    heading.className = 'title';
    heading.textContent = 'Coach-entered team and role assignments';
    formationAssignments.appendChild(heading);
    const note = document.createElement('p');
    note.className = 'hint';
    note.textContent = 'Assign every tracklet used in shape analysis to Our team or Opponent. Mark each goalkeeper where possible. Shirt-colour groups can suggest team assignments, but you must choose which group is yours and review the suggestions. Coach-entered labels always take priority.';
    formationAssignments.appendChild(note);

    const suggestionPanel = document.createElement('div');
    suggestionPanel.style.cssText = 'padding:12px;border:1px solid var(--line);border-radius:9px;background:#f8fafc;margin:10px 0';
    const suggestionTitle = document.createElement('b');
    suggestionTitle.textContent = 'Experimental shirt-colour team separation';
    const suggestionHelp = document.createElement('p');
    suggestionHelp.className = 'hint';
    suggestionHelp.textContent = 'The browser groups anonymous tracklets by their upper-body colour signatures. It cannot know which group is your team. Review the proposed groups, choose your side, then explicitly apply the suggestions. Ambiguous tracklets remain unassigned.';
    const suggestionActions = document.createElement('div');
    suggestionActions.className = 'row';
    suggestionActions.style.flexWrap = 'wrap';
    const suggestButton = document.createElement('button');
    suggestButton.type = 'button';
    suggestButton.className = 'btn';
    suggestButton.textContent = 'Suggest two team groups';
    suggestButton.id = 'suggestAppearanceTeamGroups';
    suggestButton.disabled = !tracks.some(track => Array.isArray(track.appearance));
    const ourCluster = document.createElement('select');
    ourCluster.style.maxWidth = '190px';
    ourCluster.id = 'teamAppearanceOurCluster';
    ourCluster.disabled = true;
    [['A','Group A is our team'],['B','Group B is our team']].forEach(([value,label]) => {
      const option = document.createElement('option'); option.value = value; option.textContent = label; ourCluster.appendChild(option);
    });
    const applyButton = document.createElement('button');
    applyButton.type = 'button';
    applyButton.className = 'btn primary';
    applyButton.textContent = 'Apply reviewed suggestions';
    applyButton.id = 'applyAppearanceTeamSuggestions';
    applyButton.disabled = true;
    const suggestionStatus = document.createElement('p');
    suggestionStatus.id = 'teamAppearanceSuggestionStatus';
    suggestionStatus.className = 'hint';
    suggestionStatus.textContent = 'No team suggestions have been generated.';
    let pendingSuggestions = null;
    suggestButton.addEventListener('click', () => {
      const clustering = window.SoccerVideoTeamClustering;
      if (!clustering) { suggestionStatus.textContent = 'The local team-grouping module is unavailable.'; return; }
      const eligible = tracks.filter(track => window.splTrackletTeamSources?.[track.id] !== 'coach');
      pendingSuggestions = clustering.clusterAppearanceTeams(eligible);
      if (pendingSuggestions.status !== 'suggestions_available') {
        ourCluster.disabled = true;
        applyButton.disabled = true;
        suggestionStatus.textContent = pendingSuggestions.reason || 'There is not enough reliable shirt-colour evidence to suggest two groups.';
        return;
      }
      ourCluster.disabled = false;
      applyButton.disabled = false;
      suggestionStatus.textContent = 'Provisional groups: A ' + pendingSuggestions.clusterCounts.A +
        ', B ' + pendingSuggestions.clusterCounts.B + '; ambiguous or outlier tracklets left unassigned: ' +
        pendingSuggestions.ambiguousTrackIds.length + '. Colour separation score: ' +
        pendingSuggestions.clusterSeparation + '. Choose which group is your team. These are suggestions, not verified team identities.';
    });
    applyButton.addEventListener('click', async () => {
      if (!pendingSuggestions || !window.SoccerVideoTeamClustering) return;
      try {
        const applied = window.SoccerVideoTeamClustering.buildTeamAssignments(
          pendingSuggestions, ourCluster.value, window.splTrackletTeams, window.splTrackletTeamSources
        );
        window.splTrackletTeams = applied.teams;
        window.splTrackletTeamSources = applied.sources;
        invalidateFormationAnalysis();
        await saveFormationAssignments();
        renderFormationAssignments();
        const status = byId('teamAppearanceSuggestionStatus');
        if (status) status.textContent = 'Applied ' + applied.applied.length +
          ' provisional team suggestions. Preserved ' + applied.preservedCoachLabels.length +
          ' coach-entered labels. Review every assignment before formation analysis.';
        setFormationStatus('Appearance-based team suggestions saved locally. Coach-entered labels were preserved.');
      } catch (error) {
        suggestionStatus.textContent = 'Could not apply team suggestions: ' + (error?.message || error);
      }
    });
    suggestionActions.append(suggestButton, ourCluster, applyButton);
    suggestionPanel.append(suggestionTitle, suggestionHelp, suggestionActions, suggestionStatus);
    formationAssignments.appendChild(suggestionPanel);

    const list = document.createElement('div');
    list.className = 'grid';
    tracks.slice(0, 500).forEach(track => {
      const row = document.createElement('div');
      row.className = 'row';
      row.style.cssText = 'flex-wrap:wrap;gap:8px;padding:7px 0;border-bottom:1px solid var(--line)';
      const name = document.createElement('span');
      name.style.minWidth = '65px';
      name.textContent = track.id + ' • ' + track.observations + ' samples' + (window.splTrackletTeamSources?.[track.id] === 'appearance-suggestion' ? ' • colour suggestion' : '');
      const team = document.createElement('select');
      team.dataset.trackletTeam = track.id;
      team.style.maxWidth = '145px';
      [['','Team not assigned'],['ours','Our team'],['opp','Opponent'],['official','Official']].forEach(([value,label]) => {
        const option = document.createElement('option'); option.value = value; option.textContent = label; team.appendChild(option);
      });
      team.value = window.splTrackletTeams[track.id] || '';
      const role = document.createElement('select');
      role.dataset.trackletRole = track.id;
      role.style.maxWidth = '145px';
      [['','Role not assigned'],['player','Outfield player'],['goalkeeper','Goalkeeper'],['referee','Referee']].forEach(([value,label]) => {
        const option = document.createElement('option'); option.value = value; option.textContent = label; role.appendChild(option);
      });
      role.value = window.splTrackletRoles[track.id] || '';
      const label = document.createElement('input');
      label.type = 'text'; label.dataset.trackletCustomLabel = track.id;
      label.placeholder = 'Optional label'; label.style.maxWidth = '150px';
      label.value = window.splTrackletCustomLabels[track.id] || '';
      team.addEventListener('change', () => {
        invalidateFormationAnalysis();
        if (team.value) {
          window.splTrackletTeams[track.id] = team.value;
          window.splTrackletTeamSources[track.id] = 'coach';
        } else {
          delete window.splTrackletTeams[track.id];
          delete window.splTrackletTeamSources[track.id];
        }
        refreshFormationReadiness();
        saveFormationAssignments().then(() => {
          formationStatus.textContent = 'Team assignment saved locally for ' + track.id + '.';
        }).catch(error => setFormationStatus('Could not save team assignment: ' + (error?.message || error), true));
      });
      role.addEventListener('change', () => {
        invalidateFormationAnalysis();
        if (role.value) window.splTrackletRoles[track.id] = role.value;
        else delete window.splTrackletRoles[track.id];
        refreshFormationReadiness();
        saveFormationAssignments().catch(error => setFormationStatus('Could not save role assignment: ' + (error?.message || error), true));
      });
      label.addEventListener('change', () => {
        invalidateFormationAnalysis();
        if (label.value.trim()) window.splTrackletCustomLabels[track.id] = label.value.trim();
        else delete window.splTrackletCustomLabels[track.id];
        saveFormationAssignments().catch(error => setFormationStatus('Could not save custom label: ' + (error?.message || error), true));
      });
      row.append(name, team, role, label);
      list.appendChild(row);
    });
    formationAssignments.appendChild(list);
    const readiness = document.createElement('div');
    readiness.id = 'fullMatchFormationReadiness';
    readiness.style.cssText = 'margin-top:14px;padding-top:10px;border-top:1px solid var(--line)';
    formationAssignments.appendChild(readiness);
    if (tracks.length > 500) {
      const more = document.createElement('p'); more.className = 'hint';
      more.textContent = 'Showing first 500 of ' + tracks.length + ' tracklets. Only assigned tracklets are included in formation calculations.';
      formationAssignments.appendChild(more);
    }
    refreshFormationReadiness();
  }
  function setFormationStatus(message, error = false) {
    formationStatus.textContent = message;
    formationStatus.style.color = error ? 'var(--danger, #b42318)' : '';
  }
  async function ensureCalibrationFrameImage(index) {
    const frame = window.splSampledFrames?.[index];
    if (!frame) throw new Error('The selected calibration sample is unavailable.');
    if (frame.image) return frame.image;
    if (!localSourceReady() || videoObject !== lastVideoObjectUrl) {
      throw new Error('Reload the original local video before capturing a calibration reference frame.');
    }
    video.pause();
    await window.SoccerVideoAnalysisRunner.seekVideo(video, frame.sec);
    const captured = await window.SoccerVideoAnalysisRunner.captureVideoFrame(video);
    frame.image = captured.canvas.toDataURL('image/jpeg', 0.78);
    frame.width = captured.width;
    frame.height = captured.height;
    if (Number(byId('pitchCalibrationFrame')?.value) === index &&
        typeof window.updatePitchCalibrationPreview === 'function') {
      window.updatePitchCalibrationPreview();
    }
    return frame.image;
  }
  async function prepareFormationReview() {
    if (!lastResult || !lastPlan) throw new Error('Complete sequential analysis before preparing formation review.');
    if (!localSourceReady() || videoObject !== lastVideoObjectUrl) {
      throw new Error('Reload the original local video before preparing formation review.');
    }
    if (typeof window.populatePitchCalibrationFrames !== 'function') {
      throw new Error('The existing pitch calibration tools are unavailable.');
    }
    await assignmentSaveChain.catch(() => {});
    let store = null;
    let data, assignmentRecord;
    try {
      store = await window.SoccerVideoAnalysisRunner.openLocalStore();
      const blob = await window.SoccerVideoAnalysisRunner.exportRunData(store, lastResult, lastPlan);
      data = JSON.parse(await blob.text());
      lastAssignmentKey = formationAssignmentKey();
      assignmentRecord = await store.get(lastAssignmentKey);
    } finally { if (store) store.close(); }
    if (!Array.isArray(data.observations) || data.observations.length < 2) {
      throw new Error('At least two timestamped samples are required for pitch calibration and formation analysis.');
    }
    window.splSampledFrames = data.observations.map(observation => {
      const width = Math.max(1, Number(observation.width) || 1);
      const height = Math.max(1, Number(observation.height) || 1);
      const detections = (observation.detections || []).map(detection => ({
        ...detection,
        box: {
          xmin: detection.box.xmin / width * 100,
          ymin: detection.box.ymin / height * 100,
          xmax: detection.box.xmax / width * 100,
          ymax: detection.box.ymax / height * 100
        }
      }));
      return {
        sec: observation.decodedTimestampUs / 1000000,
        width, height, image: '',
        detections,
        detectionError: observation.sampleStatus !== 'inferred'
      };
    });
    window.splDetectionCameraShifts = data.observations.map(observation => {
      const shift = observation.cameraShift || {};
      const accepted = shift.accepted === true && Number.isFinite(shift.dx) && Number.isFinite(shift.dy);
      return {
        dxPercent: accepted ? shift.dx * 100 : 0,
        dyPercent: accepted ? shift.dy * 100 : 0,
        accepted,
        confidence: accepted && Number.isFinite(shift.confidence) ? shift.confidence : 0,
        source: accepted ? 'runner-low-resolution-global-translation' : 'no-accepted-camera-shift'
      };
    });
    const trackMap = new Map((data.metadata.tracklets || []).map(track => [track.id, {
      ...track, role: 'person', observations: []
    }]));
    window.splSampledFrames.forEach((frame, frameIndex) => {
      frame.detections.forEach(detection => {
        const track = detection.trackletId ? trackMap.get(detection.trackletId) : null;
        if (!track) return;
        track.observations.push({
          frameIndex,
          timestampSeconds: frame.sec,
          confidence: detection.score,
          boxPercent: detection.box,
          associationCost: detection.associationCost ?? null,
          relativeCenterDistance: detection.relativeCenterDistance ?? null,
          boxScaleRatio: detection.boxScaleRatio ?? null,
          associationAmbiguous: detection.associationStatus === 'ambiguous_unassigned',
          role: 'person'
        });
      });
    });
    window.splDetectionTracks = [...trackMap.values()];
    const assignments = assignmentRecord?.assignments || {};
    window.splTrackletTeams = { ...(assignments.teams || {}) };
    window.splTrackletRoles = { ...(assignments.roles || {}) };
    window.splTrackletCustomLabels = { ...(assignments.labels || {}) };
    window.splTrackletAssignments = { ...(assignments.players || {}) };
    window.splTrackletTeamSources = { ...(assignments.teamSources || {}) };
    window.splDetectionComplete = true;
    window.splBallTracklets = data.metadata.ballTracklets || [];
    window.splBallPassCandidates = [];
    window.splPitchCalibration = null;
    window.splPitchCalibrationPoints = [];
    lastFormationAnalysis = null;
    downloadFormationReportButton.disabled = true;
    const referenceIndex = Math.max(0, window.splSampledFrames.findIndex(frame => frame.detections.some(d => d.label === 'person')));
    await ensureCalibrationFrameImage(referenceIndex);
    window.populatePitchCalibrationFrames();
    renderFormationAssignments();
    formationPrepared = true;
    refreshFormationReadiness();
    setFormationStatus('Prepared ' + window.splSampledFrames.length + ' sampled frames and ' + window.splDetectionTracks.length +
      ' anonymous tracklets. Assign teams and goalkeeper roles below, then use the existing four-corner pitch calibration card. Accepted low-resolution global-translation estimates are applied; rotation, zoom, perspective, and residual camera motion are not corrected.');
    const calibrationCard = byId('pitchCalibrationFrame')?.closest('.card');
    calibrationCard?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  async function runFormationAnalysis() {
    if (!formationPrepared) {
      setFormationStatus('Prepare the full-match formation review first.', true);
      return;
    }
    if (!window.splPitchCalibration) {
      setFormationStatus('Select four pitch corners and save the calibration in the pitch calibration card first.', true);
      byId('pitchCalibrationFrame')?.closest('.card')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    try {
      await saveFormationAssignments();
      if (typeof window.splAnalyzeVideoFormations !== 'function') throw new Error('The calibrated formation analyzer is unavailable.');
      const analysis = window.splAnalyzeVideoFormations();
      if (analysis?.error) throw new Error(analysis.error);
      lastFormationAnalysis = analysis;
      window.splFullMatchFormationAnalysis = analysis;
      downloadFormationReportButton.disabled = false;
      setFormationStatus('Formation review complete: ' + analysis.teamShapes.length + ' team/phase shape pattern(s) across ' +
        analysis.frameCount + ' sampled frames. Possession evidence: ' + analysis.explicitFrames + ' explicit labels, ' +
        analysis.phaseEstimated + ' repeated proximity estimates, ' + analysis.singleEstimateFrames + ' isolated estimates not phase-confirmed, ' +
        analysis.contestedFrames + ' contested samples, and ' + analysis.unconfirmedFrames + ' otherwise unconfirmed. Review player coverage and geometric confidence below.');
      byId('videoFormationResults')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch (error) {
      setFormationStatus('Formation analysis could not run: ' + (error?.message || error), true);
    }
  }

  async function run() {
    if (active) return;
    if (!localSourceReady()) {
      setStatus('Select a local video file and wait until it is ready before running analysis.', true);
      return;
    }
    const file = fileInput.files[0];
    const intervalSeconds = Number(byId('runnerSampleInterval').value);
    const chunkSeconds = Number(byId('runnerChunkSeconds').value);
    if (![1, 2, 4, 10].includes(intervalSeconds) || ![15, 30, 60].includes(chunkSeconds)) {
      setStatus('Choose a supported sample interval and chunk size.', true);
      return;
    }

    active = true;
    paused = false;
    controller = new AbortController();
    pauseResolvers = [];
    runButton.disabled = true;
    pauseButton.disabled = false;
    cancelButton.disabled = false;
    clearButton.disabled = true;
    prepareFormationButton.disabled = true;
    analyzeFormationButton.disabled = true;
    downloadFormationReportButton.disabled = true;
    formationPrepared = false;
    lastFormationAnalysis = null;
    window.splFullMatchFormationAnalysis = null;
    formationAssignments.replaceChildren();
    setFormationStatus('Sequential analysis is running. Formation review will be available when it completes.');
    pauseButton.textContent = 'Pause';
    results.replaceChildren();
    video.pause();

    let store = null;
    const lockedControls = ['file', 'url', 'loadUrl', 'capture', 'saveEvent', 'sampleFrames'].map(byId).filter(Boolean);
    const previousControlStates = lockedControls.map(control => control.disabled);
    const previousVideoControls = video.controls;
    const previousPointerEvents = video.style.pointerEvents;
    lockedControls.forEach(control => { control.disabled = true; });
    video.controls = false;
    video.style.pointerEvents = 'none';
    try {
      if (!window.SoccerVideoAnalysisRunner || !window.SoccerVideoSamplePlanner) {
        throw new Error('The sequential video processing modules did not load.');
      }
      if (!window.splDetectionPipeline) {
        setStatus('Loading the pinned free RF-DETR Nano model/runtime in this browser. User footage remains local…');
        const loadModel = window.loadDetectionModel;
        if (typeof loadModel !== 'function') throw new Error('The existing on-device detector loader is unavailable.');
        modelLoading = true;
        const modelLoadPromise = Promise.resolve().then(loadModel);
        modelLoadPromise.finally(() => {
          modelLoading = false;
          if (!active) runButton.disabled = !localSourceReady();
        }).catch(() => {});
        await waitWithAbort(modelLoadPromise, controller.signal);
      }
      const pipe = window.splDetectionPipeline;
      const normalize = window.normalizeFootballDetection;
      if (typeof pipe !== 'function' || typeof normalize !== 'function') {
        throw new Error('The on-device detector is not ready. Load the free detector and retry.');
      }
      const plan = window.SoccerVideoSamplePlanner.createPlan({
        durationSeconds: video.duration,
        targetFps: 1 / intervalSeconds,
        chunkSeconds
      });
      store = await window.SoccerVideoAnalysisRunner.openLocalStore();
      const result = await window.SoccerVideoAnalysisRunner.runVideoAnalysis({
        video,
        file,
        plan,
        store,
        signal: controller.signal,
        modelVersion: 'onnx-community/rfdetr_nano-ONNX@eae21cee0687a91bcf9fa071605c48d7705d2d91',
        runtimeVersion: '@huggingface/transformers@3.8.1/' + (window.splDetectionDevice || 'wasm'),
        runnerVersion: 4,
        inferenceSettings: { threshold: 0.1, percentage: true, device: window.splDetectionDevice || 'wasm' },
        inferFrame: async frame => {
          const image = frame.canvas.toDataURL('image/jpeg', 0.82);
          const raw = await pipe(image, { threshold: 0.1, percentage: true });
          const detections = (Array.isArray(raw) ? raw : []).map(normalize).filter(Boolean).map(detection => ({
            label: detection.label,
            score: detection.score,
            box: {
              xmin: detection.box.xmin / 100 * frame.width,
              ymin: detection.box.ymin / 100 * frame.height,
              xmax: detection.box.xmax / 100 * frame.width,
              ymax: detection.box.ymax / 100 * frame.height
            },
            ...(detection.label === 'person' && window.SoccerVideoAppearance
              ? { appearance: window.SoccerVideoAppearance.extractUpperBodyHistogram(frame.canvas, detection.box) }
              : {})
          }));
          return { detections };
        },
        trackingOptions: { maxGapSeconds: 4.05, minConfidence: 0.3, ambiguityMargin: 0.08 },
        onProgress(progress) {
          if (progress.status === 'paused') {
            setStatus('Paused after ' + progress.completedSamples + ' of ' + progress.totalSamples + ' samples. Resume to continue.');
          } else if (progress.status === 'running') {
            const current = progress.currentTimestampSeconds === undefined ? '' :
              ' • at ' + Math.floor(progress.currentTimestampSeconds / 60) + ':' + String(Math.floor(progress.currentTimestampSeconds % 60)).padStart(2, '0');
            setStatus('Processing ' + progress.completedSamples + ' / ' + progress.totalSamples +
              ' samples • ' + progress.completedChunks + ' / ' + progress.totalChunks + ' chunks' + current);
          }
        },
        isPaused: () => paused,
        waitWhilePaused
      });
      lastResult = result;
      lastPlan = plan;
      lastVideoObjectUrl = videoObject;
      prepareFormationButton.disabled = false;
      formationStatus.textContent = 'Analysis complete. Prepare coach-assisted team and pitch review when ready.';
      renderResult(result);
      setStatus('Sequential analysis complete. ' + result.processedSamples + ' samples processed; ' +
        result.trackletCount + ' provisional tracklets. Results and checkpoints remain in this browser.');
    } catch (error) {
      if (error && error.name === 'AbortError') {
        setStatus(modelLoading
          ? 'Analysis cancelled. The browser model initialization cannot be interrupted and is still running; Run will be available when it finishes.'
          : 'Cancelled. Fully completed chunks remain in local browser storage and can be resumed with the same file, model, runtime and settings.');
      } else {
        setStatus('Sequential analysis stopped: ' + (error?.message || error), true);
      }
    } finally {
      if (store) store.close();
      resumePausedWork();
      active = false;
      controller = null;
      pauseButton.disabled = true;
      cancelButton.disabled = true;
      clearButton.disabled = false;
      runButton.disabled = modelLoading || !localSourceReady();
      lockedControls.forEach((control, index) => { control.disabled = previousControlStates[index]; });
      video.controls = previousVideoControls;
      video.style.pointerEvents = previousPointerEvents;
    }
  }

  runButton.addEventListener('click', run);
  prepareFormationButton.addEventListener('click', async () => {
    prepareFormationButton.disabled = true;
    try { await prepareFormationReview(); }
    catch (error) { setFormationStatus('Could not prepare formation review: ' + (error?.message || error), true); }
    finally { prepareFormationButton.disabled = !lastResult || !localSourceReady() || videoObject !== lastVideoObjectUrl; }
  });
  analyzeFormationButton.addEventListener('click', runFormationAnalysis);
  downloadFormationReportButton.addEventListener('click', () => {
    if (!lastFormationAnalysis || !lastResult || !window.splPitchCalibration) return;
    const report = {
      format: 'soccer-performance-lab-coach-assisted-formation-report',
      version: 1,
      sourceFingerprint: lastResult.sourceFingerprint,
      modelVersion: lastResult.modelVersion,
      runtimeVersion: lastResult.runtimeVersion,
      sampleIntervalSeconds: lastResult.sampleIntervalSeconds,
      sampleStartSeconds: lastResult.sampleStartSeconds,
      sampleEndSeconds: lastResult.sampleEndSeconds,
      processedSamples: lastResult.processedSamples,
      trackletCount: lastResult.trackletCount,
      cameraMotionCompensation: 'low-resolution-global-translation-only-when-accepted',
      cameraMotionStats: lastResult.cameraMotionStats || null,
      possessionInterpretation: 'Ball-proximity is heuristic. Phases are confirmed only when repeated proximity meets the analyzer threshold; otherwise they remain unconfirmed.',
      pitchCalibration: {
        frameIndex: window.splPitchCalibration.frameIndex,
        points: window.splPitchCalibration.points,
        homography: window.splPitchCalibration.homography
      },
      teamAssignments: currentTeamAssignments(),
      analysis: lastFormationAnalysis,
      limitations: [
        'Generic person and sports-ball detections are experimental and may miss or misclassify objects.',
        'Tracklet IDs are anonymous and require coach review; team labels may be manually entered or suggested from shirt-colour groups, but suggestions require the coach to select which group is ours and review each assignment.',
        'Only low-resolution global translation estimates are applied when accepted; rotation, zoom, perspective, and residual motion are not compensated. Prefer a fixed or mostly fixed camera.',
        'Possession phase is estimated from ball proximity and may remain unconfirmed.',
        'Formation is a geometric sample-based review aid, not a definitive tactical verdict.',
        'No verified passes, shots, tackles, physical distance, speed, or player performance ratings are produced.'
      ]
    };
    downloadBlob(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }), 'full-match-formation-report.json');
    setFormationStatus('Coach-assisted formation report exported locally.');
  });
  const calibrationFrameSelect = byId('pitchCalibrationFrame');
  calibrationFrameSelect?.addEventListener('change', async () => {
    if (!formationPrepared) return;
    try {
      await ensureCalibrationFrameImage(Number(calibrationFrameSelect.value));
      if (typeof window.updatePitchCalibrationPreview === 'function') window.updatePitchCalibrationPreview();
    } catch (error) { setFormationStatus('Could not load calibration frame: ' + (error?.message || error), true); }
  });
  byId('savePitchCalibration')?.addEventListener('click', () => {
    analyzeFormationButton.disabled = !window.splPitchCalibration;
    lastFormationAnalysis = null;
    window.splFullMatchFormationAnalysis = null;
    downloadFormationReportButton.disabled = true;
    refreshFormationReadiness();
    if (window.splPitchCalibration) setFormationStatus('Pitch calibration saved. Review the readiness checklist, then run calibrated formation analysis.');
  });
  byId('clearPitchCalibration')?.addEventListener('click', () => {
    analyzeFormationButton.disabled = true;
    refreshFormationReadiness();
    lastFormationAnalysis = null;
    window.splFullMatchFormationAnalysis = null;
    downloadFormationReportButton.disabled = true;
  });
  pauseButton.addEventListener('click', () => {
    if (!active) return;
    if (paused) resumePausedWork();
    else {
      paused = true;
      pauseButton.textContent = 'Resume';
      setStatus('Pause requested. The current inference/sample will finish before the runner pauses.');
    }
  });
  clearButton.addEventListener('click', async () => {
    if (active) return;
    if (!window.confirm('Delete all locally stored sequential video detections, tracklets and checkpoints from this browser? This does not delete your original video file.')) return;
    clearButton.disabled = true;
    try {
      await assignmentSaveChain.catch(() => {});
      await window.SoccerVideoAnalysisRunner.clearLocalStore();
      results.replaceChildren();
      lastResult = null;
      lastPlan = null;
      lastVideoObjectUrl = null;
      lastAssignmentKey = null;
      lastFormationAnalysis = null;
      window.splFullMatchFormationAnalysis = null;
      downloadFormationReportButton.disabled = true;
      formationPrepared = false;
      prepareFormationButton.disabled = true;
      analyzeFormationButton.disabled = true;
      formationAssignments.replaceChildren();
      window.splSampledFrames = [];
      window.splDetectionCameraShifts = [];
      window.splDetectionTracks = [];
      window.splTrackletTeams = {};
      window.splTrackletRoles = {};
      window.splTrackletCustomLabels = {};
      window.splTrackletAssignments = {};
      window.splTrackletTeamSources = {};
      window.splBallTracklets = [];
      window.splBallPassCandidates = [];
      window.splPitchCalibration = null;
      window.splPitchCalibrationPoints = [];
      window.splDetectionComplete = false;
      if (typeof window.populatePitchCalibrationFrames === 'function') window.populatePitchCalibrationFrames();
      setFormationStatus('Local analysis and coach-entered formation assignments have been cleared.');
      setStatus('All local sequential analysis data and checkpoints have been cleared from this browser.');
    } catch (error) {
      setStatus('Could not clear local analysis data: ' + (error?.message || error), true);
    } finally {
      clearButton.disabled = false;
    }
  });
  cancelButton.addEventListener('click', () => {
    if (!controller) return;
    controller.abort();
    resumePausedWork();
  });
  function handleVideoSourceChange() {
    if (active) return;
    lastResult = null;
    lastPlan = null;
    lastVideoObjectUrl = null;
    lastAssignmentKey = null;
    formationPrepared = false;
    invalidateFormationAnalysis();
    window.splSampledFrames = [];
    window.splDetectionCameraShifts = [];
    window.splDetectionTracks = [];
    window.splTrackletTeams = {};
    window.splTrackletRoles = {};
    window.splTrackletCustomLabels = {};
    window.splTrackletAssignments = {};
    window.splTrackletTeamSources = {};
    window.splBallTracklets = [];
    window.splBallPassCandidates = [];
    window.splPitchCalibration = null;
    window.splPitchCalibrationPoints = [];
    window.splDetectionComplete = false;
    results.replaceChildren();
    formationAssignments.replaceChildren();
    prepareFormationButton.disabled = true;
    analyzeFormationButton.disabled = true;
    setFormationStatus('New local video selected. Previous match review state was cleared; existing local checkpoints remain stored under their original source.');
    refreshAvailability();
  }

  fileInput.addEventListener('change', handleVideoSourceChange);
  video.addEventListener('loadedmetadata', refreshAvailability);
  video.addEventListener('loadeddata', refreshAvailability);
  refreshAvailability();
})();
