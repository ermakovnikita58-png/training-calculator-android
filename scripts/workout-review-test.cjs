const { test } = require('node:test');
const assert = require('node:assert/strict');
const { review,previousBest } = require('../app/src/main/assets/workout-review-core.js');
const { prefillWorkout } = require('../app/src/main/assets/quick-diary-core.js');

const press = 'Жим';
const planned = { weight:60, sets:2, reps:10, percent:75, basis:{type:'oneRM',value:80} };
const set = (reps,weight=60,done=true) => ({weight,reps,done});
const entry = (sets, plan=planned) => ({name:press,planned:plan,sets});
const draft = (...exercises) => ({id:'current',date:'2026-12-17',exercises});

test('75% intensity and 85% completion are distinct, source remains untouched',() => {
  const active = draft(entry([set(10),set(7)]));
  const before = structuredClone(active);
  const data = review(active);
  assert.equal(data.completion,85);
  assert.equal(data.rows[0].percent,75);
  assert.deepEqual(data.rows[0].intensities,[75,75]);
  assert.deepEqual(data.reps,{actual:17,planned:20});
  assert.equal(data.volume,1020);
  assert.equal(data.plannedVolume,1200);
  assert.deepEqual(active,before);
});

test('caps each set and each dimension, counts extras, skips warmups',() => {
  const data = review(draft(entry([{...set(10,20),type:'warmup'},set(20,30),set(5,120),set(20,120)])));
  assert.equal(data.completion,50);
  assert.equal(data.sets,3);
  assert.equal(data.plannedSets,2);
  assert.deepEqual(data.reps,{actual:45,planned:20});
  assert.equal(data.hasExtras,true);
  assert.equal(review(draft(entry([set(50,100),set(1,1,false)]))).completion,50);
});

test('uses snapshot row id over live values and separate comparable hold durations',() => {
  const hold = {rowId:'e1',name:press,unit:'seconds',motion:'hold',side:'left',weight:20,sets:2,seconds:20,
    basis:{type:'hold',value:40,seconds:20,side:'left'},percent:50};
  const active = draft({name:press,cycleRowId:'e1',unit:'seconds',side:'left',motion:'hold',
    sets:[{done:true,weight:20,seconds:20,reps:0},{done:true,weight:10,seconds:10,reps:0}]},
    {...entry([set(10),set(7)],{sets:4,reps:50}),cycleRowId:'e0'});
  active.trainingCycle = {rows:[{...planned,name:press,rowId:'e0'},hold]};
  const data = review(active);
  assert.equal(data.rows[0].completion,62.5);
  assert.deepEqual(data.rows[0].intensities,[50,null]);
  assert.deepEqual(data.seconds,{actual:30,planned:40});
  assert.deepEqual(data.reps,{actual:17,planned:20});
  assert.equal(data.volume,1020);
  assert.equal(data.completion,73.75);
  active.exercises.shift();
  const skipped = review(active);
  assert.equal(skipped.completion,42.5);
  assert.deepEqual(skipped.seconds,{actual:0,planned:40});
});

test('accounts for bodyweight and bands without assigning fictional volume',() => {
  const data = review(draft(
    {...entry([set(5,0)],{...planned,sets:1,weight:0}),motion:'body'},
    {...entry([set(10,10)],{...planned,sets:1,weight:40}),motion:'band'}));
  assert.equal(data.completion,75);
  assert.equal(data.volume,0);
  assert.equal(data.plannedVolume,null);
  assert.equal(data.rows[0].percent,null);
  assert.equal(data.rows[1].basis,null);
});

test('prefilling from history never replaces the ordinary baseline',() => {
  const active = prefillWorkout(draft({name:press,sets:[set(10,60,false)]}),
    [{date:'2026-12-16',sets:[{...set(7,50),exercise:press}]}]);
  active.exercises[0].sets[0].done = true;
  const data = review(active,[],[{type:'oneRM',value:80}]);
  assert.equal(data.rows[0].percent,75);
  assert.deepEqual(data.rows[0].intensities,[62.5]);
  assert.equal(data.plannedVolume,600);
  assert.equal(data.volume,350);
  assert.equal(data.rows[0].record,null);
});

test('unknown plan, wrong side, missing maximum and invalid quantities stay unknown',() => {
  const noPlan = review(draft({name:press,sets:[set(8)]}));
  assert.equal(noPlan.completion,null);
  assert.equal(noPlan.plannedSets,null);
  assert.equal(noPlan.rows[0].percent,null);
  assert.deepEqual(noPlan.rows[0].intensities,[null]);
  assert.equal(review(draft(entry([set(NaN)]))).completion,null);
  const wrongSide = review(draft(entry([set(10)],{...planned,basis:{type:'fiveRM',value:75,side:'right'}})));
  assert.equal(wrongSide.rows[0].basis,null);
  assert.equal(review(draft()).completion,null);
});

test('different actual and planned intensity with rounding and adjusted maximum',() => {
  const data = review(draft(entry([set(10,62.5)],{ ...planned,weight:62.5,percent:77,
    basis:{type:'trainingMax',value:75,adjustedValue:80}})));
  assert.equal(data.rows[0].percent,77);
  assert.deepEqual(data.rows[0].intensities,[78.125]);
});

test('only strict historical weight improvements for comparable dynamic lifts qualify',() => {
  const active = draft({...entry([set(5,70)]),side:'right'});
  const old = [{date:'2026-12-14',sets:[
    {exercise:press,...set(4,72),side:'left'},{exercise:press,...set(5,92),side:'right',motion:'eccentric'},
    {exercise:press,...set(7,80),side:'right',done:false},{exercise:press,...set(7,80),side:'right',type:'warmup'},
    {exercise:press,...set(7,65),side:'right'}]}];
  assert.deepEqual(previousBest(active,old),[65]);
  assert.deepEqual(review(active,previousBest(active,old)).rows[0].record,{weight:70,previous:65});
  assert.equal(review(active,[]).rows[0].record,null);
  assert.equal(review(active,[70]).rows[0].record,null);
  active.exercises[0].sets[0].weight = 50;
  assert.equal(review(active,[65]).rows[0].record,null);
});
