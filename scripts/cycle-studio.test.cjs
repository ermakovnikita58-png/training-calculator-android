'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const M=require('../app/src/main/assets/training-cycles-core.js');
const Studio=require('../app/src/main/assets/cycle-studio.js');
const start='2026-11-16';
const json=data=>JSON.parse(JSON.stringify(data));

// Execute the existing FORGE lifts and formulas, without the WebView/DOM.
const src=fs.readFileSync(path.join(__dirname,'../app/src/main/assets/index.html'),'utf8');
const reference=src.slice(src.indexOf('const PL_LIFTS='),src.indexOf('function plUpdateNumber('));
function power(mode,overrides={}) {
  const {keys,lifts,blocks,base,weight,config}=vm.runInNewContext(reference+
    '\nconst state={strength:plDefault()};({keys:PL_KEYS,lifts:PL_LIFTS,blocks:PL_CYCLES,base:plBase,weight:plWeight,config:state.strength})');
  Object.assign(config,{mode,overrides,one:{sq:107,be:90,de:0}});
  const bases=Object.fromEntries(keys.map(k=>[k,base(k)]));
  const drafts=Array.from(blocks,(block,index)=>Studio.strength({
    id:'personal-'+index,start,index,block,keys,lifts,bases,overrides,measured:start
  }));
  return {drafts,blocks,keys,weight,bases};
}
function build(d) {
  const c=M.buildCycle(Studio.selected(d,[]),d);
  assert.ok(M.validCycle(c),'a real serializable program and cycle');
  return c;
}
for(const mode of ['five','one']){
  test('All four strength blocks agree with plWeight, reps, sets and controls in '+mode+' mode',()=>{
    const overrides={'0:1:sq':42.5,'1:6:de':73.75,'2:4:be':0,'3:1:de':80};
    const {drafts,blocks,keys,weight,bases}=power(mode,overrides);
    assert.deepEqual(drafts.map(d=>d.weeks.length),[10,8,8,4]);
    assert.deepEqual(bases,mode==='five'?{sq:75,be:77.5,de:80}:{sq:105,be:90,de:80});
    let checked=0;
    drafts.forEach((d,index)=>{
      const c=build(d);
      const restored=build(Studio.read(json(c),c.id,1,1));
      assert.equal(restored.id,c.id);
      for(const item of M.sessions(c)){
        const [percents,amounts,kind]=blocks[index].weeks[item.week];
        const i=c.days.indexOf(item.day);
        const row=item.day.rows[0];
        const load=M.plannedLoad(c,item.week,row);
        const snap=M.snapshot(c,item);
        assert.ok(M.validSnapshot(json(snap)));
        assert.deepEqual(json(M.plannedLoad(restored,item.week,restored.days[i].rows[0])),json(load));
        if(percents){
          assert.equal(load.weight,weight(keys[i],index,item.week));
          assert.equal(load.sets+'×'+load.reps,amounts[i]);
          const manual=Object.hasOwn(overrides,[index,item.week,keys[i]].join(':'));
          assert.equal(load.percent,manual?null:percents[i]);
          assert.equal(load.basis?.value,manual?undefined:bases[keys[i]]);
        }else{
          assert.equal(c.weeks[item.week].event,kind);
          assert.equal(load.percent,null);
          assert.equal(load.weight,null);
          assert.equal(load.reps,kind==='test5'?5:1);
        }
        checked++;
      }
    });
    assert.equal(checked,90);
  });
}

const program={id:'p',name:'Сила и выносливость',days:[{name:'День рук',day:'ПН',exercises:[
  {name:'Пронация',sets:3,reps:8,weight:25,exerciseId:'rev-1'},
  {name:'Удержание луча',sets:3,unit:'seconds',seconds:25,weight:12.5,rest:75}
]}]};
function classic(preset='arm'){
  const c=M.createCycle(program,start,'old',M.addDays(start,55),preset);
  c.status='active';
  c.stage=2;
  for(const row of c.days[0].rows)row.selected=true;
  c.bases.b0={value:70,type:'fiveRM',source:'known',date:start};
  c.bases.b1={value:30,type:'hold',seconds:25,source:'known',date:start};
  return c;
}
test('An old plan is its own source. A removed program or changed live exercise must not change its days',()=>{
  const c=classic();
  const original=json(c);
  const d=Studio.read(c,c.id,1,3);
  assert.equal(Studio.selected(d,[{...program,name:'Changed',days:[]}])[0].name,program.name);
  const next=Studio.legacyPlan(d);
  assert.deepEqual(json(next.days),original.days);
  assert.deepEqual(next.bases,c.bases);
  assert.equal(next.week,3);
  assert.deepEqual(next.weeks,c.weeks);
  assert.deepEqual(next.schedule,c.schedule);
  assert.deepEqual(c,original);
  M.validateArchive({workouts:[],trainingCycles:[json(next)]});
});

test('Program selection keeps old IDs and does not mutate controls, past sessions, actual sets or holds',()=>{
  const c=classic();
  const days=M.sessions(c);
  const done={id:'done',trainingCycle:M.snapshot(c,days[0]),sets:[{cycleRowId:'e1',weight:17.5,unit:'seconds',seconds:24,done:true}]};
  const active={id:'live',trainingCycle:M.snapshot(c,days[1])};
  const before=json({done,active,c});
  const d=Studio.read(c,c.id,1,2);
  const p={...program,id:'another'};
  Studio.addLegacyProgram(d,p);
  d.programs.unshift(p.id);
  d.weeks[2].manualWeights={e0:42.5};
  d.weeks[2].loads.e1={seconds:31,sets:5,percent:65};
  const next=Studio.legacyPlan(d);
  next.weeks[3]=Studio.legacyCopy(next,2);
  Studio.pinLegacy(c,next,[done],active,M.addDays(start,4));
  const items=M.sessions(next,[done],active);
  assert.deepEqual(items.find(v=>v.state==='started').snapshot,active.trainingCycle);
  assert.deepEqual(items.find(v=>v.state==='done').workout.sets,done.sets);
  assert.deepEqual(json({done,active,c}),before);
  for(const i of [2,3]){
    assert.equal(M.plannedLoad(next,i,next.days[0].rows[0]).weight,42.5);
    assert.equal(M.plannedLoad(next,i,next.days[0].rows[1]).seconds,31);
    assert.equal(M.plannedLoad(next,i,next.days[0].rows[1]).reps,undefined);
    assert.equal(M.plannedLoad(next,i,next.days[0].rows[1]).weight,20);
  }
  M.validateArchive(json({workouts:[done],active,trainingCycles:[next]}));
  const shortened=structuredClone(next);
  shortened.weeks.length=1;
  assert.throws(()=>Studio.pinLegacy(c,shortened,[done],active,start),/Сокращение/);
});

test('Older capped and rounded prescriptions remain valid snapshots on edit and JSON restore',()=>{
  const c=classic('power');
  c.bases.b0={type:'oneRM',value:52,source:'known',date:start};
  const snap=M.snapshot(c,M.sessions(c).at(-1));
  assert.equal(snap.rows[0].weight,42.5);
  assert.equal(snap.rows[0].percent,85);
  assert.ok(M.validSnapshot(snap));
  const wrong=json(snap);
  wrong.rows[0].weight=40;
  assert.equal(M.validSnapshot(wrong),false);
  const next=Studio.legacyPlan(Studio.read(c,c.id,1,1));
  Studio.pinLegacy(c,next,[],null,M.addDays(start,80));
  M.validateArchive(json({workouts:[],trainingCycles:[next]}));
});

test('V2 active IDs, day and row keys, scheduled moves and custom weights survive editing and restore',()=>{
  const c=build(power('five').drafts[0]);
  c.schedule['2:d2']={date:M.addDays(start,16)};
  const original=json(c);
  const live={id:'active',trainingCycle:M.snapshot(c,M.sessions(c)[0])};
  const d=Studio.read(c,c.id,1,0);
  d.weeks[0].rules[c.days[0].rows[0].key]={weight:42.5};
  d.weeks[1].rules[c.days[0].rows[0].key]={weight:47.5};
  d.programs.unshift(program.id);
  const next=M.buildCycle(Studio.selected(d,[program]),d);
  M.freezePast(c,next,[],live,start);
  assert.deepEqual(json(c),original);
  const items=M.sessions(next,[],live);
  assert.deepEqual(items.find(it=>it.state==='started').snapshot,live.trainingCycle);
  assert.equal(next.days[1].rows[0].id,c.days[0].rows[0].id);
  assert.equal(M.plannedLoad(next,1,next.days[1].rows[0]).weight,47.5);
  assert.deepEqual(next.schedule,c.schedule);
  M.validateArchive(json({workouts:[],active:live,trainingCycles:[next]}));
});

test('The dated meet uses the competition day and keeps three lifts; without a date use selected days',()=>{
  const d=power('one').drafts[3];
  d.cfg.eventDate='2026-12-10';
  const c=build(d);
  assert.deepEqual(M.sessions(c).slice(-3).map(item=>item.date),Array(3).fill('2026-12-10'));
  assert.equal(M.sessions(c).at(-3).day.name,'Присед');
  d.cfg.eventDate='';
  assert.deepEqual(M.sessions(build(d)).slice(-3).map(item=>item.date),['2026-12-07','2026-12-09','2026-12-11']);
});
