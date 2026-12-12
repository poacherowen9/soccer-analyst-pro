'use strict';
const assert=require('node:assert/strict');
const tracker=require('../video-tracking-engine.js');
const box=(x,y=20)=>({xmin:x,ymin:y,xmax:x+8,ymax:y+18});
const ballOnly=tracker.updateState(tracker.createState(),{timestampSeconds:0,detections:[{label:'sports ball',score:.9,box:box(40)}]});
assert.equal(ballOnly.detections.length,1,'ball detections must be preserved for downstream ball analysis');
assert.equal(ballOnly.detections[0].trackletId,undefined,'sports balls must not receive player tracklet IDs');
assert.equal(ballOnly.activeTrackletCount,0);
const state=tracker.createState();
let frame=tracker.updateState(state,{timestampSeconds:0,detections:[
 {label:'person',score:.95,box:box(10),appearance:[1,0]},
 {label:'person',score:.92,box:box(70),appearance:[0,1]}
]});
assert.deepEqual(frame.detections.map(d=>d.trackletId),['T1','T2']);
frame=tracker.updateState(state,{timestampSeconds:.2,detections:[
 {label:'person',score:.9,box:box(12),appearance:[.98,.02]},
 {label:'person',score:.88,box:box(68),appearance:[.02,.98]}
]});
assert.deepEqual(frame.detections.map(d=>d.trackletId),['T1','T2']);
frame=tracker.updateState(state,{timestampSeconds:.4,detections:[
 {label:'person',score:.2,box:box(14),appearance:[.97,.03]},
 {label:'person',score:.22,box:box(66),appearance:[.03,.97]}
]});
assert.deepEqual(frame.detections.map(d=>d.trackletId),['T1','T2'],'low-confidence detections may recover existing tracks');
assert.equal(state.stats.matchedLow,2);
frame=tracker.updateState(state,{timestampSeconds:.6,detections:[
 {label:'person',score:.2,box:box(40)}
]});
assert.equal(frame.detections[0].trackletId,undefined,'low-confidence detections must not start a new tracklet');
assert.equal(state.stats.newTracklets,2);

const serialized=JSON.parse(JSON.stringify(state));
const resumed=tracker.restoreState(serialized);
assert.deepEqual(resumed,serialized,'valid persisted tracker state must round-trip without losing evidence');
for (const [label,mutate] of [
  ['invalid velocity',s=>{s.tracks[0].velocity.x='0'}],
  ['invalid statistics',s=>{s.stats.frames=-1}],
  ['reused track identifier',s=>{s.completedTracks.push(structuredClone(s.tracks[0]))}],
  ['reused next identifier',s=>{s.nextTrackId=1}],
  ['malformed appearance vector',s=>{s.tracks[0].appearance=[1,'0']}],
  ['track timestamp beyond checkpoint',s=>{s.tracks[0].lastTimestampSeconds=s.lastTimestampSeconds+1}],
  ['matched detections exceed total',s=>{s.stats.matchedHigh=s.stats.detections+1}],
  ['ambiguous detections exceed remaining detections',s=>{s.stats.ambiguousAssociations=s.stats.detections}],
  ['new track count disagrees with track records',s=>{s.stats.newTracklets++}],
  ['expired count disagrees with completed records',s=>{s.stats.expiredTracklets++}],
  ['observation total disagrees with match counters',s=>{s.stats.matchedHigh++}],
  ['zero-frame checkpoint has timestamp',s=>{s.stats.frames=0}],
  ['nonzero frame checkpoint lacks timestamp',s=>{s.lastTimestampSeconds=null}],
  ['unsafe aggregate counter',s=>{s.stats.detections=Number.MAX_SAFE_INTEGER+1}],
  ['track observations exceed frames',s=>{s.stats.frames=2}],
  ['confidence sum below minimum',s=>{s.tracks[0].confidenceSum=0}],
  ['confidence sum above maximum',s=>{s.tracks[0].confidenceSum=s.tracks[0].observationCount}]
]) {
  const corrupted=structuredClone(serialized);
  mutate(corrupted);
  assert.throws(()=>tracker.restoreState(corrupted),/checkpoint is malformed or incompatible/i, label+' must be rejected rather than silently resetting tracking state');
}
frame=tracker.updateState(resumed,{timestampSeconds:4,detections:[
 {label:'person',score:.9,box:box(10)},
 {label:'person',score:.9,box:box(70)}
]});
assert.deepEqual(frame.detections.map(d=>d.trackletId),['T3','T4'],'long gaps must start new tracklets rather than asserting identity continuity');
assert.equal(resumed.stats.expiredTracklets,2);
assert.deepEqual(tracker.restoreState(JSON.parse(JSON.stringify(resumed))),resumed,'expired tracks and newly created tracks remain resumable');
const roundingState=tracker.createState();
for(let i=0;i<100;i++)tracker.updateState(roundingState,{timestampSeconds:i/10,detections:[{label:'person',score:.9,box:box(10)}]});
assert.deepEqual(tracker.restoreState(JSON.parse(JSON.stringify(roundingState))),roundingState,'floating-point accumulation must not invalidate a real checkpoint');
const final=tracker.finalize(resumed);
assert.equal(final.tracks.length,4,'expired tracklets remain available in final output');
assert.ok(final.tracks.every(t=>t.identityStatus==='unassigned_tracklet'&&t.rosterIdentity===null));
assert.ok(final.tracks[0].pathLengthPercent>0);
assert.equal(final.tracks[0].movementMetricCoordinateSpace,'screen-space');
assert.equal(final.tracks[0].physicalDistanceAndSpeedAvailable,false);
assert.ok(final.tracks[0].averageSpeedPercentPerSecond>0);
assert.throws(()=>tracker.updateState(resumed,{timestampSeconds:3,detections:[]}),/strictly increasing/);
assert.equal(tracker.intersectionOverUnion(box(0),box(0)),1);
assert.ok(tracker.cosineDistance([1,0],[1,0])<1e-9);
assert.equal(tracker.cosineDistance([1,0],[0,1]),.5);
assert.equal(tracker.cosineDistance(['1',0],[1,0]),null,'appearance vectors must not coerce numeric strings');
assert.equal(tracker.cosineDistance([true,0],[1,0]),null,'appearance vectors must not coerce booleans');
const malformedAppearance=tracker.createState();
tracker.updateState(malformedAppearance,{timestampSeconds:0,detections:[{label:'person',score:.9,box:box(10),appearance:['0.9',0]}]});
assert.equal(malformedAppearance.tracks[0].appearance,null,'malformed optional appearance metadata must be ignored, not stored');
frame=tracker.updateState(malformedAppearance,{timestampSeconds:.2,detections:[{label:'person',score:.9,box:box(11),appearance:[true,0]}]});
assert.equal(frame.detections[0].trackletId,'T1','geometry-only association remains available when optional appearance metadata is malformed');
assert.equal(malformedAppearance.tracks[0].appearance,null,'malformed appearance updates must not poison stored track state');
const malformed=tracker.createState();
const malformedFrame=tracker.updateState(malformed,{timestampSeconds:0,detections:[
 {label:'person',score:true,box:box(20)},
 {label:'person',score:'0.9',box:box(30)},
 {label:'person',score:.9,box:{xmin:'10',ymin:10,xmax:20,ymax:40}}
]});
assert.equal(malformedFrame.detections.length,3,'raw detections remain available for diagnostics');
assert.equal(malformed.tracks.length,0,'coerced or non-numeric model outputs must never create tracklets');
assert.equal(malformed.stats.detections,0,'invalid detections must not enter metric denominators');
assert.throws(()=>tracker.updateState(tracker.createState(),{timestampSeconds:'1',detections:[]}),/non-negative finite number/i);
const occluded=tracker.createState();
tracker.updateState(occluded,{timestampSeconds:0,detections:[{label:'person',score:.9,box:box(10)}]});
tracker.updateState(occluded,{timestampSeconds:1,detections:[]});
frame=tracker.updateState(occluded,{timestampSeconds:2,detections:[{label:'person',score:.9,box:box(11)}]});
assert.equal(frame.detections[0].trackletId,'T1','short occlusions may retain a provisional tracklet');
frame=tracker.updateState(occluded,{timestampSeconds:2.1,detections:[{label:'person',score:.9,box:box(80)}]});
assert.equal(frame.detections[0].trackletId,'T2','large scene motion can fragment tracklets');
assert.ok(tracker.finalize(occluded).tracks.every(t=>t.rosterIdentity===null&&t.identityStatus==='unassigned_tracklet'));
const crossing=tracker.createState();
tracker.updateState(crossing,{timestampSeconds:0,detections:[
 {label:'person',score:.9,box:box(30)},{label:'person',score:.9,box:box(30)}
]});
const beforeAmbiguousTracks=JSON.stringify(crossing.tracks);
frame=tracker.updateState(crossing,{timestampSeconds:.2,detections:[
 {label:'person',score:.9,box:box(30)},{label:'person',score:.9,box:box(30)},{label:'person',score:.2,box:box(30)}
]});
assert.ok(frame.detections.slice(0,2).every(d=>d.associationAmbiguous),'indistinguishable high-confidence associations must be marked ambiguous');
assert.equal(frame.detections[2].trackletId,undefined,'a low-confidence detection must not claim a candidate track reserved by an ambiguous high-confidence assignment');
assert.equal(frame.detections[2].associationAmbiguous,undefined,'the low-confidence detection is left unassigned rather than falsely attributed');
assert.ok(frame.detections.every(d=>d.trackletId===undefined),'ambiguous detections must abstain from trusted tracklet identity');
assert.equal(JSON.stringify(crossing.tracks),beforeAmbiguousTracks,'ambiguous observations must not mutate either candidate trajectory or its confidence/appearance history');
assert.equal(crossing.tracks[0].observationCount,1);
assert.equal(crossing.tracks[1].observationCount,1);
assert.equal(crossing.stats.ambiguousAssociations,2);
const restoredCrossing=tracker.restoreState(JSON.parse(JSON.stringify(crossing)));
assert.deepEqual(restoredCrossing,crossing,'ambiguous and unassigned observations remain valid after restore');
const nextCrossingFrame={timestampSeconds:4,detections:[{label:'person',score:.9,box:box(30)}]};
tracker.updateState(restoredCrossing,nextCrossingFrame);
const uninterruptedCrossing=structuredClone(crossing);
tracker.updateState(uninterruptedCrossing,nextCrossingFrame);
assert.deepEqual(restoredCrossing,uninterruptedCrossing,'resumed ambiguity and expiration statistics match uninterrupted tracking');
const columnReservation=tracker.createState();
tracker.updateState(columnReservation,{timestampSeconds:0,detections:[
 {label:'person',score:.9,box:box(30)},{label:'person',score:.9,box:box(30)}
]});
const beforeColumnReservation=JSON.stringify(columnReservation.tracks);
frame=tracker.updateState(columnReservation,{timestampSeconds:.2,detections:[
 {label:'person',score:.9,box:box(30)},{label:'person',score:.2,box:box(30)}
]});
assert.equal(frame.detections[0].associationAmbiguous,true,'a high-confidence detection with two indistinguishable candidate tracks must abstain');
assert.equal(frame.detections[0].trackletId,undefined);
assert.equal(frame.detections[1].trackletId,undefined,'the low-confidence pass must not claim the alternate candidate track from the ambiguous high-stage column');
assert.equal(JSON.stringify(columnReservation.tracks),beforeColumnReservation,'all candidate tracks involved in an ambiguous high-stage column must remain unchanged');
const crossingSummary=tracker.finalize(crossing);
assert.ok(crossingSummary.tracks.every(t=>t.rosterIdentity===null));
assert.ok(crossingSummary.tracks.every(t=>t.ambiguousCount===null&&t.ambiguousRate===null&&t.ambiguousRateStatus==='not_attributable_after_ambiguity_abstention'),'unassigned ambiguous observations must not be reported as a zero per-track ambiguity rate');
console.log('Streaming two-stage tracklet engine tests passed.');
