const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium, openPage } = require('./ux-v2-fixture.cjs');

const assets = path.resolve('app/src/main/assets');
const titles = ['Главная', 'Тренировки', 'Питание', 'Прогресс', 'Профиль'];

async function check(browser,width,large=false) {
  const { page, context, errors } = await openPage(browser,{width,height:844},assets);
  page.setDefaultTimeout(4500);
  const el=selector=>page.locator(selector).first();
  const tab=id=>el('.tabbar [data-page='+id+']').click();
  const shortcut=(screen,text)=>page.locator('#'+screen+' .forge-sections').getByRole('button',{name:text,exact:true});
  const back=()=>page.evaluate(()=>f6HandleAndroidBack());
  const geometry=async()=>{
    assert.deepEqual(await page.evaluate(()=>[document.documentElement,...document.querySelectorAll(
      '.page.active,.forge-sections,.forge-hub-weeks,.forge-load-control,.forge-load-table,.forge-workout-metrics,.n8-setgrid,.wr-metrics')]
      .filter(node=>node.clientWidth && node.scrollWidth>node.clientWidth+1)
      .map(node=>node.id||String(node.className))),[]);
  };
  try {
    await context.setOffline(true);
    if(large)await page.addStyleTag({content:'html{font-size:150%!important}'});
    const diary=await page.evaluate(()=>{
      const model=ForgeCycleModel;
      const program={id:'orange-qa',name:'Луч + кисть',days:[{name:'Луч + кисть',day:'ПН',
        exercises:['Подъём на луч','Боковое давление']}]};
      const cycle=model.createCycle([program],today(),'orange-qa-cycle');
      cycle.status='active';
      cycle.stage=2;
      cycle.days[0].rows.forEach((row,index)=>{
        row.selected=true;
        cycle.bases[row.group]={value:index?50:40,type:index?'oneRM':'fiveRM',source:'known',date:today()};
      });
      cycle.weeks[0].common={percent:60,sets:2,reps:8};
      cycle.weeks[0].loads[cycle.days[0].rows[1].id]={percent:75};
      forgeCommitDiary({...state,active:null,programs:[...state.programs,program],trainingCycles:[cycle]});
      renderAll();
      return JSON.stringify([state.programs,state.foods,state.weights,state.workouts]);
    });
    assert.deepEqual((await page.locator('.tabbar .tab span:last-child').allTextContents()).filter(Boolean),titles);
    assert.match(await el('#fp-home-cycle').innerText(),/Неделя 1 из 8.*60%/s);
    assert.match(await el('#fp-home-food').innerText(),/306/);
    await geometry();
    await tab('workout');await shortcut('workout','Программы').click();
    assert.equal(await el('.page.active').getAttribute('id'),'plan');
    await back();await shortcut('workout','Упражнения').click();
    assert.equal(await el('.page.active').getAttribute('id'),'library');
    await back();await shortcut('workout','Циклы').click();
    const card=el('.forge-active-cycle');
    assert.equal(await card.locator('.forge-hub-week').count(),8);
    await card.locator('[aria-current=date]').click();
    const slider=el('[data-forge-week-load]');
    await slider.press('ArrowRight').catch(async error=>{
      console.error(await page.evaluate(()=>[today(),ForgeCycles.isOpen(),document.querySelector('#fc-heading').innerText,document.querySelector('#fc-body').innerText.slice(0,400)]),errors);
      throw error;
    });
    assert.equal(await el('[name=common-percent]').inputValue(),'60.5');
    await el('[name=common-percent]').fill('70');
    assert.equal(await slider.inputValue(),'70');
    const weights=await page.locator('.forge-load-table td:last-child').allTextContents();
    assert.deepEqual(weights,['27,5 кг','37,5 кг']);
    assert.match(await el('.forge-load-table').innerText(),/75%/);
    await geometry();
    await el('#fc-footer [data-cb=forward]').click();
    await el('#fc-footer [data-cb=launch]').click();
    assert.equal(await page.evaluate(()=>state.trainingCycles[0].weeks[0].common.percent),70);
    assert.equal(await page.evaluate(()=>JSON.stringify([state.programs,state.foods,state.weights,state.workouts])),diary);
    await page.evaluate(()=>{ForgeCycles.close();showPage('home');});
    await el('#fp-home-cycle [data-fc=nearest]').click();
    assert.equal(await el('.page.active').getAttribute('id'),'workout');
    assert.match(await el('.forge-exercise-plan').innerText(),/Неделя 1.*70%/s);
    assert.match(await el('.forge-next-exercise').innerText(),/Боковое давление.*75%/s);
    await el('#fp-workout-dock [data-fp-action=logSet]').click();
    await el('.forge-rest-dock:not([hidden])').waitFor();
    const restBefore=await page.evaluate(()=>ForgePerformanceViews.rest.snapshot().until);
    await el('.forge-rest-dock button').click();
    assert.equal(await page.evaluate(()=>ForgePerformanceViews.rest.snapshot().until),restBefore-15000);
    await geometry();
    await el('#workout [onclick*="n8FinishWorkout"]').click();
    assert.equal(await el('#wrOverview .wr-metrics article:nth-child(4) strong').innerText(),'70–75%');
    assert.match(await el('#wrOverview .wr-value strong').innerText(),/25%/);
    assert.equal(await el('[data-review-percent="0"]').getAttribute('data-result'),'partial');
    await page.locator('[data-review-summary="0"] > summary').click();
    await el('[data-review-edit="0"] summary').click();
    await el('[data-review-edit="0"] [data-key=reps]').fill('4');
    assert.equal(await el('[data-review-percent="0"]').textContent(),'25%');
    await el('#wrNote').fill('Отметка после редизайна');
    await el('#forgeReviewSave').click();
    assert.equal(await page.evaluate(()=>state.workouts[0].note),'Отметка после редизайна');
    await el('#forge-cycle [data-fc=close]').click();

    await tab('nutrition');await shortcut('nutrition','КБЖУ').click();
    assert.equal(await el('.page.active').getAttribute('id'),'nutritionCoach');
    await back();await shortcut('nutrition','Продукты').click();
    assert.equal(await el('.page.active').getAttribute('id'),'foodcatalog');
    await back();await shortcut('nutrition','Рецепты').click();
    assert.equal(await el('#n9Modal.show').count()+await el('#modalback.show').count(),1);
    await back();await tab('progress');
    await shortcut('progress','Рекорды').click();
    assert.match(await el('#progress').innerText(),/Рекорды за период/);
    await shortcut('progress','Вес тела').click();
    assert.equal(await page.evaluate(()=>ForgePerformanceViews.stats().tab),'weight');
    await tab('profile');await shortcut('profile','Синхронизация').click();
    assert.equal(await el('.page.active').getAttribute('id'),'account');
    assert.equal(await el('.tab[data-page=profile]').getAttribute('aria-current'),'page');
    await geometry();
    await page.reload();
    assert.equal(await page.evaluate(()=>state.trainingCycles[0].weeks[0].common.percent),70);
    assert.equal(await page.evaluate(()=>state.workouts[0].note),'Отметка после редизайна');
    assert.deepEqual(errors,[]);
    console.log(`PASS orange layout ${width}px${large?' · 150%':''} · navigation, weights, timer, results, offline reload`);
  } finally {await context.close();}
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.FORGE_CHROMIUM});
  try { for(const [width,large] of [[390,false],[320,true],[360,false],[412,false]])await check(browser,width,large); }
  finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
