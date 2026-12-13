'use strict';

const assert = require('node:assert/strict');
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
        ctx.fillStyle = i % 2 ? '#135' : '#531';
        ctx.fillRect(0, 0, 320, 180);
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
      window.splDetectionPipeline = async () => {
        await new Promise(resolve => setTimeout(resolve, 180));
        return [{
        label: 'person', score: 0.95,
        box: { xmin: 10, ymin: 10, xmax: 35, ymax: 85 }
      }, {
        label: 'sports ball', score: 0.9,
        box: { xmin: 60, ymin: 50, xmax: 64, ymax: 55 }
      }];
      };
    });
    await page.goto('http://127.0.0.1:4175/index.html');
    const escapedReportText = await page.evaluate(() => window.splEscapeReportText('<script>alert("x")</script> & coach\'s note'));
    assert.equal(escapedReportText, '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; coach&#39;s note', 'report text must be HTML-escaped before insertion');
    const trackingRowValidation = await page.evaluate(() => {
      const normalize = window.splNormalizeTrackingRows;
      if (typeof normalize !== 'function') throw new Error('Tracking row normalizer is not exposed for tests');
      const row = { timestamp: 0, player_id: 'P1', team: 'ours', x: 0, y: 0 };
      const rejects = value => {
        try { normalize([value]); return false; } catch (error) { return /Invalid tracking row/.test(error.message); }
      };
      return {
        validZero: normalize([row])[0].players[0],
        blankX: rejects({ ...row, x: '' }),
        whitespaceY: rejects({ ...row, y: '   ' }),
        nullX: rejects({ ...row, x: null }),
        blankTimestamp: rejects({ ...row, timestamp: '' }),
        whitespaceTimestamp: rejects({ ...row, timestamp: '  ' }),
        nullTimestamp: rejects({ ...row, timestamp: null }),
        negativeX: rejects({ ...row, x: -0.01 }),
        oversizedX: rejects({ ...row, x: 100.01 }),
        negativeY: rejects({ ...row, y: -0.01 }),
        oversizedY: rejects({ ...row, y: 100.01 }),
        normalizedBoundary: normalize([{ ...row, x: 1, y: 1 }])[0].players[0]
      };
    });
    assert.equal(trackingRowValidation.validZero.x, 0, 'a measured numeric zero coordinate must remain valid');
    assert.equal(trackingRowValidation.validZero.y, 0, 'a measured numeric zero coordinate must remain valid');
    const metricaParserValidation = await page.evaluate(() => {
      const parse = window.splParseMetricaTrackingCsv;
      if (typeof parse !== 'function') throw new Error('Metrica parser is not exposed for deterministic tests');
      const csv = [
        ',,,Home',
        'Period,Frame,Time [s],,,,,',
        'Period,Frame,Time [s],Player1,,Ball,',
        '1,3,10,10,20,50,60',
        '1,1,0,20,30,51,61',
        '1,2,4,30,40,52,62',
        '1,4,6,40,50,53,63',
        '2,1,0,60,70,54,64'
      ].join('\n');
      const parsed = parse(csv, 5);
      const frameGroups = new Map();
      parsed.forEach(row => {
        const key = row.timestamp;
        if (!frameGroups.has(key)) frameGroups.set(key, []);
        frameGroups.get(key).push(row);
      });
      const values = [...frameGroups.entries()].map(([timestamp, rows]) => ({
        timestamp, playerX: rows.find(row => row.player_id === '1')?.x
      }));
      let rejectsBlankInterval = false;
      try { parse(csv, '  '); } catch (error) { rejectsBlankInterval = /positive number/.test(error.message); }
      return { values, rejectsBlankInterval, rowCount: parsed.length };
    });
    assert.equal(metricaParserValidation.rejectsBlankInterval, true, 'blank sample intervals must be rejected');
    assert.deepEqual(metricaParserValidation.values, [
      { timestamp: 0, playerX: 20 },
      { timestamp: 6, playerX: 40 },
      { timestamp: 10, playerX: 10 },
      { timestamp: 15, playerX: 60 }
    ], 'Metrica samples must be chosen by chronological bucket order and period rollover must not overlap the prior period');
    assert.equal(metricaParserValidation.rowCount, 8, 'each selected frame must include player and ball records');

    assert.equal(trackingRowValidation.normalizedBoundary.x, 100, 'normalized coordinate boundary 1 must map to 100');
    assert.equal(trackingRowValidation.normalizedBoundary.y, 100, 'normalized coordinate boundary 1 must map to 100');
    for (const key of ['blankX', 'whitespaceY', 'nullX', 'blankTimestamp', 'whitespaceTimestamp', 'nullTimestamp', 'negativeX', 'oversizedX', 'negativeY', 'oversizedY']) {
      assert.equal(trackingRowValidation[key], true, key + ' must be rejected instead of being coerced to zero');
    }
    await page.locator('[data-page="video"]').click();
    const externalRequests = [];
    page.on('request', request => {
      const url = request.url();
      if (!url.startsWith('http://127.0.0.1:4175/') && !url.startsWith('blob:') && !url.startsWith('data:')) externalRequests.push(url);
    });
    await page.locator('#file').setInputFiles({
      name: 'synthetic-match.webm',
      mimeType: 'video/webm',
      buffer
    });
    await page.waitForFunction(() => {
      const video = document.getElementById('vid');
      const button = document.getElementById('runFullMatchRunner');
      return video && video.readyState >= 2 && button && !button.disabled;
    }, null, { timeout: 30000 });
    await page.locator('#runnerSampleInterval').selectOption('1');
    await page.locator('#runFullMatchRunner').click();
    await page.waitForFunction(() => document.getElementById('fullMatchRunnerStatus')?.textContent.includes('Processing'), null, { timeout: 10000 });
    await page.locator('#pauseFullMatchRunner').click();
    await page.waitForFunction(() => document.getElementById('fullMatchRunnerStatus')?.textContent.includes('Paused after'), null, { timeout: 10000 });
    await page.locator('#pauseFullMatchRunner').click();
    await page.waitForFunction(() => /Sequential analysis complete|Sequential analysis stopped|Cancelled\./.test(document.getElementById('fullMatchRunnerStatus')?.textContent || ''), null, { timeout: 60000 });
    const status = await page.locator('#fullMatchRunnerStatus').textContent();
    if (!status.includes('Sequential analysis complete')) throw new Error('Runner UI did not complete: ' + status + ' | page errors: ' + pageErrors.join(' ; '));
    const summary = await page.locator('#fullMatchRunnerResults').innerText();
    assert.match(status, /2 samples processed/);
    assert.match(summary, /Sample interval/i);
    assert.match(summary, /request-video-frame-callback/);
    assert.match(summary, /Person detections\s+2/i);
    assert.match(summary, /Sports-ball detections\s+2/i);
    assert.match(summary, /Anonymous person tracklets\s+1/i);
    assert.match(summary, /Anonymous ball tracklets\s+1/i);
    assert.match(summary, /Roster identity.*Not established/is);
    await page.getByRole('button', { name: 'View first appearance' }).click();
    await page.waitForFunction(() => document.getElementById('fullMatchRunnerStatus')?.textContent.includes('Showing T1 first appearance'));
    const reviewedTime = await page.locator('#vid').evaluate(video => video.currentTime);
    assert.ok(reviewedTime < 0.25, 'tracklet review button should seek to its first observed timestamp');
    await page.getByRole('button', { name: 'View ball first appearance' }).click();
    await page.waitForFunction(() => document.getElementById('fullMatchRunnerStatus')?.textContent.includes('Showing B1 first ball appearance'));
    const reportDownloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download readable match report' }).click();
    const reportDownload = await reportDownloadPromise;
    assert.equal(reportDownload.suggestedFilename(), 'full-match-sampled-analysis-report.html');
    const reportStream = await reportDownload.createReadStream();
    const reportChunks = [];
    for await (const chunk of reportStream) reportChunks.push(chunk);
    const reportHtml = Buffer.concat(reportChunks).toString('utf8');
    assert.match(reportHtml, /Data-quality checks/);
    assert.match(reportHtml, /Timestamp sources/);
    assert.match(reportHtml, /Unique decoded timestamps/);
    assert.match(reportHtml, /Duplicate frames skipped/);
    assert.match(reportHtml, /Timestamp-rejected samples/);
    assert.match(reportHtml, /Timestamp acceptance tolerance/);
    assert.match(reportHtml, /Tracklet evidence grades/);
    assert.match(reportHtml, /Tracklets with review flags/);
    assert.match(reportHtml, /Most common tracklet review flags/);
    assert.match(reportHtml, /Source content fingerprint \(SHA-256\)/);
    assert.match(reportHtml, /Processing settings signature \(SHA-256\)/);
    assert.match(reportHtml, /limited evidence/);
    assert.match(reportHtml, /review recommended/);
    assert.match(reportHtml, /caption>Sampled video processing metrics/);
    assert.match(reportHtml, /scope="row"/);
    assert.match(reportHtml, /overflow-x:auto/);
    assert.match(reportHtml, /do not establish complete tracking or tactical accuracy/i);
    assert.match(reportHtml, /Interpretation and limitations/);
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download detailed sampled detections' }).click();
    const download = await downloadPromise;
    assert.equal(download.suggestedFilename(), 'sequential-video-analysis-detections.json');
    await page.locator('#file').setInputFiles({ name: 'second-synthetic-match.webm', mimeType: 'video/webm', buffer });
    await page.waitForFunction(() => {
      const video = document.getElementById('vid');
      return video && video.readyState >= 2 && video.currentSrc.startsWith('blob:');
    }, null, { timeout: 30000 });
    assert.equal(await page.locator('#prepareFullMatchFormationReview').isDisabled(), true,
      'changing the selected video must invalidate the previous match review');
    assert.equal(await page.locator('#downloadFullMatchFormationReport').isDisabled(), true,
      'a formation report from the previous match must not remain downloadable');
    assert.equal(await page.locator('#fullMatchRunnerResults').innerText(), '',
      'results from the previous video must be cleared when a new source is selected');
    await page.evaluate(() => { window.splDetectionPipeline = () => new Promise(() => {}); });
    await page.locator('#runnerSampleInterval').selectOption('2');
    await page.locator('#runFullMatchRunner').click();
    await page.waitForFunction(() => document.getElementById('fullMatchRunnerStatus')?.textContent.includes('Processing'), null, { timeout: 10000 });
    assert.equal(await page.locator('#file').isDisabled(), true,
      'the local video source must remain locked during an active analysis run');
    assert.equal(await page.locator('#url').isDisabled(), true,
      'URL source controls must remain locked during an active analysis run');
    await page.locator('#cancelFullMatchRunner').click();
    await page.waitForFunction(() => document.getElementById('fullMatchRunnerStatus')?.textContent.includes('Cancelled.'), null, { timeout: 10000 });
    await page.waitForFunction(() => !document.getElementById('runFullMatchRunner')?.disabled);
    await page.evaluate(() => {
      window.splDetectionPipeline = null;
      window.loadDetectionModel = () => new Promise(resolve => {
        window.finishSyntheticModelLoad = () => {
          window.splDetectionPipeline = async () => [];
          resolve();
        };
      });
    });
    await page.locator('#runnerSampleInterval').selectOption('1');
    await page.locator('#runFullMatchRunner').click();
    await page.waitForFunction(() => document.getElementById('fullMatchRunnerStatus')?.textContent.includes('Loading the pinned free RF-DETR Nano'));
    await page.locator('#cancelFullMatchRunner').click();
    await page.waitForFunction(() => document.getElementById('fullMatchRunnerStatus')?.textContent.includes('model initialization cannot be interrupted'));
    assert.equal(await page.locator('#runFullMatchRunner').isDisabled(), true,
      'a second model initialization must not start while the original model load is still pending');
    await page.evaluate(() => window.finishSyntheticModelLoad());
    await page.waitForFunction(() => !document.getElementById('runFullMatchRunner')?.disabled);
    page.once('dialog', dialog => dialog.accept());
    await page.locator('#clearFullMatchRunnerData').click();
    await page.waitForFunction(() => document.getElementById('fullMatchRunnerStatus')?.textContent.includes('have been cleared'));
    assert.deepEqual(externalRequests, [], 'UI analysis must not send video or derived data to an external service');
    const readiness = await page.evaluate(() => {
      const summarize = window.splFormationReadinessSummary;
      const tracks = [{ id: 'p1', observations: 3 }, { id: 'p2', observations: 2 }];
      window.splTrackletRoles = {};
      const missing = summarize(tracks, {}, 4, false);
      const partial = summarize(tracks, { p1: 'ours' }, 4, false);
      window.splTrackletRoles = { p1: 'goalkeeper' };
      const oneGoalkeeper = summarize(tracks, { p1: 'ours', p2: 'opp' }, 4, true);
      window.splTrackletRoles = { p1: 'goalkeeper', p2: 'goalkeeper' };
      const ready = summarize(tracks, { p1: 'ours', p2: 'opp' }, 4, true);
      return { missing, partial, oneGoalkeeper, ready };
    });
    assert.equal(readiness.missing[0].ready, true);
    assert.equal(readiness.missing[1].ready, false);
    assert.equal(readiness.missing[2].ready, false);
    assert.equal(readiness.partial[1].ready, false,
      'both our team and the opponent must have at least one coach-assigned tracklet');
    assert.equal(readiness.partial[2].ready, false);
    assert.equal(readiness.oneGoalkeeper[2].ready, false,
      'both teams need a coach-labelled goalkeeper before formation analysis is enabled');
    assert.equal(readiness.ready.every(item => item.ready), true,
      'formation review readiness should require samples, team labels, and pitch calibration');
    const continuity = await page.evaluate(() => {
      const summarize = window.splSummarizeStableFormationRuns;
      const make = (timestamp, formation = '4-3-3', phase = 'In possession') => ({ timestamp, formation, phase });
      return {
        short: summarize([make(0), make(1), make(2)]),
        sustained: summarize(Array.from({ length: 46 }, (_, index) => make(index))),
        duplicate: summarize([make(0), make(0), make(1), make(2)]),
        gap: summarize([make(0), make(31), make(62)]),
        phaseChange: summarize([make(0), make(1), make(2), make(3, '4-3-3', 'Out of possession')]),
        missing: summarize([make(0), make(1), make(2), make(3, null)]),
        invalidTimestamp: summarize([make('0'), make(1), make(2), make(3)])
      };
    });
    assert.equal(continuity.short.episodes, 1);
    assert.equal(continuity.short.runs[0].durationSeconds, 20);
    assert.equal(continuity.short.sustainedEpisodes, 0,
      'three close samples spanning less than 30 seconds must not be called sustained');
    assert.equal(continuity.sustained.sustainedEpisodes, 1);
    assert.equal(continuity.sustained.sustainedRuns[0].durationSeconds, 45);
    assert.equal(continuity.duplicate.episodes, 1);
    assert.equal(continuity.duplicate.runs[0].frames, 3,
      'duplicate timestamps must break continuity rather than inflate the same run');
    assert.equal(continuity.gap.episodes, 0,
      'sample gaps over 4.05 seconds must split formation continuity');
    assert.equal((await page.evaluate(() => window.splSummarizeStableFormationRuns([
      { timestamp: 0, phase: 'In possession', formation: '4-3-3' },
      { timestamp: 5, phase: 'In possession', formation: '4-3-3' },
      { timestamp: 10, phase: 'In possession', formation: '4-3-3' }
    ]))).episodes, 0, 'five-second sampling gaps must not establish formation persistence');
    assert.equal(continuity.phaseChange.episodes, 1);
    assert.equal(continuity.phaseChange.runs[0].phase, 'In possession');
    assert.equal(continuity.missing.episodes, 1);
    assert.equal(continuity.invalidTimestamp.runs[0].frames, 3,
      'non-numeric timestamp values must not enter formation continuity');
    const possessionRuns = await page.evaluate(() => {
      const make = (timestamp, team = 'ours', source = 'ball-proximity-estimate') => ({
        timestamp, possessionTeam: team, possessionSource: source,
        possessionEstimateStatus: 'estimated'
      });
      const invalid = [make(0), make(5), make(NaN), make(10), make(15)];
      const stringTimestamp = [make(0), make('5'), make(10)];
      const backwards = [make(0), make(5), make(4), make(9)];
      const explicitBoundary = [make(0), make(5), make(7, 'opp', 'explicit'), make(8), make(9)];
      window.splApplyPossessionPhaseConfidence(invalid);
      window.splApplyPossessionPhaseConfidence(stringTimestamp);
      window.splApplyPossessionPhaseConfidence(backwards);
      window.splApplyPossessionPhaseConfidence(explicitBoundary);
      return {
        invalid: invalid.map(frame => frame.possessionPhaseStatus),
        stringTimestamp: stringTimestamp.map(frame => frame.possessionPhaseStatus),
        backwards: backwards.map(frame => frame.possessionPhaseStatus),
        explicitBoundary: explicitBoundary.map(frame => frame.possessionPhaseStatus),
        invalidFrameTeam: invalid[2].possessionPhaseTeam
      };
    });
    assert.deepEqual(possessionRuns.invalid, [
      'repeated-proximity-estimate', 'repeated-proximity-estimate', 'unknown',
      'repeated-proximity-estimate', 'repeated-proximity-estimate'
    ], 'invalid timestamps must break proximity runs and remain unconfirmed');
    assert.equal(possessionRuns.invalidFrameTeam, '');
    assert.deepEqual(possessionRuns.stringTimestamp, [
      'single-sample-estimate', 'unknown', 'single-sample-estimate'
    ], 'numeric strings must not be accepted as numeric timestamps');
    assert.deepEqual(possessionRuns.backwards, [
      'repeated-proximity-estimate', 'repeated-proximity-estimate',
      'unknown', 'single-sample-estimate'
    ], 'out-of-order timestamps must be rejected and must not bridge possession evidence');
    assert.deepEqual(possessionRuns.explicitBoundary, [
      'repeated-proximity-estimate', 'repeated-proximity-estimate', 'explicit',
      'repeated-proximity-estimate', 'repeated-proximity-estimate'
    ], 'explicit possession labels must remain separate and break proximity continuity');
    const proximityValidation = await page.evaluate(() => {
      const estimate = window.splEstimateBallProximityPossession;
      const base = {
        ball: { x: 50, y: 50 },
        players: [
          { side: 'ours', x: 51, y: 50 },
          { side: 'opp', x: 60, y: 50 }
        ]
      };
      return {
        valid: estimate(base).status,
        nullBall: estimate({ ...base, ball: { x: null, y: 50 } }).status,
        stringBall: estimate({ ...base, ball: { x: '50', y: 50 } }).status,
        nullPlayer: estimate({ ...base, players: [{ side: 'ours', x: null, y: 50 }, base.players[1]] }).status
      };
    });
    assert.equal(proximityValidation.valid, 'estimated');
    assert.equal(proximityValidation.nullBall, 'no-ball',
      'null coordinates must not be coerced to the pitch origin');
    assert.equal(proximityValidation.stringBall, 'no-ball',
      'string coordinates must not be silently accepted as measured positions');
    assert.equal(proximityValidation.nullPlayer, 'both-teams-required',
      'a player with missing coordinates must not be treated as positioned at zero');
    const possessionBuckets = await page.evaluate(() => window.splSummarizeVideoPossessionEvidence([
      { possessionSource: 'explicit', possessionTeam: 'ours', possessionPhaseStatus: 'contested' },
      { possessionSource: 'ball-proximity-estimate', possessionTeam: 'ours', possessionPhaseStatus: 'repeated-proximity-estimate' },
      { possessionSource: 'ball-proximity-estimate', possessionTeam: 'opp', possessionPhaseStatus: 'single-sample-estimate' },
      { possessionEstimateStatus: 'contested-near-ball' },
      {},
      { possessionSource: 'ball-proximity-estimate', possessionTeam: 'ours', possessionPhaseStatus: 'unknown' }
    ]));
    assert.deepEqual(possessionBuckets, {
      ballFrames: 0, explicitFrames: 1, phaseEstimated: 1,
      singleEstimateFrames: 1, contestedFrames: 1, unconfirmedFrames: 2
    }, 'possession evidence summary must count every frame in exactly one evidence bucket');
    assert.equal(
      possessionBuckets.explicitFrames + possessionBuckets.phaseEstimated +
      possessionBuckets.singleEstimateFrames + possessionBuckets.contestedFrames +
      possessionBuckets.unconfirmedFrames,
      6,
      'mutually exclusive possession evidence buckets must account for every frame'
    );
    console.log('Full-match sequential runner UI, local decoder, no-egress, and local-data deletion tests passed.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
