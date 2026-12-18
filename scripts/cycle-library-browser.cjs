const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium,openPage}=require('./ux-v2-fixture.cjs');

async function run(browser,width){
  const {context,page,errors}=await openPage(browser,{width,height:844},path.resolve('app/src/main/assets'));
  const $=s=>page.locator(s);
  const more=id=>$('[data-library-id="'+id+'"] .fl-more').click();
  const action=name=>$('#fp-program-sheet').getByRole('button',{name,exact:true}).click();
  const back=()=>page.evaluate(()=>f6HandleAndroidBack());
  const shot=async label=>{
    assert.deepEqual(errors,[]);
    assert.deepEqual(await page.evaluate(()=>[document.documentElement,...document.querySelectorAll('dialog[open],.fl-cycle,.fl-versions')].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.className)),[]);
    await page.screenshot({path:'test-results/cycle-library/'+label+'-'+width+'.png',animations:'disabled'});
  };
  page.setDefaultTimeout(4500);
  try{
    await context.setOffline(true);
    if(width===320)await page.addStyleTag({content:'html{font-size:150%!important}'});
    const diary=await page.evaluate(()=>{
      const M=ForgeCycleModel;
      const list=['Луч','Бок'].map((name,i)=>{
        const c=M.createCycle(state.programs[0],today(),'test'+i,'2027-01-10');
        c.name=name;c.stage=2;c.status='active';
        const row=c.days[0].rows[0];row.selected=true;
        c.bases[row.group]={value:37.5,type:'fiveRM',source:'known',date:'2026-11-15'};
        c.weeks[0].loads[row.id]={percent:62+i,reps:12,sets:3};
        return c;
      });
      const old=structuredClone(list[0]);old.weeks[0].loads.e0.percent=73;
      localStorage.setItem('forge_cycle_before_edit_v2',JSON.stringify(old));
      forgeCommitDiary({...state,trainingCycles:list});
      renderAll();showPage('plan');
      return JSON.parse(localStorage.getItem('forge_v2'));
    });
    await $('#plan .fp-tools button').first().click();await shot('hub');
    const card=$('#cycles [data-cycle=test0]').first();
    await card.scrollIntoViewIfNeeded();
    const box=await card.boundingBox();
    await page.mouse.move(box.x+34,box.y+30);await page.mouse.down();
    await $('#fp-program-sheet[open]').waitFor();await page.mouse.up();
    await shot('press');
    await page.mouse.click(5,6);
    await $('#fp-program-sheet').waitFor({state:'hidden'});
    assert.equal(await page.evaluate(()=>ForgeCycles.isOpen()),false);
    await more('test0');await action('Редактировать');
    await $('#fc-body [name=name]').waitFor();
    await $('#forge-cycle [data-fc=close]').click();
    await $('#forge-cycle [data-cb=discard]').click();
    if(await page.evaluate(()=>ForgeCycles.isOpen()))await back();
    await more('test0');await action('Копировать');
    assert.match(await $('#fc-body [name=name]').inputValue(),/Копия/);
    await $('#forge-cycle [data-fc=close]').click();
    await $('#forge-cycle [data-cb=keep]').click();
    assert.equal(await $('[data-kind=draft]').count(),1);
    await $('[data-kind=draft] .fl-more').click();await action('Удалить');
    await more('test0');await action('Переименовать');
    await $('#fp-program-sheet input').fill('Нагрузка А');
    await action('Сохранить');
    await more('test0');await action('Переместить');
    await $('#fp-program-sheet [data-move-row="0"] button').last().click();
    await action('Готово');
    assert.deepEqual(await page.evaluate(()=>state.trainingCycles.map(c=>c.name)),['Бок','Нагрузка А']);
    await more('test1');await action('Архивировать');
    assert.equal(await page.evaluate(()=>ForgeCycles.nextAction().cycle.id),'test0');
    await $('.fl-archive summary').click();await more('test1');await action('Вернуть из архива');
    await more('test1');await action('Удалить');
    assert.equal(await page.evaluate(()=>state.trainingCycles.length),1);
    await $('[data-fl=undo]').click();
    assert.deepEqual(await page.evaluate(()=>state.trainingCycles[0]),diary.trainingCycles[1]);
    await page.reload();await page.evaluate(()=>showPage('cycles'));
    await $('[data-fl=restore]').click();await shot('recovery');
    const legacy=$('.fl-list button').filter({hasText:'прежней версии'});
    const preview=legacy.locator('+ details');
    await preview.locator('summary').click();
    await preview.getByText('73%',{exact:false}).first().waitFor();
    const picker=preview.getByRole('combobox',{name:'Неделя резервной копии'});
    assert.ok((await picker.boundingBox()).height>=48);
    await picker.selectOption('1');
    assert.doesNotMatch(await preview.innerText(),/73%/);
    await picker.selectOption('0');
    await preview.scrollIntoViewIfNeeded();
    await shot('inspect');
    assert.equal(await page.evaluate(()=>state.trainingCycles.length),2);
    await legacy.click();
    assert.deepEqual(await page.evaluate(()=>state.trainingCycles.map(c=>[c.weeks[0].loads.e0.percent,!!c.archived])),[[63,false],[62,false],[73,true]]);
    await $('[data-fl=restore]').click();
    const input=$('.fl-versions input');
    const upload=payload=>input.setInputFiles({name:'diary.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(payload))});
    await upload({...diary,trainingCycles:[{version:20}]});
    await $('.fl-versions [role=status]').filter({hasText:'Не удалось'}).waitFor();
    assert.equal(await page.evaluate(()=>state.trainingCycles.length),3);
    await upload(diary);
    const candidate=$('.fl-list button').filter({hasText:'Из JSON'}).first();
    await candidate.waitFor({state:'visible'}).catch(async ()=>{throw Error(await $('.fl-versions [role=status]').textContent());});
    await candidate.click();
    const saved=await page.evaluate(()=>{
      const v=JSON.parse(localStorage.getItem('forge_v2'));
      ForgeCycleModel.validateArchive(v);
      const previous=v.trainingCycles[1];
      forgeCommitDiary({...state,trainingCycles:[]},true);
      if(!ForgeDiaryStorage.cycleVersions().some(e=>e.cycle.name===previous.name))throw Error('Missing pre-restore plan');
      forgeCommitDiary(v);return v;
    });
    assert.equal(saved.trainingCycles.length,4);
    for(const key of ['programs','workouts','n10Recipes','foods','weights','plans','customExercises'])assert.deepEqual(saved[key],diary[key],key);
    assert.deepEqual(saved.trainingCycles[1].weeks,diary.trainingCycles[0].weeks);
    assert.deepEqual(saved.trainingCycles[3].bases,diary.trainingCycles[0].bases);
    const protection=await page.evaluate(()=>{
      const previous=localStorage.getItem('forge_v2');
      const set=Storage.prototype.setItem;
      const outcomes=[];
      for(const failedKey of ['forge_cycle_history_v1','forge_v2']){
        Storage.prototype.setItem=function(key,value) {
          if(key===failedKey)throw new DOMException('Test quota','QuotaExceededError');
          return set.call(this,key,value);
        };
        try { forgeCommitDiary({...state,trainingCycles:[]}); }
        catch(error) { outcomes.push([error.name,localStorage.getItem('forge_v2')===previous,state.trainingCycles.length]); }
        finally { Storage.prototype.setItem=set; }
      }
      return outcomes;
    });
    assert.deepEqual(protection,[['QuotaExceededError',true,4],['QuotaExceededError',true,4]]);
    assert.deepEqual(errors,[]);
    console.log('PASS cycle actions, undo, legacy copy, JSON and replacement recovery, offline',width);
  }finally{await context.close();}
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.FORGE_CHROMIUM});
  try { for(const w of [390,320,360,412])await run(browser,w); }
  finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
