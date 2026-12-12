(function(root,factory){const api=factory();if(typeof module!=='undefined'&&module.exports)module.exports=api;root.SPLPlayerPerformance=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  const DOMAINS=['technical','tactical','attacking','defending','physical','mental'];
  const LABELS={technical:'Technical',tactical:'Tactical',attacking:'Attacking',defending:'Defending',physical:'Physical',mental:'Mental'};
  const WEIGHTS={
    goalkeeper:{technical:.12,tactical:.18,attacking:.02,defending:.25,physical:.15,mental:.28},
    centreback:{technical:.12,tactical:.18,attacking:.05,defending:.30,physical:.15,mental:.20},
    fullback:{technical:.16,tactical:.16,attacking:.17,defending:.20,physical:.17,mental:.14},
    midfielder:{technical:.18,tactical:.24,attacking:.14,defending:.16,physical:.12,mental:.16},
    winger:{technical:.18,tactical:.12,attacking:.27,defending:.10,physical:.18,mental:.15},
    striker:{technical:.16,tactical:.13,attacking:.32,defending:.08,physical:.16,mental:.15}
  };
  const ROLE_LABELS={goalkeeper:'Goalkeeper',centreback:'Centre back',fullback:'Fullback / wingback',midfielder:'Midfielder',winger:'Winger',striker:'Striker'};
  function clampScore(value){const n=Number(value);if(!Number.isFinite(n)||n<1||n>10)throw new Error('Each performance domain must be a number from 1 to 10.');return n;}
  function evaluate(input){
    if(!input||!WEIGHTS[input.role])throw new Error('Choose a supported playing role.');
    const ratings=input.ratings||{},missing=DOMAINS.filter(k=>ratings[k]===undefined||ratings[k]===null||ratings[k]==='');
    if(missing.length)throw new Error('Complete all six performance domains before calculating a match rating.');
    const normalized={};DOMAINS.forEach(k=>normalized[k]=clampScore(ratings[k]));
    const weights=WEIGHTS[input.role];
    const score=DOMAINS.reduce((sum,k)=>sum+normalized[k]*weights[k],0);
    const ranked=DOMAINS.map(k=>({key:k,label:LABELS[k],score:normalized[k],weight:weights[k]})).sort((a,b)=>b.score-a.score);
    const strengths=ranked.slice(0,2),development=ranked.slice(-2).reverse();
    return {rating:Number(score.toFixed(1)),ratings:normalized,weights:{...weights},ranked,strengths,development,role:input.role,roleLabel:ROLE_LABELS[input.role],confidence:'Coach-entered ratings across all six domains; not independently verified by video or tracking data.'};
  }
  function statCount(value){
    if((typeof value!=='number'&&typeof value!=='string')||(typeof value==='string'&&!/^\d+(?:\.0+)?$/.test(value.trim())))return null;
    const n=Number(value);return Number.isSafeInteger(n)&&n>=0?n:null;
  }
  function validateStats(stats){
    if(!stats||typeof stats!=='object'||Array.isArray(stats))throw new Error('Match statistics must be an object.');
    const keys=['goals','assists','shotsOnTarget','chancesCreated','passesCompleted','passesAttempted','duelsWon','duelsAttempted','recoveries','interceptions','saves'];
    keys.forEach(k=>{const v=stats[k];if(v!==undefined&&v!==null&&statCount(v)===null)throw new Error('Match statistics must be non-negative whole numbers.');});
    if(stats.passesCompleted!=null&&stats.passesAttempted!=null&&Number(stats.passesCompleted)>Number(stats.passesAttempted))throw new Error('Completed passes cannot exceed attempted passes.');
    if(stats.duelsWon!=null&&stats.duelsAttempted!=null&&Number(stats.duelsWon)>Number(stats.duelsAttempted))throw new Error('Duels won cannot exceed duels attempted.');
    return true;
  }
  function statSummary(stats={}){
    stats=stats||{};
    const num=k=>statCount(stats[k]);
    const pairs=[['Pass completion','passesCompleted','passesAttempted'],['Duels won','duelsWon','duelsAttempted']];
    const rates=pairs.map(([label,a,b])=>{const x=num(a),y=num(b);return {label,value:x!==null&&y>0&&x<=y?Number((100*x/y).toFixed(1)):null,denominator:y};});
    return {goals:num('goals'),assists:num('assists'),shotsOnTarget:num('shotsOnTarget'),chancesCreated:num('chancesCreated'),recoveries:num('recoveries'),interceptions:num('interceptions'),saves:num('saves'),rates};
  }
  function validateRecord(record){
    if(!record||record.type!=='spl-player-match-performance'||record.version!==1||typeof record.playerName!=='string'||!record.playerName.trim())throw new Error('Invalid player performance record.');
    const expected=evaluate({role:record.role,ratings:record.ratings});
    if(!record.evaluation||!Number.isFinite(Number(record.evaluation.rating))||Number(record.evaluation.rating)!==expected.rating)throw new Error('Stored match rating does not match the supplied domain ratings.');
    if(typeof record.opponent!=='string'||!record.opponent.trim()||typeof record.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(record.date))throw new Error('Match details are missing or invalid.');
    const parts=record.date.split('-').map(Number),calendarDate=new Date(Date.UTC(parts[0],parts[1]-1,parts[2]));
    if(calendarDate.getUTCFullYear()!==parts[0]||calendarDate.getUTCMonth()!==parts[1]-1||calendarDate.getUTCDate()!==parts[2])throw new Error('Match date is not a valid calendar date.');
    if(record.playerId!==undefined&&record.playerId!==null&&typeof record.playerId!=='string')throw new Error('Player link is invalid.');
    if(record.stats!==undefined&&record.stats!==null)validateStats(record.stats);
    if(record.evidenceNotes!==undefined&&(typeof record.evidenceNotes!=='string'||record.evidenceNotes.length>3000))throw new Error('Evidence notes must be text no longer than 3000 characters.');
    return true;
  }
  return {DOMAINS,LABELS,WEIGHTS,ROLE_LABELS,evaluate,statSummary,validateStats,validateRecord};
});