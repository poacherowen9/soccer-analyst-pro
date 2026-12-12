'use strict';
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    async function openWithStoredValue(raw) {
      const context = await browser.newContext({ acceptDownloads: true });
      const page = await context.newPage();
      await page.addInitScript(value => localStorage.setItem('spl-workspace-v1', value), raw);
      await page.goto('http://127.0.0.1:4173', { waitUntil: 'domcontentloaded' });
      return { context, page };
    }

    for (const raw of ['{malformed-json', JSON.stringify({ players: {}, matches: [] })]) {
      const { context, page } = await openWithStoredValue(raw);
      await page.locator('#workspaceRecoveryNotice').waitFor();
      assert.match(await page.locator('#workspaceRecoveryNotice').innerText(), /original saved data has been preserved/i);
      assert.equal(await page.evaluate(() => localStorage.getItem('spl-workspace-v1')), raw);
      await page.evaluate(() => { db.players.push({ id: 'blocked-write', name: 'Must not overwrite' }); save(); });
      assert.equal(await page.evaluate(() => localStorage.getItem('spl-workspace-v1')), raw, 'ordinary saves must not overwrite invalid raw data');
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.locator('#workspaceRecoveryNotice').getByRole('button', { name: 'Download original saved data' }).click()
      ]);
      assert.equal(download.suggestedFilename(), 'soccer-performance-lab-recovery-raw.txt');
      await page.locator('#workspaceRecoveryNotice').getByRole('button', { name: 'Reset workspace after backup' }).click();
      page.once('dialog', dialog => dialog.accept());
      assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1'))), await page.evaluate(() => db));
      assert.equal(await page.locator('#workspaceRecoveryNotice').count(), 0);
      await context.close();
    }

    const future = JSON.stringify({ players: [], futureCollection: [{ id: 'preserve-me' }] });
    const { context, page } = await openWithStoredValue(future);
    assert.equal(await page.locator('#workspaceRecoveryNotice').count(), 0);
    await page.evaluate(() => { db.players.push({ id: 'normal-save', name: 'Normal save' }); save(); });
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1')));
    assert.deepEqual(stored.futureCollection, [{ id: 'preserve-me' }], 'unknown future collections must survive normal saves');
    assert.equal(stored.players[0].name, 'Normal save');
    const restored = await page.evaluate(() => validateWorkspaceBackup({ schemaVersion: 1, ...db }));
    assert.deepEqual(restored.futureCollection, [{ id: 'preserve-me' }], 'unknown future collections must survive validated backup export/import');
    await context.close();
    console.log('Workspace recovery browser tests passed.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
