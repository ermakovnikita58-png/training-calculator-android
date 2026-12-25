const {chromium,openPage,scene}=require('./ux-v2-fixture.cjs');
const {inspect}=require('./ux-v2-geometry.cjs');
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const assets=path.resolve(process.env.FORGE_UX_ASSETS||'app/src/main/assets');
const report=path.resolve(process.env.FORGE_UX_REPORT||'test-results/december');
fs.mkdirSync(report,{recursive:true});
const shot=(page,name)=>page.screenshot({path:path.join(report,name+'.png'),animations:'disabled'});
async function welcome(browser){
  const ctx=await browser.newContext({viewport:{width:390,height:844},locale:'ru-RU'});
  const page=await ctx.newPage(),errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.setDefaultTimeout(4000);
  await page.route('**/*',route=>{
    const url=new URL(route.request().url()),file=path.resolve(assets,url.pathname.slice(8));
    return url.origin==='https://appassets.androidplatform.net'&&file.startsWith(assets+path.sep)&&fs.existsSync(file)?route.fulfill({path:file}):route.abort();
  });
  await page.goto('https://appassets.androidplatform.net/assets/index.html');
  assert.deepEqual(errors,[]);
  const click=name=>page.locator('[data-program-wizard="'+name+'"]:visible').first().click();
  await shot(page,'welcome');
  assert.equal(await page.evaluate(()=>state.programs.length+state.plans.flatMap(d=>d.exercises).length),0);
  await click('beginner');
  await page.getByLabel('Набрать мышцы').check();
  await click('days');
  await page.selectOption('#forgeWizardCount','2');
  await click('exercises');
  await page.fill('#forgeWizardName','Два дня');
  await page.reload();
  await page.waitForSelector('#forgeWizardName');
  assert.equal(await page.inputValue('#forgeWizardName'),'Два дня');
  await shot(page,'preview');
  await click('save');
  await page.reload();
  assert.deepEqual(await page.evaluate(()=>state.programs.map(p=>[p.name,p.days.length,p.wizardGoal])),[['Два дня',2,'muscle']]);
  assert.deepEqual(errors,[]);
  await ctx.close();
}
async function check(browser,width,scale){
  const {context,page,errors}=await openPage(browser,{width,height:844},assets);
  page.setDefaultTimeout(4500);
  try{
    await page.addStyleTag({content:'html{font-size:'+16*scale+'px!important}'});
    await page.evaluate(()=>{
      const previous=ForgeCycleModel.addDays(today(),-1);
      forgeCommitDiary({...state,foods:[...state.foods,{...state.foods[0],name:'Гречка',cal:220,date:previous,id:'previous'}]});
      renderAll();
    });
    await scene(page,'nutrition');
    const bar=page.locator('#nutrition .fp-datebar');
    const date=bar.locator('.forge-date-trigger');
    await shot(page,'nutrition-'+width+'-'+scale);
    assert.deepEqual((await inspect(page)).issues,[]);
    assert.match(await date.getAttribute('aria-label'),/Сегодня, 16 ноября/);
    await bar.getByLabel('Предыдущий день').click();
    assert.match(await date.getAttribute('aria-label'),/Вс, 15 ноября/);
    assert.equal(await page.textContent('#caloriesEaten'),'220');
    assert.match(await page.innerText('#foodList'),/Гречка/);
    await date.click();
    await page.evaluate(()=>f6HandleAndroidBack());
    assert.equal(await page.inputValue('#fp-nutrition-date'),'2026-11-15');
    await date.click();
    await page.click('[data-day="2026-11-16"]');
    await page.click('[data-calendar=apply]');
    assert.equal(await page.textContent('#caloriesEaten'),'306');
    assert.ok(await bar.getByLabel('Следующий день').isDisabled());
    await page.click('[data-quick-food=repeat-breakfast]');
    assert.equal(await page.textContent('#caloriesEaten'),'526');
    await page.click('#nutrition [data-quick-food=undo]');
    assert.equal(await page.textContent('#caloriesEaten'),'306');
    await scene(page,'recipes');
    await page.click('[data-recipe-card] [data-forge-more]');
    assert.deepEqual((await inspect(page)).issues,[]);
    if(width===390&&scale===1)await shot(page,'menu');
    await page.evaluate(()=>f6HandleAndroidBack());
    await page.locator('[data-recipe-card] .name').first().click();
    await page.fill('#n10RecipeName','Проверка');
    await page.evaluate(()=>f6HandleAndroidBack());
    await page.getByRole('button',{name:'Продолжить редактирование'}).click();
    assert.equal(await page.inputValue('#n10RecipeName'),'Проверка');
    await page.evaluate(()=>f6HandleAndroidBack());
    await page.getByRole('button',{name:'Отменить изменения'}).click();
    await scene(page,'meals');
    await page.click('[data-meal-card] [data-forge-more]');
    await page.getByRole('button',{name:'Отмена',exact:true}).click();
    await scene(page,'workout');
    await page.evaluate(()=>{
      state.active.exercises[0].planned={weight:62.5,reps:8,sets:2};
      renderWorkout();
    });
    assert.match(await page.innerText('#workout .set-comparison'),/60 кг/);
    if(width===390&&scale===1)await shot(page,'record');
    assert.deepEqual(errors,[]);
    console.log('PASS',width,scale);
  }finally{await context.close()}
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.FORGE_CHROMIUM});
  try {
    await welcome(browser);
    for(const width of [390,320])for(const scale of [1,1.5,2])await check(browser,width,scale);
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
