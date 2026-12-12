const {chromium}=require('playwright');
const assert=require('node:assert/strict');

(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({acceptDownloads:true});
  await page.addInitScript(()=>localStorage.setItem('spl-workspace-v1',JSON.stringify({players:[{id:'qa-player-1',name:'QA Player'}]})));
  await page.goto('http://127.0.0.1:4173/player-performance.html',{waitUntil:'networkidle'});
  await page.locator('#role').selectOption('striker');
  await page.locator('#playerName').fill('Sparse Player');
  await page.locator('#opponent').fill('QA United');
  await page.locator('#matchDate').fill('2026-12-10');
  await page.locator('#indicator-attacking1').selectOption('5');
  await page.locator('#evaluate').click();
  assert.equal(await page.locator('#overallRating').innerText(),'Insufficient evidence');
  await page.locator('#saveEvaluation').click();
  assert.match(await page.locator('#status').innerText(),/Insufficient evidence/);
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('spl-player-performance-v1')||'[]').length),0);
  await page.locator('#downloadRecord').click();
  assert.match(await page.locator('#status').innerText(),/Insufficient evidence/);
  await page.reload();
  await page.locator('#rosterPlayer').selectOption('qa-player-1');
  assert.equal(await page.locator('#playerName').inputValue(),'QA Player');
  await page.locator('#role').selectOption('centreback');
  await page.locator('#opponent').fill('QA United');
  await page.locator('#matchDate').fill('2026-12-11');
  for(const [key,value] of Object.entries({technical:8,tactical:7,attacking:6,defending:9,physical:8,mental:7})){
   await page.locator('#indicator-'+key+'1').selectOption(String(value));
  }
  await page.locator('#evidence-technical1').fill('12:34 line-breaking pass');
  await page.locator('#passesCompleted').fill('8');
  await page.locator('#passesAttempted').fill('10');
  await page.locator('#goals').fill('1');
  await page.locator('#evaluate').click();
  assert.match(await page.locator('#overallRating').innerText(),/7\.8/);
  assert.match(await page.locator('#ratingLabel').innerText(),/PROVISIONAL/);
  assert.match(await page.locator('#methodNote').innerText(),/Baseline role weights/);
  assert.match(await page.locator('#methodNote').innerText(),/Effective weights used/);
  assert.equal(await page.locator('#radar [data-profile-point]').count(),6);
  assert.equal(await page.locator('#radar [data-profile-segment]').count(),6);
  assert.equal(await page.locator('#radar [data-profile-shape]').count(),0,'Incomplete indicator coverage must not be shown as a complete profile');
  assert.match(await page.locator('#statOutput').innerText(),/80%/);
  const beforeStats=await page.locator('#overallRating').innerText();
  await page.locator('#goals').fill('3');
  await page.locator('#evaluate').click();
  assert.equal(await page.locator('#overallRating').innerText(),beforeStats,'Verified statistics remain separate from coach ratings');
  assert.match(await page.locator('#indicatorEvidenceOutput').innerText(),/12:34 line-breaking pass/);
  await page.locator('#saveEvaluation').click();
  let records=await page.evaluate(()=>JSON.parse(localStorage.getItem('spl-player-performance-v1')));
  assert.equal(records.length,1);
  assert.equal(records[0].playerId,'qa-player-1');
  assert.equal(records[0].ratings.tactical,7);
  assert.equal(records[0].indicators.technical2,null);
  await page.locator('#matchDate').fill('2026-12-12');
  for(const key of ['technical','tactical','attacking','defending','physical','mental']){
   await page.locator('#indicator-'+key+'1').selectOption('');
   await page.locator('#indicator-'+key+'2').selectOption('');
  }
  for(const [key,value] of Object.entries({technical1:'8',technical2:'8',defending1:'9',defending2:'9',mental1:'7',mental2:'7'})){
   await page.locator('#indicator-'+key).selectOption(value);
  }
  await page.locator('#evaluate').click();
  assert.match(await page.locator('#ratingLabel').innerText(),/PROVISIONAL/);
  assert.equal(await page.locator('#radar [data-profile-point]').count(),3);
  assert.deepEqual(await page.locator('#radar [data-profile-segment]').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('data-profile-segment'))),['mental']);
  assert.equal(await page.locator('#radar [data-profile-shape]').count(),0);
  await page.locator('#matchDate').fill('2026-12-13');
  for(const key of ['technical','tactical','attacking','defending','physical','mental']){
   await page.locator('#indicator-'+key+'1').selectOption('9');
   await page.locator('#indicator-'+key+'2').selectOption('9');
  }
  await page.locator('#evaluate').click();
  assert.match(await page.locator('#ratingLabel').innerText(),/PROVISIONAL/);
  assert.equal(await page.locator('#radar [data-profile-shape]').count(),1);
  await page.locator('#saveEvaluation').click();
  records=await page.evaluate(()=>JSON.parse(localStorage.getItem('spl-player-performance-v1')));
  assert.equal(records.length,2);
  assert.match(await page.locator('#trendChart').innerHTML(),/polyline/);
  assert.match(await page.locator('#trendSummary').innerText(),/up 1\.2 points/);
  const legacy=await page.evaluate(()=>{const ratings=Object.fromEntries(window.SPLPlayerPerformance.DOMAINS.map(k=>[k,7]));return {type:'spl-player-match-performance',version:1,id:'legacy-browser-test',playerName:'QA Player',role:'midfielder',opponent:'Legacy United',date:'2026-12-10',ratings,evaluation:window.SPLPlayerPerformance.evaluate({role:'midfielder',ratings})};});
  await page.locator('#importHistoryFile').setInputFiles({name:'legacy-history.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(legacy))});
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('imported'));
  records=await page.evaluate(()=>JSON.parse(localStorage.getItem('spl-player-performance-v1')));
  assert.equal(records.length,3,'Legacy six-domain records remain importable');
  assert.match(await page.locator('#trendSummary').innerText(),/3 saved matches/,'Legacy name-matched ratings should remain visible for a roster-linked player');
  const sparseLegacy=await page.evaluate(()=>{const indicators={attacking1:5},evaluation=window.SPLPlayerPerformance.evaluateIndicators('striker',indicators);evaluation.rating=5;delete evaluation.status;delete evaluation.minimumEvidence;return {type:'spl-player-match-performance',version:1,id:'old-sparse-indicator-record',playerName:'Old Sparse Player',role:'striker',opponent:'Legacy United',date:'2026-12-09',indicators,ratings:evaluation.ratings,evaluation};});
  await page.locator('#importHistoryFile').setInputFiles({name:'old-indicator-history.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(sparseLegacy))});
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Import failed'));
  records=await page.evaluate(()=>JSON.parse(localStorage.getItem('spl-player-performance-v1')));
  assert.equal(records.length,3,'Insufficient-evidence history imports are rejected');
  const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#downloadRecord').click()]);
  assert.equal(download.suggestedFilename(),'player-match-performance.json');
  console.log('Player performance browser tests passed.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
