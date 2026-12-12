'use strict';
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    async function openWithStoredValue(raw) {
      const context = await browser.newContext({ acceptDownloads: true });
      const page = await context.newPage();
      await page.addInitScript(value => {
        if (!sessionStorage.getItem('seeded')) {
          localStorage.setItem('spl-workspace-v1', value);
          sessionStorage.setItem('seeded', 'yes');
        }
      }, raw);
      await page.goto('http://127.0.0.1:4173', { waitUntil: 'domcontentloaded' });
      return { context, page };
    }

    async function restore(page, backup) {
      await page.locator('#restoreFile').setInputFiles({
        name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup))
      });
      let finish;
      const result = new Promise(resolve => { finish = resolve; });
      const onDialog = async dialog => {
        if (dialog.type() === 'confirm') await dialog.accept();
        else { const message = dialog.message(); await dialog.accept(); finish(message); }
      };
      page.on('dialog', onDialog);
      await page.evaluate(() => $('restore').click());
      let timeout;
      try {
        return await Promise.race([result, new Promise((_, reject) => {
          timeout = setTimeout(() => reject(new Error('Restore did not report a result')), 5000);
        })]);
      } finally {
        clearTimeout(timeout);
        page.off('dialog', onDialog);
      }
    }

    for (const raw of [
      '{malformed-json',
      JSON.stringify({ players: {}, matches: [] }),
      '{"players":[{"nested":{"__proto__":{"polluted":true}}}]}',
      '{"trackingFrames":[{}]}',
      '{"constructor":[]}',
      '{"futureCollection":[{"url":"javascript:alert(1)"}]}'
    ]) {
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
      assert.equal(await fs.readFile(await download.path(), 'utf8'), raw);
      page.once('dialog', dialog => dialog.accept());
      await page.locator('#workspaceRecoveryNotice').getByRole('button', { name: 'Reset workspace after backup' }).click();
      assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1'))), await page.evaluate(() => db));
      assert.equal(await page.locator('#workspaceRecoveryNotice').count(), 0);
      await page.reload();
      assert.equal(await page.locator('#workspaceRecoveryNotice').count(), 0);
      assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1'))), await page.evaluate(() => db));
      await context.close();
    }

    const future = JSON.stringify({ players: [], trackingFrames: [{ timestamp: 0, players: [{ id: "O'Connor #9", label: '9', side: 'ours', x: 50, y: 50 }] }], futureCollection: [{ id: 'preserve-me' }] });
    const { context, page } = await openWithStoredValue(future);
    assert.equal(await page.locator('#workspaceRecoveryNotice').count(), 0);
    await page.evaluate(() => { db.players.push({ id: 'normal-save', name: 'Normal save' }); save(); });
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1')));
    assert.deepEqual(stored.futureCollection, [{ id: 'preserve-me' }], 'unknown future collections must survive normal saves');
    assert.equal(stored.players[0].name, 'Normal save');
    const [backupDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.evaluate(() => $('backup').click())
    ]);
    const backup = JSON.parse(await fs.readFile(await backupDownload.path(), 'utf8'));
    assert.deepEqual(backup.futureCollection, [{ id: 'preserve-me' }]);
    assert.match(await restore(page, backup), /Backup restored/);
    await page.reload();
    assert.deepEqual(await page.evaluate(() => db.futureCollection), [{ id: 'preserve-me' }], 'future collections must survive restore and reload');
    assert.equal(await page.evaluate(() => db.trackingFrames[0].players[0].id), "O'Connor #9");
    const original = await page.evaluate(() => ({ memory: JSON.stringify(db), stored: localStorage.getItem(KEY) }));
    const replacement = { ...backup, players: [{ id: 'replacement', name: 'Replacement' }] };
    for (const failure of ['write', 'render']) {
      await page.evaluate(mode => {
        if (mode === 'write') {
          window.originalSetItem = Storage.prototype.setItem;
          Storage.prototype.setItem = function(key, value) {
            if (key === 'spl-workspace-v1') throw new DOMException('Quota exceeded', 'QuotaExceededError');
            return window.originalSetItem.call(this, key, value);
          };
        } else {
          window.originalRender = render;
          render = () => { throw new Error('render failed'); };
        }
      }, failure);
      assert.match(await restore(page, replacement), /Backup not restored/);
      assert.deepEqual(await page.evaluate(() => ({ memory: JSON.stringify(db), stored: localStorage.getItem(KEY) })), original);
      await page.evaluate(mode => {
        if (mode === 'write') Storage.prototype.setItem = window.originalSetItem;
        else render = window.originalRender;
      }, failure);
    }
    await page.evaluate(() => {
      window.originalGetItem = Storage.prototype.getItem;
      Storage.prototype.getItem = function(key) {
        if (key === 'spl-workspace-v1') throw new DOMException('Read unavailable', 'SecurityError');
        return window.originalGetItem.call(this, key);
      };
    });
    assert.match(await restore(page, replacement), /Backup restored/, 'restore should not depend on reading storage before writing');
    await page.evaluate(() => { Storage.prototype.getItem = window.originalGetItem; });
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem(KEY)).players), replacement.players);
    assert.match(await restore(page, backup), /Backup restored/);
    for (const bad of [
      JSON.parse('{"futureCollection":{"__proto__":{"polluted":true}}}'),
      { futureCollection: [{ src: 'javascript:alert(1)' }] },
      JSON.parse('{"constructor":[]}'),
      { players: [null] }
    ]) {
      assert.match(await restore(page, { ...backup, ...bad }), /Backup not restored/);
      assert.deepEqual(await page.evaluate(() => ({ memory: JSON.stringify(db), stored: localStorage.getItem(KEY) })), original);
    }
    await context.close();
    const recovery = await openWithStoredValue('{broken');
    const recoveryBackup = { ...backup, futureCollection: [{ id: 'recovered' }] };
    await recovery.page.evaluate(() => {
      window.originalSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function(key, value) {
        if (key === 'spl-workspace-v1') throw new DOMException('Quota exceeded', 'QuotaExceededError');
        return window.originalSetItem.call(this, key, value);
      };
    });
    const recoveryMemory = await recovery.page.evaluate(() => JSON.stringify(db));
    assert.match(await restore(recovery.page, recoveryBackup), /Backup not restored/);
    assert.equal(await recovery.page.evaluate(() => localStorage.getItem(KEY)), '{broken');
    assert.equal(await recovery.page.evaluate(() => JSON.stringify(db)), recoveryMemory);
    assert.equal(await recovery.page.locator('#workspaceRecoveryNotice').count(), 1);
    recovery.page.once('dialog', dialog => dialog.accept());
    await recovery.page.locator('#workspaceRecoveryNotice').getByRole('button', { name: 'Reset workspace after backup' }).click();
    assert.equal(await recovery.page.evaluate(() => localStorage.getItem(KEY)), '{broken');
    assert.equal(await recovery.page.evaluate(() => JSON.stringify(db)), recoveryMemory);
    assert.equal(await recovery.page.locator('#workspaceRecoveryNotice').count(), 1);
    await recovery.page.evaluate(() => { Storage.prototype.setItem = window.originalSetItem; });
    assert.match(await restore(recovery.page, recoveryBackup), /Backup restored/);
    await recovery.page.reload();
    assert.equal(await recovery.page.locator('#workspaceRecoveryNotice').count(), 0);
    assert.deepEqual(await recovery.page.evaluate(() => db.futureCollection), [{ id: 'recovered' }]);
    await recovery.context.close();
    const unavailableContext = await browser.newContext();
    const unavailablePage = await unavailableContext.newPage();
    await unavailablePage.addInitScript(() => {
      const get = Storage.prototype.getItem;
      Storage.prototype.getItem = function(key) {
        if (key === 'spl-workspace-v1') throw new DOMException('Unavailable', 'SecurityError');
        return get.call(this, key);
      };
    });
    await unavailablePage.goto('http://127.0.0.1:4173', { waitUntil: 'domcontentloaded' });
    assert.match(await unavailablePage.locator('#workspaceRecoveryNotice').innerText(), /storage could not be read/i);
    assert.equal(await unavailablePage.evaluate(() => save()), false);
    assert.equal(await unavailablePage.locator('#workspaceRecoveryNotice button').first().isDisabled(), true);
    assert.equal(await unavailablePage.locator('#workspaceRecoveryNotice button').nth(1).isDisabled(), true);
    await unavailableContext.close();
    console.log('Workspace recovery browser tests passed.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
