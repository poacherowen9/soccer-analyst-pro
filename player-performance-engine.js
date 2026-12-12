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
  const INDICATORS={
    goalkeeper:{
      technical:['Handling of shots','Distribution technique'],
      tactical:['Starting position','Distribution decisions'],
      attacking:['Initiating attacks','Support as a passing option'],
      defending:['Shot-stopping','Claiming or clearing crosses'],
      physical:['Movement to cover goal','Recovery after a save'],
      mental:['Communication with defenders','Composure after a setback']
    },
    centreback:{
      technical:['Passing under pressure','First touch in build-up'],
      tactical:['Covering defensive space','Positioning in the defensive line'],
      attacking:['Progressive passing','Threat at attacking set pieces'],
      defending:['Defending individual duels','Interceptions and clearances'],
      physical:['Recovery runs','Contesting aerial balls'],
      mental:['Communication in the defensive line','Composure under pressure']
    },
    fullback:{
      technical:['Receiving under pressure','Passing and crossing technique'],
      tactical:['Positioning in wide areas','Decisions in transition'],
      attacking:['Supporting runs','Delivery into attacking areas'],
      defending:['Defending wide duels','Covering space behind teammates'],
      physical:['Recovery runs','Repeated support runs'],
      mental:['Communication with wide teammates','Response after losing possession']
    },
    midfielder:{
      technical:['Receiving and first touch','Passing under pressure'],
      tactical:['Scanning before receiving','Positioning to support play'],
      attacking:['Progressive passing','Supporting attacks off the ball'],
      defending:['Covering passing lanes','Pressing and ball recovery'],
      physical:['Movement to offer support','Recovery runs'],
      mental:['Communication with teammates','Composure under pressure']
    },
    winger:{
      technical:['Ball control in wide areas','Passing and crossing technique'],
      tactical:['Positioning to create width','Decisions when receiving'],
      attacking:['Attacking individual duels','Runs into scoring or crossing areas'],
      defending:['Pressing opposition build-up','Tracking opposing wide players'],
      physical:['Acceleration into space','Repeated attacking and recovery runs'],
      mental:['Communication with teammates','Response after an unsuccessful action']
    },
    striker:{
      technical:['First touch under pressure','Finishing technique'],
      tactical:['Movement to create space','Decisions when linking play'],
      attacking:['Runs behind the defence','Finishing opportunities'],
      defending:['Pressing opposition defenders','Screening passing lanes'],
      physical:['Contesting physical duels','Repeated runs into space'],
      mental:['Communication with teammates','Response after a missed chance']
    }
  };
  function clampScore(value){const n=Number(value);if(!Number.isFinite(n)||n<1||n>10)throw new Error('Each performance domain must be a number from 1 to 10.');return n;}
  function evaluateIndicators(role,observations){
    if(!WEIGHTS[role])throw new Error('Choose a supported playing role.');
    if(!observations||typeof observations!=='object'||Array.isArray(observations))throw new Error('Indicator observations must be an object.');
    const keys=DOMAINS.flatMap(k=>INDICATORS[role][k].map((_,i)=>k+(i+1)));
    if(Object.keys(observations).some(k=>!keys.includes(k)))throw new Error('Unknown indicator for the selected role.');
    const ratings={},coverage={observed:0,total:keys.length,domains:{}};
    DOMAINS.forEach(k=>{
      const values=INDICATORS[role][k].map((_,i)=>observations[k+(i+1)]).filter(v=>v!==undefined&&v!==null&&v!=='').map(clampScore);
      coverage.domains[k]={observed:values.length,total:INDICATORS[role][k].length};
      coverage.observed+=values.length;
      ratings[k]=values.length?values.reduce((a,b)=>a+b,0)/values.length:null;
    });
    if(!coverage.observed)throw new Error('Rate at least one observed indicator before calculating a match rating.');
    const weights=WEIGHTS[role],available=DOMAINS.filter(k=>ratings[k]!==null),weightTotal=available.reduce((sum,k)=>sum+weights[k],0);
    const effectiveWeights=Object.fromEntries(DOMAINS.map(k=>[k,ratings[k]===null?null:weights[k]/weightTotal]));
    const sufficient=coverage.observed>=6&&available.length>=3;
    const rawRating=available.reduce((sum,k)=>sum+ratings[k]*weights[k],0)/weightTotal;
    const rating=sufficient?Number(rawRating.toFixed(1)):null;
    const ranked=available.map(k=>({key:k,label:LABELS[k],score:ratings[k],weight:weights[k],baselineWeight:weights[k],effectiveWeight:effectiveWeights[k]})).sort((a,b)=>b.score-a.score);
    const strengthCount=Math.min(2,Math.ceil(ranked.length/2));
    return {rating, status:sufficient?'provisional':'insufficient_evidence', minimumEvidence:{indicators:6,domains:3}, ratings,weights:{...weights},effectiveWeights,ranked,strengths:ranked.slice(0,strengthCount),development:ranked.slice(Math.max(strengthCount,ranked.length-2)).reverse(),role,roleLabel:ROLE_LABELS[role],coverage,confidence:'A rating is provisional and requires at least 6 of 12 indicators across at least 3 of 6 domains. Coverage describes observed indicators, not accuracy or reliability; coach ratings are subjective and not independently verified.'};
  }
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
  function statSummary(stats={}){
    const num=k=>{if(stats[k]===null||stats[k]===undefined||stats[k]==='')return null;const v=Number(stats[k]);return Number.isFinite(v)&&v>=0?v:null;};
    const pairs=[['Pass completion','passesCompleted','passesAttempted'],['Duels won','duelsWon','duelsAttempted']];
    const rates=pairs.map(([label,a,b])=>{const x=num(a),y=num(b);return {label,value:x!==null&&y>0?Number((100*x/y).toFixed(1)):null,denominator:y};});
    return {goals:num('goals'),assists:num('assists'),shotsOnTarget:num('shotsOnTarget'),chancesCreated:num('chancesCreated'),recoveries:num('recoveries'),interceptions:num('interceptions'),saves:num('saves'),rates};
  }
  function sameData(a,b){
    if(a===b)return true;
    if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
    const ak=Object.keys(a).sort(),bk=Object.keys(b).sort();
    return ak.length===bk.length&&ak.every((key,i)=>key===bk[i]&&sameData(a[key],b[key]));
  }
  function validateRecord(record){
    if(!record||record.type!=='spl-player-match-performance'||record.version!==1||typeof record.playerName!=='string'||!record.playerName.trim())throw new Error('Invalid player performance record.');
    const expected=record.indicators===undefined?evaluate({role:record.role,ratings:record.ratings}):evaluateIndicators(record.role,record.indicators);
    if(record.indicators!==undefined&&(!record.ratings||DOMAINS.some(k=>record.ratings[k]!==expected.ratings[k])))throw new Error('Stored domain ratings do not match the indicator observations.');
    if(record.indicatorEvidence!==undefined){
      if(record.indicators===undefined||!record.indicatorEvidence||typeof record.indicatorEvidence!=='object'||Array.isArray(record.indicatorEvidence))throw new Error('Indicator evidence must be an object associated with indicator observations.');
      const keys=DOMAINS.flatMap(k=>INDICATORS[record.role][k].map((_,i)=>k+(i+1)));
      if(Object.entries(record.indicatorEvidence).some(([k,v])=>!keys.includes(k)||typeof v!=='string'||v.length>500))throw new Error('Indicator evidence must contain known indicators and text no longer than 500 characters.');
    }
    if(!record.evaluation)throw new Error('Stored match rating does not match the supplied domain ratings.');
    const available=record.indicators===undefined?[]:DOMAINS.filter(k=>expected.ratings[k]!==null),weightTotal=available.reduce((sum,k)=>sum+expected.weights[k],0),legacyRating=available.length?Number((available.reduce((sum,k)=>sum+expected.ratings[k]*expected.weights[k],0)/weightTotal).toFixed(1)):null;
    const legacyIndicatorRecord=record.indicators!==undefined&&record.evaluation.status===undefined&&Number.isFinite(Number(record.evaluation.rating))&&Number(record.evaluation.rating)===legacyRating;
    if(expected.rating===null){if(record.evaluation.rating!==null&&!legacyIndicatorRecord||record.evaluation.rating===null&&record.evaluation.status!=='insufficient_evidence'&&!legacyIndicatorRecord)throw new Error('Insufficient-evidence records must not contain a numeric match rating.');}
    else if(!Number.isFinite(Number(record.evaluation.rating))||Number(record.evaluation.rating)!==expected.rating)throw new Error('Stored match rating does not match the supplied domain ratings.');
    if(expected.status&&record.evaluation.status!==expected.status&&!legacyIndicatorRecord)throw new Error('Stored evidence status does not match the supplied observations.');
    const derivedFields=record.indicators===undefined
      ?['ratings','weights','ranked','strengths','development','role','roleLabel','confidence']
      :['ratings','weights','effectiveWeights','ranked','strengths','development','role','roleLabel','coverage','minimumEvidence','confidence'];
    if(!legacyIndicatorRecord&&derivedFields.some(key=>!sameData(record.evaluation[key],expected[key])))throw new Error('Stored evaluation details do not match the supplied observations.');
    if(typeof record.opponent!=='string'||!record.opponent.trim()||typeof record.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(record.date))throw new Error('Match details are missing or invalid.');
    const parts=record.date.split('-').map(Number),calendarDate=new Date(Date.UTC(parts[0],parts[1]-1,parts[2]));
    if(calendarDate.getUTCFullYear()!==parts[0]||calendarDate.getUTCMonth()!==parts[1]-1||calendarDate.getUTCDate()!==parts[2])throw new Error('Match date is not a valid calendar date.');
    if(record.playerId!==undefined&&record.playerId!==null&&typeof record.playerId!=='string')throw new Error('Player link is invalid.');
    if(record.stats!==undefined&&record.stats!==null){
      if(typeof record.stats!=='object'||Array.isArray(record.stats))throw new Error('Match statistics must be an object.');
      const keys=['goals','assists','shotsOnTarget','chancesCreated','passesCompleted','passesAttempted','duelsWon','duelsAttempted','recoveries','interceptions','saves'];
      keys.forEach(k=>{const v=record.stats[k];if(v!==undefined&&v!==null&&(!Number.isInteger(Number(v))||Number(v)<0))throw new Error('Match statistics must be non-negative whole numbers.');});
      if(record.stats.passesCompleted!=null&&record.stats.passesAttempted!=null&&Number(record.stats.passesCompleted)>Number(record.stats.passesAttempted))throw new Error('Completed passes cannot exceed attempted passes.');
      if(record.stats.duelsWon!=null&&record.stats.duelsAttempted!=null&&Number(record.stats.duelsWon)>Number(record.stats.duelsAttempted))throw new Error('Duels won cannot exceed duels attempted.');
    }
    if(record.evidenceNotes!==undefined&&(typeof record.evidenceNotes!=='string'||record.evidenceNotes.length>3000))throw new Error('Evidence notes must be text no longer than 3000 characters.');
    return true;
  }
  function normalizeRecord(record){
    validateRecord(record);
    if(record.indicators!==undefined&&record.evaluation.status===undefined){
      const evaluation=evaluateIndicators(record.role,record.indicators);
      return {...record,ratings:evaluation.ratings,evaluation};
    }
    return record;
  }
  return {DOMAINS,LABELS,WEIGHTS,ROLE_LABELS,INDICATORS,evaluate,evaluateIndicators,statSummary,validateRecord,normalizeRecord};
});