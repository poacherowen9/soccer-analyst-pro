'use strict';
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto('http://127.0.0.1:4173', { waitUntil: 'domcontentloaded' });
    const hostileId = `qa'"><img src=x onerror=window.__matchdayXss=1>`;
    const result = await page.evaluate(id => {
      db.players = [{ id, team: "Men's", name: 'Hostile ID Player', position: 'Midfielder' }];
      db.matches = [{ id, team: "Men's", opponent: 'QA Opponent', date: '2026-12-12', for: 1, against: 0 }];
      db.matchdays = [{
        id, matchId: id, team: "Men's", formation: '4-3-3',
        startingXI: [id], substitutes: [], events: [], ratings: [],
        plan: '', halfNotes: '', postNotes: ''
      }];
      matchdayEvents.splice(0, matchdayEvents.length, { id, minute: 12, type: 'Goal', playerId: id, notes: '' });
      matchdayRatings.splice(0, matchdayRatings.length, { playerId: id, rating: 4, notes: '' });
      $('mdTeam').value = "Men's";
      const selectDiagnostics = ['mdMatch','mdTeam','mdStartingXI','mdSubs','mdFormation','mdEventPlayer','mdRatingPlayer'].map(key => { const el = $(key); return { id: key, tag: el?.tagName, selectedOptions: el?.selectedOptions === null ? 'null' : el?.selectedOptions === undefined ? 'undefined' : 'present', options: el?.options === null ? 'null' : el?.options === undefined ? 'undefined' : el.options.length }; });
      try { renderMatchday(); } catch (error) { return { renderError: error.stack || error.message, selectDiagnostics }; }
      const ids = {
        starting: $('mdStartingXI').options[0]?.value,
        match: $('mdMatch').options[1]?.value,
        eventPlayer: $('mdEventPlayer').options[1]?.value,
        ratingPlayer: $('mdRatingPlayer').options[1]?.value,
        eventButton: document.querySelector('#mdEvents button')?.dataset.recordId,
        ratingButton: document.querySelector('#mdRatings button')?.dataset.recordId,
        recordButtons: Array.from(document.querySelectorAll('#matchdays button')).map(b => b.dataset.recordId)
      };
      const containers = ['mdEvents', 'mdRatings', 'matchdays'];
      return {
        ids,
        images: containers.reduce((n, id) => n + $(id).querySelectorAll('img').length, 0),
        inlineHandlers: containers.reduce((n, id) => n + Array.from($(id).querySelectorAll('button')).filter(b => b.hasAttribute('onclick')).length, 0),
        xss: window.__matchdayXss
      };
    }, hostileId);
    assert.equal(result.renderError, undefined, 'Matchday renderer should handle its required selects: '+JSON.stringify(result.selectDiagnostics));
    assert.equal(result.images, 0, 'hostile IDs must not create HTML elements');
    assert.equal(result.inlineHandlers, 0, 'Matchday action buttons must not use inline JavaScript');
    assert.equal(result.xss, undefined);
    assert.equal(result.ids.starting, hostileId);
    assert.equal(result.ids.match, hostileId);
    assert.equal(result.ids.eventPlayer, hostileId);
    assert.equal(result.ids.ratingPlayer, hostileId);
    assert.equal(result.ids.eventButton, hostileId);
    assert.equal(result.ids.ratingButton, hostileId);
    assert.deepEqual(result.ids.recordButtons, [hostileId, hostileId, hostileId]);

    await page.locator('#mdEvents button').dispatchEvent('click');
    assert.equal(await page.evaluate(() => matchdayEvents.length), 0, 'delegated event removal should still work');
    await page.locator('#mdRatings button').dispatchEvent('click');
    assert.equal(await page.evaluate(() => matchdayRatings.length), 0, 'delegated rating removal should still work');
    const otherSinks = await page.evaluate(id => {
      db.boards = [{ id, title: 'Hostile board', markers: [], lines: [], formation: '4-3-3' }];
      db.gps = [{ id, player: id, date: '2026-12-12', distance: 100, top: 20, hsr: 5, rpe: 7 }];
      db.loadEntries = [{ id, player: id, date: '2026-12-12', activity: 'Training', duration: 60, rpe: 7, load: 420, minutesPlayed: 0, attendance: 'Present', availability: 'Available', notes: '' }];
      db.clips = [{ id, start: 0, end: 5, label: 'Hostile clip' }];
      renderBoards(); renderGps(); renderLoadData(); renderClips();
      const containers = ['boards', 'gpsList', 'loadEntries', 'clipList'];
      return {
        recordIds: containers.map(container => Array.from($(container).querySelectorAll('[data-record-id]')).map(button => button.dataset.recordId)),
        inlineHandlers: containers.reduce((n, container) => n + Array.from($(container).querySelectorAll('button')).filter(button => button.hasAttribute('onclick')).length, 0),
        images: containers.reduce((n, container) => n + $(container).querySelectorAll('img').length, 0)
      };
    }, hostileId);
    assert.deepEqual(otherSinks.recordIds, [[hostileId, hostileId, hostileId], [hostileId], [hostileId], [hostileId]]);
    assert.equal(otherSinks.inlineHandlers, 0, 'board, GPS, workload and clip actions must not use inline JavaScript');
    assert.equal(otherSinks.images, 0, 'hostile persisted IDs must not create elements in other saved-record views');
    for (const [selector, expected] of [
      ['#boards button[data-board-action="delete"]', 0],
      ['#gpsList button[data-gps-action="delete"]', 0],
      ['#loadEntries button[data-load-action="delete"]', 0],
      ['#clipList button[data-clip-action="delete"]', 0]
    ]) {
      if (selector.includes('#gpsList') || selector.includes('#loadEntries')) page.once('dialog', dialog => dialog.accept());
      await page.locator(selector).dispatchEvent('click');
      assert.equal(await page.evaluate(key => ({boards:db.boards.length,gps:db.gps.length,loadEntries:db.loadEntries.length,clips:db.clips.length})[key], selector.includes('#boards')?'boards':selector.includes('#gpsList')?'gps':selector.includes('#loadEntries')?'loadEntries':'clips'), expected, selector+' delegated deletion failed');
    }
    const opposition = await page.evaluate(id => {
      db.opposition = [{ id, name: 'Hostile opposition', formation: '4-3-3', outFormation: '4-4-2', matchId: '' }];
      $('oppSearch').value = '';
      renderOpposition();
      const host = $('opposition');
      return {
        ids: Array.from(host.querySelectorAll('[data-record-id]')).map(button => button.dataset.recordId),
        actions: Array.from(host.querySelectorAll('[data-opposition-action]')).map(button => button.dataset.oppositionAction),
        inlineHandlers: Array.from(host.querySelectorAll('button')).filter(button => button.hasAttribute('onclick')).length,
        images: host.querySelectorAll('img').length
      };
    }, hostileId);
    assert.deepEqual(opposition.ids, [hostileId, hostileId, hostileId, hostileId, hostileId]);
    assert.deepEqual(opposition.actions, ['edit', 'export', 'delete', 'shape-in', 'shape-out']);
    assert.equal(opposition.inlineHandlers, 0, 'opposition record actions must not use inline JavaScript');
    assert.equal(opposition.images, 0, 'hostile opposition IDs must not create HTML elements');
    await page.locator('#opposition button[data-opposition-action="edit"]').dispatchEvent('click');
    assert.equal(await page.evaluate(() => editingOppositionId), hostileId, 'delegated opposition edit should preserve the exact ID');
    page.once('dialog', dialog => dialog.accept());
    await page.locator('#opposition button[data-opposition-action="delete"]').dispatchEvent('click');
    assert.equal(await page.evaluate(() => db.opposition.length), 0, 'delegated opposition delete should work');

    await page.evaluate(id => {
      db.players = [{ id, team: "Men's", name: 'Report Player', position: 'Midfielder' }];
      db.matches = [{ id, team: "Men's", opponent: 'Report Opponent', date: '2026-12-12', for: 1, against: 0, competition: 'QA' }];
      db.events = [{ id: 'qa-event', matchId: id, team: 'Our team', player: id, type: 'Shot', outcome: 'Saved', sec: 10, shotX: '10%;background:url(javascript:alert(1))', shotY: '50%;color:red', notes: 'QA evidence' }];
      $('reportMatch').innerHTML = '<option value="' + id.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;') + '">QA match</option>';
      $('reportMatch').value = id;
      $('summary').value = '';
      $('priorities').value = '';
    }, hostileId);
    await page.locator('#makeReport').dispatchEvent('click');
    const reportAction = await page.evaluate(() => {
      const button = $('report').querySelector('[data-report-action="create-player-plan"]');
      return button ? { matchId: button.dataset.matchId, playerId: button.dataset.playerId, inline: button.hasAttribute('onclick'), images: $('report').querySelectorAll('img').length } : null;
    });
    assert.deepEqual(reportAction, { matchId: hostileId, playerId: hostileId, inline: false, images: 0 });
    assert.equal(await page.locator('#report .shot-dot').count(), 0, 'malformed imported shot coordinates must not enter CSS styles');
    assert.equal(await page.evaluate(() => safeExternalUrl('javascript:alert(1)')), '#', 'non-HTTP source links must be rejected');
    assert.equal(await page.evaluate(() => safeExternalUrl('https://example.com/source')), 'https://example.com/source', 'ordinary HTTPS source links should remain usable');
    await page.locator('#report button[data-report-action="create-player-plan"]').dispatchEvent('click');
    assert.equal(await page.locator('#modalTitle').textContent(), 'Create plan from match evidence', 'delegated report action should resolve the intended match and player');
    const training = await page.evaluate(id => {
      db.training = [{
        id, title: 'Hostile training plan', team: "Men's", category: 'Tactical',
        date: '2026-12-12', duration: 60, objective: 'QA', setup: '', plan: '', review: '',
        drills: [], delivery: null
      }];
      $('tTeam').value = 'All teams';
      $('tSearch').value = '';
      renderTraining();
      const host = $('trainingList');
      return {
        ids: ['[data-duplicate-plan]','[data-delete-plan]'].map(selector => host.querySelector(selector)?.getAttribute(selector.slice(1,-1))),
        rawIds: ['[data-duplicate-plan]','[data-delete-plan]'].map(selector => host.querySelector(selector)?.dataset[selector.includes('duplicate')?'duplicatePlan':'deletePlan']),
        inlineHandlers: Array.from(host.querySelectorAll('button')).filter(button => button.hasAttribute('onclick')).length,
        images: host.querySelectorAll('img').length
      };
    }, hostileId);
    assert.deepEqual(training.rawIds, [hostileId, hostileId]);
    assert.equal(training.inlineHandlers, 0, 'saved training actions must not use inline JavaScript');
    assert.equal(training.images, 0, 'hostile training IDs must not create HTML elements');
    const hostileValue = '<img src=x onerror=window.__storedValueXss=1>';
    const persistedValues = await page.evaluate(({ value, id }) => {
      if (db.players[0]) db.players[0].name = value;
      db.tacticalSnapshots = [{ id: 'qa-snapshot', phase: value, formation: value, confidence: value }];
      db.clips = [{ id: 'qa-clip', start: 0, end: 5, label: value }];
      renderTacticalSnapshots(); renderClips();
      db.developmentPlans = [{
        id: 'qa-plan', playerId: id, focus: 'Technical', status: 'Active', progress: 20,
        cornerRatings: { technical: { coach: value, player: value } },
        skillRatings: { 'First touch': { coach: value, player: value, evidence: value } },
        ratingHistory: [{ date: '2026-12-12', cornerRatings: { technical: { coach: value, player: value } }, skillRatings: { 'First touch': { coach: value, player: value } } }],
        reviews: [], playerAssessment: null
      }];
      renderDevelopmentPlans();
      matchdayEvents.splice(0, matchdayEvents.length, { id: 'qa-event', minute: value, type: 'Goal', playerId: id, notes: value });
      matchdayRatings.splice(0, matchdayRatings.length, { playerId: id, rating: value, notes: value });
      renderMatchdayLists();
      db.loadEntries = [{ id: 'qa-load', player: id, date: '2026-12-12', activity: value, duration: value, rpe: value, load: value, minutesPlayed: value, attendance: value, availability: value, notes: value }];
      db.gps = [{ id: 'qa-gps', player: id, date: '2026-12-12', distance: value, top: value, hsr: value, rpe: value }];
      renderLoadData(); renderGps();
      const containers = ['developmentPlans', 'mdEvents', 'mdRatings', 'loadEntries', 'gpsList', 'shapeSnapshots', 'clipList'];
      return {
        images: containers.reduce((n, id) => n + $(id).querySelectorAll('img').length, 0),
        xss: window.__storedValueXss,
        escapedText: containers.map(id => $(id).textContent.includes(value))
      };
    }, { value: hostileValue, id: hostileId });
    assert.equal(persistedValues.images, 0, 'persisted numeric-looking values must not create HTML elements');
    assert.equal(persistedValues.xss, undefined, 'persisted rating and workload values must not execute HTML');
    assert.ok(persistedValues.escapedText.every(Boolean), 'hostile values should remain visible as literal text');
    const developmentModal = await page.evaluate(() => {
      developmentPlanModal(db.developmentPlans[0]);
      const body = $('modalBody');
      return {
        images: body.querySelectorAll('img').length,
        text: body.textContent,
        playerRatings: ['dpPlayerTechnical','dpPlayerTactical','dpPlayerPhysical','dpPlayerPsychosocial'].map(id => $(id)?.textContent)
      };
    });
    assert.equal(developmentModal.images, 0, 'hostile player self-ratings must not create elements in the development editor');
    assert.ok(developmentModal.text.includes(hostileValue), 'hostile self-rating data should remain visible as literal text');

    const tacticalSvg = await page.evaluate(async () => {
      markers = [{ id: 'qa-marker', x: '20" onload="window.__svgXss=1', y: '35', label: 'Safe label', side: 'ours' }];
      lines = [{ mode: 'pass', x1: '10" onload="window.__svgXss=1', y1: 20, x2: 80, y2: 90 }];
      ballPosition = { x: '50" onload="window.__svgXss=1', y: 50 };
      drawPitch();
      const marker = document.querySelector('.marker');
      const markerLeft = marker?.style.left;
      const svgLine = document.querySelector('#lineSvg line');
      const svgX1 = svgLine?.getAttribute('x1');
      let captured;
      const originalUrl = URL.createObjectURL;
      const originalClick = HTMLAnchorElement.prototype.click;
      URL.createObjectURL = blob => { captured = blob; return 'blob:qa'; };
      HTMLAnchorElement.prototype.click = function () {};
      try { exportTacticalBoard('svg'); }
      finally { URL.createObjectURL = originalUrl; HTMLAnchorElement.prototype.click = originalClick; }
      const svg = captured ? await captured.text() : '';
      return { markerLeft, svgX1, svgHasHandler: /onload\s*=|onerror\s*=/i.test(svg), xss: window.__svgXss, svg };
    });
    assert.equal(tacticalSvg.markerLeft, '0%', 'tactical marker CSS coordinates must be clamped');
    assert.equal(tacticalSvg.svgX1, '0', 'tactical SVG coordinates must be numeric');
    assert.equal(tacticalSvg.svgHasHandler, false, 'exported tactical SVG must not contain injected event handlers');
    assert.equal(tacticalSvg.xss, undefined, 'hostile tactical coordinates must not execute');
    const publicProviderValues = await page.evaluate(value => {
      skillCornerDynamicState = {
        match: {
          id: value, date_time: value,
          home_team: { short_name: value }, away_team: { name: value },
          home_team_score: value, away_team_score: value
        },
        events: [{
          minute_start: value, second_start: value, team_shortname: value,
          event_type: value, event_subtype: value, player_name: value,
          player_in_possession_name: value, team_in_possession_phase_type: value,
          team_out_of_possession_phase_type: value, duration: 10,
          distance_covered: 5, speed_avg: 2, xthreat: 0.1,
          pass_epv_total: 0.2, first_line_break_type: value,
          overall_pressure_start: value, pass_distance: 3,
          pass_outcome: value, n_passing_options: 1, n_off_ball_runs: 1,
          defensive_structure: value, n_defensive_lines: 2,
          organised_defense: value, possession_danger: value
        }],
        phases: [{
          team_in_possession_shortname: value,
          team_in_possession_phase_type: value,
          team_out_of_possession_phase_type: value,
          duration: 10, team_in_possession_width_start: 20,
          team_in_possession_width_end: 30, team_in_possession_length_start: 40,
          team_in_possession_length_end: 50
        }]
      };
      $('skillCornerDynamicSearch').value = '';
      $('skillCornerDynamicType').value = '';
      $('skillCornerDynamicTeam').value = '';
      $('skillCornerDynamicPhase').value = '';
      skillCornerRenderDynamicMatch();
      const host = $('skillCornerDynamicResults');
      return {
        images: host.querySelectorAll('img').length,
        textIncludesValue: host.textContent.includes(value),
        xss: window.__storedValueXss,
        unescapedOptionMarkup: Array.from(host.querySelectorAll('option')).filter(option => option.outerHTML.includes('<img')).length
      };
    }, hostileValue);
    assert.equal(publicProviderValues.images, 0, 'provider-supplied metadata must not create HTML elements');
    assert.equal(publicProviderValues.textIncludesValue, true, 'provider metadata should remain visible as text');
    assert.equal(publicProviderValues.xss, undefined, 'provider-supplied metadata must not execute HTML');
    assert.equal(publicProviderValues.unescapedOptionMarkup, 0, 'provider names in select markup must be HTML-escaped');
    const hostileWyscout = await page.evaluate(value => {
      db.wyscoutImports = [{
        matchId: 'qa-wyscout', label: value, date: '2026-12-12',
        events: [{
          id: 'qa-event', eventId: 1, eventSec: 12, matchPeriod: '1H',
          eventName: value, subEventName: value, playerId: 'p1', playerName: value,
          playerRole: value, playerNationality: value, playerFoot: value,
          teamId: 't1', teamName: value, teamCountry: value,
          positions: [{ x: 25, y: 50 }, { x: 75, y: 50 }], tags: []
        }]
      }];
      window.splWyscoutSelectedMatchId = 'qa-wyscout';
      renderWyscoutDataset();
      const containers = ['wyscoutDatasetResults', 'wyscoutEventRows'];
      return {
        images: containers.reduce((n, id) => n + $(id).querySelectorAll('img').length, 0),
        inlineHandlers: containers.reduce((n, id) => n + Array.from($(id).querySelectorAll('*')).filter(el => Array.from(el.attributes).some(a => /^on/i.test(a.name))).length, 0),
        text: containers.map(id => $(id).textContent.includes(value))
      };
    }, hostileValue);
    assert.equal(hostileWyscout.images, 0, 'hostile imported Wyscout metadata must not create HTML elements');
    assert.equal(hostileWyscout.inlineHandlers, 0, 'hostile imported Wyscout metadata must not create event handlers');
    assert.ok(hostileWyscout.text.every(Boolean), 'imported Wyscout metadata should remain visible as text');
    const practiceSvg = await page.evaluate(id => {
      const hostile = '10" onload="window.__practiceSvgXss=1';
      const html = professionalPracticeDiagram(['Passing'], 0, {
        diagramEdits: { 0: { home: [[hostile, 50]], away: [] } },
        arrowEdits: { 0: { 0: [hostile, 10, 50, 60] } },
        diagramBallEdits: { 0: [hostile, 30] }
      }, id);
      const host = document.createElement('div');
      host.innerHTML = html;
      return {
        handlers: host.querySelectorAll('[onload],[onerror]').length,
        pathX: host.querySelector('[data-arrow-path-index]')?.getAttribute('data-x1'),
        playerX: host.querySelector('[data-player-team="home"]')?.getAttribute('cx'),
        ballX: host.querySelector('[data-ball-marker]')?.getAttribute('cx'),
        xss: window.__practiceSvgXss,
        imageCount: host.querySelectorAll('img').length
      };
    }, hostileId);
    assert.equal(practiceSvg.handlers, 0, 'editable practice SVG must not contain injected event handlers');
    assert.equal(practiceSvg.pathX, '0', 'editable arrow coordinates must be clamped before SVG attributes');
    assert.equal(practiceSvg.playerX, '0', 'editable player coordinates must be clamped before SVG attributes');
    assert.equal(practiceSvg.ballX, '0', 'editable ball coordinates must be clamped before SVG attributes');
    assert.equal(practiceSvg.xss, undefined, 'hostile practice diagram data must not execute');
    assert.equal(practiceSvg.imageCount, 0, 'hostile diagram IDs must not create HTML elements');
    const csvSafety = await page.evaluate(() => ({
      equals: csvCell('=HYPERLINK("https://evil.example","click")'),
      plus: csvCell('  +SUM(A1:A2)'),
      minusFormula: csvCell('-1+2'),
      atFormula: csvCell('\t@SUM(1,1)'),
      negativeNumber: csvCell('-1.5'),
      normal: csvCell('Player')
    }));
    assert.ok(csvSafety.equals.startsWith('"\'='), 'equals-prefixed CSV cells must be neutralized');
    assert.ok(csvSafety.plus.startsWith('"\'  +'), 'whitespace-prefixed plus formulas must be neutralized');
    assert.ok(csvSafety.minusFormula.startsWith('"\'-'), 'minus-prefixed formula strings must be neutralized');
    assert.ok(csvSafety.atFormula.startsWith('"\'\t@'), 'tab-prefixed at-sign formulas must be neutralized');
    assert.equal(csvSafety.negativeNumber, '"-1.5"', 'negative numeric values should remain numeric');
    assert.equal(csvSafety.normal, '"Player"', 'ordinary text should remain unchanged');
    const assessmentPage = await browser.newPage();
    await assessmentPage.goto('http://127.0.0.1:4173', { waitUntil: 'domcontentloaded' });
    const assessmentName = `O'Connor & ⚽ <img src=x onerror=window.__assessmentXss=1>`;
    const assessmentText = `Notes & punctuation ' " ⚽ <svg onload=window.__assessmentXss=1></svg>`;
    const assessmentSkill = `Scanning <img src=x onerror=window.__assessmentXss=1>`;
    await assessmentPage.evaluate(name => {
      db.players = [{ id: 'assessment-player', name, team: "Men's", position: 'Midfielder' }];
      db.developmentPlans = [{ id: 'assessment-plan', playerId: 'assessment-player', focus: 'Scanning', cornerRatings: {}, skillRatings: {}, reviews: [], ratingHistory: [] }];
      render();
    }, assessmentName);
    const assessment = {
      type: 'spl-player-self-assessment', version: 1, playerName: assessmentName,
      cornerRatings: { technical: 4, tactical: 3, physical: 3, psychosocial: 4 },
      positionSkills: { [assessmentSkill]: 4 }, positionSkillNotes: { [assessmentSkill]: assessmentText },
      reflection: { strengths: assessmentText }
    };
    await assessmentPage.locator('#playerAssessmentFile').setInputFiles({
      name: 'synthetic-assessment.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(assessment))
    });
    await assessmentPage.waitForFunction(() => document.getElementById('assessmentImportStatus').textContent.includes('Response ready'));
    await assessmentPage.locator('#importPlayerAssessment').dispatchEvent('click');
    const assessmentRender = await assessmentPage.evaluate(() => {
      const host = document.getElementById('developmentPlans');
      return { text: host.textContent, active: host.querySelectorAll('img,svg,[onerror],[onload]').length, executed: window.__assessmentXss };
    });
    assert.equal(assessmentRender.active, 0, 'assessment strings must not create active elements');
    assert.equal(assessmentRender.executed, undefined, 'assessment strings must not execute');
    for (const text of [assessmentName, assessmentText, assessmentSkill]) assert.ok(assessmentRender.text.includes(text), 'assessment text must remain intact in the plan');
    const reportDownload = assessmentPage.waitForEvent('download');
    await assessmentPage.locator('#developmentPlans [data-plan-action="export"]').dispatchEvent('click');
    const reportPath = await (await reportDownload).path();
    const reportHtml = require('node:fs').readFileSync(reportPath, 'utf8');
    const report = await assessmentPage.evaluate(html => {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      return { text: doc.body.textContent, active: doc.querySelectorAll('img,svg,[onerror],[onload]').length };
    }, reportHtml);
    assert.equal(report.active, 0, 'assessment report must not contain injected active elements');
    for (const text of [assessmentName, assessmentText, assessmentSkill]) assert.ok(report.text.includes(text), 'assessment text must remain intact in the report');
    await assessmentPage.close();
    console.log('Matchday hostile-ID browser tests passed.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
