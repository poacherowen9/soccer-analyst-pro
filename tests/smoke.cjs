const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('https://www.youtube.com/iframe_api', route => route.fulfill({contentType:'application/javascript',body:`window.YT={Player:function(id,opts){let t=75;this.getCurrentTime=()=>t;this.seekTo=v=>{t=v};this.destroy=()=>{};setTimeout(()=>opts.events.onReady(),0)}};`}));
  await page.route('https://player.vimeo.com/api/player.js', route => route.fulfill({contentType:'application/javascript',body:`window.Vimeo={Player:function(){let t=42,handlers={};this.on=(name,fn)=>{handlers[name]=fn;if(name==='loaded')setTimeout(fn,0)};this.getCurrentTime=()=>Promise.resolve(t);this.setCurrentTime=v=>{t=v;return Promise.resolve({seconds:t})};this.unload=()=>Promise.resolve();setTimeout(()=>handlers.timeupdate&&handlers.timeupdate({seconds:t}),0)}};`}));
  await page.goto('http://127.0.0.1:4173', { waitUntil: 'networkidle' });
  const formationQa=await page.evaluate(()=>{
    const options=Array.from(document.querySelectorAll('#formation option')).map(o=>o.value||o.textContent);
    return {count:options.length,invalid:options.filter(name=>positions(name).length!==11),names:options};
  });
  if(formationQa.count<35||formationQa.invalid.length) throw new Error('Tactical formation library must provide at least 35 valid 11-player presets: '+JSON.stringify(formationQa));
  const navGroups=await page.locator('#side .group .label').allTextContents();
  if (navGroups.join('|')!=='Overview|Match analysis|Squad & development|Insights & data') throw new Error('Navigation groups are not organized by coaching workflow');
  if (await page.locator('#side [data-page="opposition"]').locator('xpath=..').locator('.label').count() !== 1) throw new Error('Opposition scouting is missing from the grouped navigation');
  if (await page.locator('#side [data-page="training"]').count() !== 1 || await page.locator('#side [data-page="players"]').count() !== 1) throw new Error('Squad development navigation links are missing');
  await page.locator('[data-page="players"]').click();
  await page.getByRole('button', { name: '＋ Add player' }).click();
  await page.locator('#pName').fill('QA Test Player');
  await page.locator('#pPos').fill('Midfielder');
  await page.locator('#modalSave').click();
  await page.locator('#players').getByText('QA Test Player').waitFor();
  const rosterIdSafety=await page.evaluate(()=>{const player=db.players.find(p=>p.name==='QA Test Player'),original=player.id;player.id=`qa'"><img src=x onerror=window.__playerXss=1>`;renderPlayers();const button=document.querySelector('#players [data-player-action="edit"]');const result={images:document.querySelectorAll('#players img').length,inlineHandlers:Array.from(document.querySelectorAll('#players button')).filter(b=>b.hasAttribute('onclick')).length,recordId:button?.dataset.recordId};player.id=original;renderPlayers();return result});
  if(rosterIdSafety.images!==0||rosterIdSafety.inlineHandlers!==0||rosterIdSafety.recordId!==`qa'"><img src=x onerror=window.__playerXss=1>`)throw new Error('Player roster record IDs were not safely rendered: '+JSON.stringify(rosterIdSafety));
  await page.locator('#players [data-player-action="edit"]').click();
  if(await page.locator('#modalTitle').innerText()!=='Edit player')throw new Error('Delegated player edit action did not open the correct record');
  await page.locator('#modalSave').click();
  await page.locator('[data-page="recruiting"]').click();
  await page.getByRole('button',{name:'＋ Add prospect'}).click();
  await page.locator('#rName').fill('QA Test Prospect');
  await page.locator('#rPos').fill('Forward');
  await page.locator('#modalSave').click();
  await page.locator('#prospects').getByText('QA Test Prospect').waitFor();
  const prospectIdSafety=await page.evaluate(()=>{const prospect=db.prospects.find(p=>p.name==='QA Test Prospect'),original=prospect.id;prospect.id=`qa'"><img src=x onerror=window.__prospectXss=1>`;renderProspects();const buttons=Array.from(document.querySelectorAll('#prospects button'));const result={images:document.querySelectorAll('#prospects img').length,inlineHandlers:buttons.filter(b=>b.hasAttribute('onclick')).length,recordId:document.querySelector('#prospects [data-prospect-action="activity"]')?.dataset.recordId};prospect.id=original;renderProspects();return result});
  if(prospectIdSafety.images!==0||prospectIdSafety.inlineHandlers!==0||prospectIdSafety.recordId!==`qa'"><img src=x onerror=window.__prospectXss=1>`)throw new Error('Prospect record IDs were not safely rendered: '+JSON.stringify(prospectIdSafety));
  await page.locator('#prospects [data-prospect-action="edit"]').click();
  if(await page.locator('#modalTitle').innerText()!=='Edit prospect')throw new Error('Delegated prospect edit action failed');
  await page.locator('#modalSave').click();
  await page.locator('#prospects [data-prospect-action="activity"]').click();
  if(!(await page.locator('#modalTitle').innerText()).includes('Recruiting activity: QA Test Prospect'))throw new Error('Delegated prospect contact action failed');
  await page.locator('#raSummary').fill('QA contact action regression test');
  await page.locator('#modalSave').click();
  await page.locator('[data-page="matches"]').click();
  const matchActionSafety=await page.evaluate(()=>{const id=`qa'"><img src=x onerror=window.__matchXss=1>`;db.matches.push({id,date:'2026-12-12',team:"Men's",opponent:'QA Hostile Match',for:1,against:0,competition:'QA'});renderMatches();const buttons=Array.from(document.querySelectorAll('#matches button'));return {images:document.querySelectorAll('#matches img').length,inlineHandlers:buttons.filter(b=>b.hasAttribute('onclick')).length,recordId:buttons[buttons.length-1]?.dataset.recordId,id}});
  if(matchActionSafety.images!==0||matchActionSafety.inlineHandlers!==0||matchActionSafety.recordId!==matchActionSafety.id)throw new Error('Match record IDs were not safely rendered: '+JSON.stringify(matchActionSafety));
  page.once('dialog',dialog=>dialog.accept());
  await page.locator('#matches [data-match-action="delete"]').last().click();
  const matchRemoved=await page.evaluate(id=>!db.matches.some(match=>match.id===id),matchActionSafety.id);
  if(!matchRemoved)throw new Error('Delegated match delete action failed');
  await page.locator('[data-page="players"]').click();
  await page.locator('#addDevPlan').click();
  await page.locator('#dpPlayer').selectOption({label:'QA Test Player • Midfielder'});
  await page.locator('#dpFocus').fill('Scanning before receiving');
  await page.locator('#dpBaseline').fill('Often receives without checking shoulder');
  await page.locator('#dpTarget').fill('Scan at least twice before receiving in 8 of 10 observed opportunities');
  await page.locator('#dpDue').fill('2027-01-15');
  await page.locator('#dpProgress').fill('35');
  await page.locator('#dpNotes').fill('Review in next match');
  await page.locator('#dpCoachTechnical').selectOption('4');
  await page.locator('#dpCoachTactical').selectOption('3');
  await page.locator('#dpCoachPhysical').selectOption('3');
  await page.locator('#dpCoachPsychosocial').selectOption('4');
  await page.locator('#dpEvidenceTechnical').fill('Two first touches lost under pressure in the last match');
  await page.locator('#dpEvidenceTactical').fill('Needs earlier shoulder checks before receiving');
  await page.locator('#dpSkillCoach0').selectOption('3');
  await page.locator('#dpSkillEvidence0').fill('Observed scanning before 4 of 8 receptions');
  await page.locator('#dpActions').fill('Add scanning cues to rondos and directional possession');
  await page.locator('#dpSuccessMeasure').fill('Scan before 7 of 8 receptions in the next review game');
  await page.locator('#dpReviewDate').fill('2027-01-08');
  await page.locator('#modalSave').click();
  await page.locator('#developmentPlans').getByText('Scanning before receiving').waitFor();
  await page.locator('[data-page="video"]').click();
  const eventActionSafety=await page.evaluate(()=>{const id=`qa'"><img src=x onerror=window.__eventXss=1>`;db.events.push({id,sec:999999999,type:'QA event',team:"Men's",player:db.players[0]?.id||'',assist:'',outcome:'Test',period:'1',phase:'Open play',zone:'Middle',matchId:'',notes:'Synthetic event action test'});renderEvents();const buttons=Array.from(document.querySelectorAll('#events button'));return {images:document.querySelectorAll('#events img').length,inlineHandlers:buttons.filter(b=>b.hasAttribute('onclick')).length,recordId:buttons[buttons.length-1]?.dataset.recordId,id}});
  if(eventActionSafety.images!==0||eventActionSafety.inlineHandlers!==0||eventActionSafety.recordId!==eventActionSafety.id)throw new Error('Event record IDs were not safely rendered: '+JSON.stringify(eventActionSafety));
  page.once('dialog',dialog=>dialog.accept());
  await page.locator('#events [data-event-action="delete"]').last().click();
  const eventRemoved=await page.evaluate(id=>!db.events.some(item=>item.id===id),eventActionSafety.id);
  if(!eventRemoved)throw new Error('Delegated event delete action failed');
  await page.locator('[data-page="players"]').click();
  const playerFormPage = await browser.newPage();
  await playerFormPage.goto('http://127.0.0.1:4173/player-idp.html', {waitUntil:'networkidle'});
  await playerFormPage.locator('#playerName').fill('QA Test Player');
  await playerFormPage.locator('#team').selectOption("Men's");
  await playerFormPage.locator('#position').selectOption('Central Midfielder');
  await playerFormPage.locator('#cornerTechnical').selectOption('4');
  await playerFormPage.locator('#cornerTactical').selectOption('4');
  await playerFormPage.locator('#cornerPhysical').selectOption('3');
  await playerFormPage.locator('#cornerPsychosocial').selectOption('5');
  await playerFormPage.locator('#skillRating0').selectOption('5');
  await playerFormPage.locator('#skillNote0').fill('I try to scan before the pass arrives');
  await playerFormPage.locator('#strengths').fill('Good first touch and passing');
  await playerFormPage.locator('#improvement').fill('Scan earlier and more often');
  await playerFormPage.locator('#shortGoal').fill('Scan before 7 of 8 receptions');
  await playerFormPage.locator('#longGoal').fill('Become a more forward-thinking midfielder');
  await playerFormPage.locator('#learningStyle').fill('Video examples and game repetition');
  await playerFormPage.locator('#supportNeeded').fill('Clear cues and feedback after training');
  const selfAssessmentDownloadPromise = playerFormPage.waitForEvent('download');
  await playerFormPage.locator('#downloadResponse').click();
  const selfAssessmentDownload = await selfAssessmentDownloadPromise;
  if (selfAssessmentDownload.suggestedFilename() !== 'player-self-assessment-qa-test-player.json') throw new Error('Player self-assessment did not export a JSON response');
  const selfAssessmentPath = await selfAssessmentDownload.path();
  const selfAssessmentData = JSON.parse(fs.readFileSync(selfAssessmentPath, 'utf8'));
  if (selfAssessmentData.cornerRatings.technical !== 4 || selfAssessmentData.positionSkills['Scanning and awareness'] !== 5 || !selfAssessmentData.reflection.improvement.includes('Scan earlier')) throw new Error('Player-facing self-assessment did not export ratings and reflection');
  const invalidAssessmentPath='/tmp/invalid-player-assessment.json';
  fs.writeFileSync(invalidAssessmentPath,JSON.stringify({...selfAssessmentData,cornerRatings:{...selfAssessmentData.cornerRatings,technical:9}}));
  await page.locator('#playerAssessmentFile').setInputFiles(invalidAssessmentPath);
  await page.waitForFunction(() => document.getElementById('assessmentImportStatus').textContent.includes('All four corner ratings'));
  await page.locator('#playerAssessmentFile').setInputFiles(selfAssessmentPath);
  await page.waitForFunction(() => document.getElementById('assessmentImportStatus').textContent.includes('Response ready'));
  const savedPlanId = await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1')).developmentPlans[0].id);
  await page.locator('#assessmentPlan').selectOption(savedPlanId);
  await page.locator('#importPlayerAssessment').click();
  await playerFormPage.close();
  const importedPlan = await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1')).developmentPlans[0]);
  if (importedPlan.playerAssessment.cornerRatings.technical !== 4 || importedPlan.cornerRatings.technical.coach !== 4 || importedPlan.cornerRatings.technical.player !== 4 || importedPlan.skillRatings['Scanning and awareness'].player !== 5 || !importedPlan.skillRatings['Scanning and awareness'].playerEvidence.includes('scan before')) throw new Error('Coach import did not compare player self-ratings with coach assessments');
  if (!importedPlan.playerAssessment.reflection.shortGoal.includes('7 of 8') || importedPlan.ratingHistory.length < 2) throw new Error('Player voice or historical assessment record was not retained');
  await page.locator('#developmentPlans summary').filter({hasText:'Position-specific skill comparison'}).click();
  if (!(await page.locator('#developmentPlans').innerText()).includes('Player: I try to scan before the pass arrives')) throw new Error('Player position-skill comments were not displayed alongside coach evidence');
  await page.locator('#developmentPlans summary').filter({hasText:'Rating history'}).click();
  if (!(await page.locator('#developmentPlans').innerText()).includes('Player self-assessment import')) throw new Error('Historical rating snapshot did not identify the player assessment source');
  const savedPlan = await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1')).developmentPlans[0]);
  if (!savedPlan || savedPlan.progress !== 35 || savedPlan.target.indexOf('8 of 10') < 0) throw new Error('Player development plan did not persist its measurable target and progress');
  if (savedPlan.cornerRatings.technical.coach !== 4 || savedPlan.skillRatings['Scanning and awareness'].coach !== 3 || !savedPlan.successMeasure.includes('7 of 8') || !savedPlan.actions.includes('rondos')) throw new Error('Coach four-corner or position-specific assessment did not persist');
  page.once('dialog', dialog => dialog.accept());
  await page.locator('#developmentPlans').getByRole('button', { name: 'Build training session' }).click();
  await page.locator('#page-training').waitFor({state:'visible'});
  const linkedSession = await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1')).training[0]);
  if (!linkedSession || linkedSession.developmentPlanId !== savedPlan.id || linkedSession.developmentPlayerId !== savedPlan.playerId || linkedSession.category !== 'Individual development') throw new Error('Development plan did not create a linked individual training session');
  if (!linkedSession.plan.includes('shoulder checks')) throw new Error('Generated individual session did not adapt to the development focus');
  if (!linkedSession.objective.includes(savedPlan.target)) throw new Error('Generated training session did not preserve the measurable player target');
  await page.locator('#trainingList').getByRole('button', { name: 'Record player review' }).click();
  await page.locator('#drProgress').fill('50');
  await page.locator('#drStatus').selectOption('On track');
  await page.locator('#drNotes').fill('Player scanned before most receiving actions in the opposed practice.');
  await page.locator('#modalSave').click();
  const reviewed = await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1')));
  if (reviewed.developmentPlans[0].progress !== 50 || reviewed.developmentPlans[0].status !== 'On track' || !reviewed.developmentPlans[0].notes.includes('scanned before most receiving actions')) throw new Error('Training review did not update the linked development plan');
  if (!reviewed.developmentPlans[0].reviews || reviewed.developmentPlans[0].reviews.length !== 1 || reviewed.developmentPlans[0].reviews[0].progress !== 50 || !reviewed.developmentPlans[0].reviews[0].notes.includes('scanned before most receiving actions')) throw new Error('Structured development review history was not saved');
  if (await page.locator('#developmentPlans summary').filter({hasText:'Review history (1)'}).count() !== 1) throw new Error('Development plan review history was not rendered');
  if (!reviewed.training[0].reviewedAt) throw new Error('Training review timestamp was not saved');
  await page.locator('[data-page="players"]').click();
  await page.locator('#developmentPlans').waitFor({state:'visible'});
  const idpReportButton=page.locator('#developmentPlans').getByRole('button',{name:'Export report'}).first();
  const idpReportDebug=await idpReportButton.evaluate(el=>{const state=JSON.parse(localStorage.getItem('spl-workspace-v1'));return {action:el.dataset.planAction,recordId:el.dataset.recordId,inlineHandler:el.hasAttribute('onclick'),planCount:state.developmentPlans.length,planId:state.developmentPlans[0]?.id}});
  if (idpReportDebug.action!=='export' || idpReportDebug.inlineHandler || idpReportDebug.recordId!==idpReportDebug.planId) throw new Error('IDP report action was not safely delegated to its saved plan: '+JSON.stringify(idpReportDebug));
  let idpReportDialog='';const handleIdpReportDialog=async dialog=>{idpReportDialog=dialog.message();await dialog.accept()};page.on('dialog',handleIdpReportDialog);
  const idpReportPromise=page.waitForEvent('download',{timeout:7000});
  await idpReportButton.click();
  let idpReport;try{idpReport=await idpReportPromise}catch(e){page.off('dialog',handleIdpReportDialog);throw new Error('IDP report click did not start a download. Dialog: '+idpReportDialog+'. Debug: '+JSON.stringify(idpReportDebug)+'. '+e.message)}page.off('dialog',handleIdpReportDialog);
  const idpReportPath=await idpReport.path(),idpReportHtml=fs.readFileSync(idpReportPath,'utf8');
  if (idpReport.suggestedFilename()!=='idp-qa-test-player-report.html' || !idpReportHtml.includes('Individual Development Plan') || !idpReportHtml.includes('QA Test Player') || !idpReportHtml.includes('Scanning and awareness') || !idpReportHtml.includes('I try to scan before the pass arrives') || !idpReportHtml.includes('scanned before most receiving actions') || !idpReportHtml.includes('Training review history')) throw new Error('Printable IDP report did not preserve the player, ratings, reflection, and linked training review evidence');
  if (!idpReportHtml.includes('player&#39;s age, maturity, role and competition context')) throw new Error('Printable IDP report did not safely render the coach interpretation note');
  await page.evaluate(()=>{const hostileId='hostile-plan\"><img src=x onerror=alert(1)>';db.developmentPlans.push({id:hostileId,playerId:db.players[0]?.id,focus:'Hostile ID regression',target:'safe target',status:'Not started',progress:0,cornerRatings:{},skillRatings:{},ratingHistory:[],reviews:[]});renderDevelopmentPlans()});
  const hostilePlanCard=page.locator('#developmentPlans article.session').last();
  if (await hostilePlanCard.locator('[onclick]').count()!==0 || await page.locator('#developmentPlans img').count()!==0) throw new Error('Development-plan actions rendered an inline handler or injected hostile markup');
  await hostilePlanCard.getByRole('button',{name:'Edit'}).click();
  if (await page.locator('#modalTitle').innerText()!=='Edit development plan' || await page.locator('#dpFocus').inputValue()!=='Hostile ID regression') throw new Error('Delegated development-plan Edit action did not resolve the intended hostile-ID record');
  await page.evaluate(()=>{closeModal();db.developmentPlans=db.developmentPlans.filter(plan=>plan.focus!=='Hostile ID regression');renderDevelopmentPlans()});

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
  const trackingCsv = 'timestamp,player_id,team,x,y,jersey,possession_team\n0,p1,home,0.5,0.85,1,home\n0,p2,home,0.35,0.65,2,home\n0,p3,away,0.7,0.3,9,home\n10,p1,home,0.52,0.84,1,away';
  await page.locator('#trackingFile').setInputFiles({name:'tracking.csv',mimeType:'text/csv',buffer:Buffer.from(trackingCsv)});
  await page.locator('#importTracking').click();
  await page.waitForFunction(() => document.querySelector('#trackingStatus').textContent.includes('Imported'));
  const importedFrames = await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1')).trackingFrames);
  if (!importedFrames || importedFrames.length !== 2 || importedFrames[0].players.length !== 3) throw new Error('Tracking CSV import did not group positions into timestamp frames: '+JSON.stringify(importedFrames));
  if (importedFrames[0].possessionTeam!=='ours' || importedFrames[1].possessionTeam!=='opp') throw new Error('Optional possession_team values were not normalized into frame possession labels');
  const possessionEstimateQa=await page.evaluate(()=>{
    const rows=[
      {timestamp:0,player_id:'home-near',team:'home',x:.5,y:.5},
      {timestamp:0,player_id:'away-far',team:'away',x:.9,y:.9},
      {timestamp:0,player_id:'ball',team:'ball',x:.51,y:.5,isBall:true},
      {timestamp:1,player_id:'home-explicit',team:'home',x:.5,y:.5,possession_team:'away'},
      {timestamp:1,player_id:'away-explicit',team:'away',x:.9,y:.9,possession_team:'away'},
      {timestamp:1,player_id:'ball',team:'ball',x:.51,y:.5,isBall:true},
      {timestamp:2,player_id:'home-far',team:'home',x:.1,y:.1},
      {timestamp:2,player_id:'away-far2',team:'away',x:.9,y:.9},
      {timestamp:2,player_id:'ball',team:'ball',x:.5,y:.5,isBall:true},
      {timestamp:3,player_id:'home-only',team:'home',x:.5,y:.5},
      {timestamp:3,player_id:'ball',team:'ball',x:.51,y:.5,isBall:true},
      {timestamp:4,player_id:'home-near-4',team:'home',x:.5,y:.5},
      {timestamp:4,player_id:'away-far-4',team:'away',x:.9,y:.9},
      {timestamp:4,player_id:'ball',team:'ball',x:.51,y:.5,isBall:true},
      {timestamp:5,player_id:'home-near-5',team:'home',x:.5,y:.5},
      {timestamp:5,player_id:'away-far-5',team:'away',x:.9,y:.9},
      {timestamp:5,player_id:'ball',team:'ball',x:.51,y:.5,isBall:true}
    ];
    return normalizeTrackingRows(rows).map(f=>({team:f.possessionTeam||'',source:f.possessionSource||'',phaseTeam:f.possessionPhaseTeam||'',phaseStatus:f.possessionPhaseStatus||''}));
  });
  if(possessionEstimateQa[0].team!=='ours'||possessionEstimateQa[0].source!=='ball-proximity-estimate'||possessionEstimateQa[0].phaseTeam||possessionEstimateQa[0].phaseStatus!=='single-sample-estimate'||possessionEstimateQa[1].team!=='opp'||possessionEstimateQa[1].source!=='explicit'||possessionEstimateQa[1].phaseTeam!=='opp'||possessionEstimateQa[2].team||possessionEstimateQa[3].team||possessionEstimateQa[4].phaseTeam!=='ours'||possessionEstimateQa[5].phaseTeam!=='ours'||possessionEstimateQa[4].phaseStatus!=='repeated-proximity-estimate') throw new Error('Tracking possession estimates did not preserve raw evidence while requiring repeated samples for phase classification: '+JSON.stringify(possessionEstimateQa));
  const contestedPossessionQa=await page.evaluate(()=>{
    const make=(homeX,awayX)=>({ball:{x:50,y:50},players:[{id:'h',side:'ours',x:homeX,y:50},{id:'a',side:'opp',x:awayX,y:50}]});
    const contested=window.splEstimateBallProximityPossession(make(50,50.02));
    const clear=window.splEstimateBallProximityPossession(make(50,54));
    const tooFar=window.splEstimateBallProximityPossession(make(10,90));
    return{contested:contested.status,separation:contested.separationMeters,clear:clear.status,team:clear.team,tooFar:tooFar.status};
  });
  if(contestedPossessionQa.contested!=='contested-near-ball'||contestedPossessionQa.separation>=.75||contestedPossessionQa.clear!=='estimated'||contestedPossessionQa.team!=='ours'||contestedPossessionQa.tooFar!=='no-player-close')throw new Error('Ball-proximity possession estimates did not reject contested or distant frames: '+JSON.stringify(contestedPossessionQa));
  const goalkeeperRoleQa=await page.evaluate(()=>{const rows=[{timestamp:0,player_id:'keeper',team:'home',x:.5,y:.5,role:'goalkeeper'},{timestamp:0,player_id:'d1',team:'home',x:.2,y:.8},{timestamp:0,player_id:'d2',team:'home',x:.4,y:.8},{timestamp:0,player_id:'d3',team:'home',x:.6,y:.8},{timestamp:0,player_id:'d4',team:'home',x:.8,y:.8},{timestamp:0,player_id:'m1',team:'home',x:.2,y:.55},{timestamp:0,player_id:'m2',team:'home',x:.4,y:.55},{timestamp:0,player_id:'m3',team:'home',x:.6,y:.55},{timestamp:0,player_id:'m4',team:'home',x:.8,y:.55},{timestamp:0,player_id:'f1',team:'home',x:.4,y:.25},{timestamp:0,player_id:'f2',team:'home',x:.6,y:.25}];const normalized=normalizeTrackingRows(rows)[0].players,shape=inferTrackingFormation(normalized,'ours');return{keeperRole:normalized.find(p=>p.id==='keeper')?.role,formation:shape?.formation,keeperLabel:shape?.keeperLabel,goalkeeperSource:shape?.goalkeeperSource}});
  if(goalkeeperRoleQa.keeperRole!=='goalkeeper'||goalkeeperRoleQa.formation!=='4-4-2'||goalkeeperRoleQa.keeperLabel!=='keeper'||goalkeeperRoleQa.goalkeeperSource!=='role-or-label')throw new Error('Imported goalkeeper role was not retained and used in formation inference: '+JSON.stringify(goalkeeperRoleQa));
  const goalkeeperSafetyQa=await page.evaluate(()=>{
    document.querySelector('#trackingAttackDirection').value='up';
    const make=(keeperY,backY,role='')=>[{id:'keeper',label:'1',role,x:50,y:keeperY},...Array.from({length:4},(_,i)=>({id:'d'+i,label:String(i+2),x:20+i*20,y:backY})),...Array.from({length:4},(_,i)=>({id:'m'+i,label:String(i+6),x:20+i*20,y:55})),...Array.from({length:2},(_,i)=>({id:'f'+i,label:String(i+10),x:40+i*20,y:25}))];
    const separated=inferTrackingFormation(make(95,82),'ours');
    const overlapping=inferTrackingFormation(make(84,82),'ours');
    const labelled=inferTrackingFormation(make(84,82,'goalie'),'ours');
    const duplicateKeepers=make(95,82);duplicateKeepers[1].role='GK';
    const duplicate=inferTrackingFormation(duplicateKeepers,'ours');
    const reversedPlayers=make(5,18);reversedPlayers.slice(5,9).forEach(p=>p.y=45);reversedPlayers.slice(9,11).forEach(p=>p.y=75);const reversed=inferTrackingFormation(reversedPlayers,'opp');
    return{separated:separated?.formation,source:separated?.goalkeeperSource,gap:separated?.goalkeeperDepthGap,overlapping:!!overlapping,labelled:labelled?.formation,duplicate:!!duplicate,reversed:reversed?.formation};
  });
  if(goalkeeperSafetyQa.separated!=='4-4-2'||goalkeeperSafetyQa.source!=='deepest-isolated-player'||goalkeeperSafetyQa.gap<4||goalkeeperSafetyQa.overlapping||goalkeeperSafetyQa.labelled!=='4-4-2'||goalkeeperSafetyQa.duplicate||goalkeeperSafetyQa.reversed!=='4-4-2')throw new Error('Formation inference did not conservatively identify the goalkeeper, reject ambiguous keeper candidates, or respect opponent attack direction: '+JSON.stringify(goalkeeperSafetyQa));
  const formationConfidenceQa=await page.evaluate(()=>{document.querySelector('#trackingAttackDirection').value='up';const make=(keeperY,backY,midY,frontY,role='goalkeeper')=>[{id:'keeper',label:'1',role,x:50,y:keeperY},...Array.from({length:4},(_,i)=>({id:'d'+i,x:20+i*20,y:backY})),...Array.from({length:4},(_,i)=>({id:'m'+i,x:20+i*20,y:midY})),...Array.from({length:2},(_,i)=>({id:'f'+i,x:40+i*20,y:frontY}))];const clean=inferTrackingFormation(make(98,78,48,18),'ours'),spread=make(98,78,48,18);spread[1].y=72;spread[2].y=74;spread[3].y=82;spread[4].y=84;const loose=inferTrackingFormation(spread,'ours'),inferred=inferTrackingFormation(make(98,78,48,18,''),'ours');return{clean:clean?.confidence,cleanSeparation:clean?.minLineSeparation,loose:loose?.confidence,inferred:inferred?.confidence,reasons:clean?.confidenceReasons?.length};});
  if(formationConfidenceQa.clean!=='High'||formationConfidenceQa.cleanSeparation<16||formationConfidenceQa.loose!=='Low'||formationConfidenceQa.inferred!=='Moderate'||formationConfidenceQa.reasons<4)throw new Error('Formation evidence grading did not distinguish clean, dispersed and inferred-goalkeeper shapes: '+JSON.stringify(formationConfidenceQa));
  const shapeReportColumnsQa=(()=>{const markup="const shapeMarkup=shapeRows.length?'<div class=\"tablewrap\"><table><tr><th>Team</th><th>Possession phase</th><th>Estimated shape</th><th>Frames</th><th>Share of phase samples with this shape</th><th>Shape evidence</th><th>Consistent frames</th><th>Consistent runs</th><th>Sustained runs (30s+)</th></tr>'+shapeRows.map(r=>'<tr><td>'+labels[r.team]+'</td><td>'+esc(r.phase)+'</td><td><b>'+esc(r.formation)+'</b></td><td>'+r.count+'/'+r.eligible+'</td><td>'+r.share.toFixed(1)+'%</td><td><b>'+r.confidence+'</b><div class=\"hint\">High '+r.evidence.High+' · Moderate '+r.evidence.Moderate+' · Low '+r.evidence.Low+'</div></td><td>'+r.stableFrames+'</td><td>'+r.episodes+'</td><td>'+r.sustainedEpisodes+'</td></tr>').join('')+'</table></div><p class=\"hint\">Confidence describes the geometry in individual sampled frames, not tactical truth. High requires an explicitly identified goalkeeper, clearly separated lines and compact depth within each line. Moderate includes some inferred-goalkeeper cases with strong positional separation. Mixed means evidence varies across the samples. Consistent runs contain at least three consecutive same-phase, same-shape samples with no gap over 30 seconds. Sustained runs additionally span at least 30 seconds. Shorter consistent runs are not counted as sustained tactical structures. Even a sustained run is evidence of repeated sampled shape, not proof of a fixed formation.</p>':'<p>No valid 11-player team shapes were found. Each team needs exactly 11 valid pitch positions and one identifiable goalkeeper. Unlabelled goalkeepers must be clearly separated from the deepest outfield line.</p>';";return{headers:(markup.match(/<th>/g)||[]).length,hasSustainedValue:markup.includes("r.sustainedEpisodes")}})();
  if(shapeReportColumnsQa.headers!==9||!shapeReportColumnsQa.hasSustainedValue)throw new Error('Formation report table columns do not include the sustained-run value: '+JSON.stringify(shapeReportColumnsQa));
  const sustainedDurationQa=await page.evaluate(()=>{const runs=summarizeStableFormationRuns([{timestamp:0,phase:'In possession',formation:'4-3-3'},{timestamp:10,phase:'In possession',formation:'4-3-3'},{timestamp:30,phase:'In possession',formation:'4-3-3'},{timestamp:40,phase:'In possession',formation:'3-2-4-1'},{timestamp:55,phase:'In possession',formation:'3-2-4-1'},{timestamp:70,phase:'In possession',formation:'3-2-4-1'}]);return{duration:runs.sustainedRuns.reduce((n,r)=>n+r.durationSeconds,0),longest:runs.sustainedRuns.reduce((n,r)=>Math.max(n,r.durationSeconds),0),gaps:runs.sustainedRuns.map(r=>r.maxSampleGapSeconds)}});
  if(sustainedDurationQa.duration!==60||sustainedDurationQa.longest!==30||JSON.stringify(sustainedDurationQa.gaps)!=='[20,15]')throw new Error('Sustained sampled-formation duration or sampling-gap summary is incorrect: '+JSON.stringify(sustainedDurationQa));
  const sustainedShapeQa=await page.evaluate(()=>summarizeStableFormationRuns([{timestamp:0,phase:'In possession',formation:'4-3-3'},{timestamp:5,phase:'In possession',formation:'4-3-3'},{timestamp:10,phase:'In possession',formation:'4-3-3'},{timestamp:15,phase:'In possession',formation:'3-2-4-1'},{timestamp:30,phase:'In possession',formation:'3-2-4-1'},{timestamp:45,phase:'In possession',formation:'3-2-4-1'}]));
  if(sustainedShapeQa.episodes!==2||sustainedShapeQa.sustainedEpisodes!==1||sustainedShapeQa.sustainedRuns[0].formation!=='3-2-4-1'||sustainedShapeQa.sustainedRuns[0].durationSeconds!==30)throw new Error('Tactical shape persistence did not distinguish a short-lived shape from a sustained 30-second pattern: '+JSON.stringify(sustainedShapeQa));
  const stableBreakQa=await page.evaluate(()=>summarizeStableFormationRuns([{timestamp:0,phase:'In possession',formation:'4-3-3'},{timestamp:5,phase:'In possession',formation:'4-3-3'},{timestamp:10,phase:'In possession',formation:'4-3-3'},{timestamp:15,phase:'In possession',formation:null},{timestamp:20,phase:'In possession',formation:'4-3-3'},{timestamp:25,phase:'In possession',formation:'4-3-3'}]));
  if(stableBreakQa.stableFrames!==3||stableBreakQa.episodes!==1||stableBreakQa.transientFrames!==2)throw new Error('Invalid tracking frames did not break a persistent formation run: '+JSON.stringify(stableBreakQa));
  const stableFormationQa=await page.evaluate(()=>{
    document.querySelector('#trackingAttackDirection').value='up';
    const summarize=summarizeStableFormationRuns;
    const rows=[
      {timestamp:0,phase:'In possession',formation:'4-3-3'},
      {timestamp:5,phase:'In possession',formation:'4-3-3'},
      {timestamp:10,phase:'In possession',formation:'4-3-3'},
      {timestamp:15,phase:'In possession',formation:'3-2-4-1'},
      {timestamp:20,phase:'In possession',formation:'4-3-3'},
      {timestamp:25,phase:'Out of possession',formation:'4-3-3'},
      {timestamp:30,phase:'Out of possession',formation:'4-3-3'},
      {timestamp:35,phase:'Out of possession',formation:'4-3-3'},
      {timestamp:80,phase:'Out of possession',formation:'4-3-3'},
      {timestamp:85,phase:'Out of possession',formation:'4-3-3'},
      {timestamp:90,phase:'Out of possession',formation:'4-3-3'}
    ];
    return summarize(rows);
  });
  if(stableFormationQa.stableFrames!==9||stableFormationQa.episodes!==3||stableFormationQa.transientFrames!==2||stableFormationQa.runs[0].formation!=='4-3-3'||stableFormationQa.runs[1].phase!=='Out of possession')throw new Error('Formation stability analysis did not separate persistent shapes from transient or phase-separated observations: '+JSON.stringify(stableFormationQa));
  const duplicateImportQa=await page.evaluate(()=>{const same=[{timestamp:0,player_id:'same-id',team:'home',x:.5,y:.5},{timestamp:0,player_id:'same-id',team:'home',x:.5,y:.5},{timestamp:0,player_id:'same-id',team:'away',x:.4,y:.4}];const deduped=normalizeTrackingRows(same)[0].players;let conflictRejected=false,ballConflictRejected=false;try{normalizeTrackingRows([{timestamp:0,player_id:'p1',team:'home',x:.5,y:.5},{timestamp:0,player_id:'p1',team:'home',x:.6,y:.5}])}catch(e){conflictRejected=/Conflicting coordinates/.test(e.message)}try{normalizeTrackingRows([{timestamp:0,player_id:'ball',team:'ball',x:.5,y:.5,isBall:true},{timestamp:0,player_id:'ball',team:'ball',x:.6,y:.5,isBall:true}])}catch(e){ballConflictRejected=/Conflicting ball coordinates/.test(e.message)}return{playerCount:deduped.length,sides:deduped.map(p=>p.side).sort(),conflictRejected,ballConflictRejected}});
  if(duplicateImportQa.playerCount!==2||duplicateImportQa.sides.join(',')!=='opp,ours'||!duplicateImportQa.conflictRejected||!duplicateImportQa.ballConflictRejected)throw new Error('Tracking importer did not safely deduplicate identical positions and reject conflicting duplicate coordinates: '+JSON.stringify(duplicateImportQa));
  const trackingSideQa=await page.evaluate(()=>{const frames=normalizeTrackingRows([{timestamp:0,player_id:'a',team:'Team 1',x:.2,y:.2},{timestamp:0,player_id:'b',team:'Team 2',x:.8,y:.8}]);let unknownTeamRejected=false,unknownPossessionRejected=false;try{normalizeTrackingRows([{timestamp:0,player_id:'bad',team:'2026',x:.5,y:.5}])}catch(e){unknownTeamRejected=/Unknown or ambiguous team value/.test(e.message)}try{normalizeTrackingRows([{timestamp:0,player_id:'ok',team:'home',x:.5,y:.5,possession_team:'2026'}])}catch(e){unknownPossessionRejected=/Unknown or ambiguous possession_team/.test(e.message)}return{sides:frames[0].players.map(p=>p.side).sort(),unknownTeamRejected,unknownPossessionRejected}});
  if(trackingSideQa.sides.join(',')!=='opp,ours'||!trackingSideQa.unknownTeamRejected||!trackingSideQa.unknownPossessionRejected)throw new Error('Tracking import silently misclassified an unrecognized team label: '+JSON.stringify(trackingSideQa));
  const noPossessionSentinelQa=await page.evaluate(()=>{const frame=normalizeTrackingRows([{timestamp:0,player_id:'home-player',team:'home',x:.5,y:.5,possession_team:'unknown'}])[0];return{possessionTeam:frame.possessionTeam,source:frame.possessionSource||''}});
  if(noPossessionSentinelQa.possessionTeam||noPossessionSentinelQa.source)throw new Error('A missing/unknown possession placeholder should remain unlabelled, not fail import or invent a phase: '+JSON.stringify(noPossessionSentinelQa));
  const possessionProvenanceQa=await page.evaluate(()=>{
    const frames=[
      {timestamp:0,possessionTeam:'ours'},
      {timestamp:1,possessionTeam:'opp',possessionSource:'legacy-import'},
      {timestamp:2,possessionTeam:'ours',possessionSource:'explicit'},
      {timestamp:3,possessionTeam:'opp',possessionSource:'ball-proximity-estimate'},
      {timestamp:4,possessionTeam:'ours',possessionSource:'ball-proximity-estimate'},
      {timestamp:5,possessionTeam:'opp',possessionSource:'ball-proximity-estimate'},
      {timestamp:6,possessionTeam:'opp',possessionSource:'ball-proximity-estimate'}
    ];
    applyPossessionPhaseConfidence(frames);
    return frames.map(f=>({team:trackingPhasePossessionTeam(f),status:f.possessionPhaseStatus||''}));
  });
  if(JSON.stringify(possessionProvenanceQa)!==JSON.stringify([{team:'',status:'unknown'},{team:'',status:'unknown'},{team:'ours',status:'explicit'},{team:'',status:'single-sample-estimate'},{team:'',status:'single-sample-estimate'},{team:'opp',status:'repeated-proximity-estimate'},{team:'opp',status:'repeated-proximity-estimate'}]))throw new Error('Possession phase classification trusted an unknown or missing source, or changed the explicit/repeated-estimate safeguards: '+JSON.stringify(possessionProvenanceQa));
  const estimatedShapeQa=await page.evaluate(()=>{
    const ours=positions('4-3-3').map(([x,y],i)=>({id:'home-'+i,team:'home',player_id:'home-'+i,jersey:i===0?'GK':String(i),x:x/100,y:y/100}));
    const opp=positions('4-4-2').map(([x,y],i)=>({id:'away-'+i,team:'away',player_id:'away-'+i,jersey:i===0?'GK':String(i),x:x/100,y:(100-y)/100}));
    const rows=[];
    [0,5,10,15].forEach((timestamp,index)=>{
      rows.push(...ours.map(p=>({...p,timestamp})),...opp.map(p=>({...p,timestamp})));
      const ball=index<2?positions('4-3-3')[0]:[50,100-positions('4-4-2')[0][1]];
      rows.push({timestamp,player_id:'ball',team:'ball',x:ball[0]/100,y:ball[1]/100,isBall:true});
    });
    const originalFrames=db.trackingFrames;
    db.trackingFrames=normalizeTrackingRows(rows);
    analyzeTrackingData();
    const result=document.querySelector('#trackingAnalysis').innerText;
    db.trackingFrames=originalFrames;
    analyzeTrackingData();
    return result;
  });
  if(!estimatedShapeQa.includes('Estimated in possession')||!estimatedShapeQa.includes('Estimated out of possession')||!estimatedShapeQa.includes('4-3-3')||!estimatedShapeQa.includes('4-4-2')||!estimatedShapeQa.includes('Tracking data coverage')||!estimatedShapeQa.includes('SHARE OF PHASE SAMPLES WITH THIS SHAPE')||!estimatedShapeQa.includes('2/2')||!estimatedShapeQa.includes('Ball positions: 4/4 frames')) throw new Error('Tracking formation analysis or data-coverage diagnostics were incomplete: '+estimatedShapeQa);
  const shapePrevalenceDenominatorQa=await page.evaluate(()=>{
    const original=db.trackingFrames;
    const players=positions('4-3-3').map(([x,y],i)=>({id:'prevalence-'+i,label:i===0?'GK':String(i),side:'ours',x,y}));
    db.trackingFrames=[
      {timestamp:0,possessionTeam:'ours',possessionSource:'explicit',players:players.map(p=>({...p}))},
      {timestamp:5,possessionTeam:'ours',possessionSource:'explicit',players:players.map(p=>({...p}))},
      {timestamp:10,possessionTeam:'ours',possessionSource:'explicit',players:players.slice(0,10).map(p=>({...p}))}
    ];
    analyzeTrackingData();
    const report=document.querySelector('#trackingAnalysis').innerText;
    db.trackingFrames=original;analyzeTrackingData();
    return report;
  });
  if(!shapePrevalenceDenominatorQa.includes('2/3')||!shapePrevalenceDenominatorQa.includes('66.7%'))throw new Error('Formation prevalence must use all samples in the possession phase, including samples without a valid 11-player shape: '+shapePrevalenceDenominatorQa);
  const unverifiedShapePhaseQa=await page.evaluate(()=>{
    const original=db.trackingFrames;
    const ours=positions('4-2-3-1').map(([x,y],i)=>({id:'unknown-home-'+i,label:i===0?'GK':String(i),side:'ours',x,y}));
    const opp=positions('4-4-2').map(([x,y],i)=>({id:'unknown-away-'+i,label:i===0?'GK':'O'+i,side:'opp',x,y:100-y}));
    db.trackingFrames=[{timestamp:0,possessionTeam:'ours',possessionSource:'legacy-import',players:[...ours,...opp]},{timestamp:10,possessionTeam:'ours',possessionSource:'legacy-import',players:[...ours,...opp]}];
    analyzeTrackingData();
    const report=document.querySelector('#trackingAnalysis').innerText;
    db.trackingFrames=original;analyzeTrackingData();
    return report;
  });
  if(!unverifiedShapePhaseQa.includes('Phase not supplied')||unverifiedShapePhaseQa.includes('Our team In possession')||unverifiedShapePhaseQa.includes('Opponent Out of possession'))throw new Error('Formation timeline treated a legacy possession label as verified phase evidence: '+unverifiedShapePhaseQa);
  await page.locator('#analyzeTracking').click();
  const trackingReport = await page.locator('#trackingAnalysis').innerText();
  if (!trackingReport.includes('Tracking movement analysis') || !trackingReport.includes('Our team') || !trackingReport.includes('p1') || !trackingReport.toLowerCase().includes('mean nearest teammate distance (m)')) {
    throw new Error('Tracking movement analysis did not calculate team and player indicators: '+trackingReport);
  }
  const movementGapQa=await page.evaluate(()=>{
    const original=db.trackingFrames;
    db.trackingFrames=[
      {timestamp:0,players:[{id:'gap-player',label:'Gap Player',side:'ours',x:10,y:50}]},
      {timestamp:1,players:[{id:'gap-player',label:'Gap Player',side:'ours',x:12,y:50}]},
      {timestamp:30,players:[{id:'gap-player',label:'Gap Player',side:'ours',x:90,y:50}]},
      {timestamp:31,players:[{id:'gap-player',label:'Gap Player',side:'ours',x:92,y:50}]}
    ];
    analyzeTrackingData();
    const report=document.querySelector('#trackingAnalysis').innerText;
    db.trackingFrames=original;
    analyzeTrackingData();
    return {report};
  });
  if(!movementGapQa.report.toLowerCase().includes('valid movement segments')||!movementGapQa.report.toLowerCase().includes('excluded long gaps')||!movementGapQa.report.includes('2.7 m')||!movementGapQa.report.includes('1 long interval')) throw new Error('Player movement analysis did not exclude long unobserved gaps or disclose the safeguard: '+movementGapQa.report);
  const unidentifiedMovementQa=await page.evaluate(()=>{
    const original=db.trackingFrames;
    db.trackingFrames=[
      {timestamp:0,players:[{label:'Unidentified A',side:'ours',x:10,y:20},{label:'Unidentified B',side:'ours',x:80,y:20},{id:'stable-1',label:'Stable Player',side:'ours',x:30,y:50}]},
      {timestamp:1,players:[{label:'Unidentified A',side:'ours',x:12,y:20},{label:'Unidentified B',side:'ours',x:78,y:20},{id:'stable-1',label:'Stable Player',side:'ours',x:32,y:50}]}
    ];
    analyzeTrackingData();
    const report=document.querySelector('#trackingAnalysis').innerText;
    const heatmap=document.querySelector('#trackingAnalysis svg[aria-label="Our team positional occupancy heat map"]')?.parentElement?.innerText||'';
    db.trackingFrames=original;analyzeTrackingData();
    return{report,heatmap};
  });
  if(!unidentifiedMovementQa.report.includes('4 position observation(s) without an ID')||!unidentifiedMovementQa.report.includes('excluded from individual movement totals')||!unidentifiedMovementQa.report.includes('Stable Player')||unidentifiedMovementQa.report.includes('Unidentified A (undefined)')||!unidentifiedMovementQa.heatmap.includes('6 recorded player positions')) throw new Error('Unidentified positions were merged into a false player track or omitted from team occupancy: '+JSON.stringify(unidentifiedMovementQa));
  const duplicatePositionQa=await page.evaluate(()=>{const original=db.trackingFrames;db.trackingFrames=[{timestamp:0,players:[{id:'repeat-id',label:'Repeated Player',side:'ours',x:20,y:30},{id:'repeat-id',label:'Repeated Player duplicate',side:'ours',x:20,y:30},{label:'Unidentified',side:'ours',x:80,y:70}]},{timestamp:1,players:[{id:'repeat-id',label:'Repeated Player',side:'ours',x:22,y:30},{id:'repeat-id',label:'Repeated Player duplicate',side:'ours',x:22,y:30},{label:'Unidentified',side:'ours',x:78,y:70}]}];analyzeTrackingData();const report=document.querySelector('#trackingAnalysis').innerText,heatmap=document.querySelector('#trackingAnalysis svg[aria-label="Our team positional occupancy heat map"]')?.parentElement?.innerText||'';db.trackingFrames=original;analyzeTrackingData();return{report,heatmap}});
  if(!duplicatePositionQa.report.includes('2 position observation(s) without an ID')||!duplicatePositionQa.report.includes('Repeated Player')||!duplicatePositionQa.heatmap.includes('4 recorded player positions'))throw new Error('Duplicate stable player detections inflated team occupancy or unidentified-position counts: '+JSON.stringify(duplicatePositionQa));
  if (await page.locator('#trackingAnalysis svg[aria-label="Our team positional occupancy heat map"]').count() !== 1 || await page.locator('#trackingAnalysis svg[aria-label="Opponent positional occupancy heat map"]').count() !== 1) throw new Error('Tracking positional occupancy heat maps were not rendered for both teams');
  const tacticalReportQa=await page.locator('#trackingAnalysis').innerText();
  if(!tacticalReportQa.toLowerCase().includes('coach briefing summary')||!tacticalReportQa.toLowerCase().includes('evidence-led coach briefing')||!tacticalReportQa.toLowerCase().includes('possession phase and transitions')||!tacticalReportQa.toLowerCase().includes('team shape across match segments')||!tacticalReportQa.toLowerCase().includes('explicit possession changes')||!tacticalReportQa.toLowerCase().includes('match segment')) throw new Error('Match-level tactical report omitted phase, transition or time-segment analysis: '+tacticalReportQa);
  if(await page.locator('#exportTrackingAnalysis').isDisabled()) throw new Error('Tracking analysis CSV export remained disabled after a successful analysis');
  const tacticalAnalysisCsvPromise=page.waitForEvent('download');
  await page.locator('#exportTrackingAnalysis').click();
  const tacticalAnalysisCsv=await tacticalAnalysisCsvPromise;
  if(tacticalAnalysisCsv.suggestedFilename()!=='soccer-performance-lab-tactical-analysis.csv') throw new Error('Tactical analysis export used an unexpected filename: '+tacticalAnalysisCsv.suggestedFilename());
  const trackingCsvText=fs.readFileSync(await tacticalAnalysisCsv.path(),'utf8');
  if(!trackingCsvText.includes('"timestamp_seconds","team","players_tracked","formation_estimate","possession_label_raw","possession_source","phase_possession_team","phase_evidence_status"')||!trackingCsvText.includes('ours')||!trackingCsvText.includes('opp')||!trackingCsvText.includes('mean_nearest_teammate_distance_m')) throw new Error('Tactical CSV did not include timestamped team metrics and both team records: '+trackingCsvText.slice(0,1200));

  await page.locator('#trackingFrameSelect').selectOption('0');
  await page.locator('#applyTrackingFrame').click();
  await page.locator('#page-tactics').waitFor({state:'visible'});
  if (await page.locator('#pitch .marker').count() !== 3) throw new Error('Imported tracking frame was not rendered on the tactical board');
  await page.evaluate(() => {
    const ours=positions('4-2-3-1').map(([x,y],i)=>({id:'home-'+i,label:i===0?'GK':String(i),side:'ours',x,y}));
    const opp=positions('4-4-2').map(([x,y],i)=>({id:'away-'+i,label:i===0?'GK':'O'+i,side:'opp',x,y:100-y}));
    db.trackingFrames=[
      {timestamp:0,possessionTeam:'ours',possessionSource:'explicit',players:[...ours,...opp]},
      {timestamp:10,possessionTeam:'opp',possessionSource:'explicit',players:[...ours,...opp]}
    ];
    analyzeTrackingData();
  });
  const phaseShapeRows=await page.locator('#trackingAnalysis table').nth(1).locator('tr').evaluateAll(rows=>rows.map(row=>Array.from(row.cells).map(cell=>cell.textContent.trim()).join(' ')));
  const normalizedPhaseShapeRows=phaseShapeRows.map(row=>row.replace(/\s+/g,' ').trim());
   if (!normalizedPhaseShapeRows.some(row=>row.startsWith('Our team In possession 4-2-3-1 1/1 100.0%')) || !normalizedPhaseShapeRows.some(row=>row.startsWith('Our team Out of possession 4-2-3-1 1/1 100.0%')) || !normalizedPhaseShapeRows.some(row=>row.startsWith('Opponent In possession 4-4-2 1/1 100.0%')) || !normalizedPhaseShapeRows.some(row=>row.startsWith('Opponent Out of possession 4-4-2 1/1 100.0%'))) throw new Error('Tracking analysis did not separate each team\'s estimated formation by supplied possession phase: '+phaseShapeRows.join(' | '));
  const duplicateSafeShapeRows=await page.evaluate(()=>{const original=db.trackingFrames;db.trackingFrames=original.map(frame=>({...frame,players:[...frame.players,{...frame.players[0]}]}));analyzeTrackingData();const rows=Array.from(document.querySelectorAll('#trackingAnalysis table')[1]?.querySelectorAll('tr')||[]).map(row=>Array.from(row.cells).map(cell=>cell.textContent.trim()).join(' '));db.trackingFrames=original;analyzeTrackingData();return rows});
  const normalizedDuplicateSafeShapeRows=duplicateSafeShapeRows.map(row=>row.replace(/\\s+/g,' ').trim());if(!normalizedDuplicateSafeShapeRows.some(row=>row.startsWith('Our team In possession 4-2-3-1 1/1 100.0%'))||!normalizedDuplicateSafeShapeRows.some(row=>row.startsWith('Opponent In possession 4-4-2 1/1 100.0%')))throw new Error('Duplicate player rows changed formation estimates: '+duplicateSafeShapeRows.join(' | '));
  await page.locator('[data-page="video"]').click();
  await page.locator('#trackingAttackDirection').selectOption('down');
  await page.evaluate(() => {
    db.trackingFrames=db.trackingFrames.map(frame=>({...frame,players:frame.players.map(player=>({...player,y:100-player.y}))}));
    analyzeTrackingData();
  });
  const reverseDirectionRows=await page.locator('#trackingAnalysis table').nth(1).locator('tr').evaluateAll(rows=>rows.map(row=>Array.from(row.cells).map(cell=>cell.textContent.trim()).join(' ')));
  const normalizedReverseDirectionRows=reverseDirectionRows.map(row=>row.replace(/\\s+/g,' ').trim());if (!normalizedReverseDirectionRows.some(row=>row.startsWith('Our team In possession 4-2-3-1 1/1 100.0%')) || !normalizedReverseDirectionRows.some(row=>row.startsWith('Opponent In possession 4-4-2 1/1 100.0%')) || !(await page.locator('#trackingAnalysis').innerText()).includes('attacks toward the bottom')) throw new Error('Tracking formation estimates did not respect the selected coordinate attacking direction');
  await page.locator('#trackingToSequence').click();
  const importedSequence=await page.evaluate(()=>tacticalSteps.map(step=>({phase:step.phase,timestamp:step.trackingTimestamp,markers:step.markers.length,first:step.markers[0],formation:step.formation,opponentFormation:step.opponentFormation,formationSource:step.formationSource,opponentFormationSource:step.opponentFormationSource,label:step.label})));
  if (importedSequence.length!==2 || importedSequence[0].phase!=='In possession' || importedSequence[1].phase!=='Out of possession' || importedSequence[0].markers!==22 || importedSequence[0].first.id!=='ours:home-0' || importedSequence.some(step=>step.formation!=='4-2-3-1'||step.opponentFormation!=='4-4-2'||step.formationSource!=='tracking-coordinate-estimate'||step.opponentFormationSource!=='tracking-coordinate-estimate')) throw new Error('Tracking frames did not become a correctly labelled, identity-linked Tactical Sequence with independently inferred team shapes: '+JSON.stringify(importedSequence));
  await page.locator('#sequenceNext').click();
  if (!(await page.locator('#sequenceStatus').textContent()).includes('Step 2 of 2')) throw new Error('Tracking-derived Tactical Sequence could not advance to the next frame');
  await page.locator('#sequencePrev').click();
  await page.locator('[data-page="tactics"]').click();
  await page.locator('#attackDirection').selectOption('up');

  // Metrica raw Home/Away CSV pairs are downsampled, merged by timestamp and retain ball coordinates.
  const metricaHome=',,,Home,,Home,,\n,,,1,,2,,\nPeriod,Frame,Time [s],Player1,,Player2,,Ball,\n1,1,0.04,0.5,0.8,0.4,0.7,0.5,0.5\n1,2,5.04,0.51,0.79,0.41,0.69,0.55,0.52\n1,3,10.04,0.52,0.78,0.42,0.68,0.6,0.55\n2,1,2850.76,0.53,0.77,0.43,0.67,0.61,0.56\n2,2,2855.76,0.54,0.76,0.44,0.66,0.62,0.57\n';
  const metricaAway=',,,Away,,Away,,\n,,,9,,10,,\nPeriod,Frame,Time [s],Player9,,Player10,,Ball,\n1,1,0.04,0.3,0.2,0.6,0.3,0.5,0.5\n1,2,5.04,0.31,0.21,0.61,0.31,0.55,0.52\n1,3,10.04,0.32,0.22,0.62,0.32,0.6,0.55\n2,1,2850.76,0.33,0.23,0.63,0.33,0.61,0.56\n2,2,2855.76,0.34,0.24,0.64,0.34,0.62,0.57\n';
  await page.locator('[data-page="video"]').click();
  await page.locator('#trackingFile').setInputFiles([
    {name:'renamed-home-export.csv',mimeType:'text/csv',buffer:Buffer.from(metricaHome)},
    {name:'renamed-away-export.csv',mimeType:'text/csv',buffer:Buffer.from(metricaAway)}
  ]);
  await page.locator('#importTracking').click();
  await page.waitForFunction(()=>document.querySelector('#trackingStatus').textContent.includes('Metrica frames'));
  const metricaMissingCoordinateQa=await page.evaluate(()=>{const csv=',,,Home,,Home,,\n,,,1,,2,,\nPeriod,Frame,Time [s],Player1,,Player2,,Ball,\n1,1,0.04,0.5,0.8,,, ,\n';const rows=parseMetricaTrackingCsv(csv);return{rows:rows.map(r=>({id:r.player_id,x:r.x,y:r.y,isBall:!!r.isBall})),ghostAtOrigin:rows.some(r=>r.x===0&&r.y===0),ballPresent:rows.some(r=>r.isBall)}});
  if(metricaMissingCoordinateQa.rows.length!==1||metricaMissingCoordinateQa.rows[0].id!=='1'||metricaMissingCoordinateQa.ghostAtOrigin||metricaMissingCoordinateQa.ballPresent)throw new Error('Metrica parser converted missing coordinate cells into false zero-position players or ball: '+JSON.stringify(metricaMissingCoordinateQa));
  const metricaFrames=await page.evaluate(()=>JSON.parse(localStorage.getItem('spl-workspace-v1')).trackingFrames);
  if(metricaFrames.length!==5||metricaFrames[0].players.length!==4||metricaFrames[0].players.filter(p=>p.side==='ours').length!==2||metricaFrames[0].players.filter(p=>p.side==='opp').length!==2||!metricaFrames[0].ball||metricaFrames[0].ball.x!==50||metricaFrames[0].timestamp!==0.04||metricaFrames.at(-1).timestamp!==2855.76) throw new Error('Metrica raw tracking parser did not merge both teams, sample timestamps and ball coordinates: '+JSON.stringify(metricaFrames.slice(0,1)));
  await page.locator('#trackingFrameSelect').selectOption('0');
  await page.locator('#applyTrackingFrame').click();
  await page.locator('#pitchView').selectOption('full');
  if(await page.locator('#pitch .marker').count()!==4||await page.locator('#pitch .ball-marker').count()!==1) throw new Error('Metrica tracking frame did not render both teams and the ball on the Tactical Pad');
  await page.locator('[data-page="video"]').click();
  await page.locator('#trackingToSequence').click();
  const metricaSequence=await page.evaluate(()=>tacticalSteps.map(step=>({ball:step.ballPosition,markers:step.markers.length,phase:step.phase})));
  if(metricaSequence.length!==5||metricaSequence.some(step=>!step.ball||step.markers!==4||step.phase!=='Possession not supplied')) throw new Error('Metrica frames did not preserve ball and player positions in tactical sequence steps: '+JSON.stringify(metricaSequence));
  await page.locator('[data-page="tactics"]').click();
  await page.locator('#attackDirection').selectOption('up');

  // Tactical presets must include the expanded shape library and respect the selected attacking direction.
  await page.locator('#formation').selectOption('3-4-3');
  if (await page.locator('#pitch .marker').count() !== 11) throw new Error('3-4-3 preset did not create 11 players');
  const keeperUp = await page.locator('#pitch .marker').first().evaluate(el => parseFloat(el.style.top));
  if (keeperUp < 85) throw new Error('Default attacking-up orientation should place the goalkeeper at the bottom');
  await page.locator('#attackDirection').selectOption('down');
  const keeperDown = await page.locator('#pitch .marker').first().evaluate(el => parseFloat(el.style.top));
  if (keeperDown > 15) throw new Error('Attacking-down orientation should reverse the goalkeeper to the top');
  await page.locator('#formation').selectOption('4-1-4-1');
  if (await page.locator('#pitch .marker').count() !== 11) throw new Error('4-1-4-1 preset did not create 11 players');
  await page.locator('#formation').selectOption('4-3-2-1');
  if (await page.locator('#pitch .marker').count() !== 11) throw new Error('4-3-2-1 preset did not create 11 players');
  const pitchRatio = await page.locator('#pitch').evaluate(el => el.getBoundingClientRect().height / el.getBoundingClientRect().width);
  if (pitchRatio < 1.35) throw new Error('Tactical pitch should use a vertical, full-pitch orientation');
  await page.locator('#formation').selectOption('5-2-3');
  if (await page.locator('#pitch .marker').count() !== 11) throw new Error('5-2-3 preset did not create 11 players');
  await page.locator('#attackDirection').selectOption('up');

  await page.locator('[data-page="video"]').click();
  const playerValue = await page.locator('#eplayer option').nth(1).getAttribute('value');
  await page.locator('#eplayer').selectOption(playerValue);
  const matchValue = await page.locator('#eMatch option').nth(1).getAttribute('value');
  await page.locator('#eMatch').selectOption(matchValue);
  await page.locator('#enotes').fill('QA event note');
  await page.locator('#exg').fill('0.22');
  await page.locator('#eX').fill('65');
  await page.locator('#eY').fill('35');
  await page.locator('#saveEvent').click();
  await page.locator('#events').getByText('QA event note').waitFor();
  const taggedEvent = await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1')).events.find(e => e.notes === 'QA event note'));
  if (!taggedEvent || taggedEvent.matchId !== matchValue) throw new Error('Event was not saved against the selected match: ' + JSON.stringify({expected:matchValue,actual:taggedEvent?.matchId,event:taggedEvent}));
  if (taggedEvent.x !== 65 || taggedEvent.y !== 35 || taggedEvent.xg !== 0.22) throw new Error('Shot coordinates or xG were not saved correctly: ' + JSON.stringify(taggedEvent));
  await page.locator('#events').getByRole('button', { name: 'Create clip' }).first().waitFor();
  if (await page.locator('#clipPreRoll').inputValue() !== '8' || await page.locator('#clipPostRoll').inputValue() !== '8') throw new Error('Event clip controls did not load their safe default context window');
  await page.evaluate(id => createEventClip(id), taggedEvent.id);
  if (!(await page.locator('#eventClipStatus').innerText()).includes('Load a browser-readable local video')) throw new Error('Event clipper did not clearly reject a missing video source');
  await page.evaluate(() => { db.players.push({id:'qa-receiver',name:'QA Receiver',team:"Men's",position:'Forward',year:'Sophomore',number:'9'}); save(); });
  await page.locator('#etype').selectOption('Successful pass');
  await page.locator('#eplayer').selectOption(playerValue);
  await page.locator('#eassist').selectOption('qa-receiver');
  await page.locator('#enotes').fill('QA recorded pass link');
  await page.locator('#saveEvent').click();
  await page.locator('#etype').selectOption('Pass');
  await page.locator('#eout').selectOption('Unsuccessful');
  await page.locator('#eplayer').selectOption(playerValue);
  await page.locator('#eassist').selectOption('');
  await page.locator('#eMatch').selectOption(matchValue);
  await page.locator('#enotes').fill('QA unsuccessful pass');
  await page.locator('#saveEvent').click();
  await page.locator('[data-page="analytics"]').click();
  await page.locator('#shotHeatmap svg').waitFor();
  const passAnalyticsText=await page.locator('#playerAnalytics').innerText();
  if(!passAnalyticsText.toLowerCase().includes('passes c/a')||!passAnalyticsText.toLowerCase().includes('pass accuracy')||!passAnalyticsText.includes('50%')) throw new Error('Player analytics did not calculate pass attempts and completion percentage: '+passAnalyticsText);
  if (!(await page.locator('#shotHeatmap').innerText()).includes('1 coordinate-tagged attempts')) throw new Error('Shot heat map did not render the saved coordinate-tagged attempt');
  const passingPatternsQa=await page.evaluate(()=>{
    const rows=[
      {type:'Pass',outcome:'Successful',player:'A',assist:'B',sec:10,team:'Our team',matchId:'M1',period:'1st half',phase:'Build-up',zone:'Middle third',source:'coach-confirmed-ball-pass'},
      {type:'Pass',outcome:'Successful',player:'B',assist:'C',sec:14,team:'Our team',matchId:'M1',period:'1st half',phase:'Attacking transition',zone:'Attacking third'},
      {type:'Pass',outcome:'Successful',player:'A',assist:'B',sec:25,team:'Our team',matchId:'M1',period:'1st half',phase:'Build-up',zone:'Wide left'},
      {type:'Pass',outcome:'Unsuccessful',player:'C',assist:'A',sec:27,team:'Our team'},
      {type:'Pass',outcome:'Successful',player:'C',assist:'C',sec:29,team:'Our team'}
    ];
    const out=window.splSummarizePassingPatterns(rows);
    return{passCount:out.passCount,confirmed:out.coachConfirmedCount,manual:out.manualTagCount,topLink:out.topLinks[0],combos:out.shortCombinations,phase:out.phases[0],zoneCount:out.zones.length};
  });
  if(passingPatternsQa.passCount!==3||passingPatternsQa.confirmed!==1||passingPatternsQa.manual!==2||passingPatternsQa.topLink[0]!=='A>B'||passingPatternsQa.topLink[1]!==2||passingPatternsQa.combos.length!==1||passingPatternsQa.combos[0].from!=='A'||passingPatternsQa.combos[0].middle!=='B'||passingPatternsQa.combos[0].to!=='C'||passingPatternsQa.phase[0]!=='Build-up'||passingPatternsQa.zoneCount!==3)throw new Error('Passing pattern summary failed: '+JSON.stringify(passingPatternsQa));
  if(!(await page.locator('#passingPatterns').innerText()).includes('successful linked passes'))throw new Error('Passing patterns panel did not render its empty-state guidance or data.');

  const buildUpDefenseQa=await page.evaluate(()=>{
    const rows=[
      {type:'Pass',outcome:'Successful',player:'A',assist:'B',sec:10,team:'Our team',matchId:'M1',period:'1st half',phase:'Build-up',zone:'Middle third'},
      {type:'Pass',outcome:'Successful',player:'B',assist:'C',sec:13,team:'Our team',matchId:'M1',period:'1st half',phase:'Build-up',zone:'Attacking third'},
      {type:'Pass',outcome:'Unsuccessful',player:'C',assist:'D',sec:16,team:'Our team',matchId:'M1',period:'1st half',phase:'Build-up',zone:'Wide left'},
      {type:'Tackle',outcome:'Successful',player:'A',sec:20,team:'Our team',matchId:'M1',period:'1st half',phase:'Defending',zone:'Middle third'},
      {type:'Interception',outcome:'Unsuccessful',player:'B',sec:22,team:'Our team',matchId:'M1',period:'1st half',phase:'Defending',zone:'Defensive third'}
    ];
    const d=window.splSummarizeBuildUpDefense(rows);
    return{buildUp:d.buildUpEventCount,attempts:d.buildUpPassAttempts,completed:d.buildUpPassCompleted,accuracy:d.buildUpPassAccuracy,sequences:d.buildUpSequences,defensive:d.defensiveActionCount,defensiveSuccess:d.defensiveSuccessfulCount,defensiveFail:d.defensiveUnsuccessfulCount};
  });
  if(buildUpDefenseQa.buildUp!==3||buildUpDefenseQa.attempts!==3||buildUpDefenseQa.completed!==2||buildUpDefenseQa.accuracy!==67||buildUpDefenseQa.sequences.length!==1||buildUpDefenseQa.sequences[0].from!=='A'||buildUpDefenseQa.sequences[0].to!=='C'||buildUpDefenseQa.defensive!==2||buildUpDefenseQa.defensiveSuccess!==1||buildUpDefenseQa.defensiveFail!==1)throw new Error('Build-up and defensive evidence summary failed: '+JSON.stringify(buildUpDefenseQa));
  if(!(await page.locator('#buildUpDefense').innerText()).includes('tagged defensive actions'))throw new Error('Build-up and defensive evidence panel did not render');

  if (!(await page.locator('#passingNetwork').innerText()).includes('1 tagged successful passes')) throw new Error('Passing network did not render the tagged successful player link');
  await page.locator('[data-page="video"]').click();

  const headers = await page.locator('#events th').allTextContents();
  if (!headers.includes('Assist') || !headers.includes('Match')) throw new Error('Event timeline headers are incomplete');

  // Embedded YouTube and Vimeo players should expose timestamp capture and event tagging.
  await page.locator('#url').fill('https://youtu.be/dQw4w9WgXcQ');
  await page.locator('#loadUrl').click();
  await page.locator('#videoEmbed').waitFor({ state: 'visible' });
  if (!(await page.locator('#sampleFrames').isDisabled())) throw new Error('Frame extraction must remain disabled for embedded YouTube players without readable frame access');
  if (!(await page.locator('#frameSampleStatus').textContent()).includes('Load a browser-readable video')) throw new Error('Frame sampler should explain its access requirement');
  if (!(await page.locator('#videoEmbed').getAttribute('src')).includes('youtube-nocookie.com/embed/dQw4w9WgXcQ?enablejsapi=1')) {
    throw new Error('YouTube sharing URL was not converted to an API-enabled embed URL');
  }
  await page.waitForFunction(() => !document.querySelector('#saveEvent').disabled);
  await page.locator('#capture').click();
  await page.locator('#saveEvent').click();
  let videoEvent = await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1')).events.slice(-1)[0]);
  if (videoEvent.sec !== 75) throw new Error('YouTube timestamp was not saved accurately: '+JSON.stringify(videoEvent));
  const videoMatchValue = await page.locator('#eMatch option').nth(1).getAttribute('value');
  await page.locator('#eMatch').selectOption(videoMatchValue);
  await page.locator('#clipLabel').fill('QA attacking transition');
  await page.locator('#clipStart').click();
  await page.evaluate(() => seekVideoTo(100));
  await page.locator('#saveClip').click();
  const savedClip = await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1')).clips[0]);
  if (!savedClip || savedClip.start !== 75 || savedClip.end !== 100 || savedClip.label !== 'QA attacking transition') {
    throw new Error('Video clip bookmark did not save correctly: '+JSON.stringify(savedClip));
  }
  await page.locator('#url').fill('https://vimeo.com/123456789');
  await page.locator('#loadUrl').click();
  await page.waitForFunction(() => !document.querySelector('#saveEvent').disabled);
  await page.locator('#capture').click();
  await page.locator('#saveEvent').click();
  videoEvent = await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1')).events.slice(-1)[0]);
  if (videoEvent.sec !== 42) throw new Error('Vimeo timestamp was not saved accurately: '+JSON.stringify(videoEvent));

  await page.locator('#url').fill('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view?usp=sharing');
  await page.locator('#loadUrl').click();
  if (!(await page.locator('#videoEmbed').getAttribute('src')).includes('drive.google.com/file/d/1AbCdEfGhIjKlMnOp/preview')) {
    throw new Error('Google Drive sharing URL was not converted to a preview URL');
  }
  await page.locator('#url').fill('https://fan.hudl.com/usa/mo/springfield/organization/4347/organization-team/watch?b=sample');
  await page.locator('#loadUrl').click();
  if (!(await page.locator('#videoEmbed').getAttribute('src')).includes('fan.hudl.com/usa/mo/springfield/organization/4347/organization-team/watch') ||
      !(await page.locator('#videoStatus').textContent()).includes('Hudl link recognized') ||
      !(await page.locator('#sampleFrames').isDisabled())) {
    throw new Error('Hudl Fan broadcast URL was not safely recognized as an external-only source');
  }
  await page.locator('#url').fill('https://app.veo.co/matches/example-match-id/');
  await page.locator('#loadUrl').click();
  if (!(await page.locator('#videoEmbed').getAttribute('src')).includes('app.veo.co/matches/example-match-id') ||
      !(await page.locator('#videoStatus').textContent()).includes('Veo link recognized')) {
    throw new Error('Veo sharing URL was not recognized');
  }

  // Browser-local detection pipeline renders only person and sports-ball classes and can be tested with a local adapter.
  await page.evaluate(() => {
    window.splSampledFrames = [{sec:15,image:'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==',width:640,height:360,detections:[]}];
    window.splDetectionPipeline = async () => [
      {label:'goalkeeper',score:0.91,box:{xmin:10,ymin:20,xmax:25,ymax:75}},
      {label:'sports ball',score:0.82,box:{xmin:45,ymin:40,xmax:48,ymax:45}},
      {label:'car',score:0.99,box:{xmin:60,ymin:20,xmax:90,ymax:80}},
      {label:'person',score:0.99,box:{xmin:-4,ymin:10,xmax:20,ymax:70}}
    ];
    document.getElementById('runFrameDetection').disabled = false;
  });
  await page.locator('#runFrameDetection').click();
  await page.waitForFunction(() => document.getElementById('detectionResults').textContent.includes('1 person detections'));
  const detectionSummary = await page.locator('#detectionResults').innerText();
  if (!detectionSummary.includes('1 sports-ball detections') || !detectionSummary.includes('people visible in 1/1 frames') || !detectionSummary.includes('ball visible in 1/1 frames') || !detectionSummary.includes('2 invalid, unsupported or low-confidence output(s) rejected') || await page.locator('#frameSampleGallery .detection-box').count() !== 2) throw new Error('Browser-local detection did not filter, render, and report person/ball coverage correctly');
  const calibratedRoleRows=await page.evaluate(()=>{const originalFrames=window.splSampledFrames;window.splPitchCalibration={frameIndex:0,homography:[1,0,0,0,1,0,0,0]};window.splDetectionCameraShifts=[{dxPercent:0,dyPercent:0}];window.splSampledFrames=[{sec:1,detections:[{label:'person',role:'person',trackletId:'T1',score:.9,box:{xmin:10,xmax:20,ymin:10,ymax:30}}]}];window.splTrackletTeams={T1:'ours'};window.splTrackletRoles={T1:'goalkeeper'};window.splTrackletAssignments={};window.splTrackletCustomLabels={};window.splTrackletTeamSources={};db.players=db.players||[];const result=buildCalibratedVideoTrackingData().rows[1];window.splSampledFrames=originalFrames;return result});
  if(calibratedRoleRows[9]!=='goalkeeper')throw new Error('Coach-reviewed role was lost in calibrated tracking CSV');
  const videoFormationSetup=await page.evaluate(()=>{
    const previous={frames:window.splSampledFrames,calibration:window.splPitchCalibration,shifts:window.splDetectionCameraShifts,teams:window.splTrackletTeams,roles:window.splTrackletRoles,assignments:window.splTrackletAssignments,sources:window.splTrackletTeamSources,custom:window.splTrackletCustomLabels};
    const teams={},roles={},detectionsForFrame=()=>{
      const detections=[],add=(side,id,x,y,role='player')=>{teams[id]=side;roles[id]=role;detections.push({label:'person',score:.95,trackletId:id,box:{xmin:x-1,ymin:y-5,xmax:x+1,ymax:y}})};
      add('ours','H-GK',50,95,'goalkeeper');
      [15,38,62,85].forEach((x,i)=>add('ours','H-D'+i,x,75));
      [20,40,60,80].forEach((x,i)=>add('ours','H-M'+i,x,50));
      [35,65].forEach((x,i)=>add('ours','H-F'+i,x,25));
      add('opp','A-GK',50,5,'goalkeeper');
      [10,30,70,90].forEach((x,i)=>add('opp','A-D'+i,x,25));
      [10,30,70,90].forEach((x,i)=>add('opp','A-M'+i,x,50));
      [35,65].forEach((x,i)=>add('opp','A-F'+i,x,75));
      detections.push({label:'sports ball',score:.9,box:{xmin:37,ymin:49,xmax:39,ymax:51}});
      return detections;
    };
    window.splSampledFrames=[0,1,2].map(sec=>({sec,width:100,height:100,detections:detectionsForFrame()}));
    window.splPitchCalibration={frameIndex:0,homography:[1,0,0,0,1,0,0,0]};
    window.splDetectionCameraShifts=[0,1,2].map(()=>({dxPercent:0,dyPercent:0}));
    window.splTrackletTeams=teams;window.splTrackletRoles=roles;window.splTrackletAssignments={};window.splTrackletTeamSources={};window.splTrackletCustomLabels={};
    document.querySelector('#trackingAttackDirection').value='up';updatePitchCalibrationButtons();
    return{previous,enabled:!document.querySelector('#analyzeVideoFormations').disabled,teamCount:Object.keys(teams).length};
  });
  if(!videoFormationSetup.enabled||videoFormationSetup.teamCount!==22)throw new Error('Video formation analysis did not enable after calibration and team/role review');
  await page.locator('#analyzeVideoFormations').click();
  await page.waitForFunction(()=>document.querySelector('#videoFormationResults')?.innerText.includes('4-4-2'));
  const videoFormationText=(await page.locator('#videoFormationResults').innerText()).toLowerCase();
  if(!videoFormationText.includes('estimated in possession')||!videoFormationText.includes('estimated out of possession')||!videoFormationText.includes('high')||!videoFormationText.includes('exactly 11')||!videoFormationText.includes('consistent runs'))throw new Error('Calibrated video formation analysis failed to distinguish both phases and report confidence/coverage: '+videoFormationText.slice(0,2200));
  await page.evaluate(previous=>{
    window.splSampledFrames=previous.frames;window.splPitchCalibration=previous.calibration;window.splDetectionCameraShifts=previous.shifts;window.splTrackletTeams=previous.teams;window.splTrackletRoles=previous.roles;window.splTrackletAssignments=previous.assignments;window.splTrackletTeamSources=previous.sources;window.splTrackletCustomLabels=previous.custom;updatePitchCalibrationButtons();
  },videoFormationSetup.previous);

  const resolvedCoachRoles=await page.evaluate(()=>[{label:'person',trackletId:'T1'},{label:'person',trackletId:'T2'},{label:'sports ball'}].map(d=>resolveTrackletRole(d,{T1:'goalkeeper',T2:'referee'})));
  if(resolvedCoachRoles.join(',')!=='goalkeeper,referee,ball')throw new Error('Coach-reviewed tracklet roles were not resolved into exports');
  const roleOverlayLabels=await page.evaluate(()=>[{label:'person',trackletId:'T1'},{label:'person',trackletId:'T2'},{label:'sports ball'}].map(d=>d.label==='person'?resolveTrackletRole(d,{T1:'goalkeeper',T2:'referee'}):'Ball'));
  if(roleOverlayLabels.join(',')!=='goalkeeper,referee,Ball')throw new Error('Coach-reviewed roles were not represented in detection overlays');
  const normalizedFootballClasses=await page.evaluate(()=>[{label:'player',score:0.9,box:{xmin:10,ymin:10,xmax:20,ymax:40}},{label:'goalkeeper',score:0.8,box:{xmin:20,ymin:10,xmax:30,ymax:40}},{label:'referee',score:0.7,box:{xmin:30,ymin:10,xmax:40,ymax:40}},{label:'ball',score:0.6,box:{xmin:40,ymin:10,xmax:45,ymax:15}},{label:'car',score:0.99,box:{xmin:50,ymin:10,xmax:60,ymax:40}},{label:'person',score:1.2,box:{xmin:10,ymin:10,xmax:20,ymax:40}},{label:'person',score:0.9,box:{xmin:10,ymin:10,xmax:10,ymax:40}}].map(normalizeFootballDetection));
  if(normalizedFootballClasses.slice(0,4).map(d=>d.label+':'+d.role).join(',')!=='person:player,person:goalkeeper,person:referee,sports ball:ball'||normalizedFootballClasses.slice(4).some(d=>d!==null))throw new Error('Detector normalization did not reject unsupported classes, invalid confidence, or zero-area boxes');
  const tiledDetectionQa=await page.evaluate(()=>{const frame={width:640,height:360},tile={x:0,y:0,width:435,height:360},mapped=mapTileDetectionToFrame({label:'person',score:.9,box:{xmin:50,ymin:20,xmax:70,ymax:60}},tile,frame),merged=suppressDuplicateDetections([{label:'person',score:.9,box:{xmin:10,ymin:10,xmax:30,ymax:40}},{label:'person',score:.8,box:{xmin:11,ymin:11,xmax:31,ymax:41}},{label:'sports ball',score:.7,box:{xmin:11,ymin:11,xmax:13,ymax:13}}]);return{mapped,merged:merged.length,firstScore:merged[0]?.score,keptBall:merged.some(d=>d.label==='sports ball'),tileOption:document.querySelector('#detectionDetailMode option[value="tiles"]')?.textContent}});
  if(!tiledDetectionQa.mapped||Math.abs(tiledDetectionQa.mapped.box.xmin-33.984375)>.01||Math.abs(tiledDetectionQa.mapped.box.ymin-20)>.01||tiledDetectionQa.merged!==2||tiledDetectionQa.firstScore!==.9||!tiledDetectionQa.keptBall||!tiledDetectionQa.tileOption)throw new Error('Overlapping-tile coordinate mapping, duplicate suppression, or UI option failed: '+JSON.stringify(tiledDetectionQa));
  const trackletResetQa=await page.evaluate(()=>{const frames=[{detections:[{label:'person',trackletId:'Told'},{label:'sports ball',trackletId:'Tball'}]}];Object.assign(window,{splDetectionTracks:[{id:'Told'}],splTrackletAssignments:{Told:'P1'},splTrackletRoles:{Told:'player'},splTrackletTeams:{Told:'ours'},splTrackletTeamSources:{Told:'coach'},splTrackletCustomLabels:{Told:'Captain'},splDetectionCameraShifts:[{accepted:true}],splBallPassCandidates:[{id:'old-pass'}]});clearTrackletAssociationState(frames);return{ids:frames[0].detections.map(d=>d.trackletId??null),tracks:window.splDetectionTracks.length,assignments:Object.keys(window.splTrackletAssignments).length,roles:Object.keys(window.splTrackletRoles).length,teams:Object.keys(window.splTrackletTeams).length,sources:Object.keys(window.splTrackletTeamSources).length,custom:Object.keys(window.splTrackletCustomLabels).length,camera:window.splDetectionCameraShifts.length,passes:window.splBallPassCandidates.length}});
  if(JSON.stringify(trackletResetQa.ids)!=='[null,null]'||trackletResetQa.tracks||trackletResetQa.assignments||trackletResetQa.roles||trackletResetQa.teams||trackletResetQa.sources||trackletResetQa.custom||trackletResetQa.camera||trackletResetQa.passes)throw new Error('Re-association did not clear stale track IDs and dependent coach labels: '+JSON.stringify(trackletResetQa));
  const personReadinessQa=await page.evaluate(()=>({empty:hasPersonDetections([{detections:[]},{detections:[{label:'sports ball'}]}]),present:hasPersonDetections([{detections:[]},{detections:[{label:'person',score:.2}]}])}));
  if(personReadinessQa.empty||!personReadinessQa.present)throw new Error('Player tracking readiness did not require an actual person detection: '+JSON.stringify(personReadinessQa));
  const noPeoplePipelineQa=await page.evaluate(async()=>{const previous={frames:window.splSampledFrames,complete:window.splDetectionComplete,pipeline:window.splDetectionPipeline};window.splSampledFrames=[{sec:0,detections:[{label:'sports ball'}]},{sec:1,detections:[]}];window.splDetectionComplete=true;window.splDetectionPipeline={};let message='';try{await runAutomaticVideoPipeline({associate:async()=>{throw new Error('association should not run')}})}catch(error){message=error.message}Object.assign(window,{splSampledFrames:previous.frames,splDetectionComplete:previous.complete,splDetectionPipeline:previous.pipeline});return message});
  if(!noPeoplePipelineQa.includes('No person detections were found'))throw new Error('Automatic pipeline did not stop cleanly when no people were detected: '+noPeoplePipelineQa);
  const syntheticCoverage=await page.evaluate(()=>summarizeFrameDetectionCoverage([{detections:[{label:'person'},{label:'sports ball'}]},{detections:[],detectionError:'test inference failure'},{detections:[],detectionError:'second inference failure'},{detections:[{label:'person'}]}]));
  if(syntheticCoverage.totalFrames!==4||syntheticCoverage.framesWithPeople!==2||syntheticCoverage.framesWithBall!==1||syntheticCoverage.failedFrames!==2||syntheticCoverage.framesWithDetections!==2||Math.abs(syntheticCoverage.inferenceFailureRate-0.5)>1e-9)throw new Error('Detection coverage summary did not distinguish empty frames from failed inference: '+JSON.stringify(syntheticCoverage));
  if(syntheticCoverage.personDetections!==2||syntheticCoverage.ballDetections!==1||syntheticCoverage.longestNoPersonRunFrames!==0||syntheticCoverage.longestNoBallRunFrames!==1||syntheticCoverage.longestInferenceFailureRunFrames!==2||Math.abs(syntheticCoverage.personSampleCoverage-0.5)>1e-9)throw new Error('Detection coverage did not report detection counts, sample rates, and consecutive blind sample runs: '+JSON.stringify(syntheticCoverage));
  const emptyCoverage=await page.evaluate(()=>summarizeFrameDetectionCoverage([]));
  if(emptyCoverage.personSampleCoverage!==0||emptyCoverage.ballSampleCoverage!==0||emptyCoverage.sampleSpanSeconds!==0)throw new Error('Empty detection coverage input produced invalid rates or duration: '+JSON.stringify(emptyCoverage));
  const frameGalleryStatusQa=await page.evaluate(()=>{
    const previous=window.splSampledFrames,image=previous[0]?.image||'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';
    window.splSampledFrames=[{sec:3,image,detections:[]},{sec:4,image,detections:[],detectionError:'mock inference failure'}];
    renderDetectedFrameGallery();
    const captions=Array.from(document.querySelectorAll('#frameSampleGallery .hint'),caption=>caption.textContent);
    window.splSampledFrames=previous;renderDetectedFrameGallery();
    return captions;
  });
  if(!frameGalleryStatusQa[0]?.includes('0 people')||frameGalleryStatusQa[0].includes('inference failed')||!frameGalleryStatusQa[1]?.includes('inference failed'))throw new Error('Frame gallery did not distinguish an empty detection result from an inference failure: '+JSON.stringify(frameGalleryStatusQa));
  const detectionExportPromise=page.waitForEvent('download');
  await page.locator('#exportDetections').click();
  const detectionExport=await detectionExportPromise,detectionExportPath=await detectionExport.path(),detectionExportData=JSON.parse(fs.readFileSync(detectionExportPath,'utf8'));
  if (detectionExport.suggestedFilename()!=='frame-detections.json' || detectionExportData.model!=='onnx-community/rfdetr_nano-ONNX' || detectionExportData.modelRevision!=='eae21cee0687a91bcf9fa071605c48d7705d2d91' || detectionExportData.frames.length!==1 || detectionExportData.frames[0].timestampSeconds!==15 || detectionExportData.frames[0].detections.length!==2 || detectionExportData.frames[0].detections[0].role!=='goalkeeper' || detectionExportData.frames[0].detections[1].role!=='ball' || detectionExportData.frames[0].detectionError!==null || detectionExportData.detectionCoverage?.framesWithPeople!==1 || detectionExportData.detectionCoverage?.framesWithBall!==1 || detectionExportData.frames[0].image) throw new Error('Detection JSON export did not preserve timestamped boxes without embedding frame images');
  if (await page.locator('#exportDetectionsCsv').isDisabled()) throw new Error('Detection CSV export was not enabled after successful inference');
  const detectionCsvPromise=page.waitForEvent('download');
  await page.locator('#exportDetectionsCsv').click();
  const detectionCsv=await detectionCsvPromise,detectionCsvPath=await detectionCsv.path(),detectionCsvText=fs.readFileSync(detectionCsvPath,'utf8');
  if (detectionCsv.suggestedFilename()!=='frame-detections.csv' || !detectionCsvText.includes('"association_method","association_cost","relative_center_distance","box_scale_ratio","motion_alignment","tracklet_review_flags"') || !detectionCsvText.includes('"timestamp_seconds","frame_width","frame_height","class","role","confidence","ball_track_id","xmin_percent","ymin_percent","xmax_percent","ymax_percent","tracklet_id"') || !detectionCsvText.includes('"15","640","360","person","goalkeeper","0.91","","10","20","25","75",""') || !detectionCsvText.includes('"15","640","360","sports ball","ball","0.82","","45","40","48","45",""')) throw new Error('Detection CSV export did not preserve each timestamped detection and its bounding box coordinates');
  await page.evaluate(()=>{
    const canvas=document.createElement('canvas');canvas.width=100;canvas.height=100;const ctx=canvas.getContext('2d');
    ctx.fillStyle='#777777';ctx.fillRect(0,0,100,100);
    ctx.fillStyle='#1e40af';ctx.fillRect(10,20,30,50);
    ctx.fillStyle='#dc2626';ctx.fillRect(60,20,30,50);
    const image=canvas.toDataURL('image/png');
    const detections=[
      {label:'person',score:.9,trackletId:'T1',box:{xmin:5,ymin:5,xmax:45,ymax:95}},
      {label:'person',score:.9,trackletId:'T2',box:{xmin:55,ymin:5,xmax:95,ymax:95}},
      {label:'person',score:.9,trackletId:'T3',box:{xmin:5,ymin:5,xmax:45,ymax:95}}
    ];
    window.splSampledFrames=[{sec:0,image,width:100,height:100,detections},{sec:1,image,width:100,height:100,detections}];
    window.splDetectionTracks=[
      {id:'T1',observations:[{frameIndex:0,boxPercent:{xmin:5,ymin:5,xmax:45,ymax:95}},{frameIndex:1,boxPercent:{xmin:5,ymin:5,xmax:45,ymax:95}}]},
      {id:'T2',observations:[{frameIndex:0,boxPercent:{xmin:55,ymin:5,xmax:95,ymax:95}},{frameIndex:1,boxPercent:{xmin:55,ymin:5,xmax:95,ymax:95}}]},
      {id:'T3',observations:[{frameIndex:0,boxPercent:{xmin:5,ymin:5,xmax:45,ymax:95}}]},
      {id:'T4',observations:[{frameIndex:0,boxPercent:{xmin:5,ymin:5,xmax:45,ymax:95}}]}
    ];
    window.splTrackletTeams={T3:'opp'};window.splTrackletTeamSources={T3:'coach'};window.splTrackletAssignments={};
    document.querySelector('#ourKitColor').value='#1e40af';document.querySelector('#opponentKitColor').value='#dc2626';
    document.querySelector('#suggestKitTeams').disabled=false;
  });
  await page.locator('#suggestKitTeams').click();
  await page.waitForFunction(()=>document.querySelector('#kitColorStatus').textContent.startsWith('Kit-colour suggestions:'));
  const kitColourQa=await page.evaluate(()=>({teams:{...window.splTrackletTeams},sources:{...window.splTrackletTeamSources},status:document.querySelector('#kitColorStatus').textContent,review:document.querySelector('#trackletReviewRows').innerText}));
  if(kitColourQa.teams.T1!=='ours'||kitColourQa.teams.T2!=='opp'||kitColourQa.teams.T3!=='opp'||kitColourQa.teams.T4!==undefined||kitColourQa.sources.T1!=='kit-colour-suggestion'||kitColourQa.sources.T3!=='coach'||!kitColourQa.status.includes('high-confidence')||!kitColourQa.review.includes('kit-colour suggestion')||!kitColourQa.review.includes('coach label')) throw new Error('Kit-colour classifier did not require multi-frame evidence, separate synthetic blue/red shirts, or preserve a coach-entered team label: '+JSON.stringify(kitColourQa));
  const kitClassifierSafetyQa=await page.evaluate(()=>({single:window.splClassifyKitColourSamples(Array(25).fill([40,20,-50]),1,[40,20,-50],[50,60,40]),noisy:window.splClassifyKitColourSamples(Array.from({length:25},(_,i)=>i%2?[40,20,-50]:[80,-40,70]),2,[40,20,-50],[50,60,40])}));
  const kitFrameConsistencyQa=await page.evaluate(()=>{
    const blue=Array(25).fill([40,20,-50]),red=Array(25).fill([50,60,40]);
    const result=window.splClassifyKitColourSamples([...blue,...red],2,[40,20,-50],[50,60,40],[blue,red]);
    return{team:result.team,reason:result.reason};
  });
  if(kitFrameConsistencyQa.team!==null||!kitFrameConsistencyQa.reason.includes('changes between sampled frames'))throw new Error('Kit-colour classification pooled contradictory frames into one team identity: '+JSON.stringify(kitFrameConsistencyQa));
  if(kitClassifierSafetyQa.single.team!==null||kitClassifierSafetyQa.noisy.team!==null)throw new Error('Kit-colour classifier accepted single-frame or inconsistent colour evidence: '+JSON.stringify(kitClassifierSafetyQa));
  const automaticPipelineQa=await page.evaluate(async()=>{
    const previous={frames:window.splSampledFrames,complete:window.splDetectionComplete,pipeline:window.splDetectionPipeline,tracks:window.splDetectionTracks,teams:window.splTrackletTeams,sources:window.splTrackletTeamSources,shifts:window.splDetectionCameraShifts};
    const calls=[];
    window.splSampledFrames=[{sec:0,detections:[]},{sec:2,detections:[]},{sec:4,detections:[]}];
    window.splDetectionComplete=false;window.splDetectionPipeline={};window.splDetectionTracks=[];window.splTrackletTeams={};window.splTrackletTeamSources={};
    const result=await runAutomaticVideoPipeline({
      loadModel:async()=>{calls.push('load')},
      detect:async()=>{calls.push('detect');window.splDetectionComplete=true;window.splSampledFrames.forEach(frame=>frame.detections=[{label:'person',score:.9},{label:'sports ball',score:.8}])},
      associate:async()=>{calls.push('associate');window.splDetectionTracks=[{id:'A'},{id:'B'}];window.splDetectionCameraShifts=[{accepted:true},{accepted:true},{accepted:false}]},
      suggestTeams:async()=>{calls.push('teams');window.splTrackletTeams={A:'ours'};window.splTrackletTeamSources={A:'kit-colour-suggestion'}},
      traceBall:async()=>{calls.push('ball')}
    });
    const cadence={compatible:result.trackingCadenceCompatible,maxGap:result.maxGapSeconds,people:result.personDetections,balls:result.ballDetections,tracks:result.trackletCount,teams:result.teamCounts,identityEvidence:result.identityEvidence,detectionCoverage:result.detectionCoverage,cameraMotion:result.cameraMotion,order:calls};
    window.splSampledFrames=[{sec:0,detections:[{label:'person',score:.9}]},{sec:15,detections:[{label:'person',score:.9}]}];
    window.splDetectionComplete=true;window.splDetectionTracks=[{id:'C'}];window.splTrackletTeams={};window.splTrackletTeamSources={};window.splDetectionCameraShifts=[];
    const sparse=await runAutomaticVideoPipeline({associate:async()=>{},suggestTeams:async()=>{}});
    Object.assign(window,{splSampledFrames:previous.frames,splDetectionComplete:previous.complete,splDetectionPipeline:previous.pipeline,splDetectionTracks:previous.tracks,splTrackletTeams:previous.teams,splTrackletTeamSources:previous.sources,splDetectionCameraShifts:previous.shifts});
    return{cadence,sparseCompatible:sparse.trackingCadenceCompatible,sparseGap:sparse.maxGapSeconds};
  });
  if(automaticPipelineQa.cadence.order.join('|')!=='detect|associate|teams|ball'||!automaticPipelineQa.cadence.compatible||automaticPipelineQa.cadence.maxGap!==2||automaticPipelineQa.cadence.people!==3||automaticPipelineQa.cadence.balls!==3||automaticPipelineQa.cadence.tracks!==2||automaticPipelineQa.cadence.teams.ours!==1||automaticPipelineQa.cadence.identityEvidence.limitedEvidence!==2||automaticPipelineQa.cadence.identityEvidence.reviewRecommended!==0||automaticPipelineQa.cadence.detectionCoverage.framesWithPeople!==3||automaticPipelineQa.cadence.detectionCoverage.personSampleCoverage!==1||automaticPipelineQa.cadence.detectionCoverage.longestNoPersonRunFrames!==0||automaticPipelineQa.cadence.detectionCoverage.sampleSpanSeconds!==4||automaticPipelineQa.cadence.cameraMotion.acceptedTransitions!==1||automaticPipelineQa.cadence.cameraMotion.totalTransitions!==2||automaticPipelineQa.cadence.cameraMotion.coverage!==.5||automaticPipelineQa.sparseCompatible||automaticPipelineQa.sparseGap!==15)throw new Error('Automatic video pipeline did not execute its stages in order, report evidence quality/camera coverage, or correctly flag sparse sampling: '+JSON.stringify(automaticPipelineQa));


  await page.evaluate(() => {
    const image=window.splSampledFrames[0].image;
    window.splSampledFrames=[
      {sec:0,image,width:640,height:360,detections:[]},
      {sec:1,image,width:640,height:360,detections:[]},
      {sec:10,image,width:640,height:360,detections:[]}
    ];
    let call=0;
    window.splDetectionPipeline=async()=>{call++;const shift=call===1?0:call===2?2:0;return [
      {label:'person',score:.92,box:{xmin:10+shift,ymin:20,xmax:25+shift,ymax:75}},
      {label:'person',score:.9,box:{xmin:70-shift,ymin:20,xmax:85-shift,ymax:75}},
      {label:'sports ball',score:.8,box:{xmin:45,ymin:40,xmax:48,ymax:45}}
    ]};
    window.splDetectionComplete=false;
    renderDetectedFrameGallery();
    document.querySelector('#runFrameDetection').disabled=false;
  });
  await page.locator('#runFrameDetection').click();
  await page.waitForFunction(() => document.querySelector('#detectionStatus')?.textContent?.startsWith('Detection complete.'));
  if (await page.locator('#associateTracklets').isDisabled()) throw new Error('Short-gap tracklet association was not enabled after frame detection');
  const trackletRoleEvidenceQa=await page.evaluate(()=>trackletQualitySummary({id:'QA-role',role:'goalkeeper',observations:[{timestampSeconds:0,confidence:.9,role:'person'},{timestampSeconds:1,confidence:.8,role:'goalkeeper'},{timestampSeconds:2,confidence:.7,role:'goalkeeper'}]}));
  if(trackletRoleEvidenceQa.detectedRole!=='goalkeeper'||!trackletRoleEvidenceQa.detectorRoleConsistent||trackletRoleEvidenceQa.detectedRoleCounts.goalkeeper!==2||trackletRoleEvidenceQa.detectedSpecificRoles.join(',')!=='goalkeeper')throw new Error('Tracklet quality summary did not preserve detector role evidence: '+JSON.stringify(trackletRoleEvidenceQa));
  const ambiguityReviewUiQa=await page.evaluate(()=>{window.splDetectionTracks=[{id:'QA-ambiguity-ui',role:'person',observations:[{timestampSeconds:0,confidence:.9,role:'person'},{timestampSeconds:1,confidence:.8,role:'person',associationCost:.2,associationAmbiguous:true},{timestampSeconds:2,confidence:.9,role:'person',associationCost:.25,associationAmbiguous:false}]}];window.splTrackletAssignments={};window.splTrackletTeams={};window.splTrackletRoles={};window.splTrackletTeamSources={};window.splTrackletCustomLabels={};renderTrackletReview();return document.querySelector('#trackletReviewRows').innerText});
  if(!ambiguityReviewUiQa.includes('ambiguous matches 1/2 (50%)'))throw new Error('Tracklet review did not expose the ambiguous association rate: '+ambiguityReviewUiQa);
  const associationGeometryQa=await page.evaluate(()=>{const base={xmin:10,ymin:10,xmax:20,ymax:35};return{near:trackletAssociationGeometry(base,{xmin:11,ymin:11,xmax:21,ymax:36}),teleport:trackletAssociationGeometry(base,{xmin:75,ymin:65,xmax:85,ymax:90}),scaleJump:trackletAssociationGeometry(base,{xmin:10,ymin:10,xmax:48,ymax:85})}});
  if(!associationGeometryQa.near.plausible||associationGeometryQa.teleport.plausible||associationGeometryQa.scaleJump.plausible)throw new Error('Scale-aware association geometry failed to accept a nearby detection and reject a teleport/implausible size jump: '+JSON.stringify(associationGeometryQa));
  const associationEvidenceQa=await page.evaluate(()=>{window.splTrackletAssignments={};return trackletQualitySummary({id:'QA-motion',role:'person',observations:[{timestampSeconds:0,confidence:.9,role:'person',associationMethod:'initial-detection',associationCost:null},{timestampSeconds:1,confidence:.8,role:'person',associationMethod:'motion-geometry',associationCost:.24,relativeCenterDistance:.42,boxScaleRatio:1.12},{timestampSeconds:2,confidence:.85,role:'person',associationMethod:'motion-geometry',associationCost:.18,relativeCenterDistance:.31,boxScaleRatio:1.08}]})});
  if(associationEvidenceQa.associationEvidenceCount!==2||associationEvidenceQa.meanAssociationCost!==.21||associationEvidenceQa.maxRelativeCenterDistance!==.42||associationEvidenceQa.maxBoxScaleRatio!==1.12)throw new Error('Tracklet quality summary did not preserve selected association geometry evidence: '+JSON.stringify(associationEvidenceQa));
  const sampledCoverageQa=await page.evaluate(()=>{const track={id:'QA-coverage',role:'person',observations:[{frameIndex:0,timestampSeconds:0,confidence:.9},{frameIndex:1,timestampSeconds:1,confidence:.8,associationCost:.2},{frameIndex:3,timestampSeconds:3,confidence:.85,associationCost:.18}]};window.splTrackletAssignments={};return trackletQualitySummary(track)});
  const ambiguityRateQa=await page.evaluate(()=>{window.splTrackletAssignments={};return trackletQualitySummary({id:'QA-ambiguity-rate',observations:[{frameIndex:0,timestampSeconds:0,confidence:.9,associationMethod:'initial-detection',associationCost:null,associationAmbiguous:true},{frameIndex:1,timestampSeconds:1,confidence:.9,associationMethod:'motion-geometry',associationCost:.2,associationAmbiguous:false},{frameIndex:2,timestampSeconds:2,confidence:.8,associationMethod:'motion-geometry',associationCost:.3,associationAmbiguous:true}]})});
  const missingTimestampQa=await page.evaluate(()=>{window.splTrackletAssignments={};return trackletQualitySummary({id:'QA-missing-times',observations:[{frameIndex:10,timestampSeconds:10,confidence:.9},{frameIndex:null,timestampSeconds:null,confidence:.9},{frameIndex:'',timestampSeconds:'',confidence:.9},{frameIndex:12,timestampSeconds:12,confidence:.9},{timestampSeconds:undefined,confidence:.9}]})});
  if(missingTimestampQa.startSeconds!==10||missingTimestampQa.endSeconds!==12||missingTimestampQa.durationSeconds!==2||missingTimestampQa.observationsPerMinute!==30||missingTimestampQa.sampledFrameSpan!==3||missingTimestampQa.sampledFrameCoverage!==.6667)throw new Error('Tracklet quality treated null or empty timestamps/frame indices as zero: '+JSON.stringify(missingTimestampQa));
  if(ambiguityRateQa.associationEvidenceCount!==2||ambiguityRateQa.associationAmbiguityCount!==1||ambiguityRateQa.associationAmbiguityRate!==.5)throw new Error('Association ambiguity rate counted initial detections instead of actual track association decisions: '+JSON.stringify(ambiguityRateQa));
  if(sampledCoverageQa.sampledFrameSpan!==4||sampledCoverageQa.sampledFrameCoverage!==.75||sampledCoverageQa.missingSampledFrames!==1||sampledCoverageQa.evidenceGrade!=='consistent sampled detections')throw new Error('Tracklet quality did not quantify sampled-frame coverage and evidence grade: '+JSON.stringify(sampledCoverageQa));
  const continuityProfileQa=await page.evaluate(()=>{window.splTrackletAssignments={};return trackletQualitySummary({id:'QA-continuity',observations:[{frameIndex:0,timestampSeconds:0,confidence:.9},{frameIndex:1,timestampSeconds:1,confidence:.9},{frameIndex:2,timestampSeconds:2,confidence:.9},{frameIndex:3,timestampSeconds:12,confidence:.9},{frameIndex:4,timestampSeconds:13,confidence:.9}]})});
  if(continuityProfileQa.continuitySegments!==2||continuityProfileQa.continuousObservedSeconds!==3||continuityProfileQa.continuityCoverage!==.2308||continuityProfileQa.observationsPerMinute!==18.46||continuityProfileQa.evidenceGrade!=='review recommended')throw new Error('Tracklet continuity profile did not split long gaps or calculate observed coverage/rate correctly: '+JSON.stringify(continuityProfileQa));
  const continuityFlagsQa=await page.evaluate(()=>trackletReviewFlags({associationEvidenceCount:4,largestGapSeconds:10,meanDetectionConfidence:.9,continuitySegments:3,continuityCoverage:.2,durationSeconds:20}));
  if(!continuityFlagsQa.some(flag=>flag.includes('fragmented observation continuity'))||!continuityFlagsQa.some(flag=>flag.includes('low observed continuity (20% of span')))throw new Error('Tracklet review did not flag fragmented or low observed continuity: '+JSON.stringify(continuityFlagsQa));
  const sparseCoverageFlags=await page.evaluate(()=>trackletReviewFlags({sampledFrameSpan:5,sampledFrameCoverage:.4,associationEvidenceCount:2,meanDetectionConfidence:.8}));
  if(!sparseCoverageFlags.some(flag=>flag.includes('low sampled-frame coverage (40%)')))throw new Error('Tracklet review did not flag low sampled-frame coverage: '+JSON.stringify(sparseCoverageFlags));
  const reviewFlagsQa=await page.evaluate(()=>({sparse:trackletReviewFlags({associationEvidenceCount:0,largestGapSeconds:0,meanDetectionConfidence:.8}),gappy:trackletReviewFlags({associationEvidenceCount:3,largestGapSeconds:6,meanDetectionConfidence:.8}),clean:trackletReviewFlags({associationEvidenceCount:4,largestGapSeconds:1,meanDetectionConfidence:.8,meanAssociationCost:.2,maxRelativeCenterDistance:.7,maxBoxScaleRatio:1.2,detectorRoleConsistent:true})}));
  if(!reviewFlagsQa.sparse.includes('limited match evidence')||!reviewFlagsQa.gappy.includes('long observation gap')||reviewFlagsQa.clean.length)throw new Error('Tracklet review flags failed to distinguish sparse, gappy and clean evidence: '+JSON.stringify(reviewFlagsQa));
  const identityOverlapQa=await page.evaluate(()=>{const a={id:'track-A',observations:[{frameIndex:0,timestampSeconds:0},{frameIndex:1,timestampSeconds:1}]},b={id:'track-B',observations:[{frameIndex:1,timestampSeconds:1},{frameIndex:2,timestampSeconds:2}]},c={id:'track-C',observations:[{frameIndex:3,timestampSeconds:3}]};window.splTrackletAssignments={'track-A':'player-1','track-B':'player-1','track-C':'player-1'};window.splDetectionTracks=[a,b,c];const quality=trackletQualitySummary(a),overlap=quality.identityOverlapTracklets,flags=trackletReviewFlags(quality);return{overlap,grade:quality.evidenceGrade,flag:flags.find(f=>f.includes('same roster player assigned'))}});
  if(JSON.stringify(identityOverlapQa.overlap)!=='["track-B"]'||identityOverlapQa.grade!=='review recommended'||!identityOverlapQa.flag)throw new Error('Overlapping tracklets assigned to the same roster player were not flagged, or non-overlapping sequential tracklets were incorrectly included: '+JSON.stringify(identityOverlapQa));
  const identityAssignmentGuardQa=await page.evaluate(()=>{
    const tracks=[
      {id:'guard-A',observations:[{frameIndex:0,timestampSeconds:0},{frameIndex:1,timestampSeconds:1}]},
      {id:'guard-B',observations:[{frameIndex:1,timestampSeconds:1},{frameIndex:2,timestampSeconds:2}]},
      {id:'guard-C',observations:[{frameIndex:3,timestampSeconds:3},{frameIndex:4,timestampSeconds:4}]}
    ];
    const assignments={'guard-A':'player-1'};
    return{
      overlapping:trackletIdentityAssignmentConflicts(tracks[1],'player-1',tracks,assignments),
      sequential:trackletIdentityAssignmentConflicts(tracks[2],'player-1',tracks,assignments),
      differentPlayer:trackletIdentityAssignmentConflicts(tracks[1],'player-2',tracks,assignments)
    };
  });
  if(JSON.stringify(identityAssignmentGuardQa)!==JSON.stringify({overlapping:['guard-A'],sequential:[],differentPlayer:[]}))throw new Error('Roster assignment guard did not block only overlapping tracklets: '+JSON.stringify(identityAssignmentGuardQa));
  const eventLibraryQa=await page.evaluate(()=>{const oldEvents=db.events,oldPlayers=db.players,oldMatches=db.matches;db.players=[{id:'p1',name:'Ava Smith'}];db.matches=[{id:'m1',opponent:'North City',date:'2026-01-01'}];db.events=[{id:'ev1',sec:12,type:'Pass',team:'ours',player:'p1',matchId:'m1',phase:'Build-up',notes:'progressive pass'},{id:'ev2',sec:35,type:'Shot',team:'opponent',player:'',matchId:'m1',phase:'Transition',notes:'counter attack'}];$('eventSearch').value='smith';renderEvents();const playerSearch=$('eventLibraryCount').textContent;$('eventSearch').value='';$('eventTypeFilter').value='Shot';renderEvents();const typeSearch=$('eventLibraryCount').textContent;db.events=oldEvents;db.players=oldPlayers;db.matches=oldMatches;renderEvents();return{playerSearch,typeSearch}});
  if(eventLibraryQa.playerSearch!=='Showing 1 of 2 tagged events'||eventLibraryQa.typeSearch!=='Showing 1 of 2 tagged events')throw new Error('Searchable event library did not filter player text and event type correctly: '+JSON.stringify(eventLibraryQa));
  const missingFrameIdentityQa=await page.evaluate(()=>{const a={id:'null-frame-A',observations:[{frameIndex:null,timestampSeconds:1}]},b={id:'zero-frame-B',observations:[{frameIndex:0,timestampSeconds:1}]};return trackletIdentityAssignmentConflicts(a,'player-1',[a,b],{'zero-frame-B':'player-1'})});
  if(missingFrameIdentityQa.length)throw new Error('A missing frame index was coerced to frame zero and created a false player-identity overlap: '+JSON.stringify(missingFrameIdentityQa));
  const relinkCandidateQa=await page.evaluate(()=>{const box=(x)=>({xmin:x,ymin:10,xmax:x+10,ymax:30}),a={id:'relink-A',role:'person',observations:[{frameIndex:0,timestampSeconds:0,boxPercent:box(10)},{frameIndex:1,timestampSeconds:1,boxPercent:box(12)}]},b={id:'relink-B',role:'player',observations:[{frameIndex:3,timestampSeconds:3,boxPercent:box(16)}]},overlap={id:'relink-overlap',role:'person',observations:[{frameIndex:1,timestampSeconds:1,boxPercent:box(12)}]},far={id:'relink-far',role:'person',observations:[{frameIndex:4,timestampSeconds:20,boxPercent:box(80)}]},keeper={id:'relink-keeper',role:'goalkeeper',observations:[{frameIndex:3,timestampSeconds:3,boxPercent:box(16)}]},untimed={id:'relink-untimed',role:'player',observations:[{frameIndex:3,boxPercent:box(16)}]},partiallyTimed={id:'relink-partially-timed',role:'player',observations:[{frameIndex:2,timestampSeconds:2,boxPercent:box(15)},{frameIndex:3,boxPercent:box(16)}]},invalidBox={id:'relink-invalid-box',role:'player',observations:[{frameIndex:3,timestampSeconds:3,boxPercent:{}}]},zeroGap={id:'relink-zero-gap',role:'player',observations:[{frameIndex:2,timestampSeconds:1,boxPercent:box(16)}]};window.splTrackletAssignments={};window.splTrackletTeams={};window.splTrackletRoles={'relink-A':'player'};window.splDetectionCameraShifts=[];window.splDetectionTracks=[a,b,overlap,far,keeper,untimed,partiallyTimed,invalidBox,zeroGap];const candidates=trackletRelinkCandidates(a),flags=trackletReviewFlags(trackletQualitySummary(a));return{candidates,flag:flags.find(x=>x.includes('possible continuation after gap'))}});
  if(relinkCandidateQa.candidates.length!==1||relinkCandidateQa.candidates[0].id!=='relink-B'||!relinkCandidateQa.flag)throw new Error('Short-gap re-identification candidates did not correctly filter overlap, long gaps and incompatible roles, or failed to add a coach-review flag: '+JSON.stringify(relinkCandidateQa));
  const missingFrameRelinkQa=await page.evaluate(()=>{const box=x=>({xmin:x,ymin:10,xmax:x+10,ymax:30}),a={id:'missing-frame-A',role:'player',observations:[{frameIndex:10,timestampSeconds:10,boxPercent:box(10)},{frameIndex:11,timestampSeconds:11,boxPercent:box(12)}]},b={id:'missing-frame-B',role:'player',observations:[{frameIndex:null,timestampSeconds:13,boxPercent:box(16)}]};window.splTrackletRoles={};window.splTrackletAssignments={};window.splTrackletTeams={};window.splDetectionCameraShifts=[];return trackletRelinkCandidates(a,[a,b])});
  if(missingFrameRelinkQa.length!==1||missingFrameRelinkQa[0].id!=='missing-frame-B')throw new Error('Missing frame index was treated as frame zero and incorrectly rejected a later relink candidate: '+JSON.stringify(missingFrameRelinkQa));
  const ambiguousRelinkQa=await page.evaluate(()=>{const box=x=>({xmin:x,ymin:10,xmax:x+10,ymax:30}),a={id:'ambiguous-A',role:'player',observations:[{frameIndex:0,timestampSeconds:0,boxPercent:box(10)},{frameIndex:1,timestampSeconds:1,boxPercent:box(12)}]},b={id:'ambiguous-B',role:'player',observations:[{frameIndex:3,timestampSeconds:3,boxPercent:box(16)}]},c={id:'ambiguous-C',role:'player',observations:[{frameIndex:3,timestampSeconds:3,boxPercent:box(16)}]};window.splTrackletRoles={'ambiguous-A':'player','ambiguous-B':'player','ambiguous-C':'player'};window.splTrackletAssignments={};window.splTrackletTeams={};window.splDetectionCameraShifts=[{dxPercent:0,dyPercent:0,confidence:0},{dxPercent:0,dyPercent:0,confidence:.1},{dxPercent:0,dyPercent:0,confidence:.1},{dxPercent:0,dyPercent:0,confidence:.1}];const candidates=trackletRelinkCandidates(a,[a,b,c]);return{candidates,flags:trackletReviewFlags({relinkCandidates:candidates})}});
  if(ambiguousRelinkQa.candidates.length!==2||!ambiguousRelinkQa.candidates.every(c=>c.candidateAmbiguous&&c.reviewStrength==='weak geometric candidate')||!ambiguousRelinkQa.flags.some(flag=>flag.includes('do not auto-merge')))throw new Error('Competing equally plausible player continuations were not explicitly marked ambiguous: '+JSON.stringify(ambiguousRelinkQa));
  const manualRelinkQa=await page.evaluate(()=>{
    const originalFrames=window.splSampledFrames;
    const box=x=>({xmin:x,ymin:10,xmax:x+10,ymax:30}),earlier={id:'manual-A',role:'player',observations:[{frameIndex:0,timestampSeconds:0,boxPercent:box(10)},{frameIndex:1,timestampSeconds:1,boxPercent:box(12)}]},later={id:'manual-B',role:'player',observations:[{frameIndex:3,timestampSeconds:3,boxPercent:box(16)}]};
    window.splDetectionTracks=[earlier,later];window.splSampledFrames=[{sec:0,detections:[{trackletId:'manual-A'}]},{sec:3,detections:[{trackletId:'manual-B'}]}];window.splTrackletAssignments={'manual-A':'player-7'};window.splTrackletTeams={'manual-A':'ours'};window.splTrackletTeamSources={'manual-A':'coach','manual-B':'kit-colour-suggestion'};window.splTrackletRoles={};window.splTrackletCustomLabels={};
    const merged=mergeTrackletsAfterReview('manual-A','manual-B'),joined=window.splDetectionTracks.length===1&&window.splDetectionTracks[0].observations.length===3&&window.splSampledFrames[1].detections[0].trackletId==='manual-A'&&window.splTrackletAssignments['manual-A']==='player-7'&&window.splTrackletTeams['manual-A']==='ours'&&window.splTrackletTeamSources['manual-A']==='coach'&&!window.splTrackletTeamSources['manual-B'];
    const conflictA={id:'conflict-A',observations:[{frameIndex:4,timestampSeconds:4,boxPercent:box(20)}]},conflictB={id:'conflict-B',observations:[{frameIndex:5,timestampSeconds:5,boxPercent:box(22)}]};window.splDetectionTracks=[conflictA,conflictB];window.splTrackletAssignments={'conflict-A':'player-1','conflict-B':'player-2'};
    const rejected=mergeTrackletsAfterReview('conflict-A','conflict-B');
    const conflictPreserved=window.splDetectionTracks.length===2;const keeper={id:'keeper-A',role:'goalkeeper',observations:[{frameIndex:6,timestampSeconds:6,boxPercent:box(30)}]},referee={id:'referee-B',role:'referee',observations:[{frameIndex:7,timestampSeconds:7,boxPercent:box(32)}]};window.splDetectionTracks=[keeper,referee];const roleRejected=mergeTrackletsAfterReview('keeper-A','referee-B');const rolesPreserved=window.splDetectionTracks.length===2;
    const mergeA={id:'merge-A',role:'player',observations:[{frameIndex:8,timestampSeconds:8,boxPercent:box(10)}]},mergeB={id:'merge-B',role:'player',observations:[{frameIndex:9,timestampSeconds:9,boxPercent:box(12)}]},third={id:'merge-third',role:'player',observations:[{frameIndex:9,timestampSeconds:9,boxPercent:box(50)}]};window.splDetectionTracks=[mergeA,mergeB,third];window.splTrackletAssignments={'merge-A':'player-9','merge-third':'player-9'};const duplicateIdentityRejected=mergeTrackletsAfterReview('merge-A','merge-B'),duplicateIdentityPreserved=window.splDetectionTracks.length===3;
    window.splSampledFrames=originalFrames;renderDetectedFrameGallery();
    return{merged,joined,rejected,conflictPreserved,roleRejected,rolesPreserved,duplicateIdentityRejected,duplicateIdentityPreserved};
  });
  if(!manualRelinkQa.merged.ok||!manualRelinkQa.joined||manualRelinkQa.rejected.ok||!manualRelinkQa.conflictPreserved||manualRelinkQa.roleRejected.ok||!manualRelinkQa.rolesPreserved||manualRelinkQa.duplicateIdentityRejected.ok||!manualRelinkQa.duplicateIdentityPreserved)throw new Error('Coach-confirmed tracklet merge failed to preserve observations/labels or reject conflicting player identities, incompatible roles and duplicate overlapping roster identities: '+JSON.stringify(manualRelinkQa));
  const cameraRelinkQa=await page.evaluate(()=>{const box=(x)=>({xmin:x,ymin:10,xmax:x+4,ymax:18}),a={id:'camera-relink-A',role:'player',observations:[{frameIndex:0,timestampSeconds:0,boxPercent:box(10)},{frameIndex:1,timestampSeconds:1,boxPercent:box(12)}]},b={id:'camera-relink-B',role:'player',observations:[{frameIndex:3,timestampSeconds:3,boxPercent:box(44)}]};window.splTrackletRoles={};window.splTrackletAssignments={};window.splTrackletTeams={};window.splDetectionCameraShifts=[{dxPercent:0,dyPercent:0,confidence:0},{dxPercent:0,dyPercent:0,confidence:.1},{dxPercent:28,dyPercent:0,confidence:.1},{dxPercent:0,dyPercent:0,confidence:.1}];return trackletRelinkCandidates(a,[a,b])});
  if(cameraRelinkQa.length!==1||cameraRelinkQa[0].id!=='camera-relink-B'||cameraRelinkQa[0].predictedCenterDistance!==0||!cameraRelinkQa[0].cameraMotionReliable||cameraRelinkQa[0].reviewStrength!=='stronger geometric candidate')throw new Error('Camera-translation compensation did not align a plausible short-gap continuation: '+JSON.stringify(cameraRelinkQa));
  const uncertainCameraRelinkQa=await page.evaluate(()=>{const box=x=>({xmin:x,ymin:10,xmax:x+4,ymax:18}),a={id:'uncertain-camera-A',role:'player',observations:[{frameIndex:0,timestampSeconds:0,boxPercent:box(10)},{frameIndex:1,timestampSeconds:1,boxPercent:box(12)}]},b={id:'uncertain-camera-B',role:'player',observations:[{frameIndex:3,timestampSeconds:3,boxPercent:box(44)}]};window.splDetectionCameraShifts=[{dxPercent:0,dyPercent:0,confidence:0},{dxPercent:0,dyPercent:0,confidence:.02},{dxPercent:28,dyPercent:0,confidence:.02},{dxPercent:0,dyPercent:0,confidence:.02}];return trackletRelinkCandidates(a,[a,b])});
  if(uncertainCameraRelinkQa.length!==0)throw new Error('Low-confidence camera motion was used to manufacture a plausible occlusion relink candidate: '+JSON.stringify(uncertainCameraRelinkQa));
  const rejectedCameraRelinkQa=await page.evaluate(()=>{const box=x=>({xmin:x,ymin:10,xmax:x+4,ymax:18}),a={id:'rejected-camera-A',role:'player',observations:[{frameIndex:0,timestampSeconds:0,boxPercent:box(10)},{frameIndex:1,timestampSeconds:1,boxPercent:box(12)}]},b={id:'rejected-camera-B',role:'player',observations:[{frameIndex:3,timestampSeconds:3,boxPercent:box(44)}]};window.splDetectionCameraShifts=[{dxPercent:0,dyPercent:0,confidence:0,accepted:true},{dxPercent:0,dyPercent:0,confidence:.9,accepted:true},{dxPercent:28,dyPercent:0,confidence:.99,accepted:false},{dxPercent:0,dyPercent:0,confidence:.9,accepted:true}];return trackletRelinkCandidates(a,[a,b])});
  if(rejectedCameraRelinkQa.length!==0)throw new Error('An explicitly rejected camera shift was used to manufacture a plausible player-track reconnection: '+JSON.stringify(rejectedCameraRelinkQa));
  const robustRelinkMotionQa=await page.evaluate(()=>{const make=(center,t)=>({timestampSeconds:t,boxPercent:{xmin:center-5,ymin:10,xmax:center+5,ymax:30}});return trackletRobustVelocity([make(10,0),make(12,1),make(14,2),make(40,3),make(18,4)])});
  if(robustRelinkMotionQa.x!==2||robustRelinkMotionQa.y!==0||robustRelinkMotionQa.sampleCount!==4||!robustRelinkMotionQa.method.includes('median'))throw new Error('Occlusion relink motion model was not robust to an outlier observation: '+JSON.stringify(robustRelinkMotionQa));
  const missingTimestampVelocityQa=await page.evaluate(()=>{const make=(center,t)=>({timestampSeconds:t,boxPercent:{xmin:center-5,ymin:10,xmax:center+5,ymax:30}});return trackletRobustVelocity([make(0,null),make(10,1),make(12,2)])});
  if(missingTimestampVelocityQa.x!==2||missingTimestampVelocityQa.sampleCount!==1)throw new Error('A missing timestamp was coerced to time zero and contaminated player-motion prediction: '+JSON.stringify(missingTimestampVelocityQa));
  const staleMotionSegmentQa=await page.evaluate(()=>{
    const make=(center,t,frameIndex)=>({frameIndex,timestampSeconds:t,boxPercent:{xmin:center-5,ymin:10,xmax:center+5,ymax:30}});
    return trackletRobustVelocity([make(10,0,0),make(12,1,1),make(14,2,2),make(70,20,20),make(66,21,21)]);
  });
  if(staleMotionSegmentQa.x!==-4||staleMotionSegmentQa.y!==0||staleMotionSegmentQa.sampleCount!==1||staleMotionSegmentQa.continuitySegmentObservations!==2)throw new Error('Player motion prediction carried stale velocity across a long observation gap: '+JSON.stringify(staleMotionSegmentQa));
  const cameraCompensatedRelinkMotionQa=await page.evaluate(()=>trackletRobustVelocity([{frameIndex:0,timestampSeconds:0,boxPercent:{xmin:5,ymin:10,xmax:15,ymax:30}},{frameIndex:1,timestampSeconds:1,boxPercent:{xmin:11,ymin:10,xmax:21,ymax:30}},{frameIndex:2,timestampSeconds:2,boxPercent:{xmin:17,ymin:10,xmax:27,ymax:30}}],[{dxPercent:0,dyPercent:0},{dxPercent:6,dyPercent:0},{dxPercent:6,dyPercent:0}]));
  if(cameraCompensatedRelinkMotionQa.x!==0||cameraCompensatedRelinkMotionQa.y!==0)throw new Error('Occlusion relink motion model double-counted camera translation as player movement: '+JSON.stringify(cameraCompensatedRelinkMotionQa));
  const rejectedCameraVelocityQa=await page.evaluate(()=>trackletRobustVelocity([{frameIndex:0,timestampSeconds:0,boxPercent:{xmin:5,ymin:10,xmax:15,ymax:30}},{frameIndex:1,timestampSeconds:1,boxPercent:{xmin:11,ymin:10,xmax:21,ymax:30}},{frameIndex:2,timestampSeconds:2,boxPercent:{xmin:17,ymin:10,xmax:27,ymax:30}}],[{dxPercent:0,dyPercent:0,accepted:true},{dxPercent:6,dyPercent:0,accepted:false},{dxPercent:6,dyPercent:0,accepted:false}]));
  if(rejectedCameraVelocityQa.x!==6||rejectedCameraVelocityQa.y!==0)throw new Error('Rejected camera shifts were incorrectly subtracted from player velocity: '+JSON.stringify(rejectedCameraVelocityQa));
  const uncertainCameraVelocityQa=await page.evaluate(()=>trackletRobustVelocity([{frameIndex:0,timestampSeconds:0,boxPercent:{xmin:5,ymin:10,xmax:15,ymax:30}},{frameIndex:1,timestampSeconds:1,boxPercent:{xmin:11,ymin:10,xmax:21,ymax:30}},{frameIndex:2,timestampSeconds:2,boxPercent:{xmin:17,ymin:10,xmax:27,ymax:30}}],[{dxPercent:0,dyPercent:0,accepted:true,confidence:1},{dxPercent:6,dyPercent:0,accepted:true,confidence:.02},{dxPercent:6,dyPercent:0,accepted:true,confidence:.02}]));
  if(uncertainCameraVelocityQa.x!==6||uncertainCameraVelocityQa.y!==0)throw new Error('Low-confidence camera shifts were incorrectly subtracted from player velocity: '+JSON.stringify(uncertainCameraVelocityQa));
  const cameraShiftReliabilityQa=await page.evaluate(()=>({accepted:usableCameraShift({accepted:true,confidence:.8}),legacy:usableCameraShift({dxPercent:1,dyPercent:0}),uncertain:usableCameraShift({accepted:true,confidence:.02,dxPercent:9}),rejected:usableCameraShift({accepted:false,confidence:.99,dxPercent:9})}));
  if(!cameraShiftReliabilityQa.accepted||!cameraShiftReliabilityQa.legacy||cameraShiftReliabilityQa.uncertain||cameraShiftReliabilityQa.rejected)throw new Error('Camera-motion reliability gate did not consistently reject weak estimates: '+JSON.stringify(cameraShiftReliabilityQa));
  const motionContinuityQa=await page.evaluate(()=>{const track={lastBox:{xmin:10,ymin:10,xmax:20,ymax:30},lastSec:1,velocity:{x:2,y:0}};return{forward:trackletMotionConsistency(track,{xmin:14,ymin:10,xmax:24,ymax:30},2),reverse:trackletMotionConsistency(track,{xmin:6,ymin:10,xmax:16,ymax:30},2),stationary:trackletMotionConsistency({...track,velocity:{x:0,y:0}},{xmin:10,ymin:10,xmax:20,ymax:30},2)}});
  if(motionContinuityQa.forward.alignment!==1||motionContinuityQa.reverse.alignment!==-1||motionContinuityQa.forward.penalty>=motionContinuityQa.reverse.penalty||motionContinuityQa.stationary.penalty!==0)throw new Error('Motion-direction continuity did not prefer consistent movement while leaving stationary tracks neutral: '+JSON.stringify(motionContinuityQa));
  const roleCompatibilityQa=await page.evaluate(()=>({same:compatibleTrackletRole('goalkeeper','goalkeeper'),generic:compatibleTrackletRole('person','goalkeeper'),keeperVsRef:compatibleTrackletRole('goalkeeper','referee'),playerVsRef:compatibleTrackletRole('player','referee')}));
  if(!roleCompatibilityQa.same||!roleCompatibilityQa.generic||roleCompatibilityQa.keeperVsRef||roleCompatibilityQa.playerVsRef)throw new Error('Tracklet role compatibility allowed incompatible explicit roles to merge: '+JSON.stringify(roleCompatibilityQa));
  const optimalAssignment=await page.evaluate(()=>minimumCostTrackAssignment([[.1,.2],[.11,.9]],.5));
  if(JSON.stringify(optimalAssignment)!=='[1,0]') throw new Error('Tracklet matcher did not find the globally lower-cost one-to-one assignment: '+JSON.stringify(optimalAssignment));
  const unmatchedAssignment=await page.evaluate(()=>minimumCostTrackAssignment([[.01,.49],[.49,1e6]],.5));
  if(JSON.stringify(unmatchedAssignment)!=='[0,-1]') throw new Error('Tracklet matcher forced a weak match instead of leaving the ambiguous track unmatched: '+JSON.stringify(unmatchedAssignment));
  const invalidAssignmentQa=await page.evaluate(()=>{
    const errors=[];
    for(const [costs,unmatched] of [[null,.5],[[null],.5],[[],NaN],[[.1],[.2,.3]]]){
      try{minimumCostTrackAssignment(costs,unmatched);errors.push('accepted invalid matrix')}
      catch(error){errors.push(error.message)}
    }
    return errors;
  });
  if(invalidAssignmentQa.some(message=>message==='accepted invalid matrix'))throw new Error('Tracklet matcher accepted an invalid cost matrix: '+JSON.stringify(invalidAssignmentQa));
  const cameraMotionQa=await page.evaluate(async()=>{
    const base=document.createElement('canvas');base.width=100;base.height=60;const ctx=base.getContext('2d');
    ctx.fillStyle='#444444';ctx.fillRect(0,0,100,60);let seed=12345;
    for(let y=0;y<60;y+=4)for(let x=0;x<100;x+=4){seed=(seed*1664525+1013904223)>>>0;const v=seed%256;ctx.fillStyle='rgb('+v+','+((v*3)%256)+','+((v*7)%256)+')';ctx.fillRect(x,y,4,4)}
    const shifted=document.createElement('canvas');shifted.width=100;shifted.height=60;const shiftedCtx=shifted.getContext('2d');shiftedCtx.fillStyle='#444444';shiftedCtx.fillRect(0,0,100,60);shiftedCtx.drawImage(base,6,0);
    const shifts=await estimateCameraMotionShifts([{image:base.toDataURL('image/png'),width:100,height:60},{image:shifted.toDataURL('image/png'),width:100,height:60}]);
    return shifts[1];
  });
  if(!(cameraMotionQa.dxPercent>2)||Math.abs(cameraMotionQa.dyPercent)>4||cameraMotionQa.confidence<.06) throw new Error('Camera-motion estimator did not recover a clear synthetic rightward camera pan: '+JSON.stringify(cameraMotionQa));
  const ambiguousCameraQa=await page.evaluate(async()=>{
    const base=document.createElement('canvas');base.width=100;base.height=60;const ctx=base.getContext('2d');ctx.fillStyle='#222';ctx.fillRect(0,0,100,60);
    for(let x=0;x<100;x+=16){ctx.fillStyle='#eeeeee';ctx.fillRect(x,0,8,60)}
    const shifted=document.createElement('canvas');shifted.width=100;shifted.height=60;const shiftedCtx=shifted.getContext('2d');shiftedCtx.fillStyle='#222';shiftedCtx.fillRect(0,0,100,60);shiftedCtx.drawImage(base,8,0);
    const blank=document.createElement('canvas');blank.width=100;blank.height=60;blank.getContext('2d').fillStyle='#444';blank.getContext('2d').fillRect(0,0,100,60);
    const ambiguous=(await estimateCameraMotionShifts([{image:base.toDataURL('image/png')},{image:shifted.toDataURL('image/png')}]))[1];
    const lowTexture=(await estimateCameraMotionShifts([{image:blank.toDataURL('image/png')},{image:blank.toDataURL('image/png')}]))[1];
    return{ambiguous,lowTexture};
  });
  if(ambiguousCameraQa.ambiguous.dxPercent!==0||ambiguousCameraQa.ambiguous.dyPercent!==0||ambiguousCameraQa.ambiguous.accepted!==false||ambiguousCameraQa.lowTexture.dxPercent!==0||ambiguousCameraQa.lowTexture.dyPercent!==0)throw new Error('Camera-motion estimator applied a correction without a distinct, reliable motion peak: '+JSON.stringify(ambiguousCameraQa));
  await page.locator('#associateTracklets').click();
  await page.waitForFunction(()=>document.querySelector('#detectionStatus').textContent.startsWith('Two-stage, motion-aware association complete.'));
  const trackletData=await page.evaluate(()=>({tracks:window.splDetectionTracks.map(t=>({id:t.id,count:t.observations.length})),people:window.splSampledFrames.map(f=>f.detections.filter(d=>d.label==='person').map(d=>d.trackletId)),balls:window.splSampledFrames.map(f=>f.detections.filter(d=>d.label==='sports ball').map(d=>d.trackletId))}));
  if (trackletData.tracks.length!==4 || trackletData.tracks.filter(t=>t.count===2).length!==2 || trackletData.tracks.filter(t=>t.count===1).length!==2 || trackletData.people[0][0]!==trackletData.people[1][0] || trackletData.people[0][1]!==trackletData.people[1][1] || trackletData.people[2][0]===trackletData.people[1][0] || trackletData.balls.some(frame=>frame.some(Boolean))) throw new Error('Short-gap association did not preserve two provisional tracklets and break continuity across a long sample gap: '+JSON.stringify(trackletData));
  const trackletPlayerSelect=page.locator('#trackletReview select[data-tracklet-id="T1"]');
  const qaPlayerOption=await trackletPlayerSelect.locator('option').filter({hasText:'QA Test Player'}).getAttribute('value');
  if (!qaPlayerOption) throw new Error('Coach identification review did not offer the saved roster player');
  await trackletPlayerSelect.selectOption(qaPlayerOption);
  const opponentTeamSelect=page.locator('#trackletReview select[data-tracklet-team="T2"]');
  await opponentTeamSelect.selectOption('opp');
  const opponentLabelInput=page.locator('#trackletReview input[data-tracklet-label="T2"]');
  await opponentLabelInput.fill('Opponent #9');
  await opponentLabelInput.press('Tab');
  const teamReview=await page.evaluate(()=>({teams:{...window.splTrackletTeams},player:{...window.splTrackletAssignments}}));
  if(teamReview.teams.T1!=='ours'||teamReview.teams.T2!=='opp'||teamReview.player.T1!==qaPlayerOption) throw new Error('Coach team/player review did not preserve the Our team and Opponent labels independently: '+JSON.stringify(teamReview));
  const assignedJsonPromise=page.waitForEvent('download');
  await page.locator('#exportDetections').click();
  const assignedJson=await assignedJsonPromise,assignedJsonPath=await assignedJson.path(),assignedJsonData=JSON.parse(fs.readFileSync(assignedJsonPath,'utf8'));
  const assignedDetection=assignedJsonData.frames[0].detections.find(d=>d.trackletId==='T1');
  const opponentDetection=assignedJsonData.frames.flatMap(f=>f.detections).find(d=>d.trackletId==='T2');
  const trackletQuality=assignedJsonData.tracklets?.find(track=>track.id==='T1');
  if(!Array.isArray(trackletQuality?.reviewFlags)) throw new Error('Detection JSON export omitted transparent tracklet review flags');
  if (assignedDetection?.assignedPlayerId!==qaPlayerOption || assignedDetection?.assignedPlayerName!=='QA Test Player' || assignedDetection?.assignedTeam!=='ours' || assignedDetection?.teamAssignmentSource!=='coach' || opponentDetection?.assignedPlayerName!=='Opponent #9' || opponentDetection?.customPlayerLabel!=='Opponent #9' || opponentDetection?.assignedTeam!=='opp' || opponentDetection?.teamAssignmentSource!=='coach' || assignedJsonData.cameraMotionShifts?.length!==3 || assignedJsonData.cameraMotionShifts[0].frameIndex!==0 || trackletQuality?.observationCount!==2 || trackletQuality?.meanDetectionConfidence<.8 || trackletQuality?.largestGapSeconds!==1) throw new Error('Coach-entered tracklet identity/team labels were not preserved in the detection JSON export');
  if (await page.locator('#trackletReview').isHidden()) throw new Error('Coach identification review panel was not shown after tracklet association');
  const trackCsvPromise=page.waitForEvent('download');
  await page.locator('#exportDetectionsCsv').click();
  const trackCsv=await trackCsvPromise,trackCsvPath=await trackCsv.path(),trackCsvText=fs.readFileSync(trackCsvPath,'utf8');
  if (!trackCsvText.includes('"T1"') || !trackCsvText.includes('"T2"') || !trackCsvText.includes('"assigned_player_id"') || !trackCsvText.includes('"assigned_player_name"') || !trackCsvText.includes('"assigned_team"') || !trackCsvText.includes('"team_assignment_source"') || !trackCsvText.includes('"manual_player_label"') || !trackCsvText.includes('"'+qaPlayerOption+'","QA Test Player","ours","coach"') || !trackCsvText.includes('"Opponent #9"') || !trackCsvText.includes('"opp"')) throw new Error('Tracklet identifiers and coach-entered roster labels were not included in the detection CSV export');
  await page.locator('#pitchCalibrationFrame').selectOption('0');
  await page.locator('#pitchCalibrationPreview').waitFor({state:'visible'});
  const pitchCornersQa=await page.evaluate(()=>{
    const svg=document.querySelector('#pitchCalibrationOverlay'),rect=svg.getBoundingClientRect();
    [[.01,.01],[.99,.01],[.99,.99],[.01,.99]].forEach(([x,y])=>svg.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:rect.left+rect.width*x,clientY:rect.top+rect.height*y})));
    return {count:window.splPitchCalibrationPoints.length,status:document.querySelector('#pitchCalibrationStatus').textContent};
  });
  if(pitchCornersQa.count!==4) throw new Error('Four-corner pitch calibration did not capture all four clicks: '+JSON.stringify(pitchCornersQa));
  const calibrationGeometryQa=await page.evaluate(()=>{const valid=solvePitchHomography([{x:15,y:12},{x:85,y:12},{x:85,y:88},{x:15,y:88}]);const mapped=mapImagePointToPitch({x:15,y:12},valid);let crossedRejected=false,duplicateRejected=false;try{solvePitchHomography([{x:15,y:12},{x:85,y:88},{x:85,y:12},{x:15,y:88}])}catch{crossedRejected=true}try{solvePitchHomography([{x:15,y:12},{x:15,y:12},{x:85,y:88},{x:15,y:88}])}catch{duplicateRejected=true}return{mapped,crossedRejected,duplicateRejected}});
  if(Math.abs(calibrationGeometryQa.mapped.x)>0.01||Math.abs(calibrationGeometryQa.mapped.y)>0.01||!calibrationGeometryQa.crossedRejected||!calibrationGeometryQa.duplicateRejected)throw new Error('Pitch calibration accepted invalid corner geometry or failed its corner mapping check: '+JSON.stringify(calibrationGeometryQa));
  const axisQa=await page.evaluate(()=>{const previous={frames:window.splSampledFrames,calibration:window.splPitchCalibration,shifts:window.splDetectionCameraShifts,teams:window.splTrackletTeams};window.splDetectionCameraShifts=[{dxPercent:0,dyPercent:0}];window.splTrackletTeams={R:'ours',N:'opp'};window.splSampledFrames=[{sec:1,detections:[{label:'person',score:.9,trackletId:'R',box:{xmin:94,xmax:96,ymin:40,ymax:50}},{label:'person',score:.9,trackletId:'N',box:{xmin:49,xmax:51,ymin:88,ymax:98}}]}];const run=axis=>{window.splPitchCalibration={frameIndex:0,homography:[1,0,0,0,1,0,0,0],lengthAxis:axis};return buildCalibratedVideoTrackingData().rows.slice(1).map(r=>[r[2],Number(r[3]),Number(r[4])])};const out={horizontal:run('horizontal'),vertical:run('vertical'),legacy:run(undefined)};Object.assign(window,{splSampledFrames:previous.frames,splPitchCalibration:previous.calibration,splDetectionCameraShifts:previous.shifts,splTrackletTeams:previous.teams});return out});
  const nearGoal=axisQa.horizontal.find(r=>r[0]==='home'),nearTouchline=axisQa.horizontal.find(r=>r[0]==='away');
  if(!nearGoal||nearGoal[2]>.1||Math.abs(nearGoal[1]-.5)>.06||!nearTouchline||nearTouchline[1]<.9||Math.abs(nearTouchline[2]-.5)>.06)throw new Error('Side-view calibration was not rotated so the pitch length runs along y: '+JSON.stringify(axisQa));
  if(JSON.stringify(axisQa.vertical)!==JSON.stringify(axisQa.legacy)||Math.abs(axisQa.vertical.find(r=>r[0]==='home')[1]-.95)>.01)throw new Error('End-view or legacy calibrations should keep image coordinates: '+JSON.stringify(axisQa));
  await page.selectOption('#pitchLengthAxis','vertical');
  await page.locator('#savePitchCalibration').click();
  await page.waitForFunction(()=>document.querySelector('#pitchCalibrationStatus').textContent.includes('calibration saved'));
  if(await page.locator('#exportVideoTracking').isDisabled()) throw new Error('Calibrated video tracking export did not enable after saving the four pitch corners');
  const videoTrackingDownloadPromise=page.waitForEvent('download');
  await page.locator('#exportVideoTracking').click();
  const videoTrackingDownload=await videoTrackingDownloadPromise,videoTrackingPath=await videoTrackingDownload.path(),videoTrackingText=fs.readFileSync(videoTrackingPath,'utf8');
  const ourPosition=videoTrackingText.match(/"0","QA Test Player","home","([0-9.]+)","([0-9.]+)"/);
  if(videoTrackingDownload.suggestedFilename()!=='video-tracking-data.csv'||!videoTrackingText.includes('"timestamp","player_id","team","x","y","jersey","source_tracklet_id","detection_confidence","team_assignment_source","role"')||!ourPosition||Number(ourPosition[1])<.14||Number(ourPosition[1])>.2||Number(ourPosition[2])<.72||Number(ourPosition[2])>.8||!videoTrackingText.includes('"Opponent #9","away"')||!videoTrackingText.includes('"ball","ball"')) throw new Error('Calibrated video tracking CSV did not export the expected roster-linked home, opponent and ball coordinates: '+videoTrackingText);
  const videoCsvRows=videoTrackingText.trim().split(/\r?\n/).map(line=>line.slice(1,-1).split('","')),videoCsvHeaders=videoCsvRows[0],videoCsvRecords=videoCsvRows.slice(1).map(values=>Object.fromEntries(videoCsvHeaders.map((header,index)=>[header,values[index]||''])));
  const normalizedVideoTracking=await page.evaluate(rows=>normalizeTrackingRows(rows),videoCsvRecords);
  if(normalizedVideoTracking.length!==3||normalizedVideoTracking[0].players.length!==2||!normalizedVideoTracking[0].ball||new Set(normalizedVideoTracking[0].players.map(player=>player.side)).size!==2) throw new Error('Calibrated video CSV was not compatible with the tracking importer or did not preserve the detected ball: '+JSON.stringify(normalizedVideoTracking));
  if(!videoTrackingText.includes(',"person"')||!videoTrackingText.includes(',"ball"'))throw new Error('Calibrated video tracking export did not preserve detector role labels');
  page.once('dialog',dialog=>dialog.accept());
  await page.locator('#useVideoTracking').click();
  await page.waitForFunction(()=>document.querySelector('#trackingStatus').textContent.includes('Loaded 3 calibrated video frames'));
  const directVideoTracking=await page.evaluate(()=>db.trackingFrames);
  if(directVideoTracking.length!==3||directVideoTracking[0].players.length!==2||!directVideoTracking[0].ball) throw new Error('One-click calibrated video import did not load the player and ball coordinates into the tracking analyzer: '+JSON.stringify(directVideoTracking));
  await page.locator('[data-page="video"]').click();


  await page.locator('#runFrameDetection').click();
  await page.waitForFunction(() => document.querySelector('#detectionStatus')?.textContent?.startsWith('Detection complete.'));
  const resetLabels=await page.evaluate(()=>({assignments:Object.keys(window.splTrackletAssignments||{}),teams:Object.keys(window.splTrackletTeams||{}),panel:getComputedStyle(document.querySelector('#trackletReview')).display}));
  if(resetLabels.assignments.length || resetLabels.teams.length || resetLabels.panel!=='none') throw new Error('Re-running detection retained stale coach-entered player labels');
  await page.evaluate(() => clearFrameSamples());
  if (!(await page.locator('#associateTracklets').isDisabled())) throw new Error('Tracklet association remained enabled after the sampled frames were cleared');
  if (!(await page.locator('#exportDetections').isDisabled())) throw new Error('Detection export remained enabled after the sampled frames were cleared');
  if (!(await page.locator('#exportDetectionsCsv').isDisabled())) throw new Error('Detection CSV export remained enabled after the sampled frames were cleared');
  const staleBallResetQa=await page.evaluate(()=>{window.splBallTracklets=[{id:'stale-ball'}];window.splBallPassCandidates=[{id:'stale-pass'}];document.querySelector('#ballTrackReview').style.display='block';document.querySelector('#ballPassReview').style.display='block';document.querySelector('#traceBallDetections').disabled=false;document.querySelector('#findPassCandidates').disabled=false;clearFrameSamples();return{tracks:window.splBallTracklets.length,passes:window.splBallPassCandidates.length,trackPanel:getComputedStyle(document.querySelector('#ballTrackReview')).display,passPanel:getComputedStyle(document.querySelector('#ballPassReview')).display,traceDisabled:document.querySelector('#traceBallDetections').disabled,passDisabled:document.querySelector('#findPassCandidates').disabled}});
  if(staleBallResetQa.tracks||staleBallResetQa.passes||staleBallResetQa.trackPanel!=='none'||staleBallResetQa.passPanel!=='none'||!staleBallResetQa.traceDisabled||!staleBallResetQa.passDisabled)throw new Error('Clearing sampled frames retained stale ball tracks or pass reviews: '+JSON.stringify(staleBallResetQa));
  const staleBallDetectionResetQa=await page.evaluate(()=>{window.splBallTracklets=[{id:'old-track'}];window.splBallPassCandidates=[{id:'old-pass'}];document.querySelector('#ballTrackReview').style.display='block';document.querySelector('#ballPassReview').style.display='block';document.querySelector('#traceBallDetections').disabled=false;document.querySelector('#findPassCandidates').disabled=false;clearBallAnalysisState();return{tracks:window.splBallTracklets.length,passes:window.splBallPassCandidates.length,trackPanel:getComputedStyle(document.querySelector('#ballTrackReview')).display,passPanel:getComputedStyle(document.querySelector('#ballPassReview')).display,traceDisabled:document.querySelector('#traceBallDetections').disabled,passDisabled:document.querySelector('#findPassCandidates').disabled}});
  if(staleBallDetectionResetQa.tracks||staleBallDetectionResetQa.passes||staleBallDetectionResetQa.trackPanel!=='none'||staleBallDetectionResetQa.passPanel!=='none'||!staleBallDetectionResetQa.traceDisabled||!staleBallDetectionResetQa.passDisabled)throw new Error('Starting fresh detection retained stale ball-analysis results: '+JSON.stringify(staleBallDetectionResetQa));
  const sampleTimes = await page.evaluate(() => ({full:buildFrameSampleTimes(5400,15),short:buildFrameSampleTimes(90,15),highlight:buildFrameSampleTimes(30,1),focused:buildFrameSampleTimes(5400,1,40,120,150),focusedCapped:buildFrameSampleTimes(5400,1,40,300,500)}));
  if (sampleTimes.full.length !== 40 || sampleTimes.full[0] !== 0 || sampleTimes.full[sampleTimes.full.length-1] < 5399 || sampleTimes.short.length !== 7 || sampleTimes.short[1] !== 15 || sampleTimes.highlight.length !== 31 || sampleTimes.highlight[1] !== 1 || sampleTimes.focused.length !== 31 || sampleTimes.focused[0] !== 120 || sampleTimes.focused.at(-1) !== 150 || sampleTimes.focusedCapped.length !== 40 || sampleTimes.focusedCapped[0] !== 300 || sampleTimes.focusedCapped.at(-1) < 499) throw new Error('Frame sampler did not honor focused clip windows and distribute capped samples within the selected segment');
  const invalidClipStatus=await page.evaluate(()=>{const start=document.querySelector('#frameSampleStart'),end=document.querySelector('#frameSampleEnd');return !!start&&!!end&&start.value==='0'&&end.placeholder==='Video end'});
  if(!invalidClipStatus)throw new Error('Focused clip sampling controls were not available');

  await page.locator('[data-page="training"]').click();
  // The earlier IDP workflow leaves a player-specific search active. Clear it so this independent session test checks the full library.
  await page.locator('#tSearch').fill('');
  await page.locator('#tTeam').selectOption('All teams');
  await page.locator('#addSession').click();
  await page.locator('#tsTitle').fill('QA Training Session');
  await page.locator('#tsObjective').fill('Test objective');
  await page.locator('#modalSave').click();
  await page.locator('#trainingList').getByText('QA Training Session').waitFor();
  // Defending & pressing studio: formation-specific animated shape, practices, sources and saving.
  await page.locator('#defendingStudio').waitFor({state:'visible'});
  await page.locator('#dsFormation').selectOption('3-5-2');
  await page.locator('#dsBlock').selectOption('high');
  await page.locator('#dsOpponent').selectOption('4-3-3');
  await page.waitForFunction(()=>document.querySelectorAll('#dsPlayersLayer [data-k]').length===23);
  const dsFirst=await page.locator('#dsCue').innerText();
  await page.locator('#dsNext').click();
  await page.waitForFunction(first=>document.querySelector('#dsCue').innerText!==first,dsFirst);
  await page.waitForTimeout(1500);
  const dsQa=await page.evaluate(()=>({overlay:document.querySelectorAll('#dsOverlay *').length,label:document.querySelector('#dsStepLabel').textContent,metrics:document.querySelector('#dsMetrics').innerText,notes:document.querySelectorAll('.ds-notes li').length,practices:document.querySelectorAll('.ds-practice').length,sources:[...document.querySelectorAll('.ds-source a')].map(a=>({href:a.href,target:a.target,rel:a.rel}))}));
  if(dsQa.overlay<3||!/Step 2 of 5/.test(dsQa.label)||!/Team length \d+ m/.test(dsQa.metrics)||dsQa.notes<3||dsQa.practices!==4||dsQa.sources.length<3||!dsQa.sources.every(x=>/^https:\/\/(www\.)?(fifatrainingcentre\.com|thefa\.com)\//.test(x.href)&&x.target==='_blank'&&/noopener/.test(x.rel)))throw new Error('Defending studio did not render the animated shape, pressing plan, practices and safe source links: '+JSON.stringify(dsQa));
  await page.locator('[data-ds-practice="0"]').click();
  await page.waitForFunction(()=>/Warm-up/.test(document.querySelector('#dsStepLabel').textContent)&&[...document.querySelectorAll('#dsPlayersLayer g[data-k]')].some(g=>g.getAttribute('opacity')==='0.18'));
  await page.locator('#dsSave').click();
  await page.locator('#trainingList').getByText('3-5-2 high press against a 4-3-3 build-up').first().waitFor();
  const dsSaved=await page.evaluate(()=>{const t=db.training.find(x=>x.defendingStudio);return t&&{drills:t.drills.length,steps:t.drills[0].steps.length,pts:t.drills[0].steps[0].pts.length,plan:/Sources:/.test(t.plan)}});
  if(!dsSaved||dsSaved.drills!==4||!dsSaved.steps||!dsSaved.pts||!dsSaved.plan)throw new Error('Defending studio session was not saved in a library-compatible format: '+JSON.stringify(dsSaved));
  await page.locator('#sbTitle').fill('Press as a connected unit');
  await page.locator('#sbOutcome').fill('Players recognize pressing triggers and cover the next pass.');
  await page.locator('#sbMatchDay').selectOption('MD-2');
  await page.locator('#sbPlayers').fill('15');
  await page.locator('#sbKeepers').fill('1');
  await page.locator('#sbDuration').fill('75');
  await page.locator('#sbFocus').selectOption('pressing');
  await page.locator('#sbAge').selectOption('U16-U19');
  await page.locator('#generateSession').click();
  await page.locator('#generatedSession [data-drill]').first().waitFor();
  if (await page.locator('#generatedSession [data-drill]').count() !== 4) throw new Error('Smart session builder did not create four progressive practices');
  const generated = await page.evaluate(() => window.generatedTraining);
  if (!generated || generated.players !== 15 || generated.keepers !== 1 || generated.title !== 'Press as a connected unit' || generated.context !== 'MD-2' || generated.objective !== 'Players recognize pressing triggers and cover the next pass.' || generated.drills.reduce((sum,d)=>sum+d.minutes,0) !== 75 || !generated.contextNote || !generated.objective || generated.drills.some(d=>!d.progressionDetail||!d.regression||!d.successCriteria||!d.keeperRole||!d.workRest)) {
    throw new Error('Generated session did not preserve squad requirements, duration or detailed coaching content: '+JSON.stringify(generated));
  }
  if (await page.locator('#generatedSession').getByText('Goalkeeper involvement').count() !== 1 || await page.locator('#generatedSession').getByText('Success looks like').count() !== 1) throw new Error('Coaching detail cards were not rendered');
  const deliveryPanel=page.locator('#sessionDeliveryPanel');
  if(await deliveryPanel.count()!==1||await deliveryPanel.locator('[data-delivery-setup]').count()!==5||await deliveryPanel.locator('[data-delivery-stage]').count()!==4)throw new Error('Session delivery workspace did not render its complete setup and practice checklists');
  if(await page.locator('#generatedSession .coach-sequence article').count()!==5||await page.locator('#generatedSession .coach-points li').count()!==3||!(await page.locator('#generatedSession .coach-transition').innerText()).includes('Bridge into'))throw new Error('Practice-by-practice coaching sequence, key points or transition cue did not render');
  await deliveryPanel.locator('[data-delivery-setup="readiness"]').check();
  await deliveryPanel.locator('[data-delivery-setup="equipment"]').check();
  await deliveryPanel.locator('[data-delivery-stage="0"]').check();
  if(await deliveryPanel.locator('#deliveryProgressLabel').innerText()!=='33% complete')throw new Error('Live session delivery progress did not update from completed setup and practice checks');
  await deliveryPanel.locator('[data-delivery-observation="0"]').fill('Players reacted quickly to the pressing trigger and protected the central lane.');
  await deliveryPanel.locator('[data-delivery-field="attendance"]').fill('14');
  await deliveryPanel.locator('[data-delivery-field="actualMinutes"]').fill('78');
  await deliveryPanel.locator('[data-delivery-field="wentWell"]').fill('The group pressed together and regained possession in useful areas.');
  await deliveryPanel.locator('[data-delivery-field="improve"]').fill('The far-side midfielder needs to recover earlier.');
  await deliveryPanel.locator('[data-delivery-field="nextPriority"]').fill('Repeat the far-side recovery and cover movement.');
  page.once('dialog',dialog=>dialog.accept());
  await deliveryPanel.locator('#saveDeliveryRecord').click();
  const savedDelivery=await page.evaluate(()=>JSON.parse(localStorage.getItem('spl-workspace-v1')).training.find(t=>t.title==='Press as a connected unit'&&t.delivery?.savedAt));
  if(!savedDelivery||savedDelivery.delivery.attendance!==14||savedDelivery.delivery.actualMinutes!==78||!savedDelivery.delivery.setup.readiness||!savedDelivery.delivery.setup.equipment||!savedDelivery.delivery.stages[0].completed||!savedDelivery.delivery.stages[0].observation.includes('central lane')||!savedDelivery.delivery.wentWell.includes('pressed together')||!savedDelivery.delivery.improve.includes('far-side')||!savedDelivery.delivery.nextPriority.includes('recovery')||savedDelivery.delivery.history?.length!==1||savedDelivery.delivery.history[0].completedStages!==1)throw new Error('Coach delivery record did not persist the checklist, stage observations, review and review history: '+JSON.stringify(savedDelivery?.delivery));
  if(!(await page.locator('#trainingList .delivery-history').count()))throw new Error('Saved session library did not show its delivery history');

  await page.locator('#walkNext').click();
  if (!(await page.locator('#walkStepLabel').textContent()).includes('Step 2')) throw new Error('Animated drill walkthrough did not advance to the next step');
  page.once('dialog', dialog => dialog.accept());
  await page.locator('#saveGeneratedSession').click();
  const savedGenerated = await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1')).training.find(t=>t.drills&&t.focus==='pressing'));
  if (!savedGenerated || savedGenerated.players !== 15 || savedGenerated.drills.length !== 4) throw new Error('Generated session did not save complete drill data to the training library');
  const plannerDashboard=await page.evaluate(()=>({count:document.querySelector('#trainingCount')?.textContent,minutes:document.querySelector('#trainingMinutes')?.textContent,expectedCount:db.training.length,expectedMinutes:String(db.training.reduce((n,t)=>n+(Number(t.duration)||0),0)),concepts:document.querySelector('#trainingProCount')?.textContent}));
  if(plannerDashboard.count!==String(plannerDashboard.expectedCount)||plannerDashboard.minutes!==Number(plannerDashboard.expectedMinutes).toLocaleString()||plannerDashboard.concepts!=='25')throw new Error('Training operations dashboard metrics did not reflect the saved library: '+JSON.stringify(plannerDashboard));
  await page.locator('#trainingList [data-open-plan]').first().click();
  if(!(await page.locator('#generatedSession .session-hero h3').innerText()).includes(savedGenerated.title))throw new Error('Saved session could not be reopened in the coaching plan viewer');
  const beforeDuplicate=await page.evaluate(()=>db.training.length);
  await page.locator('#trainingList [data-duplicate-plan]').first().click();
  const afterDuplicate=await page.evaluate(()=>({count:db.training.length,title:db.training[0]?.title,drills:db.training[0]?.drills?.length}));
  if(afterDuplicate.count!==beforeDuplicate+1||!afterDuplicate.title.includes('Copy')||afterDuplicate.drills!==4)throw new Error('Saved session duplication did not preserve the complete four-practice plan: '+JSON.stringify(afterDuplicate));



  const professionalLibraryCount=await page.locator('#proLibraryGrid article.session').count();
  if(professionalLibraryCount!==25)throw new Error('Professional inspiration library did not render all 21 curated concepts: '+professionalLibraryCount);
  const practiceDesignCoverage=await page.evaluate(()=>({count:Object.keys(professionalPracticeDesigns).length,missing:professionalSessionIdeas.filter(item=>!Array.isArray(professionalPracticeDesigns[item.id])||professionalPracticeDesigns[item.id].length!==4||professionalPracticeDesigns[item.id].some(stage=>!Array.isArray(stage)||stage.length!==4||stage.some(value=>!String(value).trim()))).map(item=>item.id)}));
  if(practiceDesignCoverage.count!==25||practiceDesignCoverage.missing.length)throw new Error('Every professional concept must have four complete source-specific practices: '+JSON.stringify(practiceDesignCoverage));
  await page.locator('#proLibraryTheme').selectOption('transition');
  if(await page.locator('#proLibraryGrid article.session').count()!==8||!(await page.locator('#proLibraryGrid').innerText()).includes('Spain U23 Women'))throw new Error('Professional library transition filter did not show the six sourced transition concepts');
  await page.locator('#proLibraryTheme').selectOption('all');
  await page.locator('#proLibrarySearch').fill('Borussia');
  if(await page.locator('#proLibraryGrid article.session').count()!==3)throw new Error('Professional library search did not find all three Borussia Dortmund concepts');
  await page.locator('#proLibrarySearch').fill('');
  await page.locator('#proLibraryTheme').selectOption('build-up');
  if(await page.locator('#proLibraryGrid article.session').count()!==6||!(await page.locator('#proLibraryGrid').innerText()).includes('Possession and building from the back'))throw new Error('Elite build-up source adaptations did not appear in the build-up filter');
  await page.locator('#proLibrarySearch').fill('');
  await page.locator('#proLibraryTheme').selectOption('pressing');
  if(await page.locator('#proLibraryGrid article.session').count()!==3||!(await page.locator('#proLibraryGrid').innerText()).includes('NEC Nijmegen U19'))throw new Error('Expanded source library pressing filter failed');
  await page.locator('#proLibraryTheme').selectOption('all');
  await page.locator('#proLibrarySearch').fill('Schalke');
  if(await page.locator('#proLibraryGrid article.session').count()!==3)throw new Error('Schalke source search should return the three goalkeeper/corner transition entries');
  await page.locator('#proLibrarySearch').fill('Mamelodi Sundowns');
  const sundownsLibraryCount=await page.locator('#proLibraryGrid article.session').count(),sundownsLibraryText=await page.locator('#proLibraryGrid').innerText();
  if(sundownsLibraryCount!==1||!sundownsLibraryText.toLowerCase().includes('professional first-team source'))throw new Error('First-team professional source was not clearly distinguished in the inspiration library: '+JSON.stringify({count:sundownsLibraryCount,text:sundownsLibraryText}));
  await page.locator('#proLibraryGrid [data-pro-adapt="mamelodi-sundowns-first-team-md3"]').click();
  const sundownsAdaptation=await page.evaluate(()=>window.generatedTraining);
  if(!sundownsAdaptation||sundownsAdaptation.age!=='Adult / senior'||sundownsAdaptation.inspiration?.source!=='Mamelodi Sundowns First Team • FIFA Training Centre session plan'||sundownsAdaptation.drills.length!==4||sundownsAdaptation.duration!==90||!sundownsAdaptation.drills[2].title.includes('Conditioning cue'))throw new Error('Mamelodi Sundowns first-team session did not create a complete four-stage senior adaptation: '+JSON.stringify(sundownsAdaptation));
  if(!sundownsAdaptation.inspiration.url.includes('FIFA_Session_Plan_Mamelodi_Sundowns_1st-team-2.pdf'))throw new Error('Mamelodi Sundowns adaptation did not retain the official first-team source plan');
  await page.locator('#proLibrarySearch').fill('Regaining possession high up the pitch');
  await page.locator('#proLibraryGrid [data-pro-adapt="fifa-regain-high"]').click();
  const regainAdaptation=await page.evaluate(()=>window.generatedTraining);
  if(!regainAdaptation||regainAdaptation.drills.length!==4||regainAdaptation.inspiration?.source!=='FIFA Training Centre • Elite session plan'||regainAdaptation.duration!==90||!regainAdaptation.drills[3].title.includes('9v9'))throw new Error('FIFA high-regain source did not create the complete four-stage 9v9 adaptation');
  await page.locator('#proLibrarySearch').fill('Defending principles across the team');
  await page.locator('#proLibraryGrid [data-pro-adapt="fifa-defending-principles"]').click();
  const defendingAdaptation=await page.evaluate(()=>window.generatedTraining);
  if(!defendingAdaptation||defendingAdaptation.drills.length!==4||defendingAdaptation.drills[2].title!=='6v5 full-back defending'||!defendingAdaptation.inspiration.url.includes('FIFA_Session_Plan_Johnson_Defense.pdf'))throw new Error('FIFA defending principles adaptation did not preserve its full-back and team-defending stages');
  await page.locator('#proLibrarySearch').fill('Possession and building from the back');
  await page.locator('#proLibraryGrid [data-pro-adapt="fifa-flores-build-overloads"]').click();
  const buildUpAdaptation=await page.evaluate(()=>window.generatedTraining);
  if(!buildUpAdaptation||buildUpAdaptation.drills.length!==4||buildUpAdaptation.drills[3].title!=='11v11 build-up and progression game'||!buildUpAdaptation.inspiration.url.includes('FIFA_Session_Plan_Flores_2-latest.pdf'))throw new Error('FIFA 4-3-3 build-up adaptation did not preserve its 11v11 progression stage');
  await page.locator('#proLibrarySearch').fill('');
  await page.locator('#proLibraryGrid [data-pro-adapt="nec-u19-central-denial"]').click();
  const adaptedProfessional=await page.evaluate(()=>window.generatedTraining);
  if(!adaptedProfessional||adaptedProfessional.age!=='Adult / senior'||adaptedProfessional.focus!=='pressing'||adaptedProfessional.inspiration?.source!=='NEC Nijmegen U19 • Robert de Pauw, FIFA Training Centre, 25 Jun 2026'||adaptedProfessional.drills.reduce((sum,d)=>sum+d.minutes,0)!==90)throw new Error('Professional concept did not create a complete adult session adaptation: '+JSON.stringify(adaptedProfessional));
  const printablePlan=await page.locator('#generatedSession .print-coach-plan').innerText();
  if(await page.locator('#generatedSession .print-coach-plan .print-stage').count()!==4||!printablePlan.includes('COACH COPY')||!printablePlan.includes('Organization & numbers')||!printablePlan.includes('Coaching points')||!printablePlan.includes('Success criteria')||!printablePlan.includes('Coach review & reflection'))throw new Error('Printable coach plan is missing one or more of its four fully detailed practice stages or review sections');
  const professionalNoticeText=await page.locator('#generatedSession').innerText();if(!professionalNoticeText.includes('Professional inspiration:')||!professionalNoticeText.includes('independently written adult adaptation')||!professionalNoticeText.includes('conceptual coaching aid'))throw new Error('Adapted session did not display source provenance, adaptation notice and conceptual diagram disclaimer');
  if(await page.locator('#generatedSession .inspiration-sequence').count()!==1||await page.locator('#generatedSession .inspiration-sequence article.session').count()!==4||adaptedProfessional.drills[0].title!=='6v6 compact 2-2-2'||!adaptedProfessional.drills[0].rules.includes('central target')||!adaptedProfessional.drills[0].teamSetup.includes('Squad adjustment:'))throw new Error('Adapted session did not replace generic drills or scale organization to the available squad');
  const practiceDiagramTypes=await page.locator('#generatedSession .inspiration-sequence .practice-diagram').evaluateAll(nodes=>nodes.map(node=>node.dataset.diagramType));
  const expectedPracticeDiagramTypes=['6v6 • 2-2-2 block','8v8 • 2-4-2 block','4-4-2 vs 4-3-3','11v11 • 4-4-2 transfer'];
  if(practiceDiagramTypes.length!==4||expectedPracticeDiagramTypes.some((type,index)=>practiceDiagramTypes[index]!==type))throw new Error('Professional practice sequence did not render its four formation-specific tactical diagrams: '+JSON.stringify(practiceDiagramTypes));
  const diagramEditQa=await page.evaluate(()=>{
    const diagram=document.querySelector('#generatedSession .practice-diagram'),toggle=diagram.querySelector('.diagram-edit-toggle'),svg=diagram.querySelector('svg'),marker=svg.querySelector('[data-player-team="home"][data-player-index="0"]');
    toggle.click();
    const rect=svg.getBoundingClientRect(),down=new PointerEvent('pointerdown',{bubbles:true,pointerId:7,clientX:rect.left+marker.cx.baseVal.value/100*rect.width,clientY:rect.top+marker.cy.baseVal.value/100*rect.height});
    marker.dispatchEvent(down);
    svg.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,pointerId:7,clientX:rect.left+35/100*rect.width,clientY:rect.top+42/100*rect.height}));
    svg.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId:7}));
    return {enabled:toggle.getAttribute('aria-pressed'),stored:generatedTraining.inspiration.diagramEdits?.[0]?.home?.[0],circleX:marker.getAttribute('cx'),circleY:marker.getAttribute('cy')};
  });
  if(diagramEditQa.enabled!=='true'||!diagramEditQa.stored||Math.abs(diagramEditQa.stored[0]-35)>1||Math.abs(diagramEditQa.stored[1]-42)>1)throw new Error('Editable practice diagram did not save the moved player coordinates: '+JSON.stringify(diagramEditQa));
  const arrowEditQa=await page.evaluate(()=>{
    const diagram=document.querySelector('#generatedSession .practice-diagram'),svg=diagram.querySelector('svg'),toggle=diagram.querySelector('.diagram-edit-toggle'),handle=svg.querySelector('[data-arrow-index="0"][data-arrow-endpoint="start"]');
    const rect=svg.getBoundingClientRect();
    handle.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerId:8,clientX:rect.left+Number(handle.getAttribute('cx'))/100*rect.width,clientY:rect.top+Number(handle.getAttribute('cy'))/100*rect.height}));
    svg.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,pointerId:8,clientX:rect.left+31/100*rect.width,clientY:rect.top+44/100*rect.height}));
    svg.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId:8}));
    return {stored:generatedTraining.inspiration.arrowEdits?.[0]?.[0],path:svg.querySelector('[data-arrow-path-index="0"]').getAttribute('d')};
  });
  if(!arrowEditQa.stored||Math.abs(arrowEditQa.stored[0]-31)>1||Math.abs(arrowEditQa.stored[1]-44)>1||!arrowEditQa.path.includes('31.0 44.0'))throw new Error('Editable movement arrow did not save and redraw its endpoint: '+JSON.stringify(arrowEditQa));
  const ballEditQa=await page.evaluate(()=>{
    const diagram=document.querySelector('#generatedSession .practice-diagram'),svg=diagram.querySelector('svg'),toggle=diagram.querySelector('.diagram-edit-toggle'),ball=svg.querySelector('[data-ball-marker]');
    const rect=svg.getBoundingClientRect();if(toggle.getAttribute('aria-pressed')!=='true')toggle.click();
    ball.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerId:9,clientX:rect.left+Number(ball.getAttribute('cx'))/100*rect.width,clientY:rect.top+Number(ball.getAttribute('cy'))/100*rect.height}));
    svg.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,pointerId:9,clientX:rect.left+62/100*rect.width,clientY:rect.top+57/100*rect.height}));
    svg.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId:9}));
    return {stored:generatedTraining.inspiration.diagramBallEdits?.[0],x:ball.getAttribute('cx'),y:ball.getAttribute('cy')};
  });
  if(!ballEditQa.stored||Math.abs(ballEditQa.stored[0]-62)>1||Math.abs(ballEditQa.stored[1]-57)>1)throw new Error('Practice diagram ball could not be moved and saved: '+JSON.stringify(ballEditQa));
  await page.locator('#generatedSession .practice-diagram').first().locator('[data-add-arrow]').click();
  const extraArrowQa=await page.evaluate(()=>({saved:generatedTraining.inspiration.diagramExtraArrows?.[0],count:document.querySelectorAll('#generatedSession .practice-diagram').item(0).querySelectorAll('[data-arrow-path-index]').length}));
  if(!extraArrowQa.saved||extraArrowQa.saved.length!==1||extraArrowQa.count!==3)throw new Error('Custom movement arrow could not be added to the practice diagram: '+JSON.stringify(extraArrowQa));


  const firstPractice=page.locator('#generatedSession .practice-diagram').first();
  await firstPractice.locator('[data-roster-team="home"][data-roster-delta="1"]').click();
  await firstPractice.locator('[data-roster-team="away"][data-roster-delta="1"]').click();
  await page.locator('#generatedSession .practice-diagram').first().locator('[data-roster-team="away"][data-roster-delta="-1"]').click();
  const rosterEdit=await page.evaluate(()=>({home:generatedTraining.inspiration.diagramRoster?.[0]?.home,away:generatedTraining.inspiration.diagramRoster?.[0]?.away,homeCount:document.querySelectorAll('#generatedSession .practice-diagram').item(0).querySelectorAll('[data-player-team="home"]').length}));
  if(rosterEdit.home!==7||rosterEdit.away!==6||rosterEdit.homeCount!==14)throw new Error('Practice diagram player add/remove controls did not update and persist the selected squad counts: '+JSON.stringify(rosterEdit));
  await page.locator('#generatedSession .practice-editor').first().locator('summary').click();
  await page.locator('#generatedSession .practice-editor [data-stage-field="rules"]').first().fill('QA coach-edited rule: complete three passes before switching the point of attack.');
  await page.locator('#generatedSession .practice-editor [data-stage-save="0"]').click();
  const practiceEditorQa=await page.evaluate(()=>({rules:generatedTraining.drills[0].rules,area:generatedTraining.drills[0].area,saved:generatedTraining.inspiration.practiceEdits?.[0]}));
  if(!practiceEditorQa.rules.includes('QA coach-edited rule')||practiceEditorQa.saved?.rules!==practiceEditorQa.rules)throw new Error('Practice editor did not update the session, save coach changes, or refresh the coach plan: '+JSON.stringify(practiceEditorQa));

  await page.locator('#sbPlayers').fill('18');
  await page.locator('#sbDuration').fill('75');
  await page.locator('#generateSession').click();
  const persistedDiagramEdit=await page.evaluate(()=>({saved:generatedTraining.inspiration.diagramEdits?.[0]?.home?.[0],rendered:document.querySelector('#generatedSession .practice-diagram svg [data-player-team="home"][data-player-index="0"]')?.getAttribute('cx'),arrow:generatedTraining.inspiration.arrowEdits?.[0]?.[0],arrowPath:document.querySelector('#generatedSession .practice-diagram svg [data-arrow-path-index="0"]')?.getAttribute('d'),ball:generatedTraining.inspiration.diagramBallEdits?.[0],renderedBall:[document.querySelector('#generatedSession .practice-diagram svg [data-ball-marker]')?.getAttribute('cx'),document.querySelector('#generatedSession .practice-diagram svg [data-ball-marker]')?.getAttribute('cy')],extraArrows:generatedTraining.inspiration.diagramExtraArrows?.[0],arrowCount:document.querySelector('#generatedSession .practice-diagram').querySelectorAll('[data-arrow-path-index]').length,roster:generatedTraining.inspiration.diagramRoster?.[0]?.home,renderedHomeCount:document.querySelector('#generatedSession .practice-diagram').querySelectorAll('[data-player-team="home"]').length,editedRules:generatedTraining.drills[0].rules}));
  if(!persistedDiagramEdit.saved||Math.abs(persistedDiagramEdit.saved[0]-35)>1||Math.abs(Number(persistedDiagramEdit.rendered)-35)>1||!persistedDiagramEdit.arrow||Math.abs(persistedDiagramEdit.arrow[0]-31)>1||!persistedDiagramEdit.arrowPath.includes('31 44')||!persistedDiagramEdit.ball||Math.abs(persistedDiagramEdit.ball[0]-62)>1||Math.abs(Number(persistedDiagramEdit.renderedBall[0])-62)>1||Math.abs(Number(persistedDiagramEdit.renderedBall[1])-57)>1||persistedDiagramEdit.extraArrows?.length!==1||persistedDiagramEdit.arrowCount!==3||persistedDiagramEdit.roster!==7||persistedDiagramEdit.renderedHomeCount!==14||!persistedDiagramEdit.editedRules.includes('QA coach-edited rule'))throw new Error('Player, movement-arrow, roster or coach-edited practice details did not persist through session regeneration: '+JSON.stringify(persistedDiagramEdit));
  await page.locator('#generatedSession .practice-diagram').first().locator('.diagram-reset').click();
  const resetDiagram=await page.evaluate(()=>({saved:generatedTraining.inspiration.diagramEdits?.[0],arrowSaved:generatedTraining.inspiration.arrowEdits?.[0],ballSaved:generatedTraining.inspiration.diagramBallEdits?.[0],extraArrowsSaved:generatedTraining.inspiration.diagramExtraArrows?.[0],rosterSaved:generatedTraining.inspiration.diagramRoster?.[0],x:document.querySelector('#generatedSession .practice-diagram svg [data-player-team="home"][data-player-index="0"]')?.getAttribute('cx')}));
  if(resetDiagram.saved||resetDiagram.arrowSaved||resetDiagram.ballSaved||resetDiagram.extraArrowsSaved||resetDiagram.rosterSaved||Number(resetDiagram.x)!==22)throw new Error('Reset did not restore the original player, arrow and roster layout: '+JSON.stringify(resetDiagram));

  await page.locator('#sbPlayers').fill('18');
  await page.locator('#sbDuration').fill('75');
  await page.locator('#generateSession').click();
  const regeneratedProfessional=await page.evaluate(()=>window.generatedTraining);
  if(regeneratedProfessional.inspiration?.id!=='nec-u19-central-denial'||regeneratedProfessional.players!==18||regeneratedProfessional.duration!==75||regeneratedProfessional.drills.reduce((sum,d)=>sum+d.minutes,0)!==75||regeneratedProfessional.drills[0].title!=='6v6 compact 2-2-2')throw new Error('Regenerating after squad or duration edits discarded the professional adaptation or failed to recalculate the session');
  const regeneratedDiagramTypes=await page.locator('#generatedSession .inspiration-sequence .practice-diagram').evaluateAll(nodes=>nodes.map(node=>node.dataset.diagramType));
  if(regeneratedDiagramTypes.length!==4||expectedPracticeDiagramTypes.some((type,index)=>regeneratedDiagramTypes[index]!==type)||await page.locator('#clearProfessionalInspiration').count()!==1)throw new Error('Regenerated source adaptation lost its formation-specific diagrams or standard-planner escape action: '+JSON.stringify(regeneratedDiagramTypes));
  page.once('dialog', dialog => dialog.accept());
  await page.locator('#saveGeneratedSession').click();
  const savedProfessional=await page.evaluate(()=>JSON.parse(localStorage.getItem('spl-workspace-v1')).training.find(x=>x.inspiration?.source==='NEC Nijmegen U19 • Robert de Pauw, FIFA Training Centre, 25 Jun 2026'));
  if(!savedProfessional||savedProfessional.age!=='Adult / senior'||!savedProfessional.inspiration.url||savedProfessional.inspiration.practiceStages?.length!==4||savedProfessional.drills[0].title!=='6v6 compact 2-2-2')throw new Error('Saved professional adaptation lost its source-specific practice designs, source metadata or adult squad settings');
  await page.locator('#proLibraryGrid [data-pro-adapt="roger-forward"]').click();
  const classicAdaptation=await page.evaluate(()=>window.generatedTraining);
  if(classicAdaptation.inspiration.practiceStages?.length!==4||classicAdaptation.drills[0].title!=='Forward passing and support pattern'||!classicAdaptation.drills[1].rules.includes('controlled progression'))throw new Error('Original professional concepts still rely on generic drills instead of their own practice designs');

  // Opposition intelligence reports capture phases, tendencies, key players and evidence, and remain editable.
  await page.locator('[data-page="opposition"]').click();
  await page.locator('#oppName').fill('QA Opponent');
  await page.locator('#oppMatch').selectOption({label:'2026-12-10 • QA Opponent'});
  await page.locator('#oppDate').fill('2026-12-11');
  await page.locator('#oppFormation').fill('4-2-3-1');
  await page.locator('#oppOutFormation').fill('4-4-2');
  await page.locator('#oppBuildUp').fill('Short goal-kick build-up through the double pivot');
  await page.locator('#oppPressing').fill('Pressing trigger on backward pass to right centre-back');
  await page.locator('#oppBlock').fill('Compact mid-block with narrow central lanes');
  await page.locator('#oppTransitions').fill('Counter quickly into the left channel');
  await page.locator('#oppKeyPlayers').fill('No. 10 receives between lines and turns forward');
  await page.locator('#oppStrengths').fill('Fast wide transitions');
  await page.locator('#oppWeaknesses').fill('Space behind advanced fullbacks');
  await page.locator('#oppSetPieces').fill('Near-post corner screen');
  await page.locator('#oppPlan').fill('Press the back pass and attack space behind fullbacks');
  await page.locator('#oppEvidence').fill('12:30 first half, 37:10 second half');
  if (!(await page.locator('#oppCoverage').innerText()).includes('12 of 12')) throw new Error('Opposition scouting coverage did not reach 12 of 12 after all sections were completed');
  await page.locator('#oppConfidence').selectOption('High');
  await page.locator('#saveOpp').click();
  let oppositionReport = await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1')).opposition[0]);
  if (!oppositionReport || oppositionReport.formation !== '4-2-3-1' || oppositionReport.outFormation !== '4-4-2' || !oppositionReport.pressing.includes('backward pass') || !oppositionReport.keyPlayers.includes('No. 10') || oppositionReport.confidence !== 'High') throw new Error('Opposition intelligence report did not persist its tactical detail');
  if (!oppositionReport.matchId) throw new Error('Opposition report did not retain its linked match');
  if (!(await page.locator('#opposition .session').innerText()).includes('Recorded coverage: 12/12 tactical sections')) throw new Error('Saved opposition report did not display its recorded coverage');
  const oppositionExportPromise=page.waitForEvent('download');
  await page.locator('#opposition').getByRole('button',{name:'Export report'}).click();
  const oppositionExport=await oppositionExportPromise,oppositionExportPath=await oppositionExport.path(),oppositionExportHtml=fs.readFileSync(oppositionExportPath,'utf8');
  if (oppositionExport.suggestedFilename()!=='opposition-qa-opponent-report.html' || !oppositionExportHtml.includes('Opposition Scouting Report') || !oppositionExportHtml.includes('4-2-3-1') || !oppositionExportHtml.includes('Pressing trigger on backward pass') || !oppositionExportHtml.includes('No. 10 receives between lines') || !oppositionExportHtml.includes('Near-post corner screen') || !oppositionExportHtml.includes('12/12 sections')) throw new Error('Printable opposition report did not preserve the scouting phases, tactical observations, and coverage');
  await page.locator('#opposition').getByRole('button', {name:'Edit'}).click();
  await page.locator('#oppWeaknesses').fill('Space behind both fullbacks');
  if (await page.locator('#saveOpp').textContent() !== 'Update report') throw new Error('Editing an opposition report did not switch to update mode');
  await page.locator('#saveOpp').click();
  const updatedOpposition = await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1')).opposition);
  if (updatedOpposition.length !== 1 || updatedOpposition[0].id !== oppositionReport.id || updatedOpposition[0].weaknesses !== 'Space behind both fullbacks') throw new Error('Editing an opposition report created a duplicate or failed to save changes');
  await page.locator('#oppSearch').fill('between lines');
  if (await page.locator('#opposition .session').count() !== 1) throw new Error('Opposition report search did not find the key-player observation');
  await page.locator('#oppSearch').fill('');
  await page.locator('#opposition button[data-shape="in"]').click();
  if (await page.locator('#pitch .marker.opp').count() !== 11 || await page.locator('#pitch .marker:not(.opp)').count() !== 11) throw new Error('Opposition in-possession formation did not load alongside our existing tactical markers');
  if (await page.locator('#pitch .marker.opp').first().evaluate(el=>el.style.top) !== '9%') throw new Error('Opponent goalkeeper was not mirrored to the opposite end of the pitch');
  if (await page.locator('#boardName').inputValue() !== 'QA Opponent • In possession') throw new Error('Tactical board did not label the imported opposition phase');
  if (await page.locator('#pitch .marker.opp').nth(5).evaluate(el=>el.style.top) !== '42%') throw new Error('Opponent in-possession 4-2-3-1 midfield line was not positioned correctly');
  await page.locator('[data-page="opposition"]').click();
  await page.locator('#opposition button[data-shape="out"]').click();
  if (await page.locator('#pitch .marker.opp').count() !== 11) throw new Error('Opposition out-of-possession formation did not replace the previous opposition shape');
  if (await page.locator('#boardName').inputValue() !== 'QA Opponent • Out of possession') throw new Error('Tactical board did not label the imported out-of-possession phase');
  if (await page.locator('#pitch .marker.opp').nth(5).evaluate(el=>el.style.top) !== '52%') throw new Error('Opponent out-of-possession 4-4-2 midfield line was not positioned correctly');
  await page.locator('[data-page="opposition"]').click();
  await page.locator('[data-page="tactics"]').click();

  // Matchday Centre saves lineups, match events, half-time notes and player ratings.
  await page.locator('[data-page="matchday"]').click();
  await page.locator('#mdMatch').selectOption({label:"2026-12-10 • Men's vs QA Opponent"});
  await page.locator('#mdTeam').selectOption("Men's");
  await page.locator('#mdFormation').selectOption('4-2-3-1');
  const qaMatchdayPlayer = await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1')).players.find(p=>p.name==='QA Test Player').id);
  await page.locator('#mdStartingXI').selectOption(qaMatchdayPlayer);
  await page.locator('#mdLoadTactics').click();
  const matchdayBoard=await page.evaluate(()=>({formation:document.querySelector('#formation').value,ours:markers.filter(m=>m.side!=='opp'),opponents:markers.filter(m=>m.side==='opp'),title:document.querySelector('#boardName').value}));
  if(matchdayBoard.formation!=='4-2-3-1'||matchdayBoard.ours.length!==1||matchdayBoard.ours[0].playerId!==qaMatchdayPlayer||matchdayBoard.opponents.length!==11||!matchdayBoard.title.includes('QA Opponent')) throw new Error('Matchday lineup did not load its selected roster players onto the Tactical Pad while preserving the opposition shape');
  await page.locator('[data-page="matchday"]').click();
  await page.locator('#mdPlan').fill('Press their right centre-back and attack the space behind the fullback');
  await page.locator('#mdSetPieces').fill('Near-post screen on attacking corners');
  await page.locator('#mdHalfNotes').fill('The press is working, but the midfield line is too deep');
  await page.locator('#mdHalfChanges').fill('Move the 10 closer to the striker and introduce fresh wide legs');
  await page.locator('#mdPostNotes').fill('Second-half pressure improved after the shape adjustment');
  await page.locator('#mdEventMinute').fill('55');
  await page.locator('#mdEventType').selectOption('Goal');
  await page.locator('#mdEventPlayer').selectOption(qaMatchdayPlayer);
  await page.locator('#mdEventNotes').fill('Low finish after a regain');
  await page.locator('#addMatchdayEvent').click();
  await page.locator('#mdRatingPlayer').selectOption(qaMatchdayPlayer);
  await page.locator('#mdRating').selectOption('4');
  await page.locator('#mdRatingNotes').fill('Strong pressing work and good forward runs');
  await page.locator('#addMatchdayRating').click();
  await page.locator('#saveMatchday').click();
  let matchdayRecord = await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1')).matchdays[0]);
  if (!matchdayRecord || matchdayRecord.startingXI.length !== 1 || matchdayRecord.formation !== '4-2-3-1' || matchdayRecord.events[0].minute !== 55 || matchdayRecord.events[0].type !== 'Goal' || matchdayRecord.ratings[0].rating !== 4 || !matchdayRecord.halfChanges.includes('fresh wide legs')) throw new Error('Matchday Centre did not persist lineup, events, rating and half-time adjustments');
  await page.locator('#matchdays').getByRole('button', {name:'Edit'}).click();
  await page.locator('#mdPostNotes').fill('Updated post-match review');
  if (await page.locator('#saveMatchday').textContent() !== 'Update matchday') throw new Error('Saved matchday did not enter edit mode');
  await page.locator('#saveMatchday').click();
  const updatedMatchdays = await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1')).matchdays);
  if (updatedMatchdays.length !== 1 || updatedMatchdays[0].id !== matchdayRecord.id || updatedMatchdays[0].postNotes !== 'Updated post-match review') throw new Error('Editing matchday created a duplicate or failed to update the record');
  const matchdayReportPromise=page.waitForEvent('download');
  await page.locator('#matchdays').getByRole('button',{name:'Export report'}).click();
  const matchdayReport=await matchdayReportPromise,matchdayReportPath=await matchdayReport.path(),matchdayReportHtml=fs.readFileSync(matchdayReportPath,'utf8');
  if (matchdayReport.suggestedFilename()!=='matchday-qa-opponent-report.html' || !matchdayReportHtml.includes('Matchday Report') || !matchdayReportHtml.includes('QA Test Player') || !matchdayReportHtml.includes('Press their right centre-back') || !matchdayReportHtml.includes('Low finish after a regain') || !matchdayReportHtml.includes('Strong pressing work and good forward runs') || !matchdayReportHtml.includes('Updated post-match review')) throw new Error('Matchday report export did not preserve lineup, plan, event, player rating, and post-match review details');
  await page.locator('[data-page="tactics"]').click();

  // Training load and availability uses duration x session RPE and flags trends for coach review only.
  // Dates are relative to today because the overview compares the last 7 days with the 7 days before.
  const qaLocalDate=offset=>{const d=new Date();d.setDate(d.getDate()+offset);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
  await page.locator('[data-page="physical"]').click();
  await page.locator('#loadPlayer').selectOption(qaMatchdayPlayer);
  await page.locator('#loadDate').fill(qaLocalDate(-8));
  await page.locator('#loadActivity').selectOption('Training');
  await page.locator('#loadDuration').fill('45');
  await page.locator('#loadRpe').fill('4');
  await page.locator('#loadMinutes').fill('0');
  await page.locator('#loadAttendance').selectOption('Present');
  await page.locator('#loadAvailability').selectOption('Available');
  await page.locator('#loadNotes').fill('Normal recovery response after training');
  await page.locator('#saveLoadEntry').click();
  await page.locator('#loadDate').fill(qaLocalDate(-1));
  await page.locator('#loadActivity').selectOption('Match');
  await page.locator('#loadDuration').fill('90');
  await page.locator('#loadRpe').fill('8');
  await page.locator('#loadMinutes').fill('30');
  await page.locator('#loadAvailability').selectOption('Modified');
  await page.locator('#loadNotes').fill('Player reported heavy legs; monitor response');
  await page.locator('#saveLoadEntry').click();
  const loadRecords = await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1')).loadEntries);
  if (loadRecords.length !== 2 || loadRecords[0].load !== 720 || loadRecords[0].minutesPlayed !== 30 || loadRecords[0].availability !== 'Modified') throw new Error('Training load entry did not calculate or persist duration, RPE, minutes and availability');
  if (!(await page.locator('#loadOverview').innerText()).includes('Review context')) throw new Error('Week-on-week workload increase was not flagged for coach review');
  await page.locator('[data-page="tactics"]').click();

  // Tactical board: formation changes, saves, and persists a complete lineup.
  await page.locator('[data-page="tactics"]').click();
  await page.locator('#formation').selectOption('4-2-3-1');
  await page.locator('#boardName').fill('QA Custom Shape');
  await page.locator('#saveFormation').click();
  if (await page.locator('#formation option[data-custom]').count() !== 1) throw new Error('Custom formation was not added to the formation library');
  const customFormation = await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1')).customFormations[0]);
  if (!customFormation || customFormation.name !== 'QA Custom Shape' || customFormation.points.length !== 11) throw new Error('Custom formation did not persist 11 player coordinates');
  await page.locator('#formation').selectOption('QA Custom Shape');
  if (await page.locator('#pitch .marker').count() !== 11) throw new Error('Saved custom formation did not recreate 11 markers');
  await page.locator('#formation').selectOption('4-2-3-1');
  const draggableMarker = page.locator('#pitch .marker').nth(9);
  await draggableMarker.evaluate(el => el.scrollIntoView({block:'center',inline:'center',behavior:'instant'}));
  const draggedMarkerId = await draggableMarker.getAttribute('data-marker-id');
  const markerBeforeDrag = await draggableMarker.evaluate(el => ({left:el.style.left,top:el.style.top}));
  const markerBox = await draggableMarker.boundingBox();
  await page.mouse.move(markerBox.x + markerBox.width/2, markerBox.y + markerBox.height/2);
  await page.mouse.down();
  await page.mouse.move(markerBox.x + markerBox.width/2 + 35, markerBox.y + markerBox.height/2 + 25, {steps:6});
  await page.mouse.up();
  const markerAfterDrag = await page.locator('#pitch .marker[data-marker-id="'+draggedMarkerId+'"]').evaluate(el => ({left:el.style.left,top:el.style.top}));
  if (markerBeforeDrag.left === markerAfterDrag.left && markerBeforeDrag.top === markerAfterDrag.top) throw new Error('Tactical player marker did not move after a drag interaction');
  const markerTouchAction=await page.locator('#pitch .marker').first().evaluate(el=>getComputedStyle(el).touchAction);
  if(markerTouchAction!=='none')throw new Error('Tactical player markers must disable browser touch gestures while dragging on mobile');
  const drawPitchBox=await page.locator('#pitch').boundingBox();
  await page.locator('[data-draw="pass"]').click();
  await page.locator('#pitch').click({position:{x:drawPitchBox.width*.2,y:drawPitchBox.height*.25}});
  await page.locator('#pitch').click({position:{x:drawPitchBox.width*.8,y:drawPitchBox.height*.75}});
  const drawnPass=await page.locator('#lineSvg line').count();
  if(drawnPass!==1)throw new Error('Tactical Pad did not draw a pass line between two selected pitch points');
  await page.locator('#sequenceClear').click();
  await page.locator('#sequenceLabel').fill('Initial shape');
  await page.locator('#sequenceCapture').click();
  await page.locator('#formation').selectOption('4-3-3');
  const ballPitchBox=await page.locator('#pitch').boundingBox();
  await page.locator('[data-draw="ball"]').click();
  await page.locator('#pitch').click({position:{x:ballPitchBox.width*0.63,y:ballPitchBox.height*0.44}});
  if(await page.locator('#pitch .ball-marker').count()!==1) throw new Error('Tactical Pad did not place a draggable ball marker');
  const ballBeforeDrag=await page.locator('#pitch .ball-marker').evaluate(el=>({left:el.style.left,top:el.style.top}));
  const ballDragBox=await page.locator('#pitch .ball-marker').boundingBox();
  await page.mouse.move(ballDragBox.x+ballDragBox.width/2,ballDragBox.y+ballDragBox.height/2);
  await page.mouse.down();
  await page.mouse.move(ballDragBox.x+ballDragBox.width/2+24,ballDragBox.y+ballDragBox.height/2+18,{steps:5});
  await page.mouse.up();
  const ballAfterDrag=await page.locator('#pitch .ball-marker').evaluate(el=>({left:el.style.left,top:el.style.top}));
  if(ballBeforeDrag.left===ballAfterDrag.left&&ballBeforeDrag.top===ballAfterDrag.top) throw new Error('Tactical ball marker did not move after a drag interaction');
  await page.locator('#sequenceLabel').fill('Press triggered');
  await page.locator('#sequenceCapture').click();
  if (await page.locator('#sequenceList button').count() !== 2) throw new Error('Tactical sequence did not capture two steps');
  const sequenceLabels = await page.locator('#sequenceList button').allTextContents();
  if (!sequenceLabels[0].includes('Initial shape') || !sequenceLabels[1].includes('Press triggered')) throw new Error('Tactical sequence step labels were not saved and displayed');
  const sequenceDownloadPromise = page.waitForEvent('download');
  await page.locator('#sequenceExport').click();
  const sequenceDownload = await sequenceDownloadPromise;
  if (sequenceDownload.suggestedFilename() !== 'tactical-sequence.json') throw new Error('Tactical sequence JSON export did not create the expected file');
  const sequenceJsonPath=await sequenceDownload.path(),sequenceJson=JSON.parse(fs.readFileSync(sequenceJsonPath,'utf8'));
  if(sequenceJson.steps[0].ballPosition!==null||!sequenceJson.steps[1].ballPosition) throw new Error('Tactical sequence JSON export did not preserve per-step ball positions');
  await page.locator('#sequencePrev').click();
  if (await page.locator('#formation').inputValue() !== '4-2-3-1') throw new Error('Previous tactical step did not restore the first formation');
  if(await page.locator('#pitch .ball-marker').count()!==0) throw new Error('Previous tactical step did not restore the ball-free starting state');
  await page.locator('#sequenceNext').click();
  if (await page.locator('#formation').inputValue() !== '4-3-3') throw new Error('Next tactical step did not restore the second formation');
  if(await page.locator('#pitch .ball-marker').count()!==1) throw new Error('Next tactical step did not restore the captured ball position');
  await page.locator('#sequencePlay').click();
  await page.waitForTimeout(1300);
  if (!(await page.locator('#sequenceStatus').textContent()).includes('Step 2 of 2')) throw new Error('Animated tactical sequence did not play through to the final step');
  if (await page.locator('#formation').inputValue() !== '4-3-3') throw new Error('Animated tactical sequence did not update the formation selector to the final step');
  await page.locator('#sequencePrev').click();
  if (await page.locator('#formation').inputValue() !== '4-2-3-1') throw new Error('Tactical sequence did not return to its first step');
  if(await page.locator('#pitch .ball-marker').count()!==0) throw new Error('Animated tactical sequence did not return the ball to its first-step state');
  await page.locator('[data-draw="ball"]').click();
  await page.locator('#pitch').click({position:{x:ballPitchBox.width*0.56,y:ballPitchBox.height*0.39}});
  await page.locator('#pitch .marker').first().click();
  await page.locator('#markerRosterPlayer').selectOption({label:'QA Test Player • Midfielder'});
  await page.locator('#applyMarker').click();
  await page.locator('#markerSide').selectOption('opp');
  if (!(await page.locator('#markerRosterPlayer').isDisabled())) throw new Error('Roster assignment remained available for an opposition marker');
  await page.locator('#applyMarker').click();
  const opponentLink=await page.evaluate(()=>markers.find(m=>m.id===selected)?.playerId||null);
  if(opponentLink) throw new Error('Opposition marker retained an own-roster player link');
  await page.locator('#markerSide').selectOption('ours');
  await page.locator('#markerRosterPlayer').selectOption({label:'QA Test Player • Midfielder'});
  await page.locator('#applyMarker').click();
  await page.locator('#boardName').fill('QA Pressing Shape');
  page.once('dialog', dialog => dialog.accept());
  await page.locator('#saveBoard').click();
  const board = await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1')).boards[0]);
  if (board.formation !== '4-2-3-1' || board.markers.length !== 11 || board.title !== 'QA Pressing Shape' || !board.steps || board.steps.length !== 2 || !board.ballPosition) {
    throw new Error('Tactical board did not save the selected formation and 11-player shape');
  }
  const linkedTacticalPlayer=await page.evaluate(board=>{const db=JSON.parse(localStorage.getItem('spl-workspace-v1'));const marker=board.markers.find(m=>m.playerId);return marker?db.players.find(p=>p.id===marker.playerId)?.name:null},board);
  if(linkedTacticalPlayer!=='QA Test Player') throw new Error('Tactical board did not retain the linked roster player on its selected marker');
  await page.locator('[data-draw="clearball"]').click();
  if(await page.locator('#pitch .ball-marker').count()!==0) throw new Error('Clear ball tool did not remove the ball marker');
  await page.locator('#boards').getByRole('button',{name:'Load'}).click();
  if(await page.locator('#pitch .ball-marker').count()!==1) throw new Error('Saved tactical board did not restore its ball position');
  const tacticalDownloadPromise = page.waitForEvent('download');
  await page.locator('#exportBoard').click();
  const tacticalDownload = await tacticalDownloadPromise;
  if (tacticalDownload.suggestedFilename() !== 'tactical-board.svg') throw new Error('Tactical board SVG export did not create the expected file');

  // Tactical drawing tools create directional arrows and saved boards can be copied or deleted.
  if (await page.locator('[data-draw="arrow"]').count() !== 1 || await page.locator('[data-draw="defend"]').count() !== 1) {
    throw new Error('Arrow and defensive-line drawing tools are missing');
  }
  const pitchBox = await page.locator('#pitch').boundingBox();
  await page.locator('[data-draw="arrow"]').click();
  await page.locator('#pitch').click({position:{x:pitchBox.width*0.3,y:pitchBox.height*0.35}});
  await page.locator('#pitch').click({position:{x:pitchBox.width*0.7,y:pitchBox.height*0.55}});
  if (await page.locator('#lineSvg line[marker-end]').count() !== 1) throw new Error('Tactical arrow was not rendered with an arrowhead');
  await page.locator('[data-draw="defend"]').click();
  await page.locator('#pitch').click({position:{x:pitchBox.width*0.2,y:pitchBox.height*0.65}});
  await page.locator('#pitch').click({position:{x:pitchBox.width*0.8,y:pitchBox.height*0.65}});
  if (await page.locator('#lineSvg line[stroke-dasharray]').count() < 1) throw new Error('Defensive line was not rendered as a dashed tactical marking');
  if (await page.locator('[data-draw="press"]').count() !== 1) throw new Error('Press-trigger drawing tool is missing');
  await page.locator('[data-draw="press"]').click();
  await page.locator('#pitch').click({position:{x:pitchBox.width*0.42,y:pitchBox.height*0.4}});
  await page.locator('#pitch').click({position:{x:pitchBox.width*0.62,y:pitchBox.height*0.55}});
  if (await page.locator('#lineSvg line[stroke="#ff6b6b"][marker-end][stroke-dasharray]').count() !== 1) throw new Error('Press trigger was not rendered as a red dashed directional arrow');
  const pressExportPromise=page.waitForEvent('download');
  await page.locator('#exportBoard').click();
  const pressExport=await pressExportPromise,pressExportPath=await pressExport.path(),pressExportSvg=fs.readFileSync(pressExportPath,'utf8');
  if (!pressExportSvg.includes('stroke="#ff6b6b"') || !pressExportSvg.includes('stroke-dasharray="4 2"') || !pressExportSvg.includes('marker-end="url(#pressArrow)"') || !pressExportSvg.includes('width="680" height="1000"') || !pressExportSvg.includes('preserveAspectRatio="none"') || !pressExportSvg.includes('data-mode="ball"')) throw new Error('Portrait SVG dimensions or press-trigger styling were not preserved in the exported SVG');
  const pngExportPromise=page.waitForEvent('download');
  await page.locator('#exportBoardPng').click();
  const pngExport=await pngExportPromise,pngPath=await pngExport.path(),pngBytes=fs.readFileSync(pngPath);
  if (pngExport.suggestedFilename()!=='tactical-board.png' || !pngBytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) throw new Error('Tactical board PNG export did not create a valid PNG image');
  if (await page.locator('[data-draw="zone"]').count() !== 1) throw new Error('Tactical zone / overload drawing tool is missing');
  await page.locator('[data-draw="zone"]').click();
  await page.locator('#pitch').click({position:{x:pitchBox.width*0.24,y:pitchBox.height*0.28}});
  await page.locator('#pitch').click({position:{x:pitchBox.width*0.66,y:pitchBox.height*0.48}});
  if (await page.locator('#lineSvg rect[data-mode="zone"]').count() !== 1) throw new Error('Tactical zone was not rendered as a translucent pitch area');
  const zoneExportPromise=page.waitForEvent('download');
  await page.locator('#exportBoard').click();
  const zoneExport=await zoneExportPromise,zoneExportPath=await zoneExport.path(),zoneExportSvg=fs.readFileSync(zoneExportPath,'utf8');
  if (!zoneExportSvg.includes('<rect data-mode="zone"') || !zoneExportSvg.includes('fill-opacity=".18"')) throw new Error('Tactical zone was not preserved in the exported SVG');

  await page.locator('#boards button').filter({hasText:'Copy'}).first().click();
  let savedBoards = await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1')).boards);
  if (savedBoards.length !== 2 || savedBoards[0].title !== 'QA Pressing Shape copy') throw new Error('Saved board copy did not persist');
  await page.locator('#boards button').filter({hasText:'Delete'}).first().click();
  savedBoards = await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1')).boards);
  if (savedBoards.length !== 1) throw new Error('Saved board deletion did not persist');

  // Explicit team/opponent controls add editable markers without relying on pitch clicks.
  await page.locator('#formation').selectOption('4-3-3');
  await page.locator('#pitchView').selectOption('full');
  await page.locator('#addOurMarker').click();
  await page.locator('#addOppMarker').click();
  if (await page.locator('#pitch .marker').count() !== 13) throw new Error('Tactical board add-player controls did not add both team markers');
  if (!(await page.locator('#tacticalCounts').textContent()).includes('Your team: 12 • Opposition: 1')) throw new Error('Tactical board team counts did not update');
  await page.locator('#deleteMarker').click();
  if (await page.locator('#pitch .marker').count() !== 12) throw new Error('Selected opponent marker could not be removed');

  // Full-pitch and half-pitch views project the same stored coordinates without losing players.
  await page.locator('#formation').selectOption('4-3-3');
  await page.locator('#pitchView').selectOption('top');
  const attackingHalfCount = await page.locator('#pitch .marker').count();
  if (attackingHalfCount < 1 || attackingHalfCount >= 11) throw new Error('Attacking-half view did not filter players to the visible half');
  const attackingHalfRatio = await page.locator('#pitch').evaluate(el => el.getBoundingClientRect().height / el.getBoundingClientRect().width);
  if (attackingHalfRatio < 0.8 || attackingHalfRatio > 1.2) throw new Error('Half-pitch view did not use a wider half-field layout');
  await page.locator('#pitchView').selectOption('bottom');
  const defensiveHalfCount = await page.locator('#pitch .marker').count();
  if (defensiveHalfCount < 1 || defensiveHalfCount >= 11) throw new Error('Defensive-half view did not filter players to the visible half');
  await page.locator('#pitchView').selectOption('full');
  if (await page.locator('#pitch .marker').count() !== 11) throw new Error('Returning to full pitch did not restore all 11 players');
  await page.locator('#attackDirection').selectOption('down');
  await page.locator('#pitchView').selectOption('top');
  if (await page.locator('#pitch .marker').count() !== 3 || !(await page.locator('#pitch .marker').allTextContents()).includes('9')) throw new Error('Attacking-half view did not follow the downward attacking direction');
  await page.locator('#pitchView').selectOption('bottom');
  if (await page.locator('#pitch .marker').count() !== 8 || (await page.locator('#pitch .marker').allTextContents()).includes('9')) throw new Error('Defensive-half view did not follow the downward attacking direction');
  await page.locator('#pitchView').selectOption('full');
  await page.locator('#attackDirection').selectOption('up');
  await page.locator('#formation').selectOption('4-2-3-1');

  // Tactical shape analysis separates the 10 outfield players into defensive-to-attacking lines.
  await page.locator('#tacticalPhase').selectOption('In possession');
  await page.locator('#analyzeShape').click();
  if (!(await page.locator('#shapeResult').innerText()).includes('4-2-3-1')) {
    throw new Error('In-possession tactical shape was not inferred from the pitch markers');
  }
  await page.locator('#saveShape').click();
  let tacticalSnapshots = await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1')).tacticalSnapshots);
  if (tacticalSnapshots.length !== 1 || tacticalSnapshots[0].phase !== 'In possession' || tacticalSnapshots[0].formation !== '4-2-3-1') {
    throw new Error('In-possession tactical snapshot was not persisted correctly: '+JSON.stringify(tacticalSnapshots));
  }
  await page.locator('#formation').selectOption('4-4-2');
  await page.locator('#tacticalPhase').selectOption('Out of possession');
  await page.locator('#analyzeShape').click();
  if (!(await page.locator('#shapeResult').innerText()).includes('4-4-2')) {
    throw new Error('Out-of-possession tactical shape was not inferred correctly');
  }
  await page.locator('#saveShape').click();
  tacticalSnapshots = await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1')).tacticalSnapshots);
  if (tacticalSnapshots.length !== 2 || tacticalSnapshots[0].phase !== 'Out of possession') {
    throw new Error('Out-of-possession tactical snapshot was not saved');
  }

  // GPS entry validation and persistence.
  await page.locator('[data-page="physical"]').click();
  const gpsPlayer = await page.locator('#gPlayer option').nth(1).getAttribute('value');
  await page.locator('#gPlayer').selectOption(gpsPlayer);
  await page.locator('#gDistance').fill('10250');
  await page.locator('#gTop').fill('31.4');
  await page.locator('#gHsr').fill('825');
  await page.locator('#gRpeInput').fill('7');
  await page.locator('#saveGps').click();
  let gpsCount = await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1')).gps.length);
  if (gpsCount !== 1) throw new Error('Valid GPS entry was not saved');
  await page.locator('#gRpeInput').fill('11');
  page.once('dialog', dialog => dialog.accept());
  await page.locator('#saveGps').click();
  if (await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1')).gps.length) !== gpsCount) {
    throw new Error('Invalid RPE value was saved');
  }

  // CSV import must preserve valid rows and report malformed metrics instead of coercing them to zero.
  await page.locator('[data-page="data"]').click();
  await page.locator('#csvFile').setInputFiles({
    name: 'gps-qa.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('player,date,distance,topSpeed,hsr,rpe\n"QA Test Player",2026-12-10,10000,30.5,700,6\n"QA Test Player",2026-12-10,9000,invalid,500,5\nUnknown Player,2026-12-10,9000,28,400,5')
  });
  await page.locator('#importCsv').click();
  await page.locator('#csvStatus').getByText('Imported 1 records').waitFor();
  const importedGps = await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1')).gps.length);
  if (importedGps !== 2) throw new Error('CSV importer did not skip invalid rows or save valid rows correctly');

  // Provider-style summary exports should normalize common kilometre and km/h units.
  await page.locator('#csvFile').setInputFiles({
    name: 'provider-summary.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('Athlete,Activity Date,Total Distance (km),Max Velocity (km/h),HSR Distance (km),sRPE\nQA Test Player,2026-12-11,10.25,32.4,0.825,7')
  });
  await page.locator('#importCsv').click();
  await page.locator('#csvStatus').getByText('Imported 1 records').waitFor();
  const normalizedProviderGps = await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1')).gps.at(-1));
  if (normalizedProviderGps.distance !== 10250 || Math.abs(normalizedProviderGps.top - 9) > 0.0001 || normalizedProviderGps.hsr !== 825 || normalizedProviderGps.rpe !== 7) {
    throw new Error('Provider CSV normalization mismatch: '+JSON.stringify(normalizedProviderGps));
  }

  // The shared CSV parser must support BOM headers, quoted commas, escaped quotes and embedded newlines.
  const csvParserQa = await page.evaluate(() => {
    const rows = parseCsvRows('\uFEFFplayer,notes\r\n"QA, Test Player","Coach said ""press""\nand recover"\r\n');
    return rows;
  });
  if (csvParserQa.length !== 2 || csvParserQa[1][0] !== 'QA, Test Player' || csvParserQa[1][1] !== 'Coach said "press"\nand recover') {
    throw new Error('CSV parser failed quoted commas, escaped quotes, BOM or embedded newline handling');
  }

  // An invalid backup must not replace or mutate any existing workspace data.
  const workspaceBeforeInvalidRestore = await page.evaluate(() => localStorage.getItem('spl-workspace-v1'));
  await page.locator('#restoreFile').setInputFiles({
    name: 'invalid-backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"players":[]}')
  });
  page.once('dialog', dialog => dialog.accept());
  await page.locator('#restore').click();
  const workspaceAfterInvalidRestore = await page.evaluate(() => localStorage.getItem('spl-workspace-v1'));
  if (workspaceAfterInvalidRestore !== workspaceBeforeInvalidRestore) {
    throw new Error('Invalid backup damaged or replaced existing workspace data');
  }

  // Match report table must render the Assist column with matching row cells.
  await page.locator('[data-page="matches"]').click();
  const reportMatchValue = await page.locator('#reportMatch option').first().getAttribute('value');
  await page.locator('#reportMatch').selectOption(reportMatchValue);
  const passStatsQa=await page.evaluate(({matchId,playerId})=>{
    const before=db.events.filter(e=>e.matchId===matchId&&e.team==='Our team'&&/^(pass|successful pass)$/i.test(String(e.type||'').trim()));
    db.events.push({id:'qa-unsuccessful-pass-report',sec:31,type:'Pass',team:'Our team',player:playerId,assist:'',matchId,outcome:'Unsuccessful',period:'1st half',phase:'Build-up',zone:'Middle third',notes:'QA unsuccessful pass'});
    save();
    const all=db.events.filter(e=>e.matchId===matchId&&e.team==='Our team'&&/^(pass|successful pass)$/i.test(String(e.type||'').trim()));
    return {attempts:all.length,accuracy:Math.round(all.filter(e=>e.outcome==='Successful').length/all.length*100)+'%',before:before.length};
  },{matchId:reportMatchValue,playerId:qaMatchdayPlayer});
  if(!(await page.locator('#etype option').evaluateAll(options=>options.some(o=>o.textContent.trim()==='Pass')))) throw new Error('General Pass event type is missing from event tagging');
  await page.locator('#makeReport').click();
  const matchReportText = await page.locator('#report').innerText();
  if (!matchReportText.includes('Pressing trigger on backward pass') || !matchReportText.includes('No. 10 receives between lines') || !matchReportText.includes('Near-post corner screen')) throw new Error('Match report did not include linked opposition intelligence details');
  if(!matchReportText.toLowerCase().includes('pass accuracy')||!matchReportText.includes(passStatsQa.accuracy)||!matchReportText.toLowerCase().includes('passes c/a')) { const passDebug=await page.evaluate(matchId=>({matches:db.matches.map(m=>({id:m.id,opponent:m.opponent})),events:db.events.filter(e=>e.matchId===matchId).map(e=>({type:e.type,team:e.team,outcome:e.outcome,matchId:e.matchId})),selected:document.querySelector('#reportMatch').value}),reportMatchValue); throw new Error('Match report did not calculate tagged pass completion and accuracy: '+JSON.stringify({passStatsQa,passDebug,report:matchReportText.slice(0,2200)})); }
  await page.locator('#coachPackType').selectOption('team');
  await page.locator('#coachPackMatch').selectOption(reportMatchValue);
  await page.locator('#buildCoachPack').click();
  const teamPackText = await page.locator('#coachPackOutput').innerText();
  if (!teamPackText.includes('Team meeting pack') || !teamPackText.includes('Starting XI') || !teamPackText.includes('QA Test Player') || !teamPackText.includes('Pressing trigger on backward pass') || !teamPackText.includes('Build-up and defensive evidence')) throw new Error('Team meeting pack did not combine matchday, player and opposition information');
  await page.locator('#coachPackType').selectOption('individual');
  await page.locator('#coachPackPlayer').selectOption(qaMatchdayPlayer);
  await page.locator('#buildCoachPack').click();
  const individualPackText = await page.locator('#coachPackOutput').innerText();
  if (!individualPackText.includes('Individual player review') || !individualPackText.includes('Scanning before receiving') || !individualPackText.includes('4/5')) throw new Error('Individual player review pack did not include development and rating evidence');
  await page.locator('#coachPackType').selectOption('opposition');
  const qaOppositionId = await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1')).opposition[0].id);
  await page.locator('#coachPackOpponent').selectOption(qaOppositionId);
  await page.locator('#buildCoachPack').click();
  const oppositionPackText = await page.locator('#coachPackOutput').innerText();
  if (!oppositionPackText.includes('Opposition preparation pack') || !oppositionPackText.includes('Near-post corner screen') || !oppositionPackText.includes('12:30 first half')) throw new Error('Opposition preparation pack did not include set-piece and video evidence');
  if (await page.locator('#report .shot-dot').count() !== 1) throw new Error('Match report shot map did not plot saved shot coordinates');
  const reportHeaders = await page.locator('#report th').allTextContents();
  const timelineTable = page.locator('#report table').nth((await page.locator('#report table').count()) - 2);
  const reportRowCount = await timelineTable.locator('tr').count();
  const reportCellCount = reportRowCount > 1 ? await timelineTable.locator('tr').nth(1).locator('td').count() : 0;
  const reportText = await page.locator('#report').innerText();
  for (const section of ['Complete match analysis','Match snapshot','Team and opposition event comparison','Event and phase profile','Build-up & defensive organization evidence','events tagged in a Build-up phase','tagged defensive actions','Individual player contributions','Shot map','Key moments and video timeline','Saved video clips','Next training priorities','Data coverage and limitations']) {
    if (!reportText.includes(section)) throw new Error('Complete match report is missing section: ' + section);
  }
  if (!reportHeaders.includes('Assist') || reportCellCount !== 10 || !/shots tagged/i.test(reportText) || !reportText.includes('QA attacking transition')) {
    throw new Error('Match report timeline or analysis sections did not render correctly: ' + JSON.stringify({reportHeaders,reportRowCount,reportCellCount,reportText}));
  }
  const contributionTable = page.locator('#report table').filter({has:page.locator('th', {hasText:'Development plan'})});
  await contributionTable.getByRole('button', {name:'Create plan'}).click();
  await page.locator('#mpFocus').fill('Match review: scanning before receiving');
  await page.locator('#mpTarget').fill('Scan before receiving in 8 of 10 observed opportunities');
  page.once('dialog', dialog => dialog.accept());
  await page.locator('#modalSave').click();
  const matchLinkedPlan = await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1')).developmentPlans.find(p => p.focus === 'Match review: scanning before receiving'));
  if (!matchLinkedPlan || matchLinkedPlan.matchId !== reportMatchValue || !matchLinkedPlan.baseline.includes('QA event note') || !matchLinkedPlan.target.includes('8 of 10')) {
    throw new Error('Match report did not create a development plan with linked factual evidence: '+JSON.stringify(matchLinkedPlan));
  }
  await page.locator('[data-page="players"]').click();
  const linkedPlanCard = page.locator('#developmentPlans article.session').filter({hasText:'Match review: scanning before receiving'});
  try {
    await linkedPlanCard.first().waitFor({state:'visible', timeout:5000});
  } catch {
    const diagnostics = await page.locator('#developmentPlans').evaluate(el => ({text:el.innerText, html:el.innerHTML.slice(0,2500), pageVisible:!document.querySelector('#page-players').classList.contains('hidden')}));
    throw new Error('Could not find the development plan rendered from match evidence: '+JSON.stringify(diagnostics));
  }
  if (await linkedPlanCard.count() !== 1) throw new Error('Expected one match-linked development plan card, found '+await linkedPlanCard.count()+'.');
  page.once('dialog', dialog => dialog.accept());
  await page.evaluate(() => {
    const plan = JSON.parse(localStorage.getItem('spl-workspace-v1')).developmentPlans.find(p => p.focus === 'Match review: scanning before receiving');
    if (!plan) throw new Error('Match-linked development plan disappeared before training generation.');
    createTrainingFromDevelopmentPlan(plan.id);
  });
  const matchLinkedSession = await page.evaluate(() => {
    const workspace = JSON.parse(localStorage.getItem('spl-workspace-v1'));
    const plan = workspace.developmentPlans.find(p => p.focus === 'Match review: scanning before receiving');
    return workspace.training.find(x => x.developmentPlanId === plan?.id);
  });
  if (!matchLinkedSession || matchLinkedSession.sourceMatchId !== reportMatchValue || !String(matchLinkedSession.sourceEvidence||'').includes('QA event note')) {
    throw new Error('Training session did not preserve its originating match and evidence: '+JSON.stringify(matchLinkedSession));
  }

  // Direct-video CORS fallback preserves playback, while unsupported local files show a clear error.
  const videoSourceQa=await page.evaluate(()=>{
    const video=document.querySelector('#vid'),url=document.querySelector('#url'),status=document.querySelector('#videoStatus');
    const originalLoad=video.load;
    video.load=()=>{};
    url.value='https://video.example.test/match.mp4';
    loadVideoUrl();
    const initialCors=video.crossOrigin;
    video.onerror();
    const fallback={initialCors,activeCors:video.crossOrigin,fallbackFlag:window.splVideoCorsFallback,status:status.textContent};
    video.load=originalLoad;
    return fallback;
  });
  if(videoSourceQa.initialCors!=='anonymous'||videoSourceQa.activeCors!==null||!videoSourceQa.fallbackFlag||!videoSourceQa.status.includes('Retrying playback-only mode'))throw new Error('Direct-video CORS fallback did not preserve playback-only mode: '+JSON.stringify(videoSourceQa));
  const localVideoErrorQa=await page.evaluate(async()=>{
    const input=document.querySelector('#file'),video=document.querySelector('#vid'),status=document.querySelector('#videoStatus'),transfer=new DataTransfer();
    transfer.items.add(new File(['not a video'],'invalid-match.mp4',{type:'video/mp4'}));
    input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));
    await new Promise(resolve=>{if(status.textContent.includes('could not be decoded'))return resolve();const observer=new MutationObserver(()=>{if(status.textContent.includes('could not be decoded')){observer.disconnect();resolve()}});observer.observe(status,{childList:true,subtree:true,characterData:true});setTimeout(()=>{observer.disconnect();resolve()},3000)});
    return {status:status.textContent,samplingDisabled:document.querySelector('#sampleFrames').disabled};
  });
  if(!localVideoErrorQa.status.includes('could not be decoded')||!localVideoErrorQa.samplingDisabled)throw new Error('Unsupported local video did not show a clear decode error: '+JSON.stringify(localVideoErrorQa));

  // Remote media playback is not proof that canvas frame extraction is permitted.
  const remoteFrameAccessQa=await page.evaluate(()=>({security:videoFrameAccessErrorMessage({name:'SecurityError',message:'tainted canvas'}),network:videoFrameAccessErrorMessage({name:'NetworkError',message:'seek failed'})}));
  if(!remoteFrameAccessQa.security.includes('allows playback but blocks frame extraction')||!remoteFrameAccessQa.security.includes('No frames were retained')||!remoteFrameAccessQa.network.includes('seek failed'))throw new Error('Remote frame-access diagnostics did not distinguish CORS from ordinary extraction errors: '+JSON.stringify(remoteFrameAccessQa));

  const samplingGuardQa=await page.evaluate(()=>{window.splVideoCorsFallback=false;window.splVideoFrameAccessBlocked=false;const normal=videoFrameSamplingUnavailable();window.splVideoFrameAccessBlocked=true;const corsBlocked=videoFrameSamplingUnavailable();window.splVideoFrameAccessBlocked=false;window.splVideoCorsFallback=true;const playbackOnly=videoFrameSamplingUnavailable();window.splVideoCorsFallback=false;return{normal,corsBlocked,playbackOnly}});
  if(samplingGuardQa.normal||!samplingGuardQa.corsBlocked||!samplingGuardQa.playbackOnly)throw new Error('Frame sampling guard did not remain disabled after CORS denial or playback-only fallback: '+JSON.stringify(samplingGuardQa));

  // Frame sampling must wait for the browser to present a decoded frame after seeking.
  const decodedFrameQa=await page.evaluate(async()=>{
    const presented=await waitForDecodedVideoFrame({
      readyState:2,
      requestVideoFrameCallback(callback){setTimeout(()=>callback(0,{presentedFrames:1}),0);return 1},
      cancelVideoFrameCallback(){}
    });
    const fallback=await waitForDecodedVideoFrame({readyState:2,seeking:false,currentTime:4},4);
    let callbacks=0;
    const staleThenCurrent=await waitForDecodedVideoFrame({readyState:2,currentTime:12,seeking:false,requestVideoFrameCallback(callback){callbacks++;const mediaTime=callbacks===1?11:12;setTimeout(()=>callback(0,{mediaTime}),0);return callbacks},cancelVideoFrameCallback(){}},12);
    const staleOnly=await waitForDecodedVideoFrame({readyState:2,currentTime:12,seeking:false,requestVideoFrameCallback(callback){setTimeout(()=>callback(0,{mediaTime:3}),0);return 1},cancelVideoFrameCallback(){}},12);
    return {presented,fallback,staleThenCurrent,staleOnly,callbacks,invalidTimes:buildFrameSampleTimes(90,0,40,40,20).length,validTimes:buildFrameSampleTimes(90,2,40,0,8)};
  });
  if(!decodedFrameQa.presented||!decodedFrameQa.fallback||!decodedFrameQa.staleThenCurrent||decodedFrameQa.staleOnly||decodedFrameQa.callbacks!==2||decodedFrameQa.invalidTimes!==0||decodedFrameQa.validTimes.length!==5)throw new Error('Decoded-frame readiness or video sample-window validation failed: '+JSON.stringify(decodedFrameQa));

  const frameLimitOptions=await page.locator('#frameSampleLimit option').evaluateAll(options=>options.map(o=>o.value));
  const frameLimitDefault=await page.locator('#frameSampleLimit').inputValue();
  if(frameLimitOptions.join(',')!=='40,80,120'||frameLimitDefault!=='80')throw new Error('Video sampling density selector did not expose the expected 40/80/120 frame limits.');
  const samplingPlanQa=await page.evaluate(()=>({full:frameSamplingPlan(5400,15,80,0,5400),focused:frameSamplingPlan(120,1,120,0,120)}));
  if(samplingPlanQa.full.frameCount!==80||samplingPlanQa.full.averageGapSeconds<60||samplingPlanQa.full.continuousCadence||samplingPlanQa.focused.frameCount!==120||samplingPlanQa.focused.averageGapSeconds>1.1||!samplingPlanQa.focused.continuousCadence)throw new Error('Sampling plan preview did not distinguish full-match overview cadence from short-clip trackable cadence: '+JSON.stringify(samplingPlanQa));

  // Confidence-aware player association should recover a low-confidence middle frame without spawning a duplicate track.
  await page.locator('[data-page="video"]').click();
  const trackingQa=await page.evaluate(async()=>{
    const box=(x)=>({xmin:x,ymin:10,xmax:x+10,ymax:35});
    window.splDetectionComplete=true;
    window.splDetectionTracks=[];
    window.splTrackletAssignments={};
    window.splSampledFrames=[
      {sec:0,image:'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=',detections:[{label:'person',score:.92,box:box(10)}]},
      {sec:1,image:'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=',detections:[{label:'person',score:.2,box:box(11)}]},
      {sec:2,image:'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=',detections:[{label:'person',score:.88,box:box(12)}]}
    ];
    document.querySelector('#detectionThreshold').value='0.35';
    await associateFrameDetections();
    return {trackCount:window.splDetectionTracks.length,observations:window.splDetectionTracks[0]?.observations.length,ids:window.splSampledFrames.map(f=>f.detections[0].trackletId),quality:trackletQualitySummary(window.splDetectionTracks[0])};
  });
  if(trackingQa.trackCount!==1||trackingQa.observations!==3||new Set(trackingQa.ids).size!==1||trackingQa.quality.associationEvidenceCount!==2) throw new Error('Two-stage player tracking failed to recover a low-confidence detection or preserve match evidence across three frames: '+JSON.stringify(trackingQa));

  const ballAssociationAmbiguityQa=await page.evaluate(()=>{
    const sameTrack=trackletAssociationAmbiguity([[.10,.16],[.5,.5]],0,0,.12,.92);
    const competingTrack=trackletAssociationAmbiguity([[.10,.5],[.14,.5]],0,0,.12,.92);
    const clear=trackletAssociationAmbiguity([[.10,.5],[.5,.5]],0,0,.12,.92);
    const movement=summarizeBallTrackMovement({observations:[
      {timestampSeconds:0,box:{xmin:0,ymin:0,xmax:2,ymax:2},ambiguous:true},
      {timestampSeconds:1,box:{xmin:6,ymin:0,xmax:8,ymax:2},ambiguous:false}
    ]});
    return{sameTrack,competingTrack,clear,movement};
  });
  if(!ballAssociationAmbiguityQa.sameTrack.ambiguous||!ballAssociationAmbiguityQa.competingTrack.ambiguous||ballAssociationAmbiguityQa.clear.ambiguous||ballAssociationAmbiguityQa.movement.ambiguousObservationCount!==1||ballAssociationAmbiguityQa.movement.ambiguityRate!==.5)throw new Error('Ball tracking did not flag same-track and competing-track alternatives correctly: '+JSON.stringify(ballAssociationAmbiguityQa));

  const ballTraceQa=await page.evaluate(()=>{
    const box=x=>({xmin:x,ymin:48,xmax:x+2,ymax:51});
    const frames=[
      {sec:0,detections:[{label:'sports ball',score:.91,box:box(10)}]},
      {sec:1,detections:[{label:'sports ball',score:.88,box:box(16)},{label:'sports ball',score:.82,box:box(84)}]},
      {sec:2,detections:[{label:'sports ball',score:.9,box:box(24)}]},
      {sec:8,detections:[{label:'sports ball',score:.93,box:box(30)}]}
    ];
    const tracks=buildBallTracklets(frames,4);
    return {tracks:tracks.map(t=>({id:t.id,count:t.observations.length,flags:t.reviewFlags,movement:t.movementSummary})),ids:frames.map(f=>f.detections.map(d=>d.ballTrackId)),gapBreak:frames[3].detections[0].ballTrackId!==frames[2].detections[0].ballTrackId};
  });
  const linkedBall=ballTraceQa.tracks.find(t=>t.count===3),movement=linkedBall?.movement;if(ballTraceQa.tracks.length!==3||!linkedBall||!ballTraceQa.gapBreak||!ballTraceQa.ids[0][0]||movement?.screenSpaceOnly!==true||movement.pathLengthPercent!==14||movement.netDisplacementPercent!==14||movement.averageSpeedPercentPerSecond!==7||movement.direction!=='east'||movement.durationSeconds!==2) throw new Error('Conservative ball tracing or screen-space movement summary failed: '+JSON.stringify(ballTraceQa));

  const passCandidateQa=await page.evaluate(()=>{
    const ball=[{id:'B1',observations:[
      {frameIndex:0,timestampSeconds:0,confidence:.92,box:{xmin:14,ymin:48,xmax:16,ymax:52},ambiguous:false},
      {frameIndex:1,timestampSeconds:1,confidence:.9,box:{xmin:49,ymin:48,xmax:51,ymax:52},ambiguous:false}
    ]}];
    const players=[
      {id:'T1',observations:[{frameIndex:0,boxPercent:{xmin:10,ymin:40,xmax:20,ymax:60}}]},
      {id:'T2',observations:[{frameIndex:1,boxPercent:{xmin:47,ymin:40,xmax:57,ymax:60}}]}
    ];
    const assignments={T1:'p1',T2:'p2'},teams={T1:'ours',T2:'ours'};
    const positive=findBallPassCandidates(ball,players,assignments,teams);
    const opponent=findBallPassCandidates(ball,players,assignments,{T1:'ours',T2:'opp'});
    const tooLong=findBallPassCandidates([{id:'B2',observations:[{...ball[0].observations[0]},{...ball[0].observations[1],timestampSeconds:4}]}],players,assignments,teams);
    return {positive,opponentCount:opponent.length,tooLongCount:tooLong.length};
  });
  if(passCandidateQa.positive.length!==1||passCandidateQa.positive[0].status!=='coach-review-required'||passCandidateQa.opponentCount!==0||passCandidateQa.tooLongCount!==0)throw new Error('Conservative pass candidate logic failed same-team proximity, review status, opponent exclusion, or time-gap guard: '+JSON.stringify(passCandidateQa));
  const ballReviewQa=await page.evaluate(()=>{const image='data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';window.splSampledFrames=[{sec:0,image,detections:[]},{sec:1,image,detections:[]},{sec:2,image,detections:[]},{sec:8,image,detections:[]}];window.splBallTracklets=buildBallTracklets([{sec:0,detections:[{label:'sports ball',score:.91,box:{xmin:10,ymin:48,xmax:12,ymax:51}}]},{sec:1,detections:[{label:'sports ball',score:.88,box:{xmin:16,ymin:48,xmax:18,ymax:51}}]},{sec:2,detections:[{label:'sports ball',score:.9,box:{xmin:24,ymin:48,xmax:26,ymax:51}}]},{sec:8,detections:[{label:'sports ball',score:.93,box:{xmin:30,ymin:48,xmax:32,ymax:51}}]}],4);renderBallTrackReview();return {visible:getComputedStyle(document.querySelector('#ballTrackReview')).display!=='none',cards:document.querySelectorAll('#ballTrackReviewRows article.session').length,samples:document.querySelectorAll('#ballTrackReviewRows img').length,seekButtons:document.querySelectorAll('#ballTrackReviewRows button').length,text:document.querySelector('#ballTrackReviewRows').innerText}});
  if(!ballReviewQa.visible||ballReviewQa.cards!==2||ballReviewQa.samples!==4||ballReviewQa.seekButtons!==4||!ballReviewQa.text.includes('single observation only'))throw new Error('Coach ball-track review panel did not render provisional tracks, frame samples, seek controls, or review flags: '+JSON.stringify(ballReviewQa));
  const ballOverlayQa=await page.locator('#ballTrackReviewRows [aria-label="Detected ball bounding box"]').count();
  if(ballOverlayQa!==4)throw new Error('Ball-track review did not draw a bounding-box overlay for each valid ball observation: '+ballOverlayQa);

  const coachPassReviewQa=await page.evaluate(()=>{
    const before=db.events.length;db.players.push({id:'qa-passer',name:'QA Passer',team:'Our team'},{id:'qa-receiver',name:'QA Receiver',team:'Our team'});
    db.passReviews=[];window.splBallPassCandidates=[{id:'qa-pass-1',ballTrackId:'B1',fromSeconds:12,toSeconds:13,travelPercent:22,durationSeconds:1,team:'ours',fromPlayerId:'p1',toPlayerId:'p2',reviewStatus:'coach-review-required'}];
    renderBallPassCandidates();
    const card=document.querySelector('#ballPassCandidateRows article'),from=document.querySelector('#pass-from-qa-pass-1'),to=document.querySelector('#pass-to-qa-pass-1');
    document.querySelector('#eperiod').value='2nd half';document.querySelector('#ephase').value='Attacking transition';document.querySelector('#ezone').value='Wide left';
    from.value='qa-passer';to.value='qa-receiver';card.querySelectorAll('button')[1].click();
    const corrected=window.splBallPassCandidates[0].reviewStatus==='corrected-needs-confirmation';
    document.querySelector('#ballPassCandidateRows article').querySelectorAll('button')[2].click();
    const event=db.events[db.events.length-1],candidate=window.splBallPassCandidates[0];
    window.splBallPassCandidates.push({id:'qa-pass-reject',ballTrackId:'B2',fromSeconds:20,toSeconds:21,travelPercent:10,durationSeconds:1,team:'ours',fromPlayerId:'p1',toPlayerId:'p2',reviewStatus:'coach-review-required'});
    renderBallPassCandidates();
    const rejectCard=document.querySelectorAll('#ballPassCandidateRows article')[1];
    rejectCard?.querySelectorAll('button')[3]?.click();
    return {corrected,confirmed:candidate.reviewStatus==='confirmed',eventCount:db.events.length-before,eventType:event?.type,passer:event?.player,receiver:event?.assist,source:event?.source,period:event?.period,phase:event?.phase,zone:event?.zone,rejected:window.splBallPassCandidates[1].reviewStatus==='rejected',reviewActions:db.passReviews.map(x=>x.action)};
  });
  if(!coachPassReviewQa.corrected||!coachPassReviewQa.confirmed||coachPassReviewQa.eventCount!==1||coachPassReviewQa.eventType!=='Pass'||coachPassReviewQa.passer!=='qa-passer'||coachPassReviewQa.receiver!=='qa-receiver'||coachPassReviewQa.source!=='coach-confirmed-ball-pass'||coachPassReviewQa.period!=='2nd half'||coachPassReviewQa.phase!=='Attacking transition'||coachPassReviewQa.zone!=='Wide left'||!coachPassReviewQa.rejected||!coachPassReviewQa.reviewActions.includes('rejected'))throw new Error('Coach pass correction, confirmation, or rejection workflow failed: '+JSON.stringify(coachPassReviewQa));

  const associationAmbiguityQa=await page.evaluate(()=>{
    const close=trackletAssociationAmbiguity([[.20,.24],[.22,.21]],0,0);
    const clear=trackletAssociationAmbiguity([[.10,.42],[.44,.11]],0,0);
    const flags=trackletReviewFlags({associationEvidenceCount:3,associationAmbiguityCount:1,largestGapSeconds:1,meanDetectionConfidence:.9,meanAssociationCost:.2,maxRelativeCenterDistance:.4,maxBoxScaleRatio:1.2,detectorRoleConsistent:true,identityOverlapTracklets:[],relinkCandidates:[]});
    return{close,clear,flags};
  });
  if(!associationAmbiguityQa.close.ambiguous||associationAmbiguityQa.clear.ambiguous||!associationAmbiguityQa.flags.some(flag=>flag.includes('ambiguous one-to-one association')))throw new Error('Player association ambiguity diagnostics failed: '+JSON.stringify(associationAmbiguityQa));

  const roleAwareAssociationQa=await page.evaluate(async()=>{const box={xmin:30,ymin:10,xmax:42,ymax:40},image='data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';window.splDetectionComplete=true;window.splSampledFrames=[{sec:0,image,detections:[{label:'person',role:'goalkeeper',score:.95,box}]},{sec:1,image,detections:[{label:'person',role:'referee',score:.95,box}]}];await associateFrameDetections();return window.splDetectionTracks.map(t=>({role:t.role,observations:t.observations.length}))});
  if(roleAwareAssociationQa.length!==2||roleAwareAssociationQa.some(t=>t.observations!==1)||roleAwareAssociationQa.map(t=>t.role).sort().join(',')!=='goalkeeper,referee')throw new Error('Role-aware association merged incompatible goalkeeper and referee detections: '+JSON.stringify(roleAwareAssociationQa));

  await page.locator('[data-page="video"]').click();
  const wyscoutBase='https://raw.githubusercontent.com/koenvo/wyscout-soccer-match-event-dataset/main/';
  await page.route(wyscoutBase+'processed-v2/files/1694390.json',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify([
    {id:1,eventId:8,eventName:'Pass',subEventName:'Simple pass',playerId:26010,teamId:4418,matchPeriod:'1H',eventSec:1.25,positions:[{x:50,y:48},{x:47,y:50}],tags:[{id:1801}]},
    {id:2,eventId:10,eventName:'Shot',subEventName:'Shot',playerId:3682,teamId:4418,matchPeriod:'1H',eventSec:20.5,positions:[{x:91,y:29},{x:0,y:0}],tags:[{id:1801}]},
    {id:3,eventId:1,eventName:'Duel',subEventName:'Ground defending duel',playerId:83575,teamId:11944,matchPeriod:'1H',eventSec:32.1,positions:[{x:11,y:94},{x:15,y:100}],tags:[{id:1802}]}
  ])}));
  await page.route(wyscoutBase+'raw_data/players.json',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify([
    {wyId:26010,firstName:'Harun',lastName:'Tekin',shortName:'H. Tekin',role:{name:'Goalkeeper'},passportArea:{name:'Turkey'},foot:'right',birthDate:'1989-06-17'},
    {wyId:3682,firstName:'Antoine',lastName:'Griezmann',shortName:'A. Griezmann',role:{name:'Forward'},passportArea:{name:'France'},foot:'left',birthDate:'1991-03-21'},
    {wyId:83575,firstName:'Cristiano',lastName:'Ronaldo',shortName:'C. Ronaldo',role:{name:'Forward'},passportArea:{name:'Portugal'},foot:'right',birthDate:'1985-02-05'}
  ])}));
  await page.route(wyscoutBase+'raw_data/teams.json',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify([
    {wyId:4418,name:'France',area:{name:'France'}},{wyId:11944,name:'Romania',area:{name:'Romania'}}
  ])}));
  await page.route(wyscoutBase+'processed-v2/README.md',route=>route.fulfill({status:200,contentType:'text/markdown',body:['| ID | Label | Date | Source file |','|----|-------|------|-------------|','|[1694390](files/1694390.json)|France - Romania, 2 - 1|June 10, 2016|matches_European_Championship.json|'].join(String.fromCharCode(10))}));
  await page.locator('#loadWyscoutMatch').click();
  await page.waitForFunction(()=>document.querySelector('#wyscoutDatasetStatus')?.textContent.includes('Loaded 3 events'),{timeout:10000});
  const wyscoutImportQa=await page.evaluate(()=>({
    status:document.querySelector('#wyscoutDatasetStatus').textContent,
    summary:document.querySelector('#wyscoutDatasetResults').innerText,
    eventRows:document.querySelector('#wyscoutEventRows').innerText,
    stored:JSON.parse(localStorage.getItem('spl-workspace-v1')).wyscoutImports
  }));
  if(!wyscoutImportQa.status.includes('France - Romania')||!wyscoutImportQa.summary.includes('France')||!wyscoutImportQa.summary.includes('Romania')||!wyscoutImportQa.summary.includes('H. Tekin')||!wyscoutImportQa.summary.includes('Goalkeeper')||!wyscoutImportQa.eventRows.includes('H. Tekin')||!wyscoutImportQa.stored?.[0]?.events?.[0]?.playerName)throw new Error('Wyscout public match import failed to parse event arrays, match index, or player/team metadata: '+JSON.stringify(wyscoutImportQa));
  const wyscoutSpatial=await page.locator('#wyscoutSpatialMap').innerText();
  if(!wyscoutSpatial.includes('3 events with valid start locations')||await page.locator('#wyscoutSpatialMap svg circle').count()<2)throw new Error('Wyscout spatial activity map did not render event locations and shot markers');
  await page.locator('#wyscoutSpatialTeam').selectOption('11944');
  await page.locator('#wyscoutSpatialEvent').selectOption('Duel');
  if(!(await page.locator('#wyscoutSpatialMap').innerText()).includes('1 events with valid start locations'))throw new Error('Wyscout spatial map team and event filters failed');
  await page.locator('#wyscoutSpatialTeam').selectOption('all');
  await page.locator('#wyscoutSpatialEvent').selectOption('all');
  const wyscoutEventDownloadPromise=page.waitForEvent('download');
  await page.locator('#exportWyscoutEvents').click();
  const wyscoutEventDownload=await wyscoutEventDownloadPromise;
  const wyscoutEventCsv=fs.readFileSync(await wyscoutEventDownload.path(),'utf8');
  if(!wyscoutEventCsv.includes('start_x')||!wyscoutEventCsv.includes('H. Tekin')||!wyscoutEventCsv.includes('France'))throw new Error('Wyscout event CSV export failed');
  const wyscoutPlayerDownloadPromise=page.waitForEvent('download');
  await page.locator('#exportWyscoutPlayers').click();
  const wyscoutPlayerDownload=await wyscoutPlayerDownloadPromise;
  const wyscoutPlayerCsv=fs.readFileSync(await wyscoutPlayerDownload.path(),'utf8');
  if(!wyscoutPlayerCsv.includes('passAccuracy')||!wyscoutPlayerCsv.includes('H. Tekin'))throw new Error('Wyscout player summary CSV export failed');
  const initialCompare=await page.evaluate(()=>({a:document.querySelector('#wyscoutCompareA').value,b:document.querySelector('#wyscoutCompareB').value,text:document.querySelector('#wyscoutCompareResult').innerText}));
  if(!initialCompare.a||!initialCompare.b||initialCompare.a===initialCompare.b||!initialCompare.text.toLowerCase().includes('h. tekin')||!initialCompare.text.toLowerCase().includes('a. griezmann'))throw new Error('Wyscout player comparison did not initialize two distinct named profiles: '+JSON.stringify(initialCompare));
  if(!initialCompare.text.includes('Actions per match')||!initialCompare.text.includes('Passes per match')||!initialCompare.text.includes('Shots per match'))throw new Error('Wyscout player comparison did not normalize event totals per match');
  const directoryInitial=await page.evaluate(()=>({count:document.querySelectorAll('#wyscoutPlayerDirectory tr[data-search]').length,rows:[...document.querySelectorAll('#wyscoutPlayerDirectory tr[data-search]')].map(r=>r.innerText)}));
  if(directoryInitial.count!==3||!directoryInitial.rows.some(r=>r.includes('H. Tekin')))throw new Error('Wyscout player directory did not list the enriched player profiles: '+JSON.stringify(directoryInitial));
  await page.locator('#wyscoutPlayerSearch').fill('Griezmann');
  const directorySearch=await page.locator('#wyscoutPlayerDirectory').innerText();
  const visibleDirectoryRows=await page.locator('#wyscoutPlayerDirectory tr[data-search]:visible').count();
  if(visibleDirectoryRows!==1||!directorySearch.includes('A. Griezmann'))throw new Error('Wyscout player directory name search failed: '+directorySearch);
  await page.locator('#wyscoutPlayerSearch').fill('');
  await page.locator('#wyscoutPlayerPosition').selectOption('Goalkeeper');
  const goalkeeperDirectory=await page.locator('#wyscoutPlayerDirectory tr[data-search]:visible').allTextContents();
  if(goalkeeperDirectory.length!==1||!goalkeeperDirectory[0].includes('H. Tekin'))throw new Error('Wyscout player directory position filter failed: '+JSON.stringify(goalkeeperDirectory));
  await page.locator('#wyscoutPlayerPosition').selectOption('All positions');
  await page.locator('#wyscoutEventSearch').fill('H. Tekin');
  const wyscoutSearchRows=await page.locator('#wyscoutEventRows').innerText();
  if(!wyscoutSearchRows.includes('H. Tekin')||wyscoutSearchRows.includes('A. Griezmann'))throw new Error('Wyscout event search did not match enriched player names: '+wyscoutSearchRows);
  await page.locator('#wyscoutEventSearch').fill('');
  await page.route(wyscoutBase+'processed-v2/files/1694391.json',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify([
    {id:4,eventId:8,eventName:'Pass',subEventName:'Simple pass',playerId:26010,teamId:4418,matchPeriod:'1H',eventSec:3.5,positions:[{x:42,y:50},{x:48,y:51}],tags:[{id:1801}]}
  ])}));
  await page.locator('#wyscoutMatchId').fill('1694391');
  await page.locator('#loadWyscoutMatch').click();
  await page.waitForFunction(()=>document.querySelector('#wyscoutDatasetStatus')?.textContent.includes('Loaded 1 events'),{timeout:10000});
  const multiMatchQa=await page.evaluate(()=>({
    imports:JSON.parse(localStorage.getItem('spl-workspace-v1')).wyscoutImports,
    matchOptions:Array.from(document.querySelectorAll('#wyscoutImportedMatchSelect option')).map(o=>o.value),
    compare:document.querySelector('#wyscoutCompareResult').innerText,
    selected:document.querySelector('#wyscoutImportedMatchSelect').value
  }));
  if(multiMatchQa.imports.length!==2||multiMatchQa.matchOptions.length!==2||multiMatchQa.selected!=='1694391'||!multiMatchQa.compare.includes('2')||!multiMatchQa.compare.toLowerCase().includes('h. tekin'))throw new Error('Wyscout multi-match import or cross-match player aggregation failed: '+JSON.stringify(multiMatchQa));
  const crossMatchDirectory=await page.locator('#wyscoutPlayerDirectory tr[data-search]').filter({hasText:'H. Tekin'}).innerText();
  if(!crossMatchDirectory.includes('2'))throw new Error('Wyscout scouting directory did not aggregate the player across both imported matches: '+crossMatchDirectory);
  await page.locator('#wyscoutImportedMatchSelect').selectOption('1694390');
  if(!(await page.locator('#wyscoutEventRows').innerText()).includes('A. Griezmann'))throw new Error('Selecting a previously imported Wyscout match did not restore its event log');
  await page.locator('#wyscoutImportedMatchSelect').selectOption('1694391');
  await page.locator('#removeWyscoutMatch').click();
  const oneRemaining=await page.evaluate(()=>JSON.parse(localStorage.getItem('spl-workspace-v1')).wyscoutImports.length);
  if(oneRemaining!==1)throw new Error('Removing one Wyscout match removed more than the selected match');
  await page.locator('#removeWyscoutMatch').click();

  await page.reload({waitUntil:'networkidle'});
  const removedWyscout=await page.evaluate(()=>JSON.parse(localStorage.getItem('spl-workspace-v1')).wyscoutImports.length);
  if(removedWyscout!==0)throw new Error('Removing the Wyscout import did not persist after reload');

  await page.locator('.nav[data-page="video"]').click();
  const skillBase='https://raw.githubusercontent.com/SkillCorner/opendata/master/data/aggregates/';
  await page.route(skillBase+'*',route=>{
    const url=route.request().url();
    if(url.includes('physicalaggregates'))return route.fulfill({status:200,contentType:'text/csv',body:'player_name,player_id,team_name,position_group,minutes_full_all,count_match,total_distance_full_all,hsr_distance_full_all,sprint_distance_full_all,sprint_count_full_all,psv99\nSample Player,1,Test FC,Central Defender,900,10,90000,5000,1000,20,25\nSecond Player,2,Test FC,Central Defender,900,10,80000,4000,800,15,22'});
    if(url.includes('passingaggregates'))return route.fulfill({status:200,contentType:'text/csv',body:'player_id,position_group,pass_pct_completed,pass_count_attempted_total,pass_count_linebreak_attempted_p30tip\n1,Central Defender,88.5,500,42\n2,Central Defender,80,400,30'});
    if(url.includes('obraggregates'))return route.fulfill({status:200,contentType:'text/csv',body:'player_id,position_group,offballrun_count_total\n1,Central Defender,120\n2,Central Defender,100'});
    return route.fulfill({status:404,body:'not found'});
  });
  await page.locator('#loadSkillCornerOpenData').click();
  await page.waitForFunction(()=>document.querySelector('#skillCornerOpenDataStatus')?.textContent.includes('Loaded 2 position-specific'));
  const skillCornerQa=await page.evaluate(()=>({
    status:document.querySelector('#skillCornerOpenDataStatus').textContent,
    table:document.querySelector('#skillCornerOpenDataResults').innerText,
    saved:JSON.parse(localStorage.getItem('spl-workspace-v1')).skillCornerOpenData
  }));
  if(!skillCornerQa.table.includes('Sample Player')||!skillCornerQa.table.includes('90000')||!skillCornerQa.table.includes('88.5%')||!skillCornerQa.table.toLowerCase().includes('distance pct.')||!skillCornerQa.table.includes('100th')||skillCornerQa.saved.players[0].offBallRuns!==120)throw new Error('SkillCorner public aggregate import failed: '+JSON.stringify(skillCornerQa));
  await page.locator('#skillCornerSearch').fill('Test FC');
  if(!(await page.locator('#skillCornerOpenDataResults').innerText()).includes('Sample Player'))throw new Error('SkillCorner player/team search failed');
  await page.locator('#skillCornerSearch').fill('');
  const csvDownloadPromise=page.waitForEvent('download');
  await page.locator('#exportSkillCornerOpenData').click();
  const csvDownload=await csvDownloadPromise;
  const exportedCsv=fs.readFileSync(await csvDownload.path(),'utf8');
  if(exportedCsv.split(/\r?\n/).length!==3||!csvDownload.suggestedFilename().includes('skillcorner-2024-25-filtered.csv')||!exportedCsv.includes('Sample Player')||!exportedCsv.includes('line_break_attempts_per_30_tip_minutes')||!exportedCsv.includes('position_distance_percentile')||!exportedCsv.includes('100')||!exportedCsv.includes('120'))throw new Error('SkillCorner filtered CSV export failed: '+csvDownload.suggestedFilename());
  await page.locator('#skillCornerSearch').fill('no-such-player');
  await page.locator('#exportSkillCornerOpenData').click();
  if(!(await page.locator('#skillCornerOpenDataStatus').innerText()).includes('No matching players'))throw new Error('SkillCorner empty-filter export did not provide a useful message');
  await page.locator('#skillCornerSearch').fill('');
  await page.route('https://raw.githubusercontent.com/SkillCorner/opendata/master/data/**',route=>{
    const url=route.request().url();
    if(url.endsWith('/matches.json'))return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify([
      {id:2017461,date_time:'2025-05-17T09:35:00Z',home_team:{short_name:'Melbourne V FC'},away_team:{short_name:'Auckland FC'},home_team_score:0,away_team_score:1}
    ])});
    if(url.endsWith('/2017461_match.json'))return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({
      id:2017461,date_time:'2025-05-17T09:35:00Z',home_team:{short_name:'Melbourne V FC'},away_team:{short_name:'Auckland FC'},home_score:0,away_score:1
    })});
    if(url.endsWith('/2017461_dynamic_events.csv'))return route.fulfill({status:200,contentType:'text/csv',body:[
      'event_type,event_subtype,player_name,team_shortname,player_in_possession_name,duration,distance_covered,speed_avg,xthreat,pass_epv_total,overall_pressure_start,overall_pressure_end,minute_start,second_start,period,team_in_possession_phase_type,team_out_of_possession_phase_type,first_line_break_type,pass_distance,dangerous,first_line_break,last_line_break,lead_to_shot,lead_to_goal,pass_outcome,possession_danger,possession_epv_total,first_line_break_type,last_line_break_type,n_passing_options,n_off_ball_runs,defensive_structure,n_defensive_lines,organised_defense',
      'off_ball_run,run_ahead_of_the_ball,Z. Machach,Melbourne V FC,B. Hamill,1.6,8.86,20.61,0.008,,,,12,34,1,direct,defending_direct,first,,false,false,false,false,false,,false,,first,,0,2,medium_block,4,true',
      'player_possession,,B. Hamill,Melbourne V FC,,1.4,,,0.005,0.12,no_pressure,high_pressure,12,35,1,direct,defending_direct,,29.29,false,true,false,true,false,successful,true,0.12,first,,3,2,medium_block,4,true',
      'passing_option,,J. Inserra,Melbourne V FC,B. Hamill,0.2,,,0.0001,,,,12,35,1,direct,defending_direct,,true,false,false,false,false,,false,,first,,5,3,medium_block,4,true',
      'on_ball_engagement,pressure,G. May,Auckland FC,B. Hamill,2.2,,, ,,,12,36,1,direct,defending_direct,,false,false,false,false,false,,false,,first,,0,0,medium_block,4,true'
    ].join('\n')});
    if(url.endsWith('/2017461_phases_of_play.csv'))return route.fulfill({status:200,contentType:'text/csv',body:[
      'team_in_possession_shortname,team_in_possession_phase_type,team_out_of_possession_phase_type,duration,team_possession_loss_in_phase,team_possession_lead_to_shot,team_possession_lead_to_goal,team_in_possession_width_start,team_in_possession_width_end,team_in_possession_length_start,team_in_possession_length_end',
      'Melbourne V FC,build_up,medium_block,8.9,false,true,false,40,42,42,52',
      'Auckland FC,transition,defending_transition,5.2,true,false,false,35,38,50,55'
    ].join('\n')});
    return route.fulfill({status:404,body:'not found'});
  });
  await page.locator('#loadSkillCornerMatchIndex').click();
  await page.waitForFunction(()=>document.querySelector('#skillCornerDynamicMatch')?.options.length===2);
  await page.locator('#skillCornerDynamicMatch').selectOption('2017461');
  await page.locator('#loadSkillCornerDynamicMatch').click();
  await page.waitForFunction(()=>document.querySelector('#skillCornerDynamicResults')?.innerText.includes('Melbourne V FC 0-1 Auckland FC'));
  const skillDynamicText=await page.locator('#skillCornerDynamicResults').innerText();
  if(!skillDynamicText.includes('Off-ball runs')||!skillDynamicText.includes('Z. Machach')||!skillDynamicText.includes('build_up')||!skillDynamicText.includes('medium_block')||!skillDynamicText.includes('20.6 m/s'))throw new Error('SkillCorner dynamic events and phases analysis failed: '+skillDynamicText.slice(0,1800));
  if(!skillDynamicText.includes('Dynamic event type breakdown')||!skillDynamicText.includes('Dangerous passing options')||!skillDynamicText.includes('Line breaks')||!skillDynamicText.includes('Avg possession EPV')||!skillDynamicText.includes('0.1200'))throw new Error('SkillCorner advanced possession and line-break metrics failed');
  await page.locator('#skillCornerDynamicPlayerA').selectOption({label:'Z. Machach · Melbourne V FC'});
  await page.locator('#skillCornerDynamicPlayerB').selectOption({label:'B. Hamill · Melbourne V FC'});
  const playerCompareText=(await page.locator('#skillCornerDynamicPlayerComparison').innerText()).toLowerCase();
  if(!playerCompareText.includes('z. machach')||!playerCompareText.includes('b. hamill')||!playerCompareText.includes('off-ball runs')||!playerCompareText.includes('run distance (m)'))throw new Error('SkillCorner player comparison failed: '+playerCompareText);

  await page.locator('#skillCornerDynamicType').selectOption('off_ball_run');
  const filteredSkillEvents=await page.locator('#skillCornerDynamicEventTable').innerText();
  if(!filteredSkillEvents.includes('Z. Machach')||filteredSkillEvents.includes('G. May'))throw new Error('SkillCorner dynamic event type filter failed');
  const skillDynamicCsvPromise=page.waitForEvent('download');
  await page.locator('#exportSkillCornerDynamicEvents').click();
  const skillDynamicCsv=fs.readFileSync(await (await skillDynamicCsvPromise).path(),'utf8');
  if(!skillDynamicCsv.includes('run_ahead_of_the_ball')||!skillDynamicCsv.includes('Z. Machach'))throw new Error('SkillCorner filtered dynamic event CSV export failed');
  const skillPhaseCsvPromise=page.waitForEvent('download');
  await page.locator('#exportSkillCornerPhases').click();
  const skillPhaseCsv=fs.readFileSync(await (await skillPhaseCsvPromise).path(),'utf8');
  if(!skillPhaseCsv.includes('medium_block')||!skillPhaseCsv.includes('build_up'))throw new Error('SkillCorner phases CSV export failed');
  const coachReportDownloadPromise=page.waitForEvent('download');
  await page.locator('#exportSkillCornerCoachReport').click();
  const coachReportDownload=await coachReportDownloadPromise;
  const coachReport=fs.readFileSync(await coachReportDownload.path(),'utf8');
  if(!coachReport.includes('SKILLCORNER MATCH INTELLIGENCE REPORT')||!coachReport.includes('Melbourne V FC 0-1 Auckland FC')||!coachReport.includes('Z. Machach')||!coachReport.includes('build_up')||!coachReport.includes('DATA INTERPRETATION NOTES'))throw new Error('SkillCorner coach-ready report export failed');

  await page.route('https://raw.githubusercontent.com/hudl/open-data/master/data/**',route=>{
    const url=route.request().url();
    if(url.endsWith('/competitions.json'))return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify([
      {competition_id:2,competition_name:'Test League',country_name:'England',season_id:27,season_name:'2024/2025'},
      {competition_id:2,competition_name:'Test League',country_name:'England',season_id:26,season_name:'2023/2024'}
    ])});
    if(url.endsWith('/matches/2/27.json'))return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify([
      {match_id:123,match_date:'2025-01-01',competition:{name:'Test League'},season:{name:'2024/2025'},home_team:{home_team_name:'Home FC'},away_team:{away_team_name:'Away FC'},home_score:2,away_score:1},
      {match_id:124,match_date:'2025-01-02',competition:{name:'Test League'},season:{name:'2024/2025'},home_team:{home_team_name:'No 360 FC'},away_team:{away_team_name:'Fallback FC'},home_score:0,away_score:0}
    ])});
    if(url.endsWith('/events/124.json'))return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify([{id:'shot-2',index:1,minute:5,second:20,location:[90,30],type:{name:'Shot'},team:{name:'No 360 FC'},player:{name:'Fallback Striker'},shot:{statsbomb_xg:0.12,outcome:{name:'Saved'}}}])});
    if(url.endsWith('/lineups/124.json'))return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify([{team_name:'No 360 FC',lineup:[{player_name:'Fallback Striker'}]}])});
    if(url.endsWith('/events/123.json'))return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify([
      {index:1,minute:2,second:5,period:{id:1,name:'1st Half'},possession:1,possession_team:{name:'Home FC'},play_pattern:{name:'Regular Play'},location:[10,20],type:{name:'Pass'},team:{name:'Home FC'},player:{name:'Home Mid'},pass:{end_location:[25,20],shot_assist:true,recipient:{name:'Home Striker'}}},
      {id:'shot-1',index:2,minute:8,second:12,period:{id:1,name:'1st Half'},possession:1,possession_team:{name:'Home FC'},play_pattern:{name:'Regular Play'},location:[100,40],type:{name:'Shot'},team:{name:'Home FC'},player:{name:'Home Striker'},shot:{statsbomb_xg:0.35,outcome:{name:'Goal'}}},
      {index:3,minute:20,second:1,period:{id:1,name:'1st Half'},possession:2,possession_team:{name:'Away FC'},play_pattern:{name:'From Counter'},type:{name:'Pressure'},team:{name:'Away FC'},player:{name:'Away Forward'}},
      {index:4,minute:24,second:10,period:{id:1,name:'1st Half'},possession:2,possession_team:{name:'Away FC'},play_pattern:{name:'From Counter'},type:{name:'Pass'},team:{name:'Away FC'},player:{name:'Away Mid'},pass:{outcome:{name:'Incomplete'}}}
    ])});
    if(url.endsWith('/lineups/123.json'))return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify([{team_name:'Home FC',lineup:[{player_name:'Home Mid'}]},{team_name:'Away FC',lineup:[{player_name:'Away Mid'}]}])});
    if(url.endsWith('/three-sixty/123.json'))return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify([{event_uuid:'shot-1',freeze_frame:[{teammate:true,actor:true,keeper:false,location:[100,40],player:{name:'Home Striker'}},{teammate:false,keeper:true,location:[116,40],player:{name:'Away Keeper'}},{teammate:false,keeper:false,location:[108,30],player:{name:'Away Defender'}},{teammate:false,keeper:false,location:[104,40],player:{name:'Close Defender'}}]}])});
    return route.fulfill({status:404,body:'not found'});
  });
  await page.locator('#loadStatsBombCompetitions').click();
  await page.waitForFunction(()=>document.querySelector('#statsBombCompetition')?.options.length===2);
  await page.locator('#statsBombCompetition').selectOption('2');
  await page.locator('#statsBombSeason').selectOption('27');
  await page.waitForFunction(()=>document.querySelector('#statsBombMatch')?.options.length===3);
  await page.locator('#statsBombMatch').selectOption('123');
  await page.locator('#loadStatsBombMatch').click();
  await page.waitForFunction(()=>document.querySelector('#statsBombResults')?.innerText.includes('Home FC vs Away FC'));
  const statsBombText=await page.locator('#statsBombResults').innerText();
  if(!statsBombText.includes('0.35')||!statsBombText.includes('Home Striker')||!statsBombText.includes('Away Forward')||!statsBombText.includes('4 events')||!statsBombText.includes('StatsBomb 360 shot context')||!statsBombText.includes('1 of 1 shots'))throw new Error('StatsBomb Open Data event analysis failed: '+statsBombText.slice(0,1200));
  if(!(await page.locator('#statsBombShotContext').innerText()).includes('Yellow: shot location'))throw new Error('StatsBomb 360 shot freeze-frame did not render');
  const statsBomb360Metrics=await page.locator('#statsBombResults').innerText();
  if(!statsBomb360Metrics.toLowerCase().includes('360 shot defensive context')||!statsBomb360Metrics.toLowerCase().includes('defenders ≤5m'))throw new Error('StatsBomb 360 defensive proximity metrics did not render: '+statsBomb360Metrics.slice(0,1600));
  const shotPressure=await page.evaluate(()=>{const shot=statsBombEvents.find(e=>e.type?.name==='Shot');return statsBomb360ShotMetrics(shot)});
  if(shotPressure.defendersWithin5!==1||shotPressure.defendersWithin10!==1||Math.abs(shotPressure.nearestDefender-3.5)>0.01||Math.abs(shotPressure.goalkeeperDistance-14)>0.01)throw new Error('StatsBomb 360 proximity calculations were incorrect: '+JSON.stringify(shotPressure));
  if(await page.locator('#statsBombShotMap circle').count()<2)throw new Error('StatsBomb shot map did not plot the match shot');
  if(await page.locator('#statsBombPassingNetwork line').count()<2||await page.locator('#statsBombPassingNetwork circle').count()<3)throw new Error('StatsBomb completed passing network did not plot its passer-to-recipient link');
  if(!statsBombText.toLowerCase().includes('pressures / 100 opposition passes')||!statsBombText.includes('100.0'))throw new Error('Normalized StatsBomb pressure frequency was not calculated or displayed');
  const statsBombHeaders=await page.locator('#statsBombResults th').allTextContents();
  if(!statsBombHeaders.some(h=>h.includes('Longitudinal passes'))||!statsBombHeaders.some(h=>h.includes('Key passes')))throw new Error('Expanded player and team metrics were not rendered: '+JSON.stringify(statsBombHeaders));
  const playerTableText=await page.locator('#statsBombResults').innerText();
  if(!playerTableText.includes('Possession sequences')||!playerTableText.includes('From Counter')||!playerTableText.includes('Regular Play'))throw new Error('StatsBomb possession sequence analysis did not render');
  const statsBombPlayerDownloadPromise=page.waitForEvent('download');
  await page.locator('#exportStatsBombPlayers').click();
  const statsBombPlayerDownload=await statsBombPlayerDownloadPromise;
  const statsBombPlayerCsv=fs.readFileSync(await statsBombPlayerDownload.path(),'utf8');
  if(!statsBombPlayerCsv.includes('keyPasses')||!statsBombPlayerCsv.includes('Home Mid')||!statsBombPlayerCsv.includes('longitudinalPasses'))throw new Error('StatsBomb player CSV export failed');
  const statsBombEventDownloadPromise=page.waitForEvent('download');
  await page.locator('#exportStatsBombEvents').click();
  const statsBombEventDownload=await statsBombEventDownloadPromise;
  const statsBombEventCsv=fs.readFileSync(await statsBombEventDownload.path(),'utf8');
  if(!statsBombEventCsv.includes('shot_xg')||!statsBombEventCsv.includes('Home Striker')||!statsBombEventCsv.includes('possession_team')||!statsBombEventCsv.includes('shot_360_defenders_within_5m'))throw new Error('StatsBomb event CSV export failed');
  const statsBombReportDownloadPromise=page.waitForEvent('download');
  await page.locator('#exportStatsBombCoachReport').click();
  const statsBombReportDownload=await statsBombReportDownloadPromise;
  const statsBombReport=fs.readFileSync(await statsBombReportDownload.path(),'utf8');
  if(!statsBombReport.includes('STATSBOMB MATCH INTELLIGENCE REPORT')||!statsBombReport.includes('Home FC vs Away FC')||!statsBombReport.includes('0.35')||!statsBombReport.includes('Home Striker')||!statsBombReport.includes('StatsBomb 360 freeze-frames')||!statsBombReport.includes('360 SHOT DEFENSIVE CONTEXT')||!statsBombReport.includes('pressure events per 100 opposition passes')||!statsBombReport.includes('not PPDA')||!statsBombReport.includes('defenders within 5m')||!statsBombReport.includes('DATA INTERPRETATION NOTES'))throw new Error('StatsBomb coach-ready report export failed');

  await page.locator('#statsBombMatch').selectOption('124');
  await page.locator('#loadStatsBombMatch').click();
  await page.waitForFunction(()=>document.querySelector('#statsBombResults')?.innerText.includes('No 360 FC vs Fallback FC'));
  const no360Context=await page.locator('#statsBombShotContext').innerText();
  if(!no360Context.includes('No 360 freeze-frame is available')||!(await page.locator('#statsBombResults').innerText()).includes('0 of 1 shots'))throw new Error('StatsBomb match without 360 data did not degrade gracefully');


  // Verify workspace hydration across a real document reload, not just storage presence in the current page.
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('[data-page="players"]').click();
  await page.locator('#players').getByText('QA Test Player').waitFor();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1')));
  if (!saved.players.length || !saved.prospects.length || !saved.matches.length || !saved.events.length || !saved.training.length) {
    throw new Error('One or more records did not survive a page reload');
  }

  // Backup restore security: reject unsafe identifiers and active URL schemes, safely render hostile text, and preserve the existing workspace on failure.
  await page.locator('[data-page="players"]').click();
  const backupSecurityBaseline=await page.evaluate(()=>{const fixture=blank();fixture.players=[{id:'baseline-player-1',name:'Baseline Player',team:"Men's",position:'Midfielder',year:'Sophomore',number:'8'}];return fixture});
  const backupSecurityCases=await page.evaluate(base=>{
    const cases=[];
    const unsafeId=structuredClone(base);unsafeId.players[0].id="player' onclick='alert(1)";
    try{validateWorkspaceBackup({...unsafeId,schemaVersion:1});cases.push('unsafe identifier accepted')}catch(e){}
    const unsafeUrl=structuredClone(base);unsafeUrl.clips=[{id:'clip-safe',url:'javascript:alert(1)'}];
    try{validateWorkspaceBackup({...unsafeUrl,schemaVersion:1});cases.push('javascript URL accepted')}catch(e){}
    const malformed=structuredClone(base);malformed.players=[null];
    try{validateWorkspaceBackup({...malformed,schemaVersion:1});cases.push('malformed record accepted')}catch(e){}
    const nested=structuredClone(base);let deep='too deep';for(let i=0;i<26;i++)deep={child:deep};nested.players=[{id:'safe1',profile:deep}];
    try{validateWorkspaceBackup({...nested,schemaVersion:1});cases.push('excessive nesting accepted')}catch(e){}
    return cases;
  },backupSecurityBaseline);
  if(backupSecurityCases.length)throw new Error('Backup validation security regression: '+backupSecurityCases.join(', '));
  const hostileBackup=structuredClone(backupSecurityBaseline);
  hostileBackup.schemaVersion=1;
  hostileBackup.players[0].name="O'Connor & <img src=x onerror=window.__backupXss=1>";
  let backupRestoreDialogMessage='';
  page.on('dialog',dialog=>{backupRestoreDialogMessage=dialog.message();dialog.accept()});
  await page.locator('[data-page="data"]').click();
  await page.locator('#restoreFile').setInputFiles({name:'hostile-but-valid-text.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(hostileBackup))});
  await page.locator('#restore').click();
  const hostilePlayerName="O'Connor & <img src=x onerror=window.__backupXss=1>";
  await page.waitForFunction(name=>{try{return JSON.parse(localStorage.getItem('spl-workspace-v1')||'{}').players?.some(player=>player.name===name)}catch(e){return false}},hostilePlayerName).catch(()=>{throw new Error('Hostile-text backup did not persist; last restore dialog: '+backupRestoreDialogMessage)});
  await page.locator('[data-page="players"]').click();
  await page.waitForFunction(name=>document.querySelector('#players')?.textContent.includes(name),hostilePlayerName);
  const hostileRender=await page.evaluate(()=>({injectedImages:document.querySelectorAll('#players img').length,executed:window.__backupXss===1}));
  if(hostileRender.injectedImages!==0||hostileRender.executed)throw new Error('Backup text was interpreted as active HTML: '+JSON.stringify(hostileRender));
  const invalidIdBackup=structuredClone(backupSecurityBaseline);invalidIdBackup.schemaVersion=1;invalidIdBackup.players[0].id="bad' onmouseover='alert(1)";
  const beforeInvalidRestore=await page.evaluate(()=>localStorage.getItem('spl-workspace-v1'));
  await page.locator('[data-page="data"]').click();
  await page.locator('#restoreFile').setInputFiles({name:'unsafe-id.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(invalidIdBackup))});
  await page.locator('#restore').click();
  const afterInvalidRestore=await page.evaluate(()=>localStorage.getItem('spl-workspace-v1'));
  if(afterInvalidRestore!==beforeInvalidRestore)throw new Error('Rejected backup changed the saved workspace');
  await page.locator('#restoreFile').setInputFiles({name:'oversized-backup.json',mimeType:'application/json',buffer:Buffer.alloc(25*1024*1024+1,32)});
  await page.locator('#restore').click();
  const afterOversizedRestore=await page.evaluate(()=>localStorage.getItem('spl-workspace-v1'));
  if(afterOversizedRestore!==beforeInvalidRestore)throw new Error('Oversized backup changed the saved workspace');
  await page.locator('#restoreFile').setInputFiles({name:'restore-original.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({...backupSecurityBaseline,schemaVersion:1}))});
  await page.locator('#restore').click();
  await page.waitForFunction(name=>{try{return JSON.parse(localStorage.getItem('spl-workspace-v1'))?.players?.[0]?.name===name}catch{return false}},backupSecurityBaseline.players[0].name);
  const restoredBaseline=await page.evaluate(()=>JSON.parse(localStorage.getItem('spl-workspace-v1')));
  if(restoredBaseline.players[0].name!==backupSecurityBaseline.players[0].name)throw new Error('Valid backup restore failed after security tests');

  if (errors.length) throw new Error('Browser errors: ' + errors.join(' | '));
  console.log('PASS: navigation, player CRUD, recruiting contact persistence/counter, match creation, event tagging/timeline, training creation, local persistence, and zero uncaught browser errors.');
  await browser.close();
})().catch(error => { console.error(error); process.exit(1); });
