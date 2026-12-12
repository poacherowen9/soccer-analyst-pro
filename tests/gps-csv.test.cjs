const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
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
  const readme=fs.readFileSync(path.join(__dirname,'../README.md'),'utf8');
  for(const [key,label] of Object.entries({player:'Player',date:'Date (optional)',distance:'Total distance',top:'Maximum speed',hsr:'High-speed distance',rpe:'Exertion'})){
    const line=readme.split('\n').find(row=>row.startsWith(`| ${label} |`));
    assert.ok(line,`README missing ${label} aliases`);
    const documented=Array.from(line.split('|')[2].matchAll(/`([^`]+)`/g),match=>match[1]);
    assert.deepEqual(documented,aliases[key],`README aliases differ for ${key}`);
  }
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
  for(const [file,expected] of [
    ['generic-metres.csv',{distance:10000,top:8.5,hsr:700,rpe:6,date:'2026-12-10'}],
    ['generic-kilometres.csv',{distance:10250,top:9,hsr:825,rpe:7,date:'2026-12-11'}]
  ]){
    const text=fs.readFileSync(path.join(__dirname,'fixtures/gps-csv',file),'utf8');
    const result=await importCsv('\uFEFF'+text.replace(/\n/g,'\r\n'));
    assert.equal(result.records.length,1,file);
    for(const [key,value] of Object.entries(expected)){
      if(key==='top')assert.ok(Math.abs(result.records[0][key]-value)<1e-10,file);
      else assert.equal(result.records[0][key],value,file);
    }
    assert.equal(result.records[0].source,'CSV import',file);
  }
  const rows=await importCsv('player,distance,topspeed,hsr,rpe\nTest Player,0,0,0,0\nTest Player,,1,1,1\nTest Player,-1,1,1,1\nTest Player,1,Infinity,1,1\nTest Player,1,1,1,11\nTest Player,1,12x,1,1\nTest Player,1,1, ,1\nTest Player,1,1,1,NaN\nUnknown,1,1,1,1');
  assert.equal(rows.records.length,1);
  assert.equal(rows.records[0].date,'');
  assert.match(rows.status,/Skipped 1 rows with unmatched players and 7 rows with missing or invalid metrics/);
  assert.equal(rows.saves,1);
  const first=await importCsv('player,distance,distancekm,topspeed,hsr,rpe\nTest Player,10,99,1,1,1');
  assert.equal(first.records[0].distance,10);
  const missing=await importCsv('player,distance (miles),topspeed,hsr,rpe\nTest Player,1,1,1,1');
  assert.match(missing.status,/Missing required columns: distance/);
  assert.equal(missing.saves,0);
  const malformed=await importCsv('player,distance,topspeed,hsr,rpe\n"Test Player,1,1,1,1');
  assert.match(malformed.status,/unclosed quoted field/);
  assert.equal(malformed.records.length,0);
  assert.equal(malformed.disabled,false);
  console.log('GPS CSV importer tests passed.');
})().catch(error=>{console.error(error);process.exitCode=1;});
