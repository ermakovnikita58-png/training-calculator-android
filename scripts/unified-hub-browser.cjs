const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const {chromium,openPage}=require('./ux-v2-fixture.cjs');
const evidence=path.resolve('test-results/unified-hub');

async function check(browser,width,large){
  const {page,context,errors}=await openPage(browser,{width,height:844},path.resolve('app/src/main/assets'));
  page.setDefaultTimeout(9000);
  const el=selector=>page.locator(selector);
  const fc=name=>el('#forge-cycle [data-fc="'+name+'"]').first();
  const back=()=>page.evaluate(()=>f6HandleAndroidBack());
  const tool=()=>el('#plan .fp-tools button').first().click();
  const names=()=>el('#plan .fp-open b').allTextContents();
  const menu=id=>el('#plan .fp-owned').filter({hasText:id}).locator('.dots').click();
  const action=name=>el('#fp-program-sheet [data-fp-action="'+name+'"]').first().click();
  const shot=async name=>{
    assert.deepEqual(errors,[]);
    const problems=await page.evaluate(()=>{
      const root=document.querySelector('dialog[open]')||document.querySelector('.page.active');
      return [document.documentElement,root,...root.querySelectorAll('#fc-body,.fh-weeks,.fh-blocks,.fp-move-row')].filter(e=>e.scrollWidth>e.clientWidth+2).map(e=>e.id||e.className);
    });
    assert.deepEqual(problems,[],name);
    await page.screenshot({path:path.join(evidence,name+'-'+width+'.png'),animations:'disabled'});
  };
  try{
    if(large){
      await page.addInitScript(()=>addEventListener('DOMContentLoaded',()=>{
        document.documentElement.style.setProperty('font-size','150%','important');
        document.documentElement.classList.add('forge-large-text');
      }));
      await page.addStyleTag({content:'html{font-size:150%!important}'});
    }
    const old=await page.evaluate(()=>{
      const M=ForgeCycleModel;
      const programs=['Луч','Бок','Кисть'].map((name,i)=>({id:'mine'+i,name,days:[{
        day:['ПН','СР','ПТ'][i],name,exercises:[['Пронация','Удержание кисти','Сгибание запястий'][i]],
        exerciseConfig:{'Удержание кисти':{unit:'seconds',seconds:20,weight:12},'Пронация':{sets:3,reps:12,weight:22.5}}
      }]}));
      const active=M.createCycle(programs.slice(0,2),'2026-12-14','saved','2027-04-16','general');
      active.status='active';active.stage=2;
      for(const i of [7,15])active.weeks[i].kind='deload';
      for(const i of [16,17])active.weeks[i].kind='taper';
      const row=active.days[0].rows[0];row.selected=true;
      active.bases[row.group]={value:37.5,type:'fiveRM',source:'known',date:'2026-11-15'};
      active.weeks[0].loads[row.id]={percent:60,reps:12,sets:3};
      const draft=M.createCycle(programs[0],'2026-12-14','draft','2027-02-07');
      draft.stage=2;
      forgeCommitDiary({...state,programs,currentProgram:programs[0].id,trainingCycles:[active,draft],
        workouts:state.workouts.map(w=>({...w,programId:'mine2'}))});
      renderAll();showPage('plan');
      return [state.plans,state.currentProgram,state.workouts,state.programs,state.foods];
    });
    assert.equal(await el('#plan [data-fc=open-id]').count(),0);
    await shot('programs');
    await menu('Луч');await shot('menu');await back();
    const card=el('#plan .fp-open').first();
    await card.click();await el('#n8-program.show').waitFor();
    await el('#n8-program [data-fc=open]').click();
    assert.equal(await el('#forge-cycle .fh-entry').count(),2);
    await el('#forge-cycle [data-cycle=saved]').click();await back();
    assert.equal(await el('#forge-cycle .fh-entry').count(),2);
    await back();await back();
    await card.scrollIntoViewIfNeeded();
    const box=await card.boundingBox();
    await page.mouse.move(box.x+18,box.y+18);await page.mouse.down();await page.waitForTimeout(620);await page.mouse.up();
    await action('reorder');await shot('move');
    await el('.fp-move-row').first().locator('button').last().click();await action('dismiss');
    assert.deepEqual(await names(),['Луч','Бок','Кисть']);
    await menu('Луч');await action('reorder');
    await el('.fp-handle').first().dragTo(el('.fp-handle').nth(1));
    await action('saveOrder');
    assert.deepEqual(await names(),['Бок','Луч','Кисть']);
    await context.setOffline(true);await page.reload();
    await el('.tabbar [data-page=workout]').click();await el('#workout .forge-sections').getByRole('button',{name:'Программы',exact:true}).click();
    assert.deepEqual(await names(),['Бок','Луч','Кисть']);
    assert.deepEqual(await page.evaluate(()=>[state.plans,state.currentProgram,state.workouts,state.programs,state.foods]),old);
    await menu('Бок');await action('editSelected');assert.equal(await el('#n8ProgName').inputValue(),'Бок');await back();
    await menu('Бок');await action('removeProgram');
    assert.deepEqual(await names(),['Луч','Кисть']);
    assert.equal(await page.evaluate(()=>state.programs.length),3);
    await el('.fp-hidden summary').click();await el('[data-fp-action=reveal]').click();
    await menu('Кисть');await action('removeProgram');
    assert.equal(await page.evaluate(()=>state.programs.length),2);
    assert.deepEqual(await page.evaluate(()=>state.workouts),old[2]);
    await tool();await shot('hub');
    const cb=name=>el('#forge-cycle [data-cb="'+name+'"]').first().click();
    for(let i=0;i<4;i++){
      await el('#cycles [data-fc=strength]').nth(i).click();
      assert.equal(await el('.fh-weeks button').count(),[10,8,8,4][i]);
      if(i===0){
        await shot('strength');await fc('maxima').click();await back();
        await fc('weights').click();await el('#fc-body [name=weight]').fill('42.5');
        await cb('forward');await cb('launch');
        assert.equal(await page.evaluate(()=>ForgeCycleModel.plannedLoad(state.trainingCycles[0],0,state.trainingCycles[0].days[0].rows[0]).weight),42.5);
        await fc('close').click();await el('#cycles .fh-blocks [data-fc=strength]').first().click();
      }
      await el('.fh-weeks button').last().click();
      assert.match(await el('.fh-week-head').innerText(),[/Тест 5ПМ/,/Разгрузка/,/Тест 1ПМ/,/Соревнования/][i]);
      if(i===3){await page.reload();assert.match(await el('.fh-week-head').innerText(),/Соревнования/)}
      await back();
    }
    await el('#cycles [data-cycle=draft]').click();await shot('legacy-draft');
    await el('#fc-body [data-cb=plan]').click();await el('[data-load-field][name=weight]').fill('30');
    await cb('forward');await cb('launch');
    assert.equal(await page.evaluate(()=>state.trainingCycles.find(c=>c.id==='draft').weeks[0].loads.e0.weight),30);
    await fc('close').click();
    await el('#cycles [data-cycle=saved]').click();await shot('saved');
    assert.match(await el('#fc-body').innerText(),/20 с/);
    await cb('plan');await el('.gs-week-tools summary').click();await fc('copy-week').click();
    await cb('forward');await cb('launch');
    assert.equal(await page.evaluate(()=>state.trainingCycles.find(c=>c.id==='saved').weeks[1].loads.e0.percent),60);
    await fc('close').click();
    await el('#cycles [data-fc=new]').click();await fc('scratch').click();
    await el('#fc-body [name=mode]').selectOption('repeat');
    for(const [name,value] of Object.entries({work:7,off:1,repeats:2,'repeat-taper':2}))await el('#fc-body [name='+name+']').fill(String(value));
    await cb('forward');await el('[name=program-v2]').first().check();await cb('forward');await cb('draft');
    await el('#cycles [data-fc=resume-card]').click();await shot('new-draft');
    await fc('continue-builder').click();await cb('forward');
    await cb('launch');
    assert.equal(await el('#fc-body .fh-blocks button').count(),3);
    await shot('new');
    await el('#fc-body .fh-blocks button').nth(1).click();
    assert.match(await el('.fh-week-head').innerText(),/Неделя 9/);
    await page.reload();await el('.fh-weeks').waitFor();
    assert.match(await el('.fh-week-head').innerText(),/Неделя 9/);
    await fc('close').click();
    await el('.tabbar [data-page=home]').click();await el('#home [data-fc=open-id]').click();
    await el('.fh-weeks').waitFor();
    assert.deepEqual(errors,[]);
    console.log('PASS unified hub, program order, protection, 4 strength blocks, drafts, saved and new, offline',width,large);
  }catch(e){console.error(errors,await page.evaluate(()=>document.querySelector('dialog[open]')?.innerText?.slice(0,450)));throw e}
  finally{await context.close()}
}
(async()=>{
  await fs.mkdir(evidence,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.FORGE_CHROMIUM});
  try{await check(browser,390,false);await check(browser,320,true)}finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
