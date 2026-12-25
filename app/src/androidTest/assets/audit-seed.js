// Executed inside the previous APK on an isolated test installation.
(() => {
  const M=ForgeCycleModel;
  const programs=['Луч','Бок'].map((name,i)=>{
    const ex=i?'Статика на бок в блоке':'Подъём на луч';
    return {id:'qa-'+i,name,days:[{day:i?'ЧТ':'ПН',name,exercises:[ex],
      exerciseConfig:{[ex]:i?{unit:'seconds',seconds:20,weight:15}:{sets:3,reps:8,weight:25}}}]};
  });
  const start=M.addDays(today(),-((new Date().getDay()+6)%7)-7);
  const c=M.createCycle(programs,start,'qa-cycle');
  c.name='Луч + Бок';c.stage=2;c.status='active';
  const [first,hold]=c.days.map(d=>d.rows[0]);
  first.selected=true;
  c.bases[first.group]={type:'fiveRM',source:'known',date:start,value:40};
  c.weeks[0].loads[first.id]={percent:75,sets:3,reps:8};
  c.weeks[2].manualWeights={[first.id]:27.5};
  c.weeks[4].excluded={[first.id]:true};
  c.weeks[3].common={percent:65,sets:3,reps:10};
  const d=ForgeCycleStudio.read(c,c.id,1,3);
  d.cfg.name='Луч + Бок · правка';
  d.weeks[3].common.percent=72;
  if(!M.validCycle(c))throw Error('Invalid audit fixture');
  const [done,started]=M.sessions(c).map(s=>M.snapshot(c,s));
  const active={id:'qa-current',trainingCycle:started,name:'Бок',date:today(),start:Date.now(),sets:[],
    exercises:[{name:hold.name,cycleRowId:hold.id,unit:'seconds',sets:[{unit:'seconds',seconds:23,reps:0,weight:15,done:false}]}]};
  const data={...state,programs,trainingCycles:[c],active,
    workouts:[{id:'qa-done',trainingCycle:done,date:start,name:'Луч',duration:35,note:'Техника',
      sets:[{exercise:first.name,cycleRowId:first.id,weight:30,reps:8,done:true}]}],
    customExercises:['QA'],n8ExerciseNotes:{QA:'Контроль'},n8Favorites:['QA'],
    n9UserPhotos:{QA:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/s9sAAAAASUVORK5CYII='},
    weights:[{date:start,weight:77}],goals:{...state.goals,protein:133},
    foods:[{id:'qa-food',date:start,meal:'Завтрак',name:'Каша',grams:100,cal:150,protein:4,fat:2,carbs:29}]};
  data.n10Recipes=[{id:'qa-recipe',name:'Каша',servings:1,items:data.foods}];
  data.mealTemplates=[{id:'qa-meal',name:'Утро',items:data.foods}];
  M.validateArchive(data);
  forgeCommitDiary(data);
  localStorage.setItem('forge_cycle_builder_v2',JSON.stringify(d));
  if (!ForgeScreenLayout.saveOrder('home',['weight','food','quick','rhythm','last'],['last'])) throw Error('Card order failed');
  const keys=['forge_v2','forge_cycle_builder_v2','forge_screen_layout_v1'];
  localStorage.setItem('qa-before',JSON.stringify(Object.fromEntries(keys.map(k=>[k,localStorage.getItem(k)]))));
  return true;
})()
