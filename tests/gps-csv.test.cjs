const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

const html=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const start=html.indexOf('function parseCsvRows(source){');
const end=html.indexOf("$('teamFilter').onchange",start);
assert.ok(start>=0&&end>start,'GPS CSV importer not found');
const importer=html.slice(start,end);

async function importCsv(text){
  const elements={csvFile:{files:[{text:async()=>text}]},csvStatus:{},importCsv:{}};
  const db={players:[{id:'p1',name:'Test Player'}],gps:[]};
  let saves=0;
  const context={$:id=>elements[id],db,uid:()=>String(db.gps.length+1),save:()=>saves++};
  vm.runInNewContext(importer,context);
  await elements.importCsv.onclick();
  return {records:db.gps,status:elements.csvStatus.textContent,saves,disabled:elements.importCsv.disabled};
}

(async()=>{
  const aliases={
    player:['player','playername','athlete','athletename','name'],
    distance:['distance','totaldistance','distancem','totaldistancem','distancekm','totaldistancekm'],
    top:['topspeed','maxtopspeed','maxspeed','maxvelocity','maxvelocityms','maxvelocitymps','topspeedkmh','maxspeedkmh','maxvelocitykmh'],
    hsr:['hsr','hsrdistance','hsrdistancem','hsrdistancekm','highspeeddistance','highspeeddistancem','highspeeddistancekm','highspeedrunningdistance','highspeedrunningdistancem','highspeedrunningdistancekm'],
    rpe:['rpe','srpe','sessionrpe','ratingofperceivedexertion'],
    date:['date','sessiondate','activitydate']
  };
  for(const [key,names] of Object.entries(aliases)){
    for(const name of names){
      const headers={player:'player',distance:'distance',top:'topspeed',hsr:'hsr',rpe:'rpe',date:'date',[key]:name};
      const result=await importCsv(Object.values(headers).join(',')+'\nTest Player,10,9,1,7,2026-12-11');
      assert.equal(result.records.length,1,`${key}: ${name}`);
      const record=result.records[0];
      assert.equal(record.distance,/km$/.test(headers.distance)?10000:10,name);
      assert.ok(Math.abs(record.top-(/kmh$/.test(headers.top)?2.5:9))<1e-10,name);
      assert.equal(record.hsr,/km$/.test(headers.hsr)?1000:1,name);
      assert.equal(record.date,'2026-12-11',name);
      assert.equal(record.source,'CSV import',name);
    }
  }
  const provider=await importCsv('\uFEFFAthlete,Activity Date,Total Distance (km),Max Velocity (km/h),HSR Distance (km),sRPE\r\n"Test Player",2026-12-11,10.25,32.4,0.825,7');
  assert.equal(provider.records[0].distance,10250);
  assert.ok(Math.abs(provider.records[0].top-9)<1e-10);
  assert.equal(provider.records[0].hsr,825);
  assert.equal(provider.records[0].source,'CSV import');
  const rows=await importCsv('player,distance,topspeed,hsr,rpe\nTest Player,0,0,0,0\nTest Player,,1,1,1\nTest Player,-1,1,1,1\nTest Player,1,Infinity,1,1\nTest Player,1,1,1,11\nUnknown,1,1,1,1');
  assert.equal(rows.records.length,1);
  assert.equal(rows.records[0].date,'');
  assert.match(rows.status,/Skipped 1 rows with unmatched players and 4 rows with missing or invalid metrics/);
  assert.equal(rows.saves,1);
  const missing=await importCsv('player,distance (miles),topspeed,hsr,rpe\nTest Player,1,1,1,1');
  assert.match(missing.status,/Missing required columns: distance/);
  assert.equal(missing.saves,0);
  const malformed=await importCsv('player,distance,topspeed,hsr,rpe\n"Test Player,1,1,1,1');
  assert.match(malformed.status,/unclosed quoted field/);
  assert.equal(malformed.records.length,0);
  assert.equal(malformed.disabled,false);
  console.log('GPS CSV importer tests passed.');
})().catch(error=>{console.error(error);process.exitCode=1;});
