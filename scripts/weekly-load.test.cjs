'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const M=require('../app/src/main/assets/training-cycles-core.js');
const Studio=require('../app/src/main/assets/cycle-studio.js');
const start='2026-11-16';
const programs=[
  {id:'ray',name:'Луч',days:[{name:'Луч',day:'ПН',exercises:['Подъём на луч']}]},
  {id:'side',name:'Бок',days:[{name:'Бок',day:'ЧТ',exercises:['Тяга',{name:'Удержание',unit:'seconds',seconds:20}]}]}
];
const base=(value,type='oneRM',side='both')=>({type,value,side,date:start,source:'known',block:1});
const archive=c=>M.validateArchive({trainingCycles:[JSON.parse(JSON.stringify(c))],workouts:[]});
const rows=c=>c.days.flatMap(d=>d.rows);
function plan(){
  const d=Studio.blank('plan',start);
  Object.assign(d.cfg,{mode:'repeat',work:7,off:1,repeats:2});
  Object.assign(d,M.calendar(d.cfg));
  const c=M.buildCycle(programs,d);
  const [a,b,h]=rows(c);
  a.spec.history=[base(40,'fiveRM')];
  b.spec.history=[base(72,'trainingMax')];
  h.spec.history=[{...base(10,'hold'),seconds:20}];
  c.weeks[0].overrides={percent:55,sets:5,reps:9,notes:'Плавно'};
  c.weeks[0].shareWithHolds={percent:true,sets:true};
  return c;
}

test('Shared load, two programs, separate bases and seconds. No fake maxima',()=>{
  const c=plan(), [a,b,h]=rows(c);
  const load=row=>M.plannedLoad(c,0,row);
  assert.equal(c.weeks.length,16);
  assert.equal(c.weeks[7].kind,'deload');
  assert.equal(load(a).weight,22);
  assert.equal(load(b).raw,39.6);
  assert.equal(load(b).weight,40);
  assert.equal(load(h).raw,5.5);
  assert.equal(load(h).weight,5);
  assert.equal(load(h).seconds,20);
  assert.equal(load(h).reps,undefined);
  assert.equal(load(h).sets,5);
  assert.equal(load(h).notes,'Плавно');
  c.weeks[0].overrides.seconds=12;
  assert.equal(load(h).weight,null);
  assert.equal(a.original.weight,null);
  a.spec.history=[];
  assert.equal(load(a).weight,null);
  archive(c);
});

test('Week edit respects individual % and fixed weight. Week reset bypasses profile without changing other weeks',()=>{
  const c=plan(), [a,b,h]=rows(c), w=c.weeks[0];
  const load=row=>M.plannedLoad(c,0,row);
  c.programLoads[a.programKey]={reps:12};
  a.spec.params={percent:85,sets:3};
  w.rules[a.key]={percent:75,notes:'Угол 90°',sets:6};
  w.rules[b.key]={weight:32.5,reps:8};
  w.rules[h.key]={seconds:15,weight:7.25};
  w.overrides.percent=65;
  assert.equal(load(a).weight,30);
  assert.equal(load(a).sets,6);
  assert.equal(load(b).weight,32.5);
  assert.equal(load(b).reps,8);
  assert.equal(load(b).sets,5);
  assert.equal(load(h).weight,7.25);
  assert.equal(load(h).seconds,15);
  Studio.flag(w,'excluded',a.key,true);
  assert.equal(load(a).weight,null);
  assert.equal(load(a).percent,null);
  Studio.resetRow(w,a);
  assert.equal(load(a).weight,26);
  assert.equal(load(a).sets,5);
  assert.equal(load(a).reps,9);
  assert.equal(load(a).notes,'Угол 90°');
  assert.equal(M.plannedLoad(c,1,a).weight,34);
  assert.equal(M.plannedLoad(c,1,a).reps,12);
  assert.equal(M.plannedLoad(c,1,a).sets,3);
  assert.equal(load(b).weight,32.5);
  archive(c);
});

test('Reshaping 7+1 to 6+2 preserves absolute week adjustments and comments. Copy respects target settings',()=>{
  const c=plan(),[a,b,h]=rows(c), w=c.weeks[6];
  w.overrides={percent:81,reps:7,notes:'Сохранить'};
  w.rules[a.key]={percent:75,high:80};
  w.rules[b.key]={weight:31.25};
  w.rules[h.key]={seconds:22};
  Studio.flag(w,'excluded',h.key,true);
  c.config.work=6;c.config.off=2;
  const before=structuredClone(c.weeks);
  c.weeks=Studio.reconcileWeeks(c.weeks,M.calendar(c.config).weeks);
  assert.equal(c.weeks[6].kind,'deload');
  assert.deepEqual(c.weeks[6].overrides,before[6].overrides);
  assert.deepEqual(c.weeks[6].rules,before[6].rules);
  assert.deepEqual(c.weeks[6].excluded,before[6].excluded);
  c.weeks[0].rules[b.key]={weight:72};
  c.weeks[6]=Studio.copyLoad(c.weeks[0],c.weeks[6]);
  assert.equal(c.weeks[6].overrides.notes,'Сохранить');
  assert.equal(c.weeks[6].overrides.percent,55);
  assert.equal(c.weeks[6].rules[b.key].weight,31.25);
  assert.deepEqual(c.weeks[6].excluded,before[6].excluded);
  assert.equal(c.weeks[6].slot,'d1');
  archive(c);
});

test('V1 shared settings do not materialize per-exercise overrides, preserve dated history and manual exceptions',()=>{
  const c=M.createCycle(programs,start,'v1'),[a,b,h]=rows(c);
  for(const r of rows(c))r.selected=true;
  c.status='active';
  c.bases[a.group]={type:'fiveRM',value:40,date:start,source:'known'};
  c.bases[b.group]={type:'oneRM',value:60,date:start,source:'known'};
  c.bases[h.group]=M.holdBasis('known',start,20,20);
  const day=M.sessions(c)[0], done={id:'done',trainingCycle:M.snapshot(c,day)};
  const original=structuredClone(done);
  const d=Studio.read(c,c.id,1,1);
  d.weeks[1].common={percent:60,reps:9,sets:4,seconds:20,notes:'Амплитуда'};
  d.weeks[1].loads[b.id]={reps:12,percent:70};
  d.weeks[1].manualWeights={[h.id]:9};
  const edited=Studio.legacyPlan(d);
  Studio.pinLegacy(c,edited,[done],null,start);
  assert.equal(M.plannedLoad(edited,1,a).weight,25);
  assert.equal(M.plannedLoad(edited,1,b).weight,42.5);
  assert.equal(M.plannedLoad(edited,1,b).reps,12);
  assert.equal(M.plannedLoad(edited,1,h).weight,9);
  assert.equal(M.plannedLoad(edited,1,h).seconds,20);
  Studio.resetRow(edited.weeks[1],b);
  assert.equal(M.plannedLoad(edited,1,b).percent,60);
  assert.equal(M.plannedLoad(edited,1,b).reps,9);
  Studio.flag(edited.weeks[1],'excluded',a.id,true);
  assert.equal(M.plannedLoad(edited,1,a).weight,null);
  assert.deepEqual(edited.locks[day.key],original.trainingCycle);
  assert.deepEqual(done,original);
  M.validateArchive(JSON.parse(JSON.stringify({trainingCycles:[edited],workouts:[done]})));
  edited.weeks[1].common.percent=101;
  assert.equal(M.validCycle(edited),false);
});

test('Editing current maxima preserves the opposite hand and previous, active or offline snapshots',()=>{
  const c=plan(),[a]=rows(c);
  a.spec.history=[base(25,'fiveRM','left'),base(40,'oneRM','right')];
  a.spec.side='left';
  const live={id:'active',trainingCycle:M.snapshot(c,M.sessions(c)[0])};
  const d=Studio.read(c,c.id,1,0);
  d.profiles[a.key].side='right';
  d.profiles[a.key].history.push(base(50,'oneRM','right'));
  d.weeks[0].overrides.percent=80;
  const next=M.buildCycle(Studio.selected(d,[]),d);
  M.freezePast(c,next,[],live,start);
  assert.deepEqual(next.locks['0:d0'],live.trainingCycle);
  assert.equal(live.trainingCycle.rows[0].basis.value,25);
  assert.equal(M.plannedLoad(next,1,rows(next)[0]).basis.value,50);
  assert.equal(rows(next)[0].spec.history[0].value,25);
  M.validateArchive({trainingCycles:[next],active:live,workouts:[]});
  next.weeks[0].excluded={[a.key]:123};
  assert.equal(M.validCycle(next),false);
});
