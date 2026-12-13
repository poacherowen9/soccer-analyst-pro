const {chromium}=require('playwright');
const assert=require('node:assert/strict');

(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage();
  await page.addInitScript(()=>{
   localStorage.setItem('spl-workspace-v1',JSON.stringify({
    players:[{id:'player-17',name:'Evidence Player'}],
    wyscoutImports:[{
     label:'Evidence FC vs Test United',date:'2026-12-10',source:'Wyscout public research',
     events:[
      {playerId:'player-17',playerName:'Evidence Player',eventName:'Pass',tags:[{id:1801}]},
      {playerId:'player-17',playerName:'Evidence Player',eventName:'Pass',tags:[{id:1802}]},
      {playerId:'player-17',playerName:'Evidence Player',eventName:'Shot',tags:[]},
      {playerId:'player-17',playerName:'Evidence Player',eventName:'Duel',tags:[]},
      {playerId:'player-17',playerName:'Evidence Player',eventName:'Interception',tags:[]},
      {playerId:'player-17',playerName:'Evidence Player',eventName:'Ball Recovery',tags:[]},
      {playerId:'player-17',playerName:'Evidence Player',eventName:'Clearance',tags:[]}
     ]
    }]
   }));
  });
  await page.goto('http://127.0.0.1:4173/player-performance.html',{waitUntil:'networkidle'});
  await page.locator('#role').selectOption('centreback');
  await page.locator('#playerName').fill('Evidence Player');
  await page.locator('#opponent').fill('Test United');
  await page.locator('#matchDate').fill('2026-12-10');
  for(const key of ['technical','tactical','attacking','defending','physical','mental']) await page.locator('#indicator-'+key+'1').selectOption('8');
  await page.locator('#evaluate').click();
  const ratingBefore=await page.locator('#overallRating').innerText();
  await page.locator('#eventMatch').selectOption({label:'Evidence FC vs Test United · 2026-12-10'});
  await page.locator('#eventPlayer').selectOption('player-17');
  const metrics=await page.locator('#eventEvidence .stat').allTextContents();
  assert.deepEqual(metrics,['7Tagged actions','2Passes','50%Pass accuracy','1Shots','1Duels','1Interceptions','1Recoveries','1Clearances']);
  assert.equal(await page.locator('#overallRating').innerText(),ratingBefore,'Imported event evidence must not change the coach rating');
  assert.match(await page.locator('#eventSourceNote').innerText(),/do not alter the match rating/i);
  await page.locator('#eventMatch').selectOption('');
  assert.equal(await page.locator('#eventPlayer').isDisabled(),true);
  assert.match(await page.locator('#eventEvidence').innerText(),/Select a player/i);
  await page.evaluate(()=>{const db=JSON.parse(localStorage.getItem('spl-workspace-v1'));db.wyscoutImports.unshift(null);localStorage.setItem('spl-workspace-v1',JSON.stringify(db));});
  await page.locator('#refreshEventMatches').click();
  await page.locator('#eventMatch').selectOption({label:'Evidence FC vs Test United · 2026-12-10'});
  await page.locator('#eventPlayer').selectOption('player-17');
  assert.deepEqual(await page.locator('#eventEvidence .stat').allTextContents(),metrics,'Filtered imports must retain their original match indices');
  await page.locator('#refreshEventMatches').click();
  assert.equal(await page.locator('#eventMatch option').count(),2,'Refresh should reload the imported match list without duplicating options');
  assert.equal(await page.locator('#eventMatch').inputValue(),'');
  assert.equal(await page.locator('#eventPlayer').isDisabled(),true);
  assert.match(await page.locator('#eventEvidence').innerText(),/Select a player/i);
  assert.match(await page.locator('#eventSourceNote').innerText(),/Select a match and player/);
  assert.equal(await page.locator('#overallRating').innerText(),ratingBefore);
  await page.locator('#saveEvaluation').click();
  assert.match(await page.locator('#status').innerText(),/saved/i,'Refreshing event evidence must not invalidate the coach evaluation');
  const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#downloadRecord').click()]);
  assert.equal(download.suggestedFilename(),'player-match-performance.json');
  console.log('Player event-evidence browser tests passed.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
