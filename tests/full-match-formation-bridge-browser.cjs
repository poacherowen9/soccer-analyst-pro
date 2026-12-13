'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const generator = await browser.newPage();
    const encoded = await generator.evaluate(async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 320; canvas.height = 180;
      const ctx = canvas.getContext('2d');
      const stream = canvas.captureStream(10);
      const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' });
      const chunks = [];
      recorder.addEventListener('dataavailable', event => { if (event.data.size) chunks.push(event.data); });
      const stopped = new Promise(resolve => recorder.addEventListener('stop', resolve, { once: true }));
      recorder.start();
      for (let i = 0; i < 15; i++) {
        for (let y = 0; y < 180; y += 20) {
          for (let x = 0; x < 320; x += 20) {
            ctx.fillStyle = ((x / 20 + y / 20 + i) % 2) ? '#246' : '#642';
            ctx.fillRect(x, y, 20, 20);
          }
        }
        const ourPlayers = [[50,90],[20,75],[40,75],[60,75],[80,75],[20,55],[40,55],[60,55],[80,55],[40,30],[60,30]];
        const opponentPlayers = [[50,10],[20,25],[40,25],[60,25],[80,25],[20,45],[40,45],[60,45],[80,45],[40,70],[60,70]];
        [...ourPlayers, ...opponentPlayers].forEach(([x,y], index) => {
          ctx.fillStyle = index < ourPlayers.length ? '#e32636' : '#1769e0';
          ctx.fillRect(Math.round((x - 1.5) / 100 * 320), Math.round((y - 8.5) / 100 * 180),
            Math.ceil(3 / 100 * 320), Math.ceil(5 / 100 * 180));
        });
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      recorder.stop();
      await stopped;
      stream.getTracks().forEach(track => track.stop());
      const bytes = new Uint8Array(await new Blob(chunks, { type: 'video/webm' }).arrayBuffer());
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + 0x8000, bytes.length)));
      }
      return btoa(binary);
    });
    await generator.close();
    const buffer = Buffer.from(encoded, 'base64');

    const page = await browser.newPage();
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    await page.addInitScript(() => {
      window.splDetectionDevice = 'wasm';
      const ours = [
        [50,90],
        [20,75],[40,75],[60,75],[80,75],
        [20,55],[40,55],[60,55],[80,55],
        [40,30],[60,30]
      ];
      const opponent = [
        [50,10],
        [20,25],[40,25],[60,25],[80,25],
        [20,45],[40,45],[60,45],[80,45],
        [40,70],[60,70]
      ];
      const players = [...ours, ...opponent].map(([x,y]) => ({
        label: 'person', score: 0.95,
        box: { xmin: x-2, ymin: y-10, xmax: x+2, ymax: y }
      }));
      players.push({ label: 'sports ball', score: 0.9, box: { xmin:19, ymin:74, xmax:21, ymax:76 } });
      window.splDetectionPipeline = async () => players;
    });
    await page.goto('http://127.0.0.1:4175/index.html');
    const formationStability = await page.evaluate(() => {
      const summarize = window.splSummarizeStableFormationRuns;
      if (typeof summarize !== 'function') throw new Error('Formation stability analyzer is not exposed');
      const sample = (timestamp, formation = '4-4-2') => ({ timestamp, phase: 'In possession', formation });
      const dense = summarize([sample(0), sample(1), sample(2), sample(3)]);
      const sparse = summarize([sample(0), sample(10), sample(20)]);
      const sustained = summarize(Array.from({ length: 31 }, (_, index) => sample(index)));
      return {
        dense: { episodes: dense.episodes, maxGap: dense.runs[0]?.maxSampleGapSeconds },
        sparse: { episodes: sparse.episodes, transientFrames: sparse.transientFrames, cadenceCompatible: sparse.cadenceCompatible },
        sustained: { episodes: sustained.sustainedEpisodes, duration: sustained.sustainedRuns[0]?.durationSeconds }
      };
    });
    assert.deepEqual(formationStability.dense, { episodes: 1, maxGap: 1 });
    assert.deepEqual(formationStability.sparse, { episodes: 0, transientFrames: 3, cadenceCompatible: false });
    assert.deepEqual(formationStability.sustained, { episodes: 1, duration: 30 },
      'a sustained formation requires dense same-shape samples over at least 30 seconds');
    await page.evaluate(() => {
      const classify = window.splApplyPossessionPhaseConfidence;
      if (typeof classify !== 'function') throw new Error('Possession phase classifier is not exposed for tests');
      const frames = [
        { timestamp: 0, possessionSource: 'ball-proximity-estimate', possessionTeam: 'ours' },
        { timestamp: 5, possessionSource: 'ball-proximity-estimate', possessionTeam: 'ours' },
        { timestamp: 10, possessionSource: 'ball-proximity-estimate', possessionTeam: 'opp' },
        { timestamp: 16, possessionSource: 'ball-proximity-estimate', possessionTeam: 'opp' },
        { timestamp: 30, possessionSource: 'ball-proximity-estimate', possessionTeam: 'ours' },
        { timestamp: 41, possessionSource: 'ball-proximity-estimate', possessionTeam: 'ours' },
        { timestamp: 46, possessionSource: 'ball-proximity-estimate', possessionTeam: 'ours' },
        { timestamp: 51, possessionSource: 'explicit', possessionTeam: 'opp' },
        { timestamp: 56, possessionSource: 'ball-proximity-estimate', possessionTeam: 'ours' },
        { timestamp: 61, possessionSource: 'ball-proximity-estimate', possessionTeam: 'ours' },
        { timestamp: 66, possessionSource: 'contested', possessionTeam: '', possessionEstimateStatus: 'contested-near-ball' }
      ];
      classify(frames);
      window.__possessionPhaseTest = frames.map(frame => ({
        status: frame.possessionPhaseStatus,
        team: frame.possessionPhaseTeam || ''
      }));
    });
    const phaseCases = await page.evaluate(() => window.__possessionPhaseTest);
    const evidenceSummary = await page.evaluate(() => {
      const summarize = window.splSummarizeVideoPossessionEvidence;
      if (typeof summarize !== 'function') throw new Error('Possession evidence summary is not exposed for tests');
      return summarize([
        { possessionSource: 'explicit', possessionTeam: 'ours' },
        { possessionSource: 'ball-proximity-estimate', possessionTeam: 'ours', possessionPhaseStatus: 'repeated-proximity-estimate' },
        { possessionSource: 'ball-proximity-estimate', possessionTeam: 'opp', possessionPhaseStatus: 'single-sample-estimate' },
        { possessionEstimateStatus: 'contested-near-ball', possessionPhaseStatus: 'contested' },
        { possessionPhaseStatus: 'unknown' }
      ]);
    });
    assert.deepEqual(evidenceSummary, {
      ballFrames: 0,
      explicitFrames: 1,
      phaseEstimated: 1,
      singleEstimateFrames: 1,
      contestedFrames: 1,
      unconfirmedFrames: 1
    }, 'possession evidence categories must be mutually exclusive and account for every sample');
    assert.equal(
      evidenceSummary.explicitFrames + evidenceSummary.phaseEstimated +
      evidenceSummary.singleEstimateFrames + evidenceSummary.contestedFrames +
      evidenceSummary.unconfirmedFrames,
      5,
      'possession evidence categories must sum to the total sample count'
    );
    const conflictingEvidenceSummary = await page.evaluate(() => window.splSummarizeVideoPossessionEvidence([
      { possessionSource: 'explicit', possessionTeam: 'ours', possessionPhaseStatus: 'contested', possessionEstimateStatus: 'contested-near-ball' },
      { possessionSource: 'ball-proximity-estimate', possessionTeam: 'ours', possessionPhaseStatus: 'repeated-proximity-estimate', possessionEstimateStatus: 'contested-near-ball' },
      { possessionSource: 'explicit', possessionTeam: 'unknown' },
      { possessionSource: 'ball-proximity-estimate', possessionTeam: 'opp', possessionPhaseStatus: 'single-sample-estimate' }
    ]));
    assert.deepEqual(conflictingEvidenceSummary, {
      ballFrames: 0,
      explicitFrames: 1,
      phaseEstimated: 1,
      singleEstimateFrames: 1,
      contestedFrames: 0,
      unconfirmedFrames: 1
    }, 'overlapping metadata must use one evidence bucket per sample and invalid explicit labels must remain unconfirmed');
    assert.equal(
      conflictingEvidenceSummary.explicitFrames + conflictingEvidenceSummary.phaseEstimated +
      conflictingEvidenceSummary.singleEstimateFrames + conflictingEvidenceSummary.contestedFrames +
      conflictingEvidenceSummary.unconfirmedFrames,
      4,
      'conflicting possession metadata must not create negative or double-counted totals'
    );
    assert.deepEqual(phaseCases.map(x => x.status), [
      'repeated-proximity-estimate', 'repeated-proximity-estimate',
      'repeated-proximity-estimate', 'repeated-proximity-estimate',
      'single-sample-estimate', 'repeated-proximity-estimate', 'repeated-proximity-estimate',
      'explicit', 'repeated-proximity-estimate', 'repeated-proximity-estimate', 'contested'
    ], 'only consecutive same-team samples within the time window should form a proximity phase');
    assert.deepEqual(phaseCases.map(x => x.team), [
      'ours', 'ours', 'opp', 'opp', '', 'ours', 'ours', 'opp', 'ours', 'ours', ''
    ]);

    const ballTracking = await page.evaluate(() => {
      const build = window.splBuildBallTracklets;
      const summarize = window.splSummarizeBallTrackMovement;
      if (typeof build !== 'function' || typeof summarize !== 'function') {
        throw new Error('Ball tracking helpers are not exposed for deterministic tests');
      }
      const box = (x, y = 50) => ({ xmin: x - 1, ymin: y - 1, xmax: x + 1, ymax: y + 1 });
      const frames = [
        { sec: 0, detections: [{ label: 'sports ball', score: 0.9, box: box(10) }] },
        { sec: 1, detections: [{ label: 'sports ball', score: 0.9, box: box(13) }] },
        { sec: 7, detections: [{ label: 'sports ball', score: 0.9, box: box(16) }] }
      ];
      const tracks = build(frames);
      return {
        tracks: tracks.map(track => ({
          id: track.id,
          samples: track.observations.length,
          reviewFlags: track.reviewFlags,
          movement: summarize(track)
        })),
        frameTrackIds: frames.map(frame => frame.detections[0].ballTrackId)
      };
    });
    assert.equal(ballTracking.tracks.length, 2, 'a ball observation after the maximum association gap must start a new track');
    assert.deepEqual(ballTracking.tracks.map(track => track.samples), [2, 1]);
    assert.deepEqual(ballTracking.frameTrackIds, ['B1', 'B1', 'B2']);
    assert.ok(ballTracking.tracks[0].reviewFlags.includes('single observation only') === false);
    assert.ok(ballTracking.tracks[1].reviewFlags.includes('single observation only'));
    assert.equal(ballTracking.tracks[0].movement.segmentCount, 1);
    assert.equal(ballTracking.tracks[0].movement.maxObservationGapSeconds, 1);
    assert.equal(ballTracking.tracks[0].movement.screenSpaceOnly, true);

    const associationCases = await page.evaluate(() => {
      const assign = window.splMinimumCostTrackAssignment;
      const geometry = window.splTrackletAssociationGeometry;
      if (typeof assign !== 'function' || typeof geometry !== 'function') {
        throw new Error('Player association helpers are not exposed for deterministic tests');
      }
      const contested = assign([[0.1, 0.2], [0.11, 0.9]], 0.5);
      const oneDetection = assign([[0.1], [0.2]], 0.5);
      const weakMatches = assign([[0.8, 0.9], [0.7, 0.6]], 0.5);
      const box = (x, y, width = 8, height = 16) => ({
        xmin: x - width / 2, xmax: x + width / 2,
        ymin: y - height / 2, ymax: y + height / 2
      });
      return {
        contested,
        oneDetection,
        weakMatches,
        plausible: geometry(box(20, 30), box(22, 31)).plausible,
        impossible: geometry(box(20, 30), box(90, 90)).plausible,
        scaleMismatch: geometry(box(20, 30), box(21, 30, 40, 60)).plausible
      };
    });
    assert.deepEqual(associationCases.contested, [1, 0], 'global assignment should preserve the lower total one-to-one match cost');
    assert.deepEqual(associationCases.oneDetection, [0, -1], 'a detection may be assigned to only one track');
    assert.deepEqual(associationCases.weakMatches, [-1, -1], 'weak candidate costs must remain unmatched');
    assert.equal(associationCases.plausible, true, 'nearby similarly scaled detections should pass geometric gating');
    assert.equal(associationCases.impossible, false, 'large unexplained movement must fail geometric gating');
    assert.equal(associationCases.scaleMismatch, false, 'extreme box-size changes must fail geometric gating');

    const mergeTimelineChecks = await page.evaluate(() => {
      const validate = window.splValidateTrackletMergeTimeline;
      const obs = times => times.map((timestampSeconds, frameIndex) => ({ timestampSeconds, frameIndex }));
      return {
        valid: validate(obs([0, 1, 3]), obs([5, 7])),
        tooLargeGap: validate(obs([0, 1]), obs([14])),
        overlap: validate(obs([0, 4, 8]), obs([7, 9])),
        duplicateEarlier: validate(obs([0, 1, 1]), obs([3])),
        unorderedEarlier: validate(obs([0, 2, 1]), obs([3])),
        invalidTimestamp: validate(obs([0, NaN]), obs([3])),
        missingTimestamp: validate([{ timestampSeconds: 0 }, { frameIndex: 1 }], obs([3])),
        duplicateLater: validate(obs([0, 1]), obs([3, 3]))
      };
    });
    assert.equal(mergeTimelineChecks.valid.ok, true);
    assert.equal(mergeTimelineChecks.valid.gapSeconds, 2);
    assert.equal(mergeTimelineChecks.tooLargeGap.ok, false);
    assert.equal(mergeTimelineChecks.overlap.ok, false);
    assert.equal(mergeTimelineChecks.duplicateEarlier.ok, false);
    assert.match(mergeTimelineChecks.duplicateEarlier.reason, /strictly increasing/);
    assert.equal(mergeTimelineChecks.unorderedEarlier.ok, false);
    assert.equal(mergeTimelineChecks.invalidTimestamp.ok, false);
    assert.equal(mergeTimelineChecks.missingTimestamp.ok, false);
    assert.equal(mergeTimelineChecks.duplicateLater.ok, false);

    const trackingQuality = await page.evaluate(() => {
      const summarize = window.splTrackletQualitySummary;
      const flagsFor = window.splTrackletReviewFlags;
      if (typeof summarize !== 'function' || typeof flagsFor !== 'function') {
        throw new Error('Tracklet quality audit helpers are not exposed for deterministic tests');
      }
      window.splDetectionTracks = [];
      window.splTrackletAssignments = {};
      window.splTrackletTeams = {};
      window.splTrackletRoles = {};
      window.splTrackletCustomLabels = {};
      window.splTrackletTeamSources = {};
      const observation = (frameIndex, timestampSeconds, associationCost = null) => ({
        frameIndex, timestampSeconds, confidence: 0.8, role: 'player',
        associationCost, relativeCenterDistance: 0.2, boxScaleRatio: 1.1,
        associationAmbiguous: false
      });
      const fragmented = summarize({
        id: 'QUALITY-1', role: 'player',
        observations: [
          observation(0, 0),
          observation(1, 4, 0.1),
          observation(3, 9, 0.2)
        ]
      });
      const fragmentedFlags = flagsFor(fragmented);
      const consistent = summarize({
        id: 'QUALITY-4', role: 'player',
        observations: [
          observation(0, 0, 0.1),
          observation(1, 1, 0.12),
          observation(2, 2, 0.11)
        ]
      });
      const unassociated = summarize({
        id: 'QUALITY-5', role: 'player',
        observations: [
          observation(0, 0),
          observation(1, 1),
          observation(2, 2)
        ]
      });
      const highCost = summarize({
        id: 'QUALITY-3', role: 'player',
        observations: [
          observation(0, 0, 0.7),
          observation(1, 1, 0.8),
          observation(2, 2, 0.6)
        ]
      });
      const single = summarize({
        id: 'QUALITY-2', role: 'player',
        observations: [observation(0, 12)]
      });
      return {
        fragmented: {
          observationCount: fragmented.observationCount,
          longGapCount: fragmented.longGapCount,
          continuitySegments: fragmented.continuitySegments,
          continuityCoverage: fragmented.continuityCoverage,
          sampledFrameCoverage: fragmented.sampledFrameCoverage,
          associationEvidenceCount: fragmented.associationEvidenceCount,
          evidenceGrade: fragmented.evidenceGrade,
          flags: fragmentedFlags
        },
        consistent: {
          evidenceGrade: consistent.evidenceGrade,
          flags: flagsFor(consistent)
        },
        unassociated: {
          evidenceGrade: unassociated.evidenceGrade,
          associationEvidenceCount: unassociated.associationEvidenceCount
        },
        highCost: {
          evidenceGrade: highCost.evidenceGrade,
          meanAssociationCost: highCost.meanAssociationCost,
          flags: flagsFor(highCost)
        },
        single: {
          observationCount: single.observationCount,
          continuityCoverage: single.continuityCoverage,
          evidenceGrade: single.evidenceGrade,
          flags: flagsFor(single)
        }
      };
    });
    assert.equal(trackingQuality.fragmented.observationCount, 3);
    assert.equal(trackingQuality.fragmented.longGapCount, 1, 'gaps strictly greater than four seconds should be flagged');
    assert.equal(trackingQuality.fragmented.continuitySegments, 2);
    assert.equal(trackingQuality.fragmented.continuityCoverage, 0.4444);
    assert.equal(trackingQuality.fragmented.sampledFrameCoverage, 0.75);
    assert.equal(trackingQuality.fragmented.associationEvidenceCount, 2);
    assert.equal(trackingQuality.fragmented.evidenceGrade, 'review recommended');
    assert.ok(trackingQuality.fragmented.flags.includes('long observation gap'));
    assert.ok(trackingQuality.fragmented.flags.includes('low observed continuity (44% of span within 4-second links)'));
    assert.equal(trackingQuality.consistent.evidenceGrade, 'consistent sampled detections');
    assert.deepEqual(trackingQuality.consistent.flags, [], 'clean, well-supported tracks should not receive review flags');
    assert.equal(trackingQuality.unassociated.associationEvidenceCount, 0);
    assert.equal(trackingQuality.unassociated.evidenceGrade, 'limited evidence', 'detections without association evidence must not be labelled consistent');
    assert.equal(trackingQuality.highCost.evidenceGrade, 'review recommended', 'high-cost matches must lower the track evidence grade');
    assert.ok(trackingQuality.highCost.meanAssociationCost > 0.4);
    assert.ok(trackingQuality.highCost.flags.includes('high mean match cost'));
    assert.equal(trackingQuality.single.observationCount, 1);
    assert.equal(trackingQuality.single.continuityCoverage, null, 'single observations must not be assigned fabricated continuity coverage');
    assert.equal(trackingQuality.single.evidenceGrade, 'limited evidence');
    assert.ok(trackingQuality.single.flags.includes('limited match evidence'));
    await page.evaluate(() => {
      const camera = window.SoccerVideoCameraMotion;
      camera.estimateShift = () => ({ format: camera.FORMAT, version: camera.VERSION, attempted: true, accepted: true, dx: 0.01, dy: 0, confidence: 0.95, cost: 0.1, reason: 'synthetic-test-shift' });
    });
    await page.locator('[data-page="video"]').click();
    const externalRequests = [];
    page.on('request', request => {
      const url = request.url();
      if (!url.startsWith('http://127.0.0.1:4175/') && !url.startsWith('blob:') && !url.startsWith('data:')) externalRequests.push(url);
    });
    await page.locator('#file').setInputFiles({
      name: 'synthetic-formation.webm', mimeType: 'video/webm', buffer
    });
    await page.waitForFunction(() => {
      const video = document.getElementById('vid');
      const button = document.getElementById('runFullMatchRunner');
      return video && video.readyState >= 2 && button && !button.disabled;
    }, null, { timeout: 30000 });
    await page.locator('#runnerSampleInterval').selectOption('1');
    await page.locator('#runFullMatchRunner').click();
    await page.waitForFunction(() => /Sequential analysis complete|Sequential analysis stopped|Cancelled\./.test(document.getElementById('fullMatchRunnerStatus')?.textContent || ''), null, { timeout: 60000 });
    const status = await page.locator('#fullMatchRunnerStatus').textContent();
    if (!status.includes('Sequential analysis complete')) throw new Error('Runner did not complete: ' + status + ' | ' + pageErrors.join(' ; '));
    await page.locator('#prepareFullMatchFormationReview').click();
    await page.waitForFunction(() => document.getElementById('fullMatchFormationStatus')?.textContent.includes('Prepared'));
    const cameraShift = await page.evaluate(() => window.splDetectionCameraShifts[1]);
    assert.equal(cameraShift.accepted, true);
    assert.equal(cameraShift.dxPercent, 1);
    const trackletCount = await page.locator('select[data-tracklet-team]').count();
    assert.equal(trackletCount, 22, 'all 22 anonymous player tracks should be available for coach assignment');
    assert.equal(await page.locator('#suggestAppearanceTeamGroups').isDisabled(), false,
      'appearance-based team suggestions should be available when tracklets have valid shirt-colour descriptors');
    await page.locator('#suggestAppearanceTeamGroups').click();
    await page.waitForFunction(() => document.getElementById('teamAppearanceSuggestionStatus')?.textContent.includes('Provisional groups'));
    const suggestionStatus = await page.locator('#teamAppearanceSuggestionStatus').textContent();
    assert.match(suggestionStatus, /A 11, B 11/);
    await page.locator('#teamAppearanceOurCluster').selectOption('A');
    await page.locator('#applyAppearanceTeamSuggestions').click();
    await page.waitForFunction(() => document.querySelector('select[data-tracklet-team="T1"]')?.value === 'ours');
    assert.equal(await page.locator('select[data-tracklet-team="T12"]').inputValue(), 'opp');
    assert.equal(await page.evaluate(() => window.splTrackletTeamSources.T1), 'appearance-suggestion');
    await page.locator('select[data-tracklet-team="T1"]').selectOption('opp');
    assert.equal(await page.evaluate(() => window.splTrackletTeamSources.T1), 'coach',
      'a manual team selection must take priority over appearance suggestions');
    await page.locator('#suggestAppearanceTeamGroups').click();
    await page.waitForFunction(() => document.getElementById('teamAppearanceSuggestionStatus')?.textContent.includes('Provisional groups'));
    await page.locator('#applyAppearanceTeamSuggestions').click();
    await page.waitForFunction(() => document.getElementById('teamAppearanceSuggestionStatus')?.textContent.includes('Applied'));
    assert.equal(await page.locator('select[data-tracklet-team="T1"]').inputValue(), 'opp');
    assert.equal(await page.evaluate(() => window.splTrackletTeamSources.T1), 'coach',
      'reapplying appearance suggestions must preserve coach-entered labels');

    for (let i = 1; i <= 11; i++) {
      await page.locator('select[data-tracklet-team="T' + i + '"]').selectOption('ours');
      await page.locator('select[data-tracklet-role="T' + i + '"]').selectOption(i === 1 ? 'goalkeeper' : 'player');
    }
    for (let i = 12; i <= 22; i++) {
      await page.locator('select[data-tracklet-team="T' + i + '"]').selectOption('opp');
      await page.locator('select[data-tracklet-role="T' + i + '"]').selectOption(i === 12 ? 'goalkeeper' : 'player');
    }
    await page.evaluate(async () => {
      if (typeof window.splSaveFormationAssignments !== 'function') throw new Error('Local formation assignment save helper is unavailable');
      await window.splSaveFormationAssignments();
    });

    await page.locator('#prepareFullMatchFormationReview').click();
    await page.waitForFunction(() => document.getElementById('fullMatchFormationStatus')?.textContent.includes('Prepared'));
    assert.equal(await page.locator('select[data-tracklet-team="T1"]').inputValue(), 'ours', 'team assignments must persist locally');
    assert.equal(await page.locator('select[data-tracklet-team="T12"]').inputValue(), 'opp');
    assert.equal(await page.locator('select[data-tracklet-role="T1"]').inputValue(), 'goalkeeper');
    const readinessText = await page.locator('#fullMatchFormationReadiness').innerText();
    assert.match(readinessText, /Ready: Team labels/);
    assert.match(readinessText, /Ready: Goalkeeper roles/);
    await page.evaluate(() => {
      window.splPitchCalibrationPoints = [
        { x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }
      ];
      window.updatePitchCalibrationButtons();
    });
    await page.locator('#savePitchCalibration').click();
    await page.waitForFunction(() => !!window.splPitchCalibration &&
      document.getElementById('fullMatchFormationReadiness')?.textContent.includes('Ready: Pitch calibration'));
    assert.equal(await page.locator('#analyzeFullMatchFormations').isDisabled(), false,
      'formation analysis should enable after team, goalkeeper and calibration prerequisites are met');
    await page.locator('#analyzeFullMatchFormations').click();
    try {
      await page.waitForFunction(() => document.getElementById('videoFormationResults')?.textContent.includes('4-4-2'), null, { timeout: 30000 });
    } catch (error) {
      const diagnostics = await page.evaluate(() => ({
        output: document.getElementById('videoFormationResults')?.textContent || '',
        status: document.getElementById('pitchCalibrationStatus')?.textContent || '',
        formationStatus: document.getElementById('fullMatchFormationStatus')?.textContent || '',
        buttonDisabled: document.getElementById('analyzeFullMatchFormations')?.disabled
      }));
      throw new Error('Formation analysis did not produce the expected shape: ' + JSON.stringify(diagnostics) + ' | page errors: ' + pageErrors.join(' ; ') + ' | ' + error.message);
    }
    const output = await page.locator('#videoFormationResults').innerText();
    assert.match(output, /Our team/i);
    assert.match(output, /Opponent/i);
    assert.match(output, /4-4-2/);
    assert.match(output, /Estimated in possession/i);
    assert.match(output, /explicit possession labels: 0\/2/i);
    assert.match(output, /repeated proximity-estimated phase samples: 2/i);
    assert.match(output, /Repeated tactical shape cues/i);
    assert.match(output, /Median width \(m\)/i);
    const reportPromise = page.waitForEvent('download');
    await page.locator('#downloadFullMatchFormationReport').click();
    const reportDownload = await reportPromise;
    assert.equal(reportDownload.suggestedFilename(), 'full-match-formation-report.json');
    const reportPath = await reportDownload.path();
    const report = JSON.parse(await fs.readFile(reportPath, 'utf8'));
    assert.equal(report.analysis.frameCount, 2);
    assert.equal(report.analysis.confirmedFrames, 0, 'repeated proximity estimates must not be counted as explicit confirmation');
    assert.equal(report.analysis.explicitFrames, 0);
    assert.equal(report.analysis.phaseEstimated, 2, 'both repeated ball-proximity samples should be counted as estimates');
    assert.equal(report.analysis.singleEstimateFrames, 0);
    assert.equal(report.analysis.unconfirmedFrames, 0);
    assert.ok(report.analysis.teamShapes.some(shape => shape.formation === '4-4-2'));
    assert.equal(report.analysis.teamTimelines.length, 2);
    assert.equal(report.analysis.phaseComparison.teams.length, 2);
    assert.equal(report.analysis.tacticalPatterns.teams.length, 2);
    const ourTacticalPhase = report.analysis.tacticalPatterns.teams.find(team => team.team === 'ours').phases.in;
    assert.equal(ourTacticalPhase.sampleCount, 2);
    assert.equal(ourTacticalPhase.cues[0].status, 'insufficient_samples',
      'two sampled frames must not be promoted to a repeated tactical cue');
    assert.equal(report.analysis.phaseComparison.comparisonReadyTeams, 0,
      'two snapshots per phase are not enough to claim a with-ball/without-ball formation comparison');
    assert.equal(report.analysis.teamTimelines[0].samples.length, 2);
    assert.ok(report.analysis.teamTimelines.every(team => team.samples.every(sample => sample.temporalEvidenceStatus === 'snapshot only')),
      'two isolated samples must not be labelled a stable formation run');
    const readablePromise = page.waitForEvent('download');
    await page.locator('#fullMatchRunnerResults').getByRole('button', { name: 'Download readable match report' }).click();
    const readableDownload = await readablePromise;
    assert.equal(readableDownload.suggestedFilename(), 'full-match-sampled-analysis-report.html');
    const readablePath = await readableDownload.path();
    const readableHtml = await fs.readFile(readablePath, 'utf8');
    assert.match(readableHtml, /Coach-assisted formation review/);
    assert.match(readableHtml, /Temporal evidence caution/);
    assert.match(readableHtml, /Formation timeline by sample/);
    assert.match(readableHtml, /With-ball vs without-ball formation comparison/);
    assert.match(readableHtml, /Repeated tactical shape cues/);
    assert.match(readableHtml, /Median team shape and ball-proximity metrics/);
    assert.match(readableHtml, /Insufficient evidence/);
    assert.match(readableHtml, /snapshot only/);
    assert.match(readableHtml, /Largest gap within stable run/);
    assert.match(readableHtml, /Temporal persistence is not established/);
    assert.match(readableHtml, /spatial fit, not tactical certainty/);
    assert.match(readableHtml, /4-4-2/);
    assert.match(readableHtml, /Estimated in possession/);
    assert.match(readableHtml, /Geometry confidence/);
    assert.match(readableHtml, /Evidence grades/);
    assert.match(readableHtml, /Consistent frames/);
    assert.match(readableHtml, /Longest sustained run/);
    assert.ok(readableHtml.includes('<td>0</td><td>0 / 0</td><td>0.0s</td>'),
      'zero sustained runs must be reported as zero seconds, not mistaken for missing data');
    assert.match(readableHtml, /caption>Coach-reviewed sample-based formation evidence/);
    assert.match(readableHtml, /scope="col"/);
    assert.match(readableHtml, /class="table-wrap"/);
    assert.match(readableHtml, /formation-table/);
    assert.match(readableHtml, /overflow-x:auto/);
    assert.match(readableHtml, /Possession evidence: explicit labels 0/);
    assert.match(readableHtml, /repeated proximity-estimated phase samples 2/);
    assert.match(readableHtml, /do not establish complete tracking or tactical accuracy/i);
    assert.equal(report.cameraMotionCompensation, 'low-resolution-global-translation-only-when-accepted');
    assert.equal(report.cameraMotionStats.accepted, 1);
    assert.equal(report.teamAssignments.teams.T1, 'ours');
    await page.locator('#file').setInputFiles({ name: 'second-formation-match.webm', mimeType: 'video/webm', buffer });
    await page.waitForFunction(() => {
      const video = document.getElementById('vid');
      return video && video.readyState >= 2 && video.currentSrc.startsWith('blob:');
    }, null, { timeout: 30000 });
    assert.equal(await page.locator('#prepareFullMatchFormationReview').isDisabled(), true);
    assert.equal(await page.locator('#analyzeFullMatchFormations').isDisabled(), true);
    assert.equal(await page.locator('#downloadFullMatchFormationReport').isDisabled(), true,
      'switching match sources must invalidate the previous formation report');
    assert.equal(await page.evaluate(() => window.splPitchCalibration), null,
      'pitch calibration must not carry across match sources');
    assert.equal(await page.evaluate(() => window.splFullMatchFormationAnalysis), null,
      'formation analysis must not carry across match sources');
    assert.deepEqual(externalRequests, [], 'formation review must not send local video or derived data externally');
    console.log('Full-match coach-assisted 4-4-2 formation bridge, match-switch invalidation, and no-egress tests passed; possession phase correctly remains unconfirmed.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
