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

// Sparse valid observations must not produce an apparently stable formation.
const sparseEvidence=estimateMatchShape({teamId:'home',frames:Array.from({length:12},(_,t)=>t<3?shapedFrame(t,[4,3,3]):({...shapedFrame(t,[4,3,3]),players:shapedFrame(t,[4,3,3]).players.slice(0,6)}))});
assert.equal(sparseEvidence.formations.inPossession.samples,3);
assert.equal(sparseEvidence.formations.inPossession.phaseFrames,12);
assert.equal(sparseEvidence.formations.inPossession.usableFrames,3);
assert.equal(sparseEvidence.formations.inPossession.phaseFrameCoverage,.25);
assert.equal(sparseEvidence.formations.inPossession.status,'insufficient_evidence');
assert.equal(sparseEvidence.formations.inPossession.reason,'low_phase_frame_coverage');
assert.equal(sparseEvidence.formations.inPossession.shape,null);
const sparseCoverageOverride=estimateMatchShape({teamId:'home',minPhaseFrameCoverage:.2,frames:Array.from({length:12},(_,t)=>t<3?shapedFrame(t,[4,3,3]):({...shapedFrame(t,[4,3,3]),players:shapedFrame(t,[4,3,3]).players.slice(0,6)}))});
assert.equal(sparseCoverageOverride.formations.inPossession.status,'estimated');
assert.throws(()=>estimateMatchShape({teamId:'home',minPhaseFrameCoverage:1.1,frames:[]}),/Invalid estimator thresholds/);
const atCoverageThreshold=estimateMatchShape({teamId:'home',frames:Array.from({length:6},(_,t)=>t<3?frame(t):{...frame(t),players:[]})}).formations.inPossession;
assert.equal(atCoverageThreshold.phaseFrameCoverage,.5);
assert.equal(atCoverageThreshold.status,'estimated');
assert.equal(atCoverageThreshold.minimumPhaseFrameCoverage,.5);
const belowCoverageThreshold=estimateMatchShape({teamId:'home',frames:Array.from({length:1000},(_,t)=>t<499?frame(t):{...frame(t),players:[]})}).formations.inPossession;
assert.equal(belowCoverageThreshold.phaseFrameCoverage,.5);
assert.equal(belowCoverageThreshold.status,'insufficient_evidence');
assert.equal(belowCoverageThreshold.reason,'low_phase_frame_coverage');
const emptyPhase=estimateMatchShape({teamId:'home',minPhaseFrameCoverage:0,frames:[]}).formations.inPossession;
assert.equal(emptyPhase.reason,'no_phase_frames');
assert.equal(emptyPhase.phaseFrameCoverage,0);
assert.equal(estimateMatchShape({teamId:'home',minPhaseFrameCoverage:1,frames:[frame(0),frame(1),frame(2)]}).formations.inPossession.status,'estimated');
for(const threshold of [-.01,NaN,Infinity,'0.5'])assert.throws(()=>estimateMatchShape({teamId:'home',minPhaseFrameCoverage:threshold,frames:[]}),/Invalid estimator thresholds/);

const coordinateFixtures=[
  ['4-2-3-1',[[10,14],[12,37],[13,63],[14,86],[33,38],[34,62],[52,17],[53,50],[54,83],[74,50]]],
  ['4-4-2',[[12,13],[14,37],[15,63],[16,87],[35,14],[36,38],[37,62],[38,86],[58,39],[60,61]]],
  ['3-4-3',[[13,25],[15,50],[16,75],[35,10],[36,37],[37,63],[38,90],[58,18],[59,50],[60,82]]],
  ['3-5-2',[[13,25],[15,50],[16,75],[35,8],[36,30],[37,50],[38,70],[39,92],[59,39],[60,61]]]
];
function coordinateFrame(timestamp,coordinates,possession='home'){return{timestamp,possessionTeamId:possession,players:coordinates.map(([x,y],i)=>({id:'c'+i,teamId:'home',x:x+((timestamp+i)%3-1)*.5,y:y+((timestamp+2*i)%3-1),role:'outfield'}))};}
for(const [expected,coordinates] of coordinateFixtures){
  const varied=estimateMatchShape({teamId:'home',frames:[0,1,2].map(t=>coordinateFrame(t,coordinates))});
  assert.equal(varied.formations.inPossession.shape,expected);
  assert.equal(varied.formations.inPossession.status,'estimated');
}
const coordinates=coordinateFixtures[0][1];
const interrupted=estimateMatchShape({teamId:'home',opponentTeamId:'away',frames:[
  coordinateFrame(0,coordinates),{...coordinateFrame(1,coordinates),players:coordinateFrame(1,coordinates).players.slice(1)},
  {...coordinateFrame(2,coordinates,null),players:coordinateFrame(2,coordinates).players.map((p,i)=>i===9?{...p,id:'substitute'}:p)},
  coordinateFrame(3,coordinates,'away'),coordinateFrame(4,coordinates)
]});
assert.equal(interrupted.frames[1].playerCount,9);
assert.equal(interrupted.frames[2].playerCount,10);
assert.equal(interrupted.formations.inPossession.status,'estimated');
assert.equal(interrupted.formations.outOfPossession.status,'insufficient_evidence');
assert.deepEqual(interrupted.transitions.map(t=>t.type),['transition_to_attack']);
const borderlineFrames=[0,1,2].map(t=>frame(t,'home',[10,11,12,13,25,26,27,45,46,47]));
const borderline=estimateMatchShape({teamId:'home',frames:borderlineFrames});
assert.equal(borderline.frames[0].reason,'ambiguous_line_separation');
assert.equal(borderline.formations.inPossession.status,'ambiguous');
assert.equal(borderline.formations.inPossession.shape,null);
assert.equal(borderline.formations.inPossession.ambiguousFrames,3);
const sparseAmbiguous=estimateMatchShape({teamId:'home',frames:[...borderlineFrames,...Array.from({length:4},(_,i)=>({...frame(i+3),players:[]}))]});
assert.equal(sparseAmbiguous.formations.inPossession.status,'insufficient_evidence');
assert.equal(sparseAmbiguous.formations.inPossession.reason,'low_phase_frame_coverage');
assert.equal(sparseAmbiguous.formations.inPossession.usableFrames,3);
const excessive=estimateMatchShape({teamId:'home',frames:[0,1,2].map(t=>frame(t,'home',[0,1,20,21,40,41,60,61,80,81]))});
assert.equal(excessive.frames[0].reason,'excess_line_clusters');
assert.equal(excessive.formations.inPossession.status,'ambiguous');
assert.equal(excessive.formations.inPossession.shape,null);
const mixedAmbiguity=estimateMatchShape({teamId:'home',frames:[frame(0),frame(1),frame(2),borderlineFrames[0],borderlineFrames[1]].map((f,i)=>({...f,timestamp:i}))});
assert.equal(mixedAmbiguity.formations.inPossession.status,'estimated');
assert.equal(mixedAmbiguity.formations.inPossession.dominantShapeFrameShare,.6);
const mostlyAmbiguous=estimateMatchShape({teamId:'home',frames:[frame(0),frame(1),frame(2),...borderlineFrames].map((f,i)=>({...f,timestamp:i}))});
assert.equal(mostlyAmbiguous.formations.inPossession.status,'ambiguous');
assert.equal(mostlyAmbiguous.formations.inPossession.reason,'ambiguous_line_structure');
const tooFewClear=estimateMatchShape({teamId:'home',frames:[frame(0),frame(1),borderlineFrames[0]].map((f,i)=>({...f,timestamp:i}))});
assert.equal(tooFewClear.formations.inPossession.status,'insufficient_evidence');
const roundedThreshold=estimateMatchShape({teamId:'home',frames:Array.from({length:1000},(_,i)=>shapedFrame(i,i<598?[4,3,3]:[4,4,2]))});
assert.equal(roundedThreshold.formations.inPossession.dominantShapeFrameShare,.6);
assert.equal(roundedThreshold.formations.inPossession.status,'ambiguous');

const poorLabels=estimateMatchShape({teamId:'home',opponentTeamId:'away',frames:[
  frame(0),frame(1),frame(2),frame(3,null),{...frame(4),possessionTeamId:undefined},
  (({possessionTeamId,...rest})=>rest)(frame(5)),frame(6,'other'),frame(7,''),null,'bad',[],frame(8,null)
]});
assert.equal(poorLabels.formations.inPossession.phaseFrameCoverage,1);
assert.equal(poorLabels.formations.inPossession.shape,'4-3-3');
assert.equal(poorLabels.evidence.inputFrames,12);
assert.equal(poorLabels.evidence.knownPhaseFrames,3);
assert.equal(poorLabels.evidence.unknownPhaseFrames,9);
assert.equal(poorLabels.evidence.missingPossessionFrames,4);
assert.equal(poorLabels.evidence.invalidPossessionFrames,5);
assert.equal(poorLabels.evidence.malformedFrames,3);
assert.equal(poorLabels.evidence.phaseClassificationCoverage,.25);
assert.equal(poorLabels.evidence.phaseClassificationWarning,'low_phase_classification_coverage');
assert.equal(poorLabels.frames[8].reason,'malformed_frame');
const malformedGap=estimateMatchShape({teamId:'home',opponentTeamId:'away',frames:[frame(0),null,frame(1,'away')]});
assert.deepEqual(malformedGap.transitions,[]);
assert.equal(malformedGap.evidence.knownPhaseFrames,2);
assert.equal(malformedGap.evidence.unknownPhaseFrames,1);
const classificationBoundary=estimateMatchShape({teamId:'home',frames:[frame(0),frame(1),frame(2,null),frame(3,'invalid')]});
assert.equal(classificationBoundary.evidence.phaseClassificationCoverage,.5);
assert.equal(classificationBoundary.evidence.phaseClassificationWarning,null);
const belowClassificationBoundary=estimateMatchShape({teamId:'home',frames:[frame(0),frame(1,null),frame(2,'invalid')]});
assert.equal(belowClassificationBoundary.evidence.phaseClassificationWarning,'low_phase_classification_coverage');
const bothTeams=estimateMatchShape({teamId:'home',opponentTeamId:'away',frames:[frame(0),frame(1,'away')]});
assert.equal(bothTeams.evidence.knownPhaseFrames,2);
assert.equal(bothTeams.evidence.phaseClassificationCoverage,1);
const missingOpponent=estimateMatchShape({teamId:'home',frames:[frame(0,'away')]});
assert.equal(missingOpponent.evidence.invalidPossessionFrames,1);
assert.throws(()=>estimateMatchShape({teamId:'home',frames:[{possessionTeamId:'home'}]}),/Invalid frames encountered: 1/);
const emptyClassification=estimateMatchShape({teamId:'home',frames:[]});
assert.equal(emptyClassification.evidence.phaseClassificationCoverage,0);
assert.equal(emptyClassification.evidence.phaseClassificationWarning,'low_phase_classification_coverage');
const holes=estimateMatchShape({teamId:'home',frames:Array(2)});
assert.equal(holes.evidence.malformedFrames,2);
assert.equal(holes.evidence.unknownPhaseFrames,2);

for(const direction of ['Left','up','',0])assert.throws(()=>estimateMatchShape({teamId:'home',attackDirection:direction,frames:[]}),/attackDirection/);
for(const id of ['', '  ',{},NaN,Infinity])assert.throws(()=>estimateMatchShape({teamId:id,frames:[]}),/Team IDs/);
assert.throws(()=>estimateMatchShape({teamId:'home',opponentTeamId:'home',frames:[]}),/distinct/);
const typedLabels=estimateMatchShape({teamId:1,opponentTeamId:2,frames:[{timestamp:0,possessionTeamId:'1',players:[]},{timestamp:1,possessionTeamId:2,players:[]}]});
assert.equal(typedLabels.evidence.invalidPossessionFrames,1);
assert.equal(typedLabels.frames[1].phase,'out_of_possession');
const withInvalidDuplicate=estimateMatchShape({teamId:'home',frames:[{...frame(0),players:[...frame(0).players,{id:'p0',teamId:'home',x:NaN,y:50}]}]});
assert.equal(withInvalidDuplicate.frames[0].playerCount,9);
const withOtherTeamDuplicate=estimateMatchShape({teamId:'home',frames:[{...frame(0),players:[...frame(0).players,{id:'p0',teamId:'away',x:5,y:50}]}]});
assert.equal(withOtherTeamDuplicate.frames[0].playerCount,9);
const withKeeperDuplicate=estimateMatchShape({teamId:'home',frames:[{...frame(0),players:[...frame(0).players,{id:'p0',teamId:'home',x:5,y:50,role:' GK '}]}]});
assert.equal(withKeeperDuplicate.frames[0].playerCount,9);
const spacedKeeper=estimateMatchShape({teamId:'home',frames:[{...frame(0),players:[...frame(0).players,{id:'gk',teamId:'home',x:5,y:50,role:' Goalkeeper '}]}]});
assert.equal(spacedKeeper.frames[0].playerCount,10);
const moreBadCoordinates=estimateMatchShape({teamId:'home',frames:[{...frame(0),players:frame(0).players.map((p,i)=>i===0?{...p,x:-1}:i===1?{...p,y:Infinity}:p)}]});
assert.equal(moreBadCoordinates.frames[0].playerCount,8);
const invalidIds=estimateMatchShape({teamId:'home',frames:[{...frame(0),players:frame(0).players.map((p,i)=>i===0?{...p,id:{}}:i===1?{...p,id:'  '}:p)}]});
assert.equal(invalidIds.frames[0].playerCount,8);
const excessPlayers=estimateMatchShape({teamId:'home',frames:[{...frame(0),players:[...frame(0).players,{id:'extra',teamId:'home',x:30,y:50}]}]});
assert.equal(excessPlayers.frames[0].reason,'excess_outfield_players');
assert.equal(excessPlayers.frames[0].shape,null);
const gaps=estimateMatchShape({teamId:'home',opponentTeamId:'away',frames:[frame(0),frame(30,'away'),frame(61,'home')]});
assert.deepEqual(gaps.transitions.map(t=>t.timestamp),[30]);
const exactGap=estimateMatchShape({teamId:'home',frames:[frame(0,'home',[10,10,10,10,22,22,22,45,45,45])]});
assert.equal(exactGap.frames[0].reason,'ambiguous_line_separation');
const zeroGap=estimateMatchShape({teamId:'home',clusterGap:0,frames:[frame(0,'home',[10,10,10,10,30,30,30,60,60,60])]});
assert.equal(zeroGap.frames[0].shape,'4-3-3');
const zeroGapExcess=estimateMatchShape({teamId:'home',clusterGap:0,frames:[frame(0,'home',[10,11,12,13,30,30,30,60,60,60])]});
assert.equal(zeroGapExcess.frames[0].reason,'excess_line_clusters');
const ordered=frame(0),shuffled={...ordered,players:[...ordered.players].reverse()};
assert.deepEqual(estimateMatchShape({teamId:'home',frames:[ordered]}),estimateMatchShape({teamId:'home',frames:[shuffled]}));

console.log('Tactical formation engine tests passed.');
