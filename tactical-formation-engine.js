'use strict';
function valid(v){return typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=100;}
function validId(id){return typeof id==='string'?id.trim().length>0:typeof id==='number'&&Number.isFinite(id);}
function phase(possession,team,opponent){if(possession==null)return'unknown';if(possession===team)return'in_possession';if(opponent!=null&&possession===opponent)return'out_of_possession';return'unknown';}
function playersFor(frame,team,direction){const byId=new Map(),duplicates=new Set(),players=Array.isArray(frame.players)?frame.players:[];for(const p of players){if(!p||!validId(p.id))continue;const id=String(p.id);if(byId.has(id))duplicates.add(id);else byId.set(id,p);}return [...byId].filter(([id,p])=>!duplicates.has(id)&&p.teamId===team&&valid(p.x)&&valid(p.y)&&!['gk','goalkeeper'].includes(String(p.role||p.position||'').trim().toLowerCase())).map(([id,p])=>({id,x:direction==='left'?100-p.x:p.x,y:p.y}));}
function linesFor(players,gap,maxLines){const sorted=[...players].sort((a,b)=>a.x-b.x||a.y-b.y||a.id.localeCompare(b.id)),groups=[];let borderline=false;for(const p of sorted){const last=groups[groups.length-1],distance=last?p.x-last[last.length-1].x:null;if(last&&gap>0&&Math.abs(distance-gap)<=gap*.1)borderline=true;if(!last||distance>gap)groups.push([p]);else last.push(p);}if(groups.length>maxLines)return{reason:'excess_line_clusters'};if(borderline)return{reason:'ambiguous_line_separation'};return{lines:groups.map(g=>g.length)};}
function summarize(frames,wanted,minFrames,minPhaseFrameCoverage){const phaseFrames=frames.filter(f=>f.phase===wanted),validFrames=phaseFrames.filter(f=>f.shape),ambiguousFrames=phaseFrames.filter(f=>f.reason==='ambiguous_line_separation'||f.reason==='excess_line_clusters').length,usableFrames=validFrames.length+ambiguousFrames,phaseFrameCoverage=phaseFrames.length?usableFrames/phaseFrames.length:0,counts={};for(const f of validFrames)counts[f.shape]=(counts[f.shape]||0)+1;const candidate=Object.keys(counts).sort((a,b)=>counts[b]-counts[a]||a.localeCompare(b))[0]||null,share=usableFrames?(counts[candidate]||0)/usableFrames:0,dominantShapeFrameShare=Number(share.toFixed(2)),coverage=Number(phaseFrameCoverage.toFixed(2));const insufficient=phaseFrames.length===0||phaseFrameCoverage<minPhaseFrameCoverage||(validFrames.length<minFrames&&ambiguousFrames<minFrames);const status=insufficient?'insufficient_evidence':share<.6?'ambiguous':'estimated';const reason=status==='insufficient_evidence'?(phaseFrames.length===0?'no_phase_frames':phaseFrameCoverage<minPhaseFrameCoverage?'low_phase_frame_coverage':'insufficient_phase_samples'):status==='ambiguous'?(ambiguousFrames?'ambiguous_line_structure':'unstable_shape_distribution'):null;return{shape:status==='estimated'?candidate:null,samples:validFrames.length,phaseFrames:phaseFrames.length,usableFrames,phaseFrameCoverage:coverage,minimumPhaseFrameCoverage:minPhaseFrameCoverage,ambiguousFrames,distribution:counts,status,reason,dominantShapeFrameShare};}
function estimateMatchShape(input){
  if(!input||typeof input!=='object')throw new TypeError('Input must be an object.');
  if(!Array.isArray(input.frames))throw new TypeError('frames must be an array.');
  if(input.teamId==null)throw new TypeError('teamId is required.');
  if(!validId(input.teamId)||(input.opponentTeamId!=null&&(!validId(input.opponentTeamId)||input.opponentTeamId===input.teamId)))throw new TypeError('Team IDs must be non-empty strings or finite numbers, and distinct.');
  if(input.attackDirection!=null&&input.attackDirection!=='left'&&input.attackDirection!=='right')throw new TypeError('attackDirection must be left or right.');
  const o={teamId:input.teamId,opponentTeamId:input.opponentTeamId??null,direction:input.attackDirection==='left'?'left':'right',min:input.minOutfieldPlayers??8,gap:input.clusterGap??12,max:input.maxLines??4,minFrames:input.minValidFrames??3,minPhaseCoverage:input.minPhaseFrameCoverage??.5};
  if(!Number.isInteger(o.min)||o.min<1||o.min>10||!Number.isFinite(o.gap)||o.gap<0||o.gap>50||!Number.isInteger(o.max)||o.max<2||o.max>4||!Number.isInteger(o.minFrames)||o.minFrames<1||!Number.isFinite(o.minPhaseCoverage)||o.minPhaseCoverage<0||o.minPhaseCoverage>1)throw new RangeError('Invalid estimator thresholds.');
  const source=Array.from(input.frames);
  let previousTimestamp=-Infinity,knownPhaseFrames=0,missingPossessionFrames=0,invalidPossessionFrames=0,malformedFrames=0;
  for(const f of source){
    if(!f||typeof f!=='object'||Array.isArray(f)){malformedFrames++;invalidPossessionFrames++;continue;}
    if(typeof f.timestamp!=='number'||!Number.isFinite(f.timestamp)||f.timestamp<0||f.timestamp<=previousTimestamp)throw new TypeError('Frame timestamps must be finite, non-negative and strictly increasing. Invalid frames encountered: 1.');
    previousTimestamp=f.timestamp;
    if(f.possessionTeamId==null)missingPossessionFrames++;
    else if(phase(f.possessionTeamId,o.teamId,o.opponentTeamId)==='unknown')invalidPossessionFrames++;
    else knownPhaseFrames++;
  }
  const frames=source.map(f=>{
    if(!f||typeof f!=='object'||Array.isArray(f))return{timestamp:null,phase:'unknown',shape:null,playerCount:0,reason:'malformed_frame'};
    const ps=playersFor(f,o.teamId,o.direction),p=phase(f.possessionTeamId,o.teamId,o.opponentTeamId);
    if(ps.length<o.min)return{timestamp:f.timestamp,phase:p,shape:null,playerCount:ps.length,reason:'insufficient_player_positions'};
    if(ps.length>10)return{timestamp:f.timestamp,phase:p,shape:null,playerCount:ps.length,reason:'excess_outfield_players'};
    const grouping=linesFor(ps,o.gap,o.max);
    if(grouping.reason)return{timestamp:f.timestamp,phase:p,shape:null,playerCount:ps.length,reason:grouping.reason};
    const lines=grouping.lines;
    if(lines.length<2)return{timestamp:f.timestamp,phase:p,shape:null,playerCount:ps.length,reason:'insufficient_line_separation'};
    return{timestamp:f.timestamp,phase:p,shape:lines.join('-'),lines,playerCount:ps.length,reason:null};
  });
  let previous=null;
  for(const f of frames){f.transition=previous&&f.phase!=='unknown'&&f.phase!==previous.phase&&f.timestamp-previous.timestamp<=30?(f.phase==='in_possession'?'transition_to_attack':'transition_to_defend'):null;previous=f.phase==='unknown'?null:f;}
  const validFrames=frames.filter(f=>f.shape),frameCoverage=source.length?validFrames.length/source.length:0,meanPlayers=validFrames.length?validFrames.reduce((s,f)=>s+f.playerCount,0)/validFrames.length:0,playerCoverage=Math.min(1,meanPlayers/10),sufficient=validFrames.length>=o.minFrames,heuristicCoverageScore=sufficient?Number((frameCoverage*.5+playerCoverage*.5).toFixed(2)):null;
  const phaseClassificationCoverage=source.length?knownPhaseFrames/source.length:0,minimumPhaseClassificationCoverage=.5,unknownPhaseFrames=missingPossessionFrames+invalidPossessionFrames;
  const ip=summarize(frames,'in_possession',o.minFrames,o.minPhaseCoverage),oop=summarize(frames,'out_of_possession',o.minFrames,o.minPhaseCoverage);
  return{teamId:o.teamId,attackDirection:o.direction,formations:{inPossession:ip,outOfPossession:oop},transitions:frames.filter(f=>f.transition).map(f=>({timestamp:f.timestamp,type:f.transition,shape:f.shape,playerCount:f.playerCount})),frames,evidence:{inputFrames:source.length,knownPhaseFrames,unknownPhaseFrames,missingPossessionFrames,invalidPossessionFrames,malformedFrames,phaseClassificationCoverage,minimumPhaseClassificationCoverage,phaseClassificationWarning:phaseClassificationCoverage<minimumPhaseClassificationCoverage?'low_phase_classification_coverage':null,validShapeFrames:validFrames.length,frameCoverage:Number(frameCoverage.toFixed(2)),meanOutfieldPlayers:Number(meanPlayers.toFixed(1)),playerCoverage:Number(playerCoverage.toFixed(2)),heuristicCoverageScore,sufficient,limitations:['Uses supplied coordinates only; it does not detect or track players in video.','Line grouping uses longitudinal x-gaps only; it does not validate tactical roles, lateral spacing, compactness or staggered line structure.','The dominant-shape frame share and heuristicCoverageScore are descriptive heuristics, not calibrated probabilities, accuracy or confidence.','Substitutions are represented by active IDs in each frame; identity continuity is not inferred.']}};
}
module.exports={estimateMatchShape};
