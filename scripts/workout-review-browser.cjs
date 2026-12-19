'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium,openPage}=require('./ux-v2-fixture.cjs');
const assets=path.resolve('app/src/main/assets');

async function run(browser,width){
  const {context,page,errors}=await openPage(browser,{width,height:844},assets);
  const el=sel=>page.locator(sel);
  try{
    await context.setOffline(true);
    if(width===320)await page.addStyleTag({content:'html{font-size:150%!important}'});
    let accept=false,lastDialog='';
    page.removeAllListeners('dialog');
    page.on('dialog',d=>{lastDialog=d.message();return accept?d.accept():d.dismiss();});
    const before=await page.evaluate(()=>{
      const active={id:'review-qa',name:'Проверка итогов',date:today(),start:Date.now()-480000,exercises:[
        {name:'Жим штанги лёжа',planned:{sets:2,reps:10,weight:60,percent:75,basis:{type:'oneRM',value:80}},
          sets:[{weight:60,reps:10,done:true},{weight:60,reps:7,done:true}]}
      ]};
      forgeCommitDiary({...state,active});
      showPage('workout');
      return {active,workouts:state.workouts,foods:state.foods,programs:state.programs};
    });
    const finish=el('#workout [onclick*="n8FinishWorkout"]').first();
    await finish.click();
    assert.equal(await el('#wrOverview .wr-value strong').textContent(),'85%');
    assert.match(await el('[data-comparison="0"]').textContent(),/75%/);
    await el('[data-review-summary="0"] > summary').click();
    const setEditor=el('[data-review-edit="0"]');
    await setEditor.locator('summary').click();
    const reps=()=>setEditor.locator('[data-key=reps]').last();
    await reps().fill('-2');
    await el('#forgeReviewSave').click();
    assert.equal(await reps().getAttribute('aria-invalid'),'true');
    assert.equal(await page.evaluate(()=>state.active.id),'review-qa');
    await reps().fill('8');
    assert.equal(await el('#wrOverview .wr-value strong').textContent(),'90%');
    await el('#wrNote').fill('Контрольный подход · запись офлайн');
    await page.evaluate(()=>f6HandleAndroidBack());
    assert.match(lastDialog,/без сохранения/);
    assert.deepEqual(await page.evaluate(()=>state.active),before.active);
    await el('#forgeReview header').scrollIntoViewIfNeeded();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth > innerWidth),false);
    await page.screenshot({path:'test-results/workout-review/review-'+width+'.png',animations:'disabled'});
    await page.reload();
    await el('#forgeReviewSave').waitFor();
    assert.equal(await reps().inputValue(),'8');
    assert.equal(await el('#wrNote').inputValue(),'Контрольный подход · запись офлайн');
    assert.equal(await el('#wrOverview .wr-value strong').textContent(),'90%');
    await el('#forgeReviewSave').click();
    assert.equal(await page.evaluate(()=>state.active),null);
    const stored=await page.evaluate(()=>state.workouts[0]);
    assert.deepEqual(stored.sets.map(row=>[row.weight,row.reps]),[[60,10],[60,8]]);
    assert.equal(stored.note,'Контрольный подход · запись офлайн');
    await page.reload();
    const after=await page.evaluate(()=>[state.workouts,state.foods,state.programs,state.active]);
    assert.deepEqual(after,[[stored,...before.workouts],before.foods,before.programs,null]);
    assert.deepEqual(errors,[]);
    console.log('PASS offline review · plan, effort, Back, invalid set, restart, save and history',width);
  }finally{await context.close();}
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.FORGE_CHROMIUM});
  try{for(const width of [390,320,360,412])await run(browser,width);}
  finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
