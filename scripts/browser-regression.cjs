const assert=require('assert/strict');
const {chromium}=require('playwright');
const {pathToFileURL}=require('url'),path=require('path');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.FORGE_CHROMIUM?{executablePath:process.env.FORGE_CHROMIUM}:{})});
 try {
 if(process.env.FORGE_ONLY_BUILDER) return await checkBuilder(browser);
 const page=await browser.newPage({viewport:{width:390,height:844}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(pathToFileURL(path.resolve(__dirname,'../app/src/main/assets/index.html')).href);
 await page.waitForTimeout(500);
 await page.evaluate(()=>{state.active={name:'Проверка',date:new Date().toISOString(),exercises:[]};forgeOpenExercisePicker('workout')});
 
 await page.evaluate(()=>x7OpenGroup(encodeURIComponent('Плечи')));
 
 await page.locator('[onclick="x7ShowGroups()"]').click();
 await page.evaluate(()=>{x7OpenGroup(encodeURIComponent('Плечи'));x7OpenDetail(encodeURIComponent('Разведение гантелей в стороны'),true)});
 
 await page.locator('#x7DetailBack [data-vs-action="add"]').click();
 assert.equal(await page.evaluate(()=>state.active.exercises[0].name),'Разведение гантелей в стороны');
 await page.reload();
 assert.equal(await page.evaluate(()=>state.active.exercises[0].name),'Разведение гантелей в стороны');
 await page.evaluate(()=>{forgeDraft={name:'Тест',day:'Понедельник',focus:'Плечи',exercises:[]};forgeOpenExercisePicker('day');x7OpenGroup(encodeURIComponent('Плечи'))});
 await page.locator('.x7row').filter({hasText:'Жим штанги стоя'}).first().click();
 assert.equal(await page.evaluate(()=>forgeDraft.exercises[0].name),'Жим штанги стоя');
 assert.equal(await page.evaluate(()=>state.active.exercises.length),1);
 const catalog=await page.evaluate(()=>forgeRefreshCatalog().map(x=>[x.name,x.group]));
 const original=JSON.parse(require('fs').readFileSync(path.resolve(__dirname,'../artwork/original-catalog.json')));
 assert.deepEqual(catalog,original.map(x=>x.slice(0,2)));
 const broken=await page.locator('img').evaluateAll(imgs=>imgs.filter(i=>i.offsetParent&&(!i.complete||i.naturalWidth===0)).map(i=>i.src));
 assert.deepEqual(broken,[]);assert.deepEqual(errors,[]);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 console.log('PASS: offline mobile browser, group menu, detail/add, workout persistence after reload, program target, unchanged 556-entry catalog, no broken visible images or JS errors.');
 await page.close();
 const cycle=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true,offline:true});
 const cycleErrors=[];
 cycle.on('pageerror',error=>cycleErrors.push(error.message));
 await cycle.goto(pathToFileURL(path.resolve(__dirname,'../app/src/main/assets/index.html')).href);
 try { await checkCycle(cycle); }
 catch (error) {
   if (process.env.FORGE_CYCLE_SCREENSHOTS) await cycle.screenshot({path:path.join(process.env.FORGE_CYCLE_SCREENSHOTS,'failure.png')});
   if (cycleErrors.length) console.error(cycleErrors);
   throw error;
 }
 assert.deepEqual(cycleErrors,[]);
 await checkBuilder(browser);
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});

async function checkCycle(page) {
 const context=page.context();
 await context.setOffline(true);
 page.setDefaultTimeout(8000);
 page.setDefaultNavigationTimeout(30000);
 page.on('dialog',dialog=>dialog.accept());
 await page.evaluate(()=>{
  closeModal();
  state.active=null;
  state.programs=[];
  state.currentProgram=null;
  state.trainingCycles=[];
  save();
  showPage('plan');
 });
 const fs=require('node:fs/promises');
 const screenshots=process.env.FORGE_CYCLE_SCREENSHOTS;
 if(screenshots)await fs.mkdir(screenshots,{recursive:true});
 const shot=async(name)=>{if(screenshots)await page.screenshot({path:path.join(screenshots,name+'.png')});};
 for(const [index,name,size] of [[0,'Луч',10],[1,'Бок',10],[2,'Кисть',1]]){
  await page.locator('#plan [data-fc=template][data-index="'+index+'"]').click();
  assert.equal(await page.locator('#fc-heading').textContent(),name);
  assert.equal(await page.locator('#fc-body li').count(),size);
  await shot('template-'+index);
  await page.locator('#forge-cycle').getByRole('button',{name:'Добавить в мои программы',exact:true}).click();
  await page.locator('#n8-program .n8-overlay-head button').first().click();
 }
 await page.locator('#plan [data-fc=template][data-index="2"]').click();
 await page.getByRole('button',{name:'Открыть мою копию',exact:true}).click();
 assert.equal(await page.evaluate(()=>state.programs.length),3);
 assert.equal(await page.evaluate(()=>state.customExercises.filter(item=>item==='Сгибание с конусной ручкой').length),1);
 await page.locator('#n8-program .n8-overlay-head button').first().click();
 await page.evaluate(()=>showPage('plan'));
 const fc=page.locator('#forge-cycle');
 const action=(name,root=fc)=>root.locator('[data-fc="'+name+'"]');
 await page.locator('#plan .fp-tools button').first().click();await action('new',page.locator('#cycles')).click();
 await action('browse').click();
 await fc.locator('.gs-more summary').click();await action('preset').first().click();
 const step=()=>fc.locator('[data-cb=forward]').click();
 const [start,end]=await page.evaluate(()=>{
  const monday=ForgeCycleModel.addDays(today(),(8-new Date().getDay())%7);
  return [monday,ForgeCycleModel.addDays(monday,50)];
 });
 await fc.locator('[name="start"]').fill(start);
 await fc.locator('[name="end"]').fill(dayBefore(start));
 await step();
 assert.match(await fc.locator('[role=alert]').innerText(),/даты|период/i);
 await fc.locator('[name="end"]').fill(end);await step();
 await fc.locator('[name="program-v2"]').nth(0).check();
 await fc.locator('[name="program-v2"]').nth(1).check();
 assert.equal(await fc.locator('[data-select]').count(),20);
 const chosen=fc.locator('.fc-choice').filter({hasText:'Статическое удержание на луч'});
 const firstExercise=fc.locator('[data-select]').first();
 const selectedRow=await firstExercise.getAttribute('data-select');
 await firstExercise.check();
 await chosen.locator('[data-select]').check();
 await shot('exercise-selection');
 await step();
 await page.keyboard.press('Escape');
 await fc.getByRole('heading',{name:'Упражнения',exact:true}).waitFor();
 assert.equal(await action('base-open').count(),2);
 await action('base-open').first().click();
 await fc.locator('[name="type"]').selectOption('fiveRM');
 await fc.locator('[name="weight"]').fill('40');
 await action('base-save').click();
 await action('base-open').last().click();
 await fc.locator('[name="seconds"]').fill('20');
 await fc.locator('[name="weight"]').fill('20');
 await action('base-save').click();
 await page.reload();
 await fc.getByRole('heading',{name:'Стартовые замеры',exact:true}).waitFor();
 await step();await step();await fc.locator('[data-cb=launch]').click();
 assert.equal(await fc.locator('.cb-bar').count(),8);
 await fc.locator('[data-fc=block]').last().click();await fc.locator('[data-fc=pick-week][data-index="6"]').click();
 assert.match(await fc.locator('[data-load="'+selectedRow+'"] [data-load-summary]').textContent(),/95%.*38 кг до округления/);
 for(const [width,height] of [[360,800],[390,844],[412,915],[844,390]]){
  await page.setViewportSize({width,height});
  assert.equal(await fc.evaluate(dialog=>dialog.scrollWidth<=dialog.clientWidth+1 && dialog.getBoundingClientRect().bottom<=innerHeight),true);
 }
 await page.setViewportSize({width:390,height:844});
 await shot('week-plan');
 await fc.locator('[data-fc=block]').first().click();await fc.locator('[data-fc=pick-week][data-index="0"]').click();
 assert.equal(await page.evaluate(()=>state.trainingCycles[0].status),'active');
 await fc.locator('[data-fc=pick-week][data-index="0"]').click();
 const card=fc.locator('.fc-card').filter({has:page.getByRole('heading',{name:'Луч',exact:true})});
 await action('session-start',card).click();
 assert.equal(await page.locator('#workout').isVisible(),true);
 await page.locator('#workout details summary').filter({hasText:'Упражнения'}).click();
 await page.locator('#workout .n8-exchip').filter({hasText:'Статическое удержание на луч'}).click();
 assert.equal(await page.getByRole('spinbutton',{name:'Секунды подхода 1',exact:true}).inputValue(),'20');
 await page.getByRole('spinbutton',{name:'Секунды подхода 1',exact:true}).fill('23');
 await page.getByRole('button',{name:'Записать подход 1',exact:true}).click();
 await page.reload();
 assert.equal(await page.evaluate(()=>state.active.exercises.find(item=>item.unit==='seconds').sets[0].seconds),23);
 assert.equal(await page.evaluate(()=>state.active.exercises.find(item=>item.unit==='seconds').sets[0].done),true);
 await page.evaluate(()=>showPage('workout'));
 await page.getByRole('button',{name:'Завершить ↗',exact:true}).click();
 await page.locator('#forgeReviewSave').click();
 await fc.getByRole('heading',{name:'План и факт',exact:true}).waitFor();
 assert.match(await fc.innerText(),/20 с/);
 assert.match(await fc.innerText(),/23 с/);
 await fc.getByRole('heading',{name:'Статическое удержание на луч',exact:true}).evaluate(
  heading=>heading.closest('section').scrollIntoView({block:'center'}));
 await shot('plan-and-actual');
 await action('close').first().click();
 const [download]=await Promise.all([
  page.waitForEvent('download'),page.getByRole('button',{name:'Экспорт',exact:true}).click(),
 ]);
 const valid=await fs.readFile(await download.path());
 const upload=page.locator('#importFile');
 const archived=JSON.parse(valid);
 assert.equal(archived.programs.filter(p=>p.templateSource?.startsWith('arm-')).length,3);
 assert.equal(archived.workouts[0].sets.find(set=>set.unit==='seconds').seconds,23);
 assert.equal(archived.trainingCycles[0].programs.length,2);
 const original=await page.evaluate(()=>JSON.parse(localStorage.getItem('forge_v2')));
 const broken={...archived,trainingCycles:[{id:'invalid'}]};
 const restore=async(value, message)=>{
  await upload.setInputFiles({name:'backup.json',mimeType:'application/json',buffer:Buffer.isBuffer(value)?value:Buffer.from(JSON.stringify(value))});
  await page.locator('#toast').filter({hasText:message}).waitFor();
 };
 await restore(broken,'Импорт не выполнен: Некорректный план тренировочного цикла');
 assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('forge_v2'))),original);
 const corruptHistory={...archived,workouts:[...archived.workouts, ...Array(60).fill(archived.workouts[0]), {sets:[null]}]};
 await restore(corruptHistory,'Импорт не выполнен');
 assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('forge_v2'))),original);
 await restore(valid,'Резервная копия восстановлена');
 await restore(valid,'Резервная копия восстановлена');
 assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('forge_v2'))),original);
 const legacy=await page.evaluate(()=>{
  const backup=structuredClone(defaults);
  delete backup.trainingCycles;
  return backup;
 });
 await restore(legacy,'Резервная копия восстановлена');
 assert.equal(await page.evaluate(()=>state.trainingCycles?.length??0),0);
 await checkFlexibleCycle(page);
 console.log('PASS: templates, multi-program dates, percentages and holds, offline resume, plan/actual, rescheduling, flexible progression, JSON compatibility.');
}

function dayBefore(date) {
 return new Date(new Date(date).getTime()-86400000).toISOString().slice(0,10);
}

async function checkFlexibleCycle(page) {
 await page.evaluate(()=>{
  state.programs=[{id:'flex',name:'Моя программа',days:[
   {day:'ПН',name:'Подготовка',exercises:['Мой подъём']},
  ]}];
  state.customExercises=['Мой подъём'];
  save();
  showPage('plan');
 });
 const fc=page.locator('#forge-cycle');
 const action=name=>fc.locator('[data-fc="'+name+'"]');
 if(await page.locator("#plan.active").count())await page.locator("#plan .fp-tools button").first().click();
 await page.locator('#cycles [data-fc="new"]').click();
 await action('browse').click();await fc.locator('.gs-more summary').click();await action('preset').first().click();
 const step=()=>fc.locator('[data-cb=forward]').click();
 await fc.getByText('Дополнительно',{exact:true}).click();
 await fc.locator('[name="compat-step"]').fill('0.5');
 await fc.locator('[name="compat-mode"]').selectOption('flexible');
 await step();await fc.locator('[name="program-v2"][value="flex"]').check();
 await fc.locator('[data-select]').check();
 await action('base-open').click();
 await fc.locator('[name="weight"]').fill('40');
 await action('base-save').click();
 await step();await step();await fc.locator('[data-cb=launch]').click();
 await fc.locator('.gs-day-actions summary').click();
 await action('session-move').click();
 const moved=await page.evaluate(()=>ForgeCycleModel.addDays(today(),2));
 await fc.locator('[name="move-date"]').fill(moved);
 await action('save-move').click();
 await fc.locator('.gs-day-actions summary').click();await action('session-skip').click();
 await fc.getByText('Пропущено',{exact:true}).waitFor();
 await action('session-unskip').click();
 assert.equal(await page.evaluate(()=>state.trainingCycles[0].mode),'flexible');
 // The first completed session supplies the comparable history. The next two
 // use the same initial load and reps to exercise decline and acceptance.
 for(const [week, answer] of [null,'adjust-no','adjust-yes'].entries()){
  await fc.locator('[data-fc=pick-week]').nth(week).click();
  await fc.locator('[data-cb=plan]').click();
  await fc.locator('[data-load-field][name="reps"]').fill('8');
  await fc.locator('[data-load-field][name="reps"]').dispatchEvent('change');
  await fc.locator('[data-load-field][name="percent"]').fill('65');
  await fc.locator('[data-load-field][name="percent"]').dispatchEvent('change');
  await step();await fc.locator('[data-cb=launch]').click();
  await action('session-start').first().click();
  assert.equal(await page.evaluate(()=>document.querySelector('.page.active')?.id),'workout',
   await page.locator('#toast').textContent());
  const fields=page.locator('#workout .fc-rir-row input');
  for(let index=0;index<await fields.count();index++){
   await fields.nth(index).fill('4');
   await page.getByRole('button',{name:'Записать подход '+(index+1),exact:true}).click();
  }
  await page.getByRole('button',{name:'Завершить ↗',exact:true}).click();
  await page.locator('#forgeReviewSave').click();
  if(answer){
   await action(answer).click();
   assert.equal(await page.evaluate(()=>state.workouts[0].cycleAdjustment),answer==='adjust-yes'?'accepted':'declined');
  }else{
   assert.equal(await action('adjust-yes').count(),0);
   const yesterday=dayBefore(await page.evaluate(()=>today()));
   await page.evaluate(date=>forgeCommitDiary({...state,workouts:[{...state.workouts[0],date},...state.workouts.slice(1)]}),yesterday);
  }
  assert.equal(await page.evaluate(()=>Object.values(state.trainingCycles[0].bases)[0].adjustedValue),answer==='adjust-yes'?41:undefined);
  assert.equal(await page.evaluate(()=>state.workouts[0].trainingCycle.rows[0].basis.value),40);
  await action('close').first().click();
  await page.evaluate(()=>showPage('plan'));
  if(await page.locator("#plan.active").count())await page.locator("#plan .fp-tools button").first().click();
  await page.locator('#cycles [data-fc="open-id"]').click();
 }
}

async function checkBuilder(browser) {
  await checkMixedCycle(browser);
  for (const width of [320,360,390,412]) {
    const page=await browser.newPage({viewport:{width,height:844},offline:true});
    page.setDefaultTimeout(12000);
    await page.clock.setFixedTime(new Date('2026-12-14T12:00:00Z'));
    const errors=[];
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
    page.on('dialog',d=>d.accept(d.type()==='prompt'?(d.message().includes('блок')?'1':'Мой шаблон'):undefined));
    const box=page.locator('#forge-cycle'), act=k=>box.locator(`[data-cb="${k}"]`).first().click();
    const input=k=>box.locator(`[name="${k}"]`).first();
    const shot=async label=>{
      if(width===390 && process.env.FORGE_BUILDER_SHOTS)
        await page.screenshot({path:path.join(process.env.FORGE_BUILDER_SHOTS,label+'.png')});
      assert.ok(await box.evaluate(e=>e.scrollWidth<=e.clientWidth+1),label+' overflow @'+width);
    };
    try {
      await page.clock.setFixedTime(new Date(2026,11,17,12));
      await page.goto(pathToFileURL(path.resolve(__dirname,'../app/src/main/assets/index.html')).href);
      await page.evaluate(()=>{
        closeModal();state.trainingCycles=[];state.active=null;
        state.programs=['Луч','Кисть'].map((name,i)=>({id:'prog'+i,name,days:[{name,day:i?'ЧТ':'ПН',exercises:[name]}]}));
        state.foods=[{date:today(),name:'Тест',cal:75}];save();showPage('plan');
      });
      if(await page.locator("#plan.active").count())await page.locator("#plan .fp-tools button").first().click();
      await page.locator('#cycles [data-fc="new"]').click();await box.locator('[data-fc=scratch]').click();
      const templates=()=>box.getByText('Шаблоны и календарь',{exact:true}).click();
      if(width===390) {
        await input('mode').selectOption('repeat');
        await input('work').fill('7');await input('off').fill('1');await input('repeats').fill('2');
        await act('forward');await input('program-v2').check();await act('extra-day');await act('forward');await templates();
        await act('arm');await act('copy-block');await act('deload');
        assert.equal(await box.locator('.gs-editor-blocks button').count(),3);
        await act('forward');await act('launch');
        assert.deepEqual(await page.evaluate(()=>[state.trainingCycles[0].weeks.length,ForgeCycleModel.sessions(state.trainingCycles[0]).length]),[25,50]);
        await box.locator('[data-fc=close]').first().click();
        if(await page.locator("#plan.active").count())await page.locator("#plan .fp-tools button").first().click();
        await page.locator('#cycles [data-fc="new"]').click();await box.locator('[data-fc=scratch]').click();
      }
      await input('name').fill('Подготовка к апрелю');
      await input('mode').selectOption('meet');
      await input('start').fill('2026-12-14');
      await input('competition').fill('2027-04-17');
      await input('work').fill('7');await input('off').fill('1');await input('taper').fill('2');
      await shot('calendar');
      await act('forward');
      await input('program-v2').check();
      await box.locator('[name=program-v2]').nth(1).check();
      await act('extra-day');
      assert.equal(await box.locator('[name=weekday]').count(),3);
      assert.equal(await page.evaluate(()=>state.programs.length),2);
      await act('remove-day');
      await shot('programs');
      await act('profile');
      await input('kg').fill('40');await act('measure');
      await act('save-profile');
      await page.reload();
      assert.equal(await box.locator('.cb-row').count(),2);
      await act('forward');await page.evaluate(()=>f6HandleAndroidBack());
      assert.equal(await box.locator('.cb-row').count(),2);
      await act('forward');await templates();await act('arm');await act('holds');
      assert.equal(await box.locator('.cb-week').count(),8);
      assert.equal(await box.locator('.gs-editor-blocks button').count(),3);
      await shot('weeks');
      await box.locator('.gs-week-tools summary').click();
      await input('rest').fill('85');await input('week-scope').selectOption('future');
      await act('apply-week');await act('save-template');
      await act('forward');await shot('preview');
      await act('launch');await shot('active');
      const check=await page.evaluate(()=>{
        const c=state.trainingCycles[0],M=ForgeCycleModel;
        const sessions=M.sessions(c);
        return [c.version,c.weeks.length,sessions.length,sessions.at(-1).date,
          M.plannedLoad(c,8,c.days[0].rows[0]).rest,state.cycleTemplates[0].name];
      });
      assert.deepEqual(check,[2,18,36,'2027-04-15',85,'Мой шаблон']);
      await box.locator('.cb-chart-panel summary').click();await box.locator('[data-cb=jump]').nth(10).click();
      assert.match(await box.innerText(),/Блок 2 из 2.*3 из 7.*11 из 18/);
      await box.locator('.fc-header [data-fc=back]').click();
      await box.getByText('Управление циклом',{exact:true}).click();
      await act('pause');
      await box.getByText('Управление циклом',{exact:true}).click();
      await act('pause');
      await box.locator('[data-fc=session-start]').first().click();
      assert.equal(await page.evaluate(()=>state.active.exercises[0].sets[0].weight),20);
      // Cold startup renders the workout before the cycle UI script is registered.
      await page.reload();
      assert.equal(await page.evaluate(()=>state.active.trainingCycle.rows[0].weight),20);
      await page.evaluate(()=>{showPage('workout');n8LogSet(0,0);n8FinishWorkout();});
      await page.locator('#forgeReviewSave').click();
      await input('recovery').selectOption('good');
      await box.locator('[data-fc=back]').first().click();
      await page.evaluate(()=>showPage('plan'));
      if(await page.locator("#plan.active").count())await page.locator("#plan .fp-tools button").first().click();
      const editedId=await page.evaluate(()=>state.workouts[0].trainingCycle.cycleId);
      await page.locator('#cycles [data-fc=open-id][data-cycle="'+editedId+'"]').click();
      await box.getByText('Управление циклом',{exact:true}).click();await act('stats');await shot('stats');
      await box.locator('[data-fc=back]').first().click();
      await box.locator('.cb-chart-panel summary').click();await act('jump');await act('plan');
      await act('forward');await act('launch');
      assert.ok(await page.evaluate(()=>{
        const data=JSON.parse(localStorage.getItem('forge_v2'));
        ForgeCycleModel.validateArchive(data);
        data.trainingCycles[0].weeks[0].plan.percent=-1;
        try {ForgeCycleModel.validateArchive(data);return false;}catch{}
        const completed=state.workouts[0], snapshot=completed.trainingCycle;
        const cycle=state.trainingCycles.find(item=>item.id===snapshot.cycleId);
        const key=ForgeCycleModel.sessionKey(snapshot.week,snapshot.dayId);
        return state.foods[0].cal===75 && cycle.locks[key]?.rows[0].weight===20 &&
          completed.sets[0].weight===20 && completed.recovery==='good';
      }));
      await box.locator('[data-fc=close]').first().click();
      const backup=await page.evaluate(()=>JSON.parse(localStorage.getItem('forge_v2')));
      await page.locator('#importFile').setInputFiles({name:'cycle-v2.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))});
      await page.locator('#toast').filter({hasText:'Резервная копия восстановлена'}).waitFor();
      assert.deepEqual(await page.evaluate(()=>state.trainingCycles),backup.trainingCycles);
      assert.deepEqual(errors,[]);
      console.log('PASS offline builder, Back, recovery, journal, JSON ·',width);
    } catch (e) {
      console.error((await box.innerText()).slice(0,500));throw e;
    } finally {await page.close();}
  }
}

async function checkMixedCycle(browser) {
 const p=await browser.newPage({offline:true,viewport:{width:360,height:800}});
 p.setDefaultTimeout(12000);
 p.on('dialog',d=>d.accept());const errors=[];p.on('pageerror',e=>errors.push(e.message));
 try {
 await p.goto(require('node:url').pathToFileURL(require('node:path').resolve('app/src/main/assets/index.html')).href);
 await p.evaluate(()=>{closeModal();state.trainingCycles=[];state.active=null;
 state.programs=[{id:'one',name:'Проверка',days:[{name:'День',day:'ПН',exercises:['Статика','Негатив','Лента']}]}];save();showPage('plan')});
 const box=p.locator('#forge-cycle'), act=(s,i=0)=>box.locator('[data-cb="'+s+'"]').nth(i).click(),
 field=k=>box.locator('[name="'+k+'"]').first(), fill=(k,v)=>field(k).fill(String(v)), pick=(k,v)=>field(k).selectOption(v);
 if(await p.locator("#plan.active").count())await p.locator("#plan .fp-tools button").first().click();
 await p.locator('#cycles [data-fc=new]').click();await box.locator('[data-fc=scratch]').click();await pick('mode','single');await fill('work',6);await act('forward');
 await field('program-v2').check();
 await act('profile');await pick('motion','hold');await pick('side','left');await fill('kg',20);await fill('duration',20);await act('measure');
 await act('exercise-rule');await box.locator('summary').first().click();await fill('effort',60);await act('apply-rule');
 await act('profile',1);await pick('motion','eccentric');await fill('manual',15);await act('exercise-rule');
 await box.locator('summary').first().click();await fill('tempo',5);await act('apply-rule');
 await act('profile',2);await pick('motion','band');await pick('timed','true');await act('save-profile');
 await act('forward');await box.getByText('Шаблоны и календарь',{exact:true}).click();await act('holds');
 await act('forward');await act('launch');await box.locator('[data-fc=session-start]').first().click();
 const data=await p.evaluate(()=>{ForgeCycleModel.validateArchive(JSON.parse(localStorage.getItem('forge_v2')));return state.active.trainingCycle.rows.map(r=>[r.motion,r.side,r.weight,r.seconds??r.reps,r.tempo??null])});
 assert.deepEqual(data,[['hold','left',12.5,20,null],['eccentric','both',15,8,5],['band','both',0,20,null]]);
 await p.reload();assert.equal(await p.evaluate(()=>state.active.exercises[1].tempo),5);assert.deepEqual(errors,[]);
 console.log('PASS offline independent controls, holds, eccentric, bands, single, active restart');

 } finally {await p.close();}
}
