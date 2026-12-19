'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const assert=require('node:assert/strict');
const {chromium,openPage}=require('./ux-v2-fixture.cjs');
const evidence=path.resolve('test-results/graphite-browser');
const assets=path.resolve('app/src/main/assets');

async function run(browser,width,route) {
  const {context,page:p,errors}=await openPage(browser,{width,height:844},assets);
  const el=sel=>p.locator(sel).first();
  const click=sel=>el(sel).click();
  const fc=name=>click('#forge-cycle [data-fc="'+name+'"]');
  const cb=name=>click('#forge-cycle [data-cb="'+name+'"]');
  const back=()=>p.evaluate(()=>f6HandleAndroidBack());
  const shot=async label=>{
    await p.evaluate(()=>document.fonts.ready);
    assert.doesNotMatch(await el('body').innerText(),/Классический план|План по неделям/);
    const bad=await p.evaluate(()=>[document.documentElement,...document.querySelectorAll('#fc-body,#fc-footer,.gs-day,.gs-exercise,.cb-week')]
      .filter(x=>x.clientWidth&&x.scrollWidth>x.clientWidth+2).map(x=>[x.className,x.scrollWidth,x.clientWidth]));
    assert.deepEqual(bad,[],label+' @ '+width);
    await p.screenshot({path:path.join(evidence,route+'-'+label+'-'+width+'.png'),animations:'disabled'});
  };
  const stage=async n=>{
    assert.equal(await el('#forge-cycle').getAttribute('data-screen'),'builder');
    assert.equal(await el('#fc-body .cb-step').innerText(),'Этап '+n+' из 4');
    assert.equal(await p.locator('#fc-footer .primary:visible').count(),1);
  };
  const snapshot=()=>p.evaluate(()=>JSON.stringify([state.foods,state.weights,state.n10Recipes,state.workouts.at(-1),state.programs[0]]));
  const open=()=>click('#cycles [data-fc=new]');
  const checkActive=async weight=>{
    await el('#workout.active [aria-label="Записать подход 1"]').waitFor();
    assert.equal(await p.evaluate(()=>state.active.trainingCycle.rows[0].weight),weight);
    await click('#workout [aria-label="Записать подход 1"]');
    await p.evaluate(()=>toast('Новый расчётный рекорд!'));
    await el('#toast.show').waitFor();
    const notice=await el('#toast.show').boundingBox();
    const dock=await el('#fp-workout-dock').boundingBox();
    assert.ok(notice && dock && notice.y+notice.height<=dock.y,'record notice covers the workout action');
    await shot('set');
    const before=await p.evaluate(()=>JSON.stringify([state.active.trainingCycle,state.active.exercises[0].sets[0]]));
    assert.equal(await p.evaluate(()=>state.active.exercises[0].sets[0].done),true);
    await p.reload();
    assert.equal(await p.evaluate(()=>JSON.stringify([state.active.trainingCycle,state.active.exercises[0].sets[0]])),before);
    await p.evaluate(()=>n8FinishWorkout());
    await el('#forgeReviewSave').click();
    assert.equal(await el('#fc-heading').innerText(),'План и факт');
    const record=await p.evaluate(()=>{ ForgeCycleModel.validateArchive(JSON.parse(JSON.stringify(state)));
      return [state.workouts[0].trainingCycle.cycleId,state.workouts[0].sets[0].weight,state.active] });
    assert.ok(record[0]);assert.equal(record[1],weight);assert.equal(record[2],null);
    await shot('journal');await fc('close');
    await p.reload();
    assert.equal(await p.evaluate(()=>state.workouts[0].sets[0].weight),weight);
  };
  p.setDefaultTimeout(4500);
  try{
    await context.setOffline(true);
    if(width===320)await p.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
      document.documentElement.style.fontSize='150%';document.documentElement.classList.add('forge-large-text');
    }));
    if(width===320)await p.reload();
    const before=await snapshot();
    await click('.tabbar [data-page=workout]');await p.locator('#workout .forge-sections').getByRole('button',{name:'Программы',exact:true}).click();await click('#plan .fp-tools button');
    const tabs=await p.locator('.tabbar .tab').evaluateAll(nodes=>nodes.map(el=>
      el.clientWidth>=48 && el.scrollWidth<=el.clientWidth+1 && el.getBoundingClientRect().right<=innerWidth+1));
    assert.deepEqual(tabs,[true,true,true,true,true]);
    if(route==='program-return'){
      await open();await fc('scratch');await cb('forward');await stage(2);
      const wizard=a=>click('#forgeProgramWizard [data-program-wizard='+a+']');
      const linked=await p.evaluate(()=>state.currentProgram);
      await cb('new-program');await wizard('empty');
      await el('#n8-program.show').waitFor();
      await back();await el('#forge-cycle[open] [data-cb=new-program]').waitFor();await stage(2);
      await cb('new-program');await wizard('import');await el('#forgeTrainingImportRoot').waitFor();
      await back();await el('#forge-cycle[open] [data-cb=new-program]').waitFor();await stage(2);
      await cb('new-program');await wizard('templates');await wizard('use');await stage(2);
      assert.equal(await p.locator('[name=program-v2]:checked').count(),1);
      assert.equal(await p.evaluate(()=>state.currentProgram),linked);
      await cb('forward');await stage(3);await shot('load');
    }
    if(route==='blank') {
      await open();await fc('scratch');await stage(1);await shot('start');
      await el('#fc-body [name=name]').fill('Подготовка к чемпионату · длинное название силового цикла');
      await cb('forward');await stage(2);await back();await stage(1);
      assert.match(await el('#fc-body [name=name]').inputValue(),/чемпионату/);
      await cb('forward');await cb('new-program');
      const wizard=a=>click('#forgeProgramWizard [data-program-wizard='+a+']');
      await wizard('goal');await wizard('days');await el('#forgeWizardCount').selectOption('1');
      await wizard('exercises');await wizard('add');await wizard('add');await wizard('review');
      await el('#forgeWizardName').fill('Сила и техника');await shot('program');
      await wizard('save');await stage(2);
      assert.equal(await p.locator('[name=program-v2]:checked').count(),1);
      await cb('forward');await stage(3);
      await el('[data-load-field][name=weight]').fill('42.5');
      await shot('load');await cb('forward');await stage(4);await cb('launch');
      assert.equal(await p.locator('.gs-day .gs-exercise').count(),2);
      await shot('overview');await fc('session-start');await checkActive(42.5);
    }
    if(route==='strength') {
      await open();await fc('browse');await fc('strength');
      assert.equal(await p.evaluate(()=>state.programs.length),1);
      assert.equal(await p.evaluate(()=>state.trainingCycles?.length||0),0);
      await shot('template');await fc('use-strength');await stage(1);await shot('start');
      await cb('forward');await stage(2);await cb('forward');await stage(3);
      await click('[data-cb=week][data-value="1"]');
      await el('[data-load-field][name=weight]').fill('46.25');await cb('forward');await stage(4);
      await back();await stage(3);
      assert.equal(await el('[data-load-field][name=weight]').inputValue(),'46.25');
      await cb('forward');await cb('launch');
      assert.equal(await p.evaluate(()=>state.trainingCycles.length),1);
      const old=await p.evaluate(()=>JSON.stringify(state.trainingCycles));
      await cb('plan');await stage(3);await el('[data-load-field][name=weight]').fill('99');
      await cb('cancel-edit');
      assert.equal(await p.evaluate(()=>JSON.stringify(state.trainingCycles)),old);
      await p.reload();
      assert.match(await el('.fh-week-head').innerText(),/Неделя 2/);
      await shot('overview');await fc('session-start');await checkActive(46.25);
    }
    if(route==='upgraded-strength'){
      await p.evaluate(()=>{forgeCommitDiary({...state,strength:{...pl(),active:true,cycle:0,week:0,overrides:{'0:0:sq':47.5}}});renderAll()});
      await p.evaluate(()=>plEditWeights());await stage(3);await back();await cb('discard');
      await fc('close');await p.evaluate(()=>plStartDay('sq'));await checkActive(47.5);
      assert.equal(await p.evaluate(()=>pl().completed['0:0:sq']),1);
      assert.equal(await p.evaluate(()=>state.workouts[0].cycleMeta.prescribed),47.5);
    }
    assert.equal(await snapshot(),before);
    assert.deepEqual(errors,[]);
    console.log('PASS offline',route,width);
  }catch(error){
    console.error(route,width,errors,await p.evaluate(()=>document.querySelector('dialog[open]')?.innerText.slice(0,320)));
    await p.screenshot({path:path.join(evidence,'failed.png')});
    throw error;
  }finally{await context.close()}
}

(async()=>{
  await fs.mkdir(evidence,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.FORGE_CHROMIUM});
  try {for(const width of [390,320]) for(const route of ['blank','strength','upgraded-strength','program-return'])await run(browser,width,route);}
  finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
