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
      renderMatchday();
      const ids = {
        starting: $('mdStartingXI').options[0]?.value,
        match: $('mdMatch').options[1]?.value,
        eventPlayer: $('mdEventPlayer').options[1]?.value,
        ratingPlayer: $('mdRatingPlayer').options[1]?.value,
        eventButton: $('mdEvents button')?.dataset.recordId,
        ratingButton: $('mdRatings button')?.dataset.recordId,
        recordButtons: Array.from($('matchdays button')).map(b => b.dataset.recordId)
      };
      const containers = ['mdEvents', 'mdRatings', 'matchdays'];
      return {
        ids,
        images: containers.reduce((n, id) => n + $(id).querySelectorAll('img').length, 0),
        inlineHandlers: containers.reduce((n, id) => n + Array.from($(id).querySelectorAll('button')).filter(b => b.hasAttribute('onclick')).length, 0),
        xss: window.__matchdayXss
      };
    }, hostileId);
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

    await page.locator('#mdEvents button').click();
    assert.equal(await page.evaluate(() => matchdayEvents.length), 0, 'delegated event removal should still work');
    await page.locator('#mdRatings button').click();
    assert.equal(await page.evaluate(() => matchdayRatings.length), 0, 'delegated rating removal should still work');
    console.log('Matchday hostile-ID browser tests passed.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
