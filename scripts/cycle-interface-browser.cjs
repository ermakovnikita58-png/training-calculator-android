const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium, openPage, scene } = require('./ux-v2-fixture.cjs');

const assets = path.resolve('app/src/main/assets');
const baseline = process.env.FORGE_THEME_BASELINE_ASSETS;
const classicBaseline = process.env.FORGE_CLASSIC_BASELINE_ASSETS;
const evidence = path.resolve(process.env.FORGE_THEME_SHOTS || 'test-results/cycle-theme');
const referenceTime = new Date('2026-12-16T12:00:00Z');

async function seed(page) {
  await page.clock.setFixedTime(referenceTime);
  return page.evaluate(() => {
    const model = ForgeCycleModel;
    const cfg = { mode:'meet',start:'2026-12-14',competition:'2027-04-17',work:7,off:1,taper:2,repeats:2,
      name:'Подготовка к соревнованиям',end:'',weigh:'',progression:'fixed',rest:false,tail:'' };
    const plan = { cfg,...model.calendar(cfg),id:'qa-competition',profiles:{},days:{},blocks:{},programLoads:{} };
    for (const week of plan.weeks) {
      if (week.kind === 'work') week.plan = model.armPlan(week.local-1);
      if (week.kind === 'taper') {
        week.plan.percent = week.local === 1 ? 70 : 40;
        week.plan.high = week.plan.percent;
      }
    }
    const program = { id:'qa-plan',name:'Два тренировочных дня', days:[
      { day:'ПН',name:'Луч',exercises:['Подъём на луч'] },
      { day:'ЧТ',name:'Кисть',exercises:['Сгибание с конусной ручкой','Контрольное удержание'],
        exerciseConfig:{'Контрольное удержание':{unit:'seconds',seconds:20,weight:8}} }
    ] };
    const cycle = model.buildCycle([program],plan);
    for (const row of cycle.days.flatMap(day=>day.rows)) {
      if (row.spec.motion === 'hold') continue;
      row.spec.history = [{type:row.name==='Подъём на луч'?'oneRM':'fiveRM',value:40,
        date:'2026-12-13',source:'known',side:'both',block:1}];
    }
    // One finished exercise uses the inherited plan and one future exercise has its own percentages.
    cycle.weeks[0].rules[cycle.days[1].rows[0].key] = { percent:62, high:63 };
    const snap = model.snapshot(cycle,model.sessions(cycle)[0]);
    const old = { id:'qa-completed',date:snap.date,start:12345,name:'Луч',duration:30,
      trainingCycle:snap,sets:[{exercise:'Подъём на луч',cycleRowId:snap.rows[0].rowId,weight:21,reps:15,done:true}] };
    forgeCommitDiary({...state,active:null,programs:[program,...state.programs.filter(p=>p.id!==program.id)],trainingCycles:[cycle],workouts:[old]});
    renderAll();
    return old;
  });
}

async function seedClassic(page) {
  await page.clock.setFixedTime(new Date('2026-12-15T12:00:00Z'));
  return page.evaluate(() => {
    const model = ForgeCycleModel;
    const programs = [
      {id:'qa-luch',name:'Луч',days:[{day:'ПН',name:'Луч',exercises:['Подъём на луч']}]},
      {id:'qa-bok',name:'Бок',days:[{day:'ЧТ',name:'Бок',exercises:['Удержание на бок'],
        exerciseConfig:{'Удержание на бок':{unit:'seconds',seconds:20,weight:15}}}]}
    ];
    const cycle = model.createCycle(programs,'2026-12-14','qa-classic','2027-04-16','general');
    cycle.status = 'active';
    cycle.stage = 2;
    cycle.competition = '2027-04-17';
    cycle.weeks[7].kind = cycle.weeks[15].kind = 'deload';
    cycle.weeks[16].kind = cycle.weeks[17].kind = 'taper';
    const [lift,hold] = cycle.days.map(day=>day.rows[0]);
    lift.selected = hold.selected = true;
    cycle.bases[lift.group] = {type:'trainingMax',source:'known',date:'2026-12-13',value:25};
    cycle.bases[hold.group] = model.holdBasis('known','2026-12-13',15,20);
    cycle.weeks[0].loads[lift.id] = {sets:3,reps:15,percent:55};
    const snapshot = model.snapshot(cycle,model.sessions(cycle)[0]);
    const workout = {id:'qa-classic-done',name:'Луч',date:snapshot.date,start:12345,duration:25,
      trainingCycle:snapshot,sets:[{exercise:lift.name,cycleRowId:lift.id,weight:snapshot.rows[0].weight,reps:15,done:true}]};
    forgeCommitDiary({...state,active:null,programs,trainingCycles:[cycle],workouts:[workout]});
    renderAll();
    return {cycle,workouts:state.workouts,programs};
  });
}

const goPlan = async page => {
  await page.locator('.tabbar [data-page="workout"]').click();
  await page.locator('#workout .forge-sections').getByRole('button',{name:'Программы',exact:true}).click();
};
const box = page => page.locator('#forge-cycle');
const act = (page, action) => box(page).locator(`[data-cb="${action}"]`).first();
const field = (page, name) => box(page).locator(`[name="${name}"]`).first();
const checkGeometry = async (page, label) => {
  const values = await page.evaluate(() => {
    const root = document.querySelector('#forge-cycle');
    const area = document.querySelector('#fc-body');
    const footer = document.querySelector('#fc-footer').getBoundingClientRect();
    const clipped = [...root.querySelectorAll('.cb-week strong,.cb-bar-value')].filter(el=>el.scrollWidth>el.clientWidth+1);
    return { top:root.getBoundingClientRect().top, bottom: root.getBoundingClientRect().bottom,
      root:root.scrollWidth<=root.clientWidth+1, area:area.scrollWidth<=area.clientWidth+1,
      viewport:innerHeight, footerBottom:footer.bottom, clipped:clipped.map(el=>el.textContent) };
  });
  assert.ok(values.root && values.area && values.top>=-1 && values.bottom<=values.viewport+1 &&
    values.footerBottom<=values.viewport+1 && !values.clipped.length, `${label} ${JSON.stringify(values)}`);
};
const shot = async (page,file) => page.screenshot({path:path.join(evidence,file+'.png'),animations:'disabled'});

async function before(browser) {
  const { page, context, errors } = await openPage(browser,{width:390,height:844},path.resolve(baseline));
  try {
    await seed(page);
    await goPlan(page);
    await page.locator('#plan [data-fc="open-id"]').click();
    await shot(page,'before-overview-390');
    await act(page,'edit').click();
    await shot(page,'before-setup-390');
    // In 11.6.0 the unchanged first step cannot advance when editing a saved plan.
    // Open its original weekly editor from the separate overview action.
    await box(page).locator('.fc-header [data-fc=close]').click();
    await act(page,'discard').click();
    await page.locator('#plan [data-fc="open-id"]').click();
    await act(page,'plan').click();
    try { await act(page,'week').click({timeout:5000}); }
    catch (error) { throw Error(await box(page).innerText(),{cause:error}); }
    await shot(page,'before-load-390');
    assert.deepEqual(errors,[]);
  } finally { await context.close(); }
}

async function editing(browser,width,large=false) {
  const { page, context, errors } = await openPage(browser,{width,height:844},assets);
  const screens = width===390 && !large;
  try {
    await page.emulateMedia({colorScheme:'light'});
    if (large) await page.evaluate(()=>{
      document.documentElement.style.fontSize='150%';
      document.documentElement.classList.add('forge-large-text');
    });
    const old = await seed(page);
    await goPlan(page);
    if(await page.locator("#plan.active").count())await page.locator("#plan .fp-tools button").first().click();
    await page.locator('#cycles [data-fc="open-id"]').click();
    await box(page).getByRole('heading',{name:'Подготовка к соревнованиям',exact:true}).waitFor();
    assert.deepEqual(await box(page).locator('.cb-block h3').allTextContents(),['Блок 1','Блок 2','Подводка']);
    assert.equal(await box(page).locator('.cb-bar').count(),18);
    assert.equal(await box(page).locator('.cb-bar[aria-current="date"]').count(),1);
    assert.match(await box(page).locator('.cb-bar').first().textContent(),/50–55%/);
    await checkGeometry(page,`обзор ${width}`);
    if (screens) await shot(page,'after-overview-390');
    await act(page,'edit').click();
    if (screens) await shot(page,'after-setup-390');
    await checkGeometry(page,`параметры ${width}`);
    await act(page,'forward').click();
    await checkGeometry(page,`программы ${width}`);
    await act(page,'forward').click();
    assert.equal(await box(page).locator('.cb-week').count(),8);
    const columns = await box(page).locator('.cb-week-grid').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);
    assert.equal(columns,large ? 2 : width<346 ? 3 : 4);
    if (screens) await shot(page,'after-load-390');
    await checkGeometry(page,`нагрузка ${width}`);
    await page.evaluate(()=>f6HandleAndroidBack());
    assert.match(await box(page).innerText(),/Программы и упражнения/);
    await page.evaluate(()=>f6HandleAndroidBack());
    assert.equal(await field(page,'competition').inputValue(),'2027-04-17');
    await page.locator('#forge-cycle [data-fc="close"]').click();
    await act(page,'discard').click();
    await box(page).locator('.cb-chart-panel summary').click();await box(page).locator('.cb-bar').first().click();
    assert.match(await box(page).innerText(),/62% от 5ПМ/);
    await act(page,'plan').click();
    assert.equal(await box(page).locator('[data-week-result]').innerText(),'20–22 кг');
    await field(page,'percent').fill('52');
    assert.equal(await box(page).locator('[data-week-result]').innerText(),'20,8–22 кг');
    await box(page).locator('.cb-week').nth(1).click();
    assert.equal(await field(page,'percent').inputValue(),'60');
    await box(page).locator('.gs-editor-blocks button').nth(1).click();
    assert.equal(await field(page,'percent').inputValue(),'50');
    await box(page).locator('.gs-editor-blocks button').nth(0).click();
    assert.equal(await field(page,'percent').inputValue(),'52');
    // Raising the example value changes the preview only.
    await field(page,'example-kg').fill('100');
    assert.equal(await box(page).locator('[data-week-result]').innerText(),'52–55 кг');
    assert.deepEqual(await page.evaluate(()=>state.workouts[0]),old);
    await act(page,'forward').click();
    await checkGeometry(page,`предпросмотр ${width}`);
    await act(page,'launch').click();
    await box(page).locator('.fh-weeks').waitFor();
    await context.setOffline(true);
    await page.reload();
    await box(page).locator('.fh-weeks').waitFor();
    assert.match(await box(page).locator('.cb-bar').first().textContent(),/52–55%/);
    const result = await page.evaluate(()=>{
      const model=ForgeCycleModel, cycle=state.trainingCycles[0], row=cycle.days[1].rows[0];
      const archived=JSON.parse(localStorage.getItem('forge_v2'));
      model.validateArchive(archived);
      return { old:state.workouts[0], maximum:row.spec.history[0].value,
        untouched:cycle.weeks[8].plan.percent, locked:cycle.locks['0:d0'].rows[0].weight,
        individual:model.plannedLoad(cycle,0,row).percent };
    });
    assert.deepEqual(result,{old:JSON.parse(JSON.stringify(old)),maximum:40,untouched:50,locked:20,individual:62});
    assert.deepEqual(errors,[]);
    console.log(`PASS saved cycle UI · ${width}px${large?' · 150%':''} · future-only, journal, offline reopening`);
  } finally { await context.close(); }
}

async function classicEditing(browser,width,large=false) {
  const {page,context,errors} = await openPage(browser,{width,height:844},assets);
  const screens = width===390 && !large;
  const button = name => box(page).locator(`[data-fc="${name}"]`).first();
  const tile = index => box(page).locator(`.cb-week[data-value="${index}"]`);
  const stored = () => page.evaluate(() => ({
    cycle:state.trainingCycles[0],workouts:state.workouts,programs:state.programs
  }));
  try {
    page.removeAllListeners('dialog');
    if (large) await page.evaluate(()=>{
      document.documentElement.style.fontSize='150%';
      document.documentElement.classList.add('forge-large-text');
    });
    const before = await seedClassic(page);
    await goPlan(page);
    if(await page.locator("#plan.active").count())await page.locator("#plan .fp-tools button").first().click();
    await page.locator('#cycles [data-fc="open-id"][data-cycle="qa-classic"]').click();
    await box(page).getByRole('heading',{name:'Луч + Бок',exact:true}).waitFor();
    assert.deepEqual(await box(page).locator('.cb-block h3').allTextContents(),['Блок 1','Блок 2','Подводка']);
    assert.equal(await box(page).locator('.cb-bar').count(),18);
    const firstBar = await act(page,'jump').textContent();
    assert.match(firstBar,/55–65%/);
    assert.equal(await box(page).locator('[name="week"],.fc-settings').count(),0);
    assert.deepEqual(await stored(),before);
    await checkGeometry(page,`сохранённый классический цикл ${width}`);
    if (screens) await shot(page,'classic-after-overview-390');

    await act(page,'edit').click();
    assert.equal(await field(page,'name').inputValue(),'Луч + Бок');
    assert.equal(await field(page,'competition').inputValue(),'2027-04-17');
    if (screens) await shot(page,'classic-after-setup-390');
    await checkGeometry(page,`параметры классического цикла ${width}`);
    await act(page,'forward').click();await act(page,'forward').click();
    assert.equal(await box(page).locator('.cb-week').count(),8);
    assert.equal(await field(page,'percent').inputValue(),'55');
    assert.equal(await field(page,'percent').isDisabled(),true);
    const columns = await box(page).locator('.cb-week-grid').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);
    assert.equal(columns,large ? 2 : width<346 ? 3 : 4);
    await page.evaluate(()=>f6HandleAndroidBack());await page.evaluate(()=>f6HandleAndroidBack());
    assert.equal(await field(page,'competition').inputValue(),'2027-04-17');
    await page.evaluate(()=>f6HandleAndroidBack());await act(page,'discard').click();

    await box(page).locator('.cb-chart-panel summary').click();await box(page).locator('[data-cb="jump"][data-value="1"]').click();
    assert.match(await box(page).innerText(),/Подъём на луч/);
    assert.match(await box(page).innerText(),/20 с/);
    assert.equal(await box(page).locator('[data-load-field]').count(),0);
    await act(page,'plan').click();
    await field(page,'percent').fill('60');
    assert.equal(await box(page).locator('[data-week-result]').innerText(),'24 кг');
    assert.match(await box(page).locator('[data-row-calculation]').innerText(),/25 кг → 15 кг до округления → 15 кг/);
    await tile(2).click();
    await tile(1).click();
    assert.equal(await field(page,'percent').inputValue(),'60');
    await field(page,'week-row').selectOption('e1');
    assert.equal(await field(page,'seconds').inputValue(),'20');
    assert.equal(await field(page,'reps').count(),0);
    await field(page,'week-row').selectOption('e0');
    await checkGeometry(page,`нагрузка классического цикла ${width}`);
    if (screens) await shot(page,'classic-after-load-390');
    assert.deepEqual(await stored(),before);
    await act(page,'forward').click();
    page.once('dialog',confirmation=>confirmation.dismiss());
    await act(page,'launch').click();
    assert.deepEqual(await stored(),before);
    page.once('dialog',confirmation=>confirmation.accept());
    await act(page,'launch').click();
    const expected = structuredClone(before);
    expected.cycle.weeks[1].loads.e0 = {percent:60};
    expected.cycle.week=1;
    expected.cycle.cutoff='2026-12-15';
    expected.cycle.locks={'0:d0':before.workouts[0].trainingCycle};
    assert.deepEqual(await stored(),expected);
    assert.equal(await box(page).locator('[data-fc=pick-week][aria-pressed=true]').getAttribute('data-index'),'1');
    assert.equal(await act(page,'jump').textContent(),firstBar);
    await context.setOffline(true);
    await page.reload();
    await box(page).getByRole('heading',{name:'Луч + Бок',exact:true}).waitFor();
    assert.deepEqual(await stored(),expected);
    await act(page,'plan').click();await box(page).locator('.gs-week-tools summary').click();
    assert.equal(await box(page).locator('[name="copy-to"] option').count(),17);
    assert.deepEqual(errors,[]);
    console.log(`PASS classic saved plan · ${width}px${large?' · 150%':''} · graph, future-only load, hold, classic and offline reopen`);
  } finally { await context.close(); }
}

async function beforeClassic(browser) {
  const {page,context} = await openPage(browser,{width:390,height:844},path.resolve(classicBaseline));
  try {
    await seedClassic(page);
    await goPlan(page);
    await page.locator('#plan [data-fc="open-id"][data-cycle="qa-classic"]').click();
    await box(page).getByRole('heading',{name:'План по неделям',exact:true}).waitFor();
    await shot(page,'classic-before-390');
  } finally { await context.close(); }
}

async function calendars(browser) {
  const {page,context,errors}=await openPage(browser,{width:390,height:844},assets);
  try {
    // All navigation proceeds through production buttons. The fixed date exists only in this test.
    await seed(page);
    await goPlan(page);
    if(await page.locator("#plan.active").count())await page.locator("#plan .fp-tools button").first().click();
    await page.locator('#cycles [data-fc=new]').click();await box(page).locator('[data-fc=scratch]').click();
    await field(page,'mode').selectOption('repeat');
    await field(page,'work').fill('7');
    await field(page,'off').fill('1');
    await field(page,'repeats').fill('2');
    await field(page,'repeat-taper').fill('2');
    const picker=page.locator('#forge-calendar');
    const start=field(page,'start');
    const trigger=box(page).getByRole('button',{name:/^Начало ·/});
    await trigger.click();
    assert.equal(await picker.locator('[data-calendar-days] span').count(),1);
    assert.equal(await picker.locator('[data-calendar=clear]').isVisible(),false);
    assert.equal(await picker.locator('button[data-day]').count(),31);
    await picker.locator('[data-day="2026-12-14"]').click();
    await page.evaluate(()=>f6HandleAndroidBack());
    assert.equal(await start.inputValue(),'2026-12-16');
    await trigger.click();
    await picker.locator('[data-calendar=next]').click();
    await picker.locator('[data-calendar=previous]').click();
    await picker.locator('[data-day="2026-12-14"]').click();
    await picker.locator('[data-calendar=apply]').click();
    assert.equal(await start.inputValue(),'2026-12-14');
    await act(page,'forward').click();
    await field(page,'program-v2').check();
    await act(page,'forward').click();
    assert.equal(await box(page).locator('.gs-editor-blocks button').count(),3);
    await act(page,'forward').click();
    assert.match(await box(page).innerText(),/18 нед.*занятий 36/);
    await act(page,'launch').click();
    assert.equal(await box(page).locator('.cb-bar').count(),18);
    await page.locator('#forge-cycle [data-fc=close]').click();

    // Explicitly optional and bounded dates share the same picker.
    await page.waitForFunction(()=>ForgeNavigation.inspect().current==='cycles');
    if(await page.locator("#plan.active").count())await page.locator("#plan .fp-tools button").first().click();
    await page.locator('#cycles [data-fc=new]').click();await box(page).locator('[data-fc=scratch]').click();
    await field(page,'mode').selectOption('meet');
    await box(page).getByText('Дополнительно',{exact:true}).click();
    await box(page).getByRole('button',{name:/^Взвешивание/}).click();
    assert.equal(await picker.locator('[data-calendar=clear]').isVisible(),true);
    await picker.locator('[data-day="2026-12-20"]').click();
    await picker.locator('[data-calendar=apply]').click();
    assert.equal(await field(page,'weigh').inputValue(),'2026-12-20');
    await box(page).getByRole('button',{name:/^Взвешивание/}).click();
    await picker.locator('[data-calendar=clear]').click();
    assert.equal(await field(page,'weigh').inputValue(),'');
    await page.locator('#forge-cycle [data-fc=close]').click();
    await act(page,'discard').click();
    await scene(page,'nutrition');
    await page.locator('#fp-nutrition-date').fill('2026-12-16');
    await page.getByRole('button',{name:/^День питания ·/}).click();
    assert.ok(await picker.locator('[data-day="2026-12-17"]').isDisabled());
    await picker.locator('[data-calendar=cancel]').click();

    for (const surface of ['home','workout','plan','program','picker','library','exercise','nutrition','portion','recipes','statistics','weight','profile','account','coach']) {
      await scene(page,surface);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,surface);
      const surfaces=await page.evaluate(()=>[...document.querySelectorAll('.page.active,.top,.fp-workout-dock,.modal,.n8-dialog,.n9-modalbox')]
        .filter(el=>el.getClientRects().length && getComputedStyle(el).visibility!=='hidden')
        .map(el=>getComputedStyle(el).backgroundColor));
      assert.ok(surfaces.every(color=>!/^rgb\((?:25[0-5], ){2}25[0-5]\)$/.test(color)),surface+' '+surfaces.join(' '));
    }
    assert.deepEqual(errors,[]);
    console.log('PASS dark calendar · choose, cancel, Back, limits · repeat 7+1 with taper · 15 app views');
  } finally { await context.close(); }
}

(async()=>{
  await fs.mkdir(evidence,{recursive:true});
  const browser = await chromium.launch({executablePath:process.env.FORGE_CHROMIUM});
  try {
    if (baseline) await before(browser);
    if (classicBaseline) await beforeClassic(browser);
    for (const width of [320,360,390,412]) await editing(browser,width);
    await editing(browser,390,true);
    for (const width of [320,360,390,412]) await classicEditing(browser,width);
    await classicEditing(browser,390,true);
    await calendars(browser);
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
