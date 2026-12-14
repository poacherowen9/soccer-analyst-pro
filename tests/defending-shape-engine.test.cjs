const assert=require('node:assert/strict');
const E=require('../defending-shape-engine.js');
const forms=Object.keys(E.FORMATIONS),blocks=Object.keys(E.BLOCKS),opps=Object.keys(E.OPPONENTS);
assert.ok(forms.length>=7&&opps.length>=3&&blocks.length===3);
const inside=p=>p.x>=0&&p.x<=105&&p.y>=0&&p.y<=68;
for(const f of forms){
  assert.equal(E.FORMATIONS[f].roles.length,11,f+' must have 11 players');
  for(const b of blocks)for(const o of opps){
    const s=E.buildSession({formation:f,block:b,opponent:o,players:18,keepers:2,duration:90});
    assert.equal(s.drills.length,4);
    assert.equal(s.drills.reduce((a,d)=>a+d.minutes,0),90,'minutes add up');
    assert.ok(s.plan.notes.length>=3,'pressing plan notes');
    assert.ok(s.sources.length>=3,'relevant sources for '+f+' '+b+' '+o);
    for(const st of s.steps){
      assert.equal(Object.keys(st.ours).length,11);assert.equal(Object.keys(st.theirs).length,11);
      assert.ok(Object.values(st.ours).every(inside)&&Object.values(st.theirs).every(inside)&&inside(st.ball),'all players on the pitch');
      assert.ok(st.presser&&st.ours[st.presser],'a presser is named');
      // compactness bands per approach (outfield shape before the press)
      const c=st.compactness;
      assert.ok(c.length>=8&&c.length<=34,`${f} ${b} length ${c.length}`);
      assert.ok(c.width>=24&&c.width<=50,`${f} ${b} width ${c.width}`);
      if(st.inZone){const p=st.ours[st.presser];assert.ok(Math.hypot(p.x-st.ball.x,p.y-st.ball.y)<3.5,'presser arrives near the ball')}
      for(const d of s.drills){for(const r of d.roles)assert.ok(st.ours[r],'drill role exists: '+r)}
    }
  }
}
// block heights: high press holds a higher defensive line than mid block, mid higher than low (same ball)
const ball={x:70,y:34};
const dl=b=>E.shape('4-4-2',b,ball).defensiveLine;
assert.ok(dl('high')>dl('mid')&&dl('mid')>dl('low'));
// ball-side shift: the block moves toward the ball's side
const left=E.shape('4-4-2','mid',{x:60,y:8}).positions,right=E.shape('4-4-2','mid',{x:60,y:60}).positions;
assert.ok(left.LCM.y<right.LCM.y-10);
// wide trigger: ball with their right-back (our left side) in a high press -> our left-sided wide player presses
const high=E.scenario('4-4-2','high','4-3-3');assert.equal(high[2].ballOwner,'RB');assert.equal(high[2].presser,'LM');assert.ok(high[2].trigger);
// low block: deep wide ball on our right is pressed by the right full-back
const low=E.scenario('4-4-2','low','4-2-3-1');assert.equal(low[1].presser,'RB');
// numbers problem against a back three is called out
assert.ok(E.pressingPlan('4-4-2','3-4-3').notes.some(n=>/short in the first line \(2v3\)/.test(n)));
assert.ok(E.pressingPlan('4-3-3','4-3-3').notes.some(n=>/spare player in the first line \(3v2\)/.test(n)));
// opponents never leave the pitch when they attack deep
for(const o of opps){const sh=E.opponentShape(o,36,{x:20,y:34});assert.ok(Object.values(sh).every(p=>p.x>=8||p.id==='GK'))}
// sources: https, unique, attributed
const urls=E.SOURCES.map(s=>s.url);assert.equal(new Set(urls).size,urls.length);
assert.ok(E.SOURCES.length>=30);assert.ok(E.SOURCES.every(s=>/^https:\/\/(www\.)?(fifatrainingcentre\.com|thefa\.com)\//.test(s.url)&&s.who&&s.org&&s.summary.length<220));
assert.throws(()=>E.buildSession({formation:'2-2-6'}),/Choose a formation/);
console.log('Defending shape engine tests passed.');
