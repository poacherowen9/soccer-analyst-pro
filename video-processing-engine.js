(function(root){
'use strict';
const FORMAT='soccer-performance-lab-video-processing-plan';
function finite(value,name){if(typeof value!=='number'||!Number.isFinite(value))throw new TypeError(name+' must be a finite number');return value}
function createPlan(input){
 if(!input||typeof input!=='object')throw new TypeError('Plan settings are required.');
 const duration=finite(input.durationSeconds,'durationSeconds'),fps=finite(input.targetFps,'targetFps'),chunkSeconds=finite(input.chunkSeconds??30,'chunkSeconds'),start=finite(input.startSeconds??0,'startSeconds'),end=finite(input.endSeconds??duration,'endSeconds');
 if(duration<=0||start<0||end<=start||end>duration)throw new RangeError('The selected video interval must be within the positive video duration.');
 if(fps<0.1||fps>10)throw new RangeError('targetFps must be between 0.1 and 10 for this processing profile.');
 if(chunkSeconds<5||chunkSeconds>120)throw new RangeError('chunkSeconds must be between 5 and 120.');
 const sampleCount=Math.ceil((end-start)*fps-1e-9),samplesPerChunk=Math.max(1,Math.floor(chunkSeconds*fps)),chunkCount=Math.ceil(sampleCount/samplesPerChunk);
 const plan={format:FORMAT,version:1,durationSeconds:duration,startSeconds:start,endSeconds:end,targetFps:fps,chunkSeconds,sampleCount,samplesPerChunk,chunkCount,planKey:[duration,start,end,fps,chunkSeconds].map(n=>Number(n.toFixed(6))).join('|')};
 return Object.freeze(plan);
}
function getChunk(plan,index){
 if(!plan||plan.format!==FORMAT||plan.version!==1)throw new TypeError('A valid video processing plan is required.');
 if(!Number.isInteger(index)||index<0||index>=plan.chunkCount)throw new RangeError('Chunk index is outside the processing plan.');
 const first=index*plan.samplesPerChunk,count=Math.min(plan.samplesPerChunk,plan.sampleCount-first),samples=[];
 for(let offset=0;offset<count;offset++){const sampleIndex=first+offset;samples.push({sampleIndex,timestampSeconds:Number((plan.startSeconds+sampleIndex/plan.targetFps).toFixed(6)),chunkIndex:index})}
 return{chunkIndex:index,firstSampleIndex:first,sampleCount:count,startSeconds:samples[0]?.timestampSeconds??null,endSeconds:samples.at(-1)?.timestampSeconds??null,samples};
}
function createCheckpoint(plan,videoSha256,completed=[]){
 if(!plan||plan.format!==FORMAT)throw new TypeError('A valid video processing plan is required.');
 if(typeof videoSha256!=='string'||! /^[a-f0-9]{64}$/i.test(videoSha256))throw new TypeError('videoSha256 must be a 64-character SHA-256 hex digest.');
 const indices=[...new Set(completed)];
 if(indices.some(i=>!Number.isInteger(i)||i<0||i>=plan.chunkCount))throw new RangeError('Completed chunk indices must belong to the plan.');
 indices.sort((a,b)=>a-b);
 return{format:'soccer-performance-lab-video-checkpoint',version:1,videoSha256:videoSha256.toLowerCase(),planKey:plan.planKey,completedChunkIndices:indices,updatedAt:null};
}
function validateCheckpoint(plan,videoSha256,checkpoint){
 if(!checkpoint||checkpoint.format!=='soccer-performance-lab-video-checkpoint'||checkpoint.version!==1)return{valid:false,reason:'unsupported_checkpoint'};
 if(typeof videoSha256!=='string'||! /^[a-f0-9]{64}$/i.test(videoSha256))return{valid:false,reason:'invalid_video_hash'};
 if(checkpoint.videoSha256!==videoSha256.toLowerCase())return{valid:false,reason:'source_video_changed'};
 if(checkpoint.planKey!==plan.planKey)return{valid:false,reason:'processing_settings_changed'};
 try{createCheckpoint(plan,videoSha256,checkpoint.completedChunkIndices)}catch{return{valid:false,reason:'invalid_completed_chunks'}}
 return{valid:true,reason:null,completedChunkIndices:[...checkpoint.completedChunkIndices].sort((a,b)=>a-b)};
}
function remainingChunks(plan,checkpoint){
 const done=new Set(checkpoint?.completedChunkIndices||[]);
 return Array.from({length:plan.chunkCount},(_,i)=>i).filter(i=>!done.has(i));
}
function completeChunk(plan,videoSha256,checkpoint,index){
 const validation=validateCheckpoint(plan,videoSha256,checkpoint);
 if(!validation.valid)throw new Error('Cannot resume video processing: '+validation.reason);
 if(!Number.isInteger(index)||index<0||index>=plan.chunkCount)throw new RangeError('Chunk index is outside the processing plan.');
 return createCheckpoint(plan,videoSha256,[...validation.completedChunkIndices,index]);
}
const api={createPlan,getChunk,createCheckpoint,validateCheckpoint,remainingChunks,completeChunk};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
root.SoccerVideoProcessingEngine=api;
})(typeof globalThis!=='undefined'?globalThis:this);
