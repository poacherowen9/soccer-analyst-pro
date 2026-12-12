'use strict';
const assert=require('node:assert/strict');
const {estimateMatchShape}=require('../tactical-formation-engine');
function players(xs){return xs.map((x,i)=>({id:'p'+i,teamId:'home',x,y:8+i*8,role:'outfield'}));}
function frame(t,possession='home',xs=[12,15,18,21,42,45,48,72,75,78]){return{timestamp:t,possessionTeamId:possession,players:players(xs)};}
function shapedFrame(timestamp,counts,{possession='home',noise=false,asymmetric=false,substitute=false}={}){let playerIndex=0;const offsets=[-2,1,-1,2];const active=counts.flatMap((count,line)=>Array.from({length:count},(_,withinLine)=>{const index=playerIndex++;return{id:substitute&&timestamp===2&&index===9?'replacement':'p'+index,teamId:'home',x:12+line*20+(noise?offsets[withinLine%offsets.length]:0),y:asymmetric?(index*17+line*11)%90+5:8+index*8,role:'outfield'};}));return{timestamp,possessionTeamId:possession,players:active};}
const r=estimateMatchShape({teamId:'home',opponentTeamId:'away',frames:[frame(0),frame(1),frame(2),frame(3,'away'),frame(4,'away'),frame(5,'away'),frame(6)]});
assert.equal(r.formations.inPossession.shape,'4-3-3');assert.equal(r.formations.outOfPossession.shape,'4-3-3');assert.deepEqual(r.transitions.map(x=>x.type),['transition_to_defend','transition_to_attack']);assert.equal(r.evidence.heuristicCoverageScore,1);
const few=estimateMatchShape({teamId:'home',frames:[0,1,2].map(t=>frame(t,'home',[10,20,30,40,50,60,70]))});assert.equal(few.formations.inPossession.shape,null);assert.equal(few.frames[0].reason,'insufficient_player_positions');assert.equal(few.evidence.heuristicCoverageScore,null);
const missing=estimateMatchShape({teamId:'home',frames:[0,1,2].map(t=>({...frame(t),players:players([10,20,30,40,50,60,70,80]).map((p,i)=>i===0?{...p,id:null}:p)}))});assert.equal(missing.formations.inPossession.shape,null);
const sub=estimateMatchShape({teamId:'home',frames:[0,1,2].map(t=>({...frame(t),players:players([10,15,20,25,45,50,55,75,80,85]).map((p,i)=>t===1&&i===9?{...p,id:'sub9'}:p)}))});assert.equal(sub.formations.inPossession.shape,'4-3-3');assert.equal(sub.frames[1].playerCount,10);
const unknown=estimateMatchShape({teamId:'home',frames:[frame(0,null),frame(1,null),frame(2,null)]});assert.equal(unknown.formations.inPossession.shape,null);assert.equal(unknown.transitions.length,0);
const interruptedPossession=estimateMatchShape({teamId:'home',opponentTeamId:'away',frames:[frame(0,'home'),frame(1,null),frame(2,'away')]});assert.equal(interruptedPossession.transitions.length,0);
const clustered=estimateMatchShape({teamId:'home',frames:[0,1,2].map(t=>frame(t,'home',[20,21,22,23,24,25,26,27,28,29]))});assert.equal(clustered.formations.inPossession.shape,null);assert.equal(clustered.frames[0].reason,'insufficient_line_separation');
const keeper=estimateMatchShape({teamId:'home',frames:[0,1,2].map(t=>({...frame(t),players:[...players([12,15,18,21,42,45,48,72,75,78]),{id:'keeper',teamId:'home',x:2,y:50,role:'goalkeeper'}]}))});assert.equal(keeper.formations.inPossession.shape,'4-3-3');assert.equal(keeper.frames[0].playerCount,10);
const phaseShort=estimateMatchShape({teamId:'home',opponentTeamId:'away',frames:[frame(0),frame(1),frame(2),frame(3,'away')]});assert.equal(phaseShort.formations.outOfPossession.samples,1);assert.equal(phaseShort.formations.outOfPossession.shape,null);
const short=estimateMatchShape({teamId:'home',frames:[frame(0),frame(1)]});assert.equal(short.formations.inPossession.shape,null);assert.equal(short.evidence.sufficient,false);
const reverse=estimateMatchShape({teamId:'home',attackDirection:'left',frames:[frame(0),frame(1),frame(2)]});assert.equal(reverse.formations.inPossession.shape,'3-3-4');
assert.throws(()=>estimateMatchShape({teamId:'home',frames:'bad'}),/frames must be an array/);assert.throws(()=>estimateMatchShape({frames:[]}),/teamId is required/);assert.throws(()=>estimateMatchShape({teamId:'home',frames:[frame(1),frame(1),frame(2)]}),/strictly increasing/);assert.throws(()=>estimateMatchShape({teamId:'home',frames:[{...frame(0),timestamp:'0'},frame(1),frame(2)]}),/strictly increasing/);

const invalidCoordinates=estimateMatchShape({teamId:'home',frames:[0,1,2].map(t=>({...frame(t),players:players([10,15,20,25,45,50,55,75,80,85]).map((p,i)=>i===0?{...p,x:101}:i===1?{...p,y:NaN}:p)}))});
assert.equal(invalidCoordinates.frames[0].playerCount,8);
assert.equal(invalidCoordinates.formations.inPossession.samples,3);
const tooFewValid=estimateMatchShape({teamId:'home',frames:[0,1,2].map(t=>({...frame(t),players:players([10,15,20,25,45,50,55,75,80,85]).map((p,i)=>i<3?{...p,x:101}:p)}))});
assert.equal(tooFewValid.frames[0].playerCount,7);
assert.equal(tooFewValid.frames[0].reason,'insufficient_player_positions');
assert.equal(tooFewValid.formations.inPossession.shape,null);
const duplicateIds=estimateMatchShape({teamId:'home',frames:[0,1,2].map(t=>({...frame(t),players:players([10,15,20,25,45,50,55,75,80,85]).map((p,i)=>i===1?{...p,id:'p0'}:p)}))});
assert.equal(duplicateIds.frames[0].playerCount,8);
assert.equal(duplicateIds.formations.inPossession.samples,3);
const teamChange=estimateMatchShape({teamId:'home',opponentTeamId:'away',frames:[0,1,2].map(t=>({...frame(t),players:players([10,15,20,25,45,50,55,75,80,85]).map((p,i)=>t===1&&i===9?{...p,teamId:'away'}:p)}))});
assert.equal(teamChange.frames[1].playerCount,9);
assert.equal(teamChange.frames[1].reason,null);

for(const [counts,expected] of [[[4,2,3,1],'4-2-3-1'],[[4,4,2],'4-4-2'],[[3,4,3],'3-4-3'],[[3,5,2],'3-5-2']]){
  const varied=estimateMatchShape({teamId:'home',frames:[0,1,2].map(t=>shapedFrame(t,counts))});
  assert.equal(varied.formations.inPossession.shape,expected);
  assert.equal(varied.formations.inPossession.status,'estimated');
}
const noisyAsymmetric=estimateMatchShape({teamId:'home',frames:[0,1,2].map(t=>shapedFrame(t,[3,5,2],{noise:true,asymmetric:true,substitute:true}))});
assert.equal(noisyAsymmetric.formations.inPossession.shape,'3-5-2');
assert.equal(noisyAsymmetric.formations.inPossession.status,'estimated');
const missingTracking=estimateMatchShape({teamId:'home',frames:[shapedFrame(0,[4,3,3]),{...shapedFrame(1,[4,3,3]),players:shapedFrame(1,[4,3,3]).players.slice(1)},shapedFrame(2,[4,3,3])]});
assert.equal(missingTracking.frames[1].playerCount,9);
assert.equal(missingTracking.formations.inPossession.shape,'4-3-3');
assert.equal(missingTracking.formations.inPossession.status,'estimated');
assert.equal(missingTracking.formations.inPossession.dominantShapeFrameShare,.67);
const shortPossession=estimateMatchShape({teamId:'home',opponentTeamId:'away',frames:[shapedFrame(0,[4,3,3]),shapedFrame(1,[4,3,3],{possession:'away'}),shapedFrame(2,[4,3,3]),shapedFrame(3,[4,3,3]),shapedFrame(4,[4,3,3])]});
assert.equal(shortPossession.formations.outOfPossession.status,'insufficient_evidence');
assert.equal(shortPossession.formations.outOfPossession.reason,'insufficient_phase_samples');
assert.equal(shortPossession.formations.inPossession.status,'estimated');
assert.deepEqual(shortPossession.transitions.map(x=>x.type),['transition_to_defend','transition_to_attack']);
const competingShapes=estimateMatchShape({teamId:'home',frames:[shapedFrame(0,[4,3,3]),shapedFrame(1,[4,3,3]),shapedFrame(2,[4,4,2]),shapedFrame(3,[4,4,2])]});
assert.equal(competingShapes.formations.inPossession.shape,null);
assert.equal(competingShapes.formations.inPossession.status,'ambiguous');
assert.equal(competingShapes.formations.inPossession.reason,'unstable_shape_distribution');
assert.equal(competingShapes.formations.inPossession.dominantShapeFrameShare,.5);
assert.equal(competingShapes.evidence.heuristicCoverageScore,1);
const thresholdConsensus=estimateMatchShape({teamId:'home',frames:[shapedFrame(0,[4,3,3]),shapedFrame(1,[4,3,3]),shapedFrame(2,[4,3,3]),shapedFrame(3,[4,4,2]),shapedFrame(4,[4,4,2])]});
assert.equal(thresholdConsensus.formations.inPossession.status,'estimated');
assert.equal(thresholdConsensus.formations.inPossession.dominantShapeFrameShare,.6);

console.log('Tactical formation engine tests passed.');
