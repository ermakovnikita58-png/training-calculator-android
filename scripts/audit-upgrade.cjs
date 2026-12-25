const {chromium,openPage}=require('./ux-v2-fixture.cjs');
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.FORGE_CHROMIUM});
  try {
    const current=path.resolve(process.env.FORGE_UX_ASSETS||'app/src/main/assets');
    const baseline=path.resolve(process.env.FORGE_AUDIT_BASE||current);
    const {page,context,errors}=await openPage(browser,{width:390,height:844},baseline);
    page.setDefaultTimeout(4500);
    await page.evaluate(fs.readFileSync('app/src/androidTest/assets/audit-seed.js','utf8'));
    await context.setOffline(true);
    await page.unroute('**/*');
    await page.route('**/*',r=>{
      const url=new URL(r.request().url()),file=path.resolve(current,url.pathname.slice(8));
      return url.origin==='https://appassets.androidplatform.net'&&file.startsWith(current+path.sep)&&fs.existsSync(file)?r.fulfill({path:file}):r.abort();
    });
    await page.reload();
    assert.deepEqual(await page.evaluate(()=>Object.entries(JSON.parse(localStorage['qa-before'])).filter(([k,v])=>v!==localStorage[k]).map(([k])=>k)),[]);
    assert.deepEqual(await page.evaluate(()=>ForgeScreenLayout.visible('home').map(item=>item.id)),['weight','food','quick','rhythm']);
    assert.deepEqual(await page.evaluate(()=>{
      const c=state.trainingCycles[0],r=c.days[0].rows[0];
      return [c.id,c.status,c.name, ...[0,2,4].map(week=>ForgeCycleModel.plannedLoad(c,week,r).weight)];
    }),['qa-cycle','active','Луч + Бок',30,27.5,null]);
    await page.evaluate(()=>showPage('cycles'));
    await page.locator('#cycles [data-cycle="qa-cycle"]').first().click();
    await page.waitForSelector('#forge-cycle[open]');
    await page.locator('#fc-body [data-fc=pick-week][data-index="3"]').click();
    assert.match(await page.innerText('#fc-body [data-fc=pick-week][data-index="3"]'),/65%/);
    await page.evaluate(()=>f6HandleAndroidBack());
    await page.waitForSelector('#forge-cycle[open]',{state:'hidden'});
    await page.locator('#cycles [data-draft="qa-cycle"]').first().click();
    await page.waitForSelector('#forge-cycle[open]');
    assert.equal(await page.inputValue('#fc-body [name="common-percent"]'),'72');
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.forge_cycle_builder_v2).weeks[3].common.percent),72);
    await page.evaluate(()=>{ForgeCycles.close();showPage('workout')});
    await page.locator('#workout [aria-label="Записать подход 1"]').first().click();
    await page.waitForFunction(()=>state.active.exercises[0].sets[0].done);
    await page.reload();
    assert.equal(await page.evaluate(()=>state.active.exercises[0].sets[0].done),true);
    await page.evaluate(()=>{showPage('workout');n8FinishWorkout()});
    await page.click('#forgeReviewSave');
    await page.waitForFunction(()=>state.active===null);
    await page.reload();
    assert.deepEqual(await page.evaluate(()=>{
      const old=JSON.parse(JSON.parse(localStorage['qa-before']).forge_v2);
      const failures=['foods','n10Recipes','mealTemplates','goals','weights','n8Favorites','n9UserPhotos','programs','n8ExerciseNotes','customExercises'].filter(k=>JSON.stringify(old[k])!==JSON.stringify(state[k]));
      if(JSON.stringify(state.workouts.find(w=>w.id==='qa-done'))!==JSON.stringify(old.workouts[0]))failures.push('history');
      const current=state.workouts.find(w=>w.id===old.active.id);
      if(!current || state.workouts.length!==2 || state.active!==null)failures.push('session IDs');
      if(JSON.stringify(current?.trainingCycle)!==JSON.stringify(old.active.trainingCycle))failures.push('started snapshot');
      const set=current?.sets.find(s=>s.cycleRowId===old.active.trainingCycle.rows[0].rowId);
      if(set?.seconds!==23 || set.unit!=='seconds'|| set.weight!==15)failures.push('hold');
      if(JSON.parse(localStorage.forge_cycle_builder_v2).weekIndex!==3)failures.push('draft index');
      if(JSON.parse(localStorage['qa-before']).forge_screen_layout_v1!==localStorage.forge_screen_layout_v1)failures.push('card order');
      return failures;
    }),[]);
    await page.evaluate(()=>{ForgeCycles.close();showPage('progress')});
    await page.locator('#progress [data-fc=journal][data-workout=qa-current]').click();
    const journal=await page.innerText('#fc-body');
    assert.match(journal,/20 с/);
    assert.match(journal,/23 с/);
    assert.deepEqual(errors,[]);
    console.log('PASS', baseline===current?'same-build offline restart':'offline asset upgrade','separate draft, hold and history');
  } finally {await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
