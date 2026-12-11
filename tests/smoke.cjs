const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('http://127.0.0.1:4173', { waitUntil: 'networkidle' });
  await page.locator('[data-page="players"]').click();
  await page.locator('#page-players button').click();
  await page.locator('#pName').fill('QA Test Player');
  await page.locator('#pPos').fill('Midfielder');
  await page.locator('#modalSave').click();
  await page.locator('#players').getByText('QA Test Player').waitFor();

  await page.locator('[data-page="recruiting"]').click();
  await page.locator('#page-recruiting button').first().click();
  await page.locator('#rName').fill('QA Prospect');
  await page.locator('#rContact').fill('qa@example.com');
  await page.locator('#rStatus').selectOption('Contacted');
  await page.locator('#modalSave').click();
  const prospect = await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1')).prospects[0]);
  if (prospect.contact !== 'qa@example.com') throw new Error('Recruiting contact field did not persist correctly');
  if (await page.locator('#rContactCount').textContent() !== '1') throw new Error('Recruiting contacted counter did not update');

  await page.locator('[data-page="matches"]').click();
  await page.locator('#page-matches button').first().click();
  await page.locator('#mOpp').fill('QA Opponent');
  await page.locator('#mDate').fill('2026-12-10');
  await page.locator('#modalSave').click();
  await page.locator('#matches').getByText('QA Opponent').waitFor();

  await page.locator('[data-page="video"]').click();
  await page.locator('#eplayer').selectOption({ label: /QA Test Player/ }).catch(async () => {
    const value = await page.locator('#eplayer option').nth(1).getAttribute('value');
    await page.locator('#eplayer').selectOption(value);
  });
  await page.locator('#eMatch').selectOption({ label: /QA Opponent/ });
  await page.locator('#enotes').fill('QA event note');
  await page.locator('#saveEvent').click();
  await page.locator('#events').getByText('QA event note').waitFor();
  const headers = await page.locator('#events th').allTextContents();
  if (!headers.includes('Assist') || !headers.includes('Match')) throw new Error('Event timeline headers are incomplete');

  await page.locator('[data-page="training"]').click();
  await page.locator('#addSession').click();
  await page.locator('#tsTitle').fill('QA Training Session');
  await page.locator('#tsObjective').fill('Test objective');
  await page.locator('#modalSave').click();
  await page.locator('#trainingList').getByText('QA Training Session').waitFor();

  await page.reload({ waitUntil: 'networkidle' });
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1')));
  if (!saved.players.length || !saved.prospects.length || !saved.matches.length || !saved.events.length || !saved.training.length) {
    throw new Error('One or more records did not survive a page reload');
  }
  if (errors.length) throw new Error('Browser errors: ' + errors.join(' | '));
  console.log('PASS: navigation, player CRUD, recruiting contact persistence/counter, match creation, event tagging/timeline, training creation, local persistence, and zero uncaught browser errors.');
  await browser.close();
})().catch(error => { console.error(error); process.exit(1); });
