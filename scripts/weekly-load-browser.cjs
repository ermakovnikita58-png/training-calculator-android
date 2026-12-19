'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const assert=require('node:assert/strict');
const {chromium,openPage}=require('./ux-v2-fixture.cjs');
const evidence=path.resolve('test-results/weekly-load');
const assets=path.resolve('app/src/main/assets');

async function run(browser,width,legacy){
  const {context,page,errors}=await openPage(browser,{width,height:844},assets);
  const el=sel=>page.locator(sel).first();
  const fc=name=>el('[data-fc="'+name+'"]').click();
  const cb=name=>el('#forge-cycle [data-cb="'+name+'"]').click();
  const name=key=>el('#fc-body [name="'+key+'"]');
  const shared=key=>el('#fc-body [data-week-input][name="'+(legacy?'common-':'')+key+'"]');
  const individual=key=>el('#fc-body [data-load-field][name="'+key+'"]');
  const capture=async (label,selector)=>{
    if(selector)await el(selector).evaluate(node=>node.scrollIntoView({block:'start'}));
    const clipped=await page.evaluate(()=>[...document.querySelectorAll('#fc-body,#fc-footer,.wl-tile,.wl-summary,.wl-sources')]
      .filter(el=>el.clientWidth && el.scrollWidth>el.clientWidth+1).map(el=>el.outerHTML.slice(0,120)));
    assert.deepEqual(clipped,[]);
    await page.screenshot({path:path.join(evidence,(legacy?'legacy-':'new-')+label+'-'+width+'.png'),animations:'disabled'});
  };
  const old=()=>page.evaluate(()=>JSON.stringify([state.programs,state.workouts,state.weights,state.foods,state.n10Recipes]));
  page.setDefaultTimeout(4500);
  try{
    await context.setOffline(true);
    await page.evaluate(legacy=>{
      const M=ForgeCycleModel;
      const programs=[
        {id:'qa-a',name:'Луч',days:[{name:'Луч',day:'ПН',exercises:['Подъём на луч']}]},
        {id:'qa-b',name:'Бок',days:[{name:'Бок',day:'ЧТ',exercises:['Тяга','Удержание'],
          exerciseConfig:{Удержание:{unit:'seconds',seconds:20,weight:12.5}}}]}
      ];
      const trainingCycles=[];
      if(legacy){
        const c=M.createCycle(programs,today(),'old');
        c.status='active';
        c.stage=2;
        c.days.flatMap(d=>d.rows).forEach((row,i)=>{
          row.selected=true;
          c.bases[row.group]=i===2?M.holdBasis('known',today(),30,20):
            {source:'known',type:i?'oneRM':'fiveRM',date:today(),value:i?80:40};
        });
        trainingCycles.push(c);
      }
      forgeCommitDiary({...state,programs,currentProgram:programs[0].id,trainingCycles});
      renderAll();
    },legacy);
    const before=await old();
    await el('.tabbar [data-page=workout]').click();await el('#workout .forge-sections').getByRole('button',{name:'Программы',exact:true}).click();await el('#plan .fp-tools button').click();
    if(legacy){
      await el('#cycles [data-fc=open-id][data-cycle=old]').click();await cb('plan');
    }else{
      await el('#cycles [data-fc=new]').click();await fc('scratch');
      await name('name').fill('Два блока · Луч + Бок');
      await name('mode').selectOption('repeat');
      for (const [k,v] of Object.entries({work:7,off:1,repeats:2,'repeat-taper':2}))await name(k).fill(String(v));
      await cb('forward');
      await el('[name=program-v2][value=qa-a]').check();await el('[name=program-v2][value=qa-b]').check();
      for(const [i,kg] of [40,80,30].entries()){
        await page.locator('#fc-body [data-cb=profile]').nth(i).click();
        if(i===2)await name('duration').fill('20');
        else await name('method').selectOption(i?'oneRM':'fiveRM');
        await name('kg').fill(String(kg));await cb('measure');await cb('save-profile');
      }
      await cb('forward');
    }
    if (!legacy) {
      const preview=el('[data-week-calculation] .fc-muted');
      assert.match(await preview.textContent(),/от 5ПМ/);
      await name('preview-row').selectOption({index:1});
      assert.match(await preview.textContent(),/от 1ПМ/);
      await name('preview-row').selectOption({index:0});
      assert.match(await preview.textContent(),/от 5ПМ/);
    }
    await shared('percent').fill('55');await shared('sets').fill('4');
    await shared('reps').fill('9');await shared('notes').fill('Свободное движение');
    assert.equal(await individual('percent').inputValue(),'55');
    await name('week-row').selectOption('e1');
    assert.equal(await individual('percent').inputValue(),'55');
    await individual('percent').fill('70');await individual('sets').fill('2');
    await shared('percent').fill('60');await shared('sets').fill('5');
    assert.equal(await individual('percent').inputValue(),'70');
    assert.equal(await individual('sets').inputValue(),'2');
    await individual('weight').fill('31.25');await name('exclude-percent').check();
    await capture('exercise','#fc-body .gs-current-row');
    await name('week-row').selectOption('e2');
    assert.equal(await individual('seconds').inputValue(),'20');
    assert.equal(await individual('reps').count(),0);
    await name('week-row').selectOption('e0');
    assert.equal(await individual('percent').inputValue(),'60');
    await capture('load','#fc-body .fc-card');
    await cb('forward');await cb('launch');
    await el('.fh-weeks').waitFor();
    assert.equal(await el('.fh-weeks button [data-week-percent]').innerText(),'60%');
    await capture('overview');
    await page.reload();await el('.fh-weeks').waitFor();
    const actual=await page.evaluate(()=>{
      const M=ForgeCycleModel, c=state.trainingCycles[0],w=c.weeks[0];
      M.validateArchive(JSON.parse(localStorage.getItem('forge_v2')));
      return [c.weeks.length,c.weeks[7].kind,(w.common||w.overrides).notes,...c.days.flatMap(d=>d.rows).map(row=>{
        const load=M.plannedLoad(c,0,row);
        return [load.percent,load.sets,load.weight,load.seconds??load.reps];
      })];
    });
    assert.deepEqual(actual,[legacy?8:18,legacy?null:'deload','Свободное движение',
      [60,5,legacy?25:24,9],[null,2,31.25,9],[60,5,17.5,20]]);
    await cb('plan');await name('week-row').selectOption('e1');await cb('reset-row');
    assert.equal(await individual('weight').inputValue(),'');
    assert.equal(await individual('percent').inputValue(),'60');
    assert.equal(await individual('sets').inputValue(),'5');
    await cb('forward');await cb('launch');await page.reload();
    assert.equal(await old(),before);
    assert.deepEqual(errors,[]);
    console.log('PASS offline weekly inheritance, override, holds, reset, archive and reload ·',legacy?'V1':'V2',width);
  }catch(e){
    console.error(errors,await el('#fc-body').innerText());
    throw e;
  }finally{await context.close()}
}

(async()=>{
  await fs.mkdir(evidence,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.FORGE_CHROMIUM});
  try {for(const width of [390,320])for(const legacy of [false,true])await run(browser,width,legacy);}
  finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
