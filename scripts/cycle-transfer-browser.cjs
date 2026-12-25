'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const {chromium,openPage}=require('./ux-v2-fixture.cjs');

async function transfer(browser,version){
  const {context,page,errors}=await openPage(browser,{width:390,height:844},path.resolve('app/src/main/assets'));
  try {
    page.setDefaultTimeout(5000);
    await context.setOffline(true);
    const original=await page.evaluate(version=>{
      const M=ForgeCycleModel,S=ForgeCycleStudio;
      const programs=['Луч','Бок'].map((name,i)=>({
        id:'source'+i,name,days:[{name,day:i?'ЧТ':'ПН',exercises:[i?
          {name:'Статика на бок в блоке',unit:'seconds',sets:3,weight:15,seconds:20}:
          {name:'Подъём на луч',sets:3,weight:25,reps:8}]}]
      }));
      const start=M.addDays(today(),-7),id='test-transfer';
      let c;
      if(version===1) {
        c=M.createCycle(programs,start,id);
        c.status='active';
        c.stage=2;
        c.days[0].rows[0].selected=true;
        c.bases.b0={type:'fiveRM',source:'known',date:start,value:40};
        c.weeks[0].loads.e0={percent:70,sets:3,reps:8};
        c.weeks[2].manualWeights={e0:27.5};
        c.weeks[3].common={percent:65,sets:3,reps:8};
        c.weeks[4].excluded={e0:true};
      } else {
        const d=S.blank(id,start);
        d.cfg.end=M.addDays(start,55);
        d.cfg.name='Луч + Бок';
        Object.assign(d,M.calendar(d.cfg));
        c=M.buildCycle(programs,d);
        const row=c.days[0].rows[0];
        row.spec.history=[{type:'fiveRM',source:'known',date:start,value:40,block:1,side:'both'}];
        c.weeks[2].rules[row.key]={weight:27.5};
        c.weeks[3].overrides={percent:65};
        c.weeks[4].excluded={[row.key]:true};
      }
      const [done,started]=M.sessions(c).map(s=>M.snapshot(c,s));
      if(!M.validCycle(c)||!M.validSnapshot(done)||!M.validSnapshot(started))throw Error('fixture');
      const active={id:'current',trainingCycle:started,name:'Бок',date:today(),start:Date.now(),sets:[],
        exercises:[{name:started.rows[0].name,cycleRowId:'e1',unit:'seconds',sets:[{unit:'seconds',seconds:23,reps:0,weight:15,done:true}]}]};
      const completed={id:'done',trainingCycle:done,date:start,name:'Луч',duration:30,
        sets:[{exercise:done.rows[0].name,cycleRowId:'e0',weight:30,reps:8,done:true}]};
      forgeCommitDiary({...state,active,workouts:[completed],trainingCycles:[c]});
      renderAll();showPage('cycles');
      return JSON.parse(localStorage.forge_v2);
    },version);

    const el=s=>page.locator(s);
    const diary=()=>page.evaluate(()=>JSON.parse(localStorage.forge_v2));
    const sheet=el('#fp-program-sheet');
    const restore=()=>el('[data-fl=restore]').click();
    const choose=data=>el('.fl-versions input').setInputFiles({name:'cycle.json',mimeType:'application/json',
      buffer:Buffer.from(typeof data==='string'?data:JSON.stringify(data))});
    const diff=()=>sheet.getByText('Было → Сейчас → Восстановить',{exact:true}).click();
    const replace=()=>sheet.getByRole('button',{name:/Заменить будущий план/}).click();
    const archive=()=>sheet.getByRole('button',{name:/Из JSON/}).click();
    await el('[data-library-id=test-transfer] .fl-more').click();
    const [download]=await Promise.all([page.waitForEvent('download'),sheet.getByText('Экспорт цикла в JSON').click()]);
    const file=JSON.parse(await fs.readFile(await download.path(),'utf8'));
    assert.equal(file.format,'forge-cycle/1');
    assert.deepEqual(file.trainingCycles,original.trainingCycles);
    assert.deepEqual(file.programs.map(p=>p.id),['source0','source1']);
    assert.equal(file.programs[1].days[0].exercises[0].seconds,20);
    assert.deepEqual(Object.keys(file).sort(),['format','programs','trainingCycles']);
    const cycle=file.trainingCycles[0];
    const change=(week,pct)=>{if(version===1)cycle.weeks[week].common={percent:pct};else cycle.weeks[week].overrides={percent:pct};};
    change(0,55);change(3,80);
    cycle.schedule['3:d0']={date:'2026-12-01'};
    await restore();
    await choose(file);
    await sheet.getByRole('combobox').waitFor();
    await diff();
    await sheet.getByText(/Неделя 4.*80 → 65/).first().waitFor();
    for(const broken of ['{"trainingCycles":', {...file,programs:[]}, {...file,format:'forge-cycle/99'},
      {...file,trainingCycles:[{...cycle,cfg:{}}]}, {...file,trainingCycles:[{...cycle,weeks:[]}]}]){
      await choose(broken);
      await sheet.getByRole('status').filter({hasText:'Не удалось'}).waitFor();
      assert.equal(await el('.fl-list button').count(),0);
      assert.deepEqual(await diary(),original);
    }
    await choose(file);
    await diff();
    page.removeAllListeners('dialog');
    page.once('dialog',dialog=>dialog.dismiss());
    await replace();
    assert.deepEqual(await diary(),original);
    page.on('dialog',dialog=>dialog.accept());
    await replace();
    await sheet.waitFor({state:'hidden'});
    const saved=await diary();
    const {trainingCycles:[updated],...rest}=saved;
    const {trainingCycles:[old],...before}=original;
    assert.deepEqual(rest,before);
    assert.equal(updated.id,old.id);
    assert.deepEqual(updated.locks['0:d0'],original.workouts[0].trainingCycle);
    assert.deepEqual(updated.locks['0:d1'],original.active.trainingCycle);
    assert.equal(updated.schedule['3:d0'].date,'2026-12-01');
    assert.deepEqual(updated.weeks[2],old.weeks[2]);
    assert.deepEqual(updated.weeks[4],old.weeks[4]);
    assert.equal(await page.evaluate(()=>{
      const c=state.trainingCycles[0];
      return ForgeCycleModel.plannedLoad(c,3,c.days[0].rows[0]).percent;
    }),80);
    assert.deepEqual(await page.evaluate(()=>ForgeDiaryStorage.cycleVersions()[0].cycle),old);
    await page.reload();
    await page.evaluate(()=>showPage('cycles'));
    assert.deepEqual(await diary(),saved);
    await restore();
    await choose(file);
    await archive();
    const copied=await diary();
    assert.equal(copied.trainingCycles.length,2);
    assert.notEqual(copied.trainingCycles[1].id,old.id);
    assert.equal(copied.trainingCycles[1].archived,true);
    assert.deepEqual(copied.trainingCycles[1].weeks,cycle.weeks);
    assert.deepEqual(copied.trainingCycles[0],updated);
    assert.deepEqual(copied.workouts,original.workouts);
    // On a fresh installation the file must carry the exercise sources into
    // the editor even when no live program exists. The original ID is free.
    await page.evaluate(()=>{
      forgeCommitDiary({...state,active:null,trainingCycles:[],programs:[],workouts:[]});
      renderAll();
    });
    await restore();
    await choose(file);
    await archive();
    const restored=await diary();
    assert.deepEqual(restored.trainingCycles,[{...cycle,archived:true}]);
    assert.deepEqual(restored.programs,[]);
    const sources=await page.evaluate(()=>{
      const c=state.trainingCycles[0],S=ForgeCycleStudio;
      const draft=S.read(c,c.id,1,3);
      localStorage.setItem('forge_cycle_builder_v2',JSON.stringify(draft));
      return JSON.parse(JSON.stringify(S.selected(draft,state.programs)));
    });
    assert.deepEqual(sources,file.programs);
    change(3,62);
    await restore();
    await choose(file);
    await diff();
    assert.ok(await sheet.getByRole('button',{name:/Сначала сохрани/}).isDisabled());
    assert.deepEqual(await diary(),restored);
    assert.deepEqual(errors,[]);
    console.log('PASS v'+version+' offline export, snapshots, preview, invalid input, cancel, locks, future, rollback, reload, copy');
  } finally {await context.close();}
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.FORGE_CHROMIUM});
  try {for(const version of [1,2])await transfer(browser,version);}
  finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
