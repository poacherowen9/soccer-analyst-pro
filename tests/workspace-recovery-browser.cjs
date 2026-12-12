'use strict';
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');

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

    for (const raw of ['{malformed-json', JSON.stringify({ players: {}, matches: [] }), JSON.stringify({ players: [null] }), '{"players":[],"__proto__":{"polluted":true}}', '{"players":[],"constructor":[]}', '{"players":[],"bad key":[]}']) {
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
      assert.equal(fs.readFileSync(await download.path(), 'utf8'), raw);
      await page.locator('#workspaceRecoveryNotice').getByRole('button', { name: 'Restore a valid backup' }).click();
      assert.equal(await page.locator('#restoreFile').evaluate(el => el === document.activeElement), true);
      const [backupDownload] = await Promise.all([
        page.waitForEvent('download'),
        page.locator('#backup').click()
      ]);
      assert.equal(fs.readFileSync(await backupDownload.path(), 'utf8'), raw, 'normal backup must export original data during recovery');
      await page.evaluate(() => {
        const original = Storage.prototype.setItem;
        Storage.prototype.setItem = function(key, value) {
          if (key === 'spl-workspace-v1') throw new Error('simulated storage failure');
          return original.call(this, key, value);
        };
        window.restoreStorageSetItem = () => { Storage.prototype.setItem = original; };
      });
      page.once('dialog', dialog => dialog.accept());
      await page.locator('#workspaceRecoveryNotice').getByRole('button', { name: 'Reset workspace after backup' }).click();
      assert.equal(await page.evaluate(() => localStorage.getItem('spl-workspace-v1')), raw, 'failed reset must preserve original data');
      assert.equal(await page.locator('#workspaceRecoveryNotice').count(), 1);
      await page.evaluate(() => window.restoreStorageSetItem());
      page.once('dialog', dialog => dialog.accept());
      await page.locator('#workspaceRecoveryNotice').getByRole('button', { name: 'Reset workspace after backup' }).click();
      assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1'))), await page.evaluate(() => db));
      assert.equal(await page.locator('#workspaceRecoveryNotice').count(), 0);
      await context.close();
    }

    const future = JSON.stringify({ players: [], futureCollection: [{ id: 'preserve-me' }] });
    const { context, page } = await openWithStoredValue(future);
    assert.equal(await page.locator('#workspaceRecoveryNotice').count(), 0);
    assert.equal(await page.evaluate(() => localStorage.getItem('spl-workspace-v1')), future, 'hydration must not rewrite future data');
    await page.evaluate(() => { db.players.push({ id: 'normal-save', name: 'Normal save' }); save(); });
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1')));
    assert.deepEqual(stored.futureCollection, [{ id: 'preserve-me' }], 'unknown future collections must survive normal saves');
    assert.equal(stored.players[0].name, 'Normal save');
    const restored = await page.evaluate(() => validateWorkspaceBackup({ schemaVersion: 1, ...db }));
    assert.deepEqual(restored.futureCollection, [{ id: 'preserve-me' }], 'unknown future collections must survive validated backup export/import');
    await context.close();

    const versionedRaw = JSON.stringify({ players: [], schemaVersion: 999, futureCollection: [{ id: 'future-1' }] });
    const versioned = await openWithStoredValue(versionedRaw);
    assert.equal(await versioned.page.evaluate(() => localStorage.getItem('spl-workspace-v1')), versionedRaw);
    await versioned.page.locator('[data-page="data"]').click();
    const [versionedDownload] = await Promise.all([
      versioned.page.waitForEvent('download'),
      versioned.page.locator('#backup').click()
    ]);
    const exported = JSON.parse(fs.readFileSync(await versionedDownload.path(), 'utf8'));
    assert.equal(exported.schemaVersion, 1, 'stored metadata must not override backup format version');
    assert.deepEqual(exported.futureCollection, [{ id: 'future-1' }]);
    assert.equal(await versioned.page.evaluate(value => validateWorkspaceBackup(value).futureCollection[0].id, exported), 'future-1');
    await versioned.page.evaluate(() => save());
    assert.equal(JSON.parse(await versioned.page.evaluate(() => localStorage.getItem('spl-workspace-v1'))).schemaVersion, 999, 'ordinary saves must preserve stored metadata');
    await versioned.context.close();

    const raw = '{preserve-before-restore';
    const recovery = await openWithStoredValue(raw);
    await recovery.page.locator('[data-page="data"]').click();
    const backup = await recovery.page.evaluate(() => ({ schemaVersion: 1, ...blank(), futureCollection: [{ id: 'future-1' }] }));
    await recovery.page.locator('#restoreFile').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
    await recovery.page.evaluate(() => {
      const original = render;
      let first = true;
      render = () => { if (first) { first = false; throw new Error('simulated render failure'); } return original(); };
    });
    recovery.page.on('dialog', dialog => dialog.accept());
    const failedRestore = recovery.page.waitForEvent('dialog', dialog => dialog.type() === 'alert');
    await recovery.page.locator('#restore').click();
    assert.match((await failedRestore).message(), /Backup not restored/);
    assert.equal(await recovery.page.evaluate(() => localStorage.getItem('spl-workspace-v1')), raw, 'failed restore must roll back original bytes');
    assert.equal(await recovery.page.locator('#workspaceRecoveryNotice').count(), 1);
    await recovery.page.evaluate(() => save());
    assert.equal(await recovery.page.evaluate(() => localStorage.getItem('spl-workspace-v1')), raw, 'failed restore must retain recovery lock');
    const successfulRestore = recovery.page.waitForEvent('dialog', dialog => dialog.type() === 'alert');
    await recovery.page.locator('#restore').click();
    assert.match((await successfulRestore).message(), /Backup restored/);
    assert.equal(await recovery.page.locator('#workspaceRecoveryNotice').count(), 0);
    assert.deepEqual((await recovery.page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1')))).futureCollection, backup.futureCollection);
    await recovery.context.close();

    const rollback = await openWithStoredValue(raw);
    await rollback.page.locator('[data-page="data"]').click();
    await rollback.page.locator('#restoreFile').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
    await rollback.page.evaluate(() => {
      const original = Storage.prototype.setItem;
      let writes = 0;
      Storage.prototype.setItem = function(key, value) {
        if (key === 'spl-workspace-v1' && ++writes > 1) throw new Error('simulated rollback failure');
        return original.call(this, key, value);
      };
      render = () => { throw new Error('simulated render failure'); };
    });
    rollback.page.on('dialog', dialog => dialog.accept());
    const rollbackAlert = rollback.page.waitForEvent('dialog', dialog => dialog.type() === 'alert');
    await rollback.page.locator('#restore').click();
    assert.match((await rollbackAlert).message(), /Could not roll back browser storage/);
    const rollbackStored = await rollback.page.evaluate(() => localStorage.getItem('spl-workspace-v1'));
    await rollback.page.evaluate(() => save());
    assert.equal(await rollback.page.evaluate(() => localStorage.getItem('spl-workspace-v1')), rollbackStored, 'rollback failure must block subsequent saves');
    const [rollbackDownload] = await Promise.all([
      rollback.page.waitForEvent('download'),
      rollback.page.locator('#workspaceRecoveryNotice').getByRole('button', { name: 'Download original saved data' }).click()
    ]);
    assert.equal(fs.readFileSync(await rollbackDownload.path(), 'utf8'), raw);
    await rollback.context.close();

    const resetRender = await openWithStoredValue(raw);
    await resetRender.page.evaluate(() => { render = () => { throw new Error('simulated render failure'); }; });
    const resetDialogs = [];
    resetRender.page.on('dialog', dialog => { resetDialogs.push(dialog.message()); return dialog.accept(); });
    await resetRender.page.locator('#workspaceRecoveryNotice').getByRole('button', { name: 'Reset workspace after backup' }).click();
    assert.match(resetDialogs[1], /workspace was reset/i);
    assert.deepEqual(await resetRender.page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1'))), await resetRender.page.evaluate(() => blank()));
    await resetRender.context.close();

    const unavailable = await browser.newContext();
    const unavailablePage = await unavailable.newPage();
    await unavailablePage.addInitScript(value => {
      localStorage.setItem('spl-workspace-v1', value);
      const original = Storage.prototype.getItem;
      let first = true;
      Storage.prototype.getItem = function(key) {
        if (key === 'spl-workspace-v1' && first) { first = false; throw new Error('simulated read failure'); }
        return original.call(this, key);
      };
    }, raw);
    await unavailablePage.goto('http://127.0.0.1:4173', { waitUntil: 'domcontentloaded' });
    await unavailablePage.locator('#workspaceRecoveryNotice').waitFor();
    assert.equal(await unavailablePage.locator('#workspaceRecoveryNotice').getByRole('button', { name: 'Download original saved data' }).isDisabled(), true);
    assert.equal(await unavailablePage.locator('#workspaceRecoveryNotice').getByRole('button', { name: 'Reset workspace after backup' }).isDisabled(), true);
    await unavailablePage.evaluate(() => save());
    assert.equal(await unavailablePage.evaluate(() => localStorage.getItem('spl-workspace-v1')), raw, 'failed hydration read must block saves');
    await unavailable.close();
    console.log('Workspace recovery browser tests passed.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
