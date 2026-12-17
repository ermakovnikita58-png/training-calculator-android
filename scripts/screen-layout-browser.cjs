'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium, openPage, scene } = require('./ux-v2-fixture.cjs');
const assets = path.resolve('app/src/main/assets');
const widths = [[400,828,1], [320,800,1.5], [360,800,1], [390,844,1], [412,915,1]];
const seed = ['2026-12-13', '2026-12-14', '2026-12-17'];

async function check(browser, [width,height,size]) {
  const { page:p, context, errors } = await openPage(browser, {width,height}, assets);
  const settle = () => p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const click = async s => { await p.locator(s).first().click(); await settle(); };
  const page = async id => { await p.evaluate(id => showPage(id), id); await settle(); };
  const back = async () => { assert.equal(await p.evaluate(() => f6HandleAndroidBack()), 'handled'); await settle(); };
  const sheet = cmd => click('#fp-program-sheet [data-fp-action="'+cmd+'"]');
  const pref = scope => click('[aria-label="Настроить · '+scope+'"]');
  const manage = () => pref('Готовые программы');
  const save = () => sheet('saveOrder');
  const readyMenu = id => click('[data-ready="'+id+'"] .dots');
  const ready = () => p.locator('#plan [data-ready]').evaluateAll(list => list.map(el => el.dataset.ready));
  const order = scope => p.locator('#'+scope+' .fp-block').evaluateAll(list => list.map(el => el.dataset.block));
  const fold = id => click('[aria-controls="fp-'+id+'"]');
  const shot = name => p.screenshot({path:'test-results/layout/'+width+'-'+name+'.png', animations:'disabled'});
  const journal = () => p.evaluate(() => JSON.stringify([state.programs,state.currentProgram,state.plans,
    state.trainingCycles,state.active,state.foods,state.weights,state.workouts,state.customExercises,state.n10Recipes]));
  const one = selector => p.locator(selector).first();
  const scale = () => p.evaluate(n => {
    document.documentElement.style.fontSize = n*100+'%';
    document.documentElement.classList.toggle('forge-large-text',n>1);
  },size);
  const reboot = async () => { await p.reload(); await scale(); await settle(); };
  async function bottom(id, active=false) {
    await p.evaluate(() => scrollTo(0,document.documentElement.scrollHeight));
    await settle();
    const m = await p.evaluate(() => {
      const pg=document.querySelector('.page.active'), flow=pg.querySelector('.n8-root')||pg;
      const bar=document.querySelector('body.fp-active-workout .fp-workout-dock')||document.querySelector('.tabbar');
      const end=[...flow.children].filter(x=>x.offsetHeight>1&&!['absolute','fixed'].includes(getComputedStyle(x).position)).at(-1);
      return {id:pg.id, scroll:scrollY, wide:document.documentElement.scrollWidth-innerWidth,
        gap:Math.round(bar.getBoundingClientRect().top-end.getBoundingClientRect().bottom)};
    });
    const details=width+' '+JSON.stringify(m);
    assert.equal(m.id,id,details);
    assert.ok(m.wide<=1 && m.gap>=0 && (!m.scroll || m.gap<=18),details);
    if(id==='workout' && !active && size===1)assert.equal(m.scroll,0,details);
    if(['home','workout','plan'].includes(id))await shot((active?'active':id)+'-end');
  }
  try {
    p.setDefaultTimeout(5000);
    await context.setOffline(true);
    await scale();
    await p.clock.setFixedTime(new Date('2026-12-17T11:35:12Z'));
    await p.evaluate(seed => {
      const workouts=seed.map((date,i)=>({...state.workouts[0],date,id:'wk-'+i}));
      forgeCommitDiary({...state,workouts});renderAll();
    },seed);
    const rhythm=async (monday,sunday,now,dates,count) => {
      await p.evaluate(()=>renderAll());
      const cells = one('#fp-home-rhythm').locator('.fp-week > span');
      const days = await cells.evaluateAll(list=>list.map(el=>({
        text:el.firstElementChild.textContent,date:el.dataset.date,done:el.classList.contains('done'),today:el.matches('[aria-current=date]')
      })));
      assert.deepEqual(days.map(d=>d.text), ['пн','вт','ср','чт','пт','сб','вс']);
      assert.deepEqual([days[0].date,days[6].date],[monday,sunday]);
      assert.deepEqual(days.filter(d=>d.today).map(d=>d.date),[now]);
      assert.deepEqual(days.filter(d=>d.done).map(d=>d.date),dates);
      assert.equal(await one('.fp-week-label b').textContent(),count+' / 4');
      assert.equal(await one('.fp-week').evaluate(e=>e.scrollWidth<=e.clientWidth+1),true);
    };
    await rhythm('2026-12-14','2026-12-20','2026-12-17',seed.slice(1),2);
    await one('.fp-week').evaluate(el=>el.scrollIntoView({block:'center'}));await shot('week');
    if(width===400){
      for(const [stamp,mon,sun,day,dates] of [
        ['2026-12-13T18:59:00Z','2026-12-07','2026-12-13','2026-12-13',seed.slice(0,1)],
        ['2026-12-13T19:00:00Z','2026-12-14','2026-12-20','2026-12-14',seed.slice(1,2)],
        ['2026-12-31T19:00:00Z','2026-12-28','2027-01-03','2027-01-01',[]]
      ]){
        await p.clock.setFixedTime(new Date(stamp)); await rhythm(mon,sun,day,dates,dates.length);
      }
      await p.clock.setFixedTime(new Date('2026-12-17T11:35:12Z'));await p.evaluate(()=>renderAll());
    }
    const ids = await p.locator('.app .page').evaluateAll(list=>list.map(el=>el.id));
    assert.ok(ids.length>=12);
    for(const id of ids){
      if(id==='nutritionCoach'){await page('nutrition');await p.evaluate(()=>ForgeCoach.open());await settle();}
      else await page(id);
      await bottom(id);
    }
    await page('profile');
    assert.equal(await one('#profile .fp-credits').isVisible(),true);
    await page('plan');
    const before=await journal();
    const all=await ready();
    assert.deepEqual(all,['basic-strength','hypertrophy','full-body','arm-luch','arm-bok','arm-kist']);
    const first=all[0], second=all[1];
    await readyMenu(first);await shot('menu');await sheet('configure');await shot('order');
    await click('.fp-move-row:first-child [aria-label^="Ниже"]');
    await back();
    assert.deepEqual(await ready(),all,'Back must cancel pending order');
    await manage();
    await click('.fp-move-row:first-child [aria-label^="Ниже"]');
    await save();
    const swapped=[second,first,...all.slice(2)];
    assert.deepEqual(await ready(),swapped);
    if(width===400){
      await manage();
      await one('.fp-move-row:first-child .fp-handle').dragTo(one('.fp-move-row:nth-child(2) b'));
      await save();assert.deepEqual(await ready(),all,'drag');
    }
    await readyMenu(first);await sheet('editReady');
    const name='Моя сила и техника';
    await one('#n8ProgName').fill(name);
    await click('#n8-program [onclick="n8EditProgramDay(0)"]');
    await one('#n8-day input[onchange*="name"]').fill('Тяга в понедельник');
    await click('#n8-day button[onclick="n8DaySave()"]');
    await click('#n8-program [onclick="n8SaveProgram()"]');
    assert.equal(await one('[data-ready=basic-strength] h3').textContent(),name);
    assert.equal(await p.evaluate(()=>ForgeScreenLayout.program('basic-strength').days[0].name),'Тяга в понедельник');
    await readyMenu(first);await sheet('removeReady');
    assert.ok(!(await ready()).includes(first));
    await manage();await click('.fp-eye[aria-pressed=false]');await save();
    assert.equal(await one('[data-ready=basic-strength] h3').textContent(),name);
    await fold('plan-ready');
    assert.equal(await one('#fp-plan-ready').isVisible(),false);
    await pref('Программы');await click('[aria-label="Скрыть · Неделя"]');await save();
    assert.deepEqual(await order('plan'),['mine','tools','ready']);
    await page('home');await pref('Главная');
    await click('[aria-label="Скрыть · Питание сегодня"]');await click('[aria-label="Выше · Быстрые действия"]');await save();
    assert.deepEqual(await order('home'),['rhythm','quick','last','weight']);
    await fold('home-last');
    await reboot();await page('home');
    assert.deepEqual(await order('home'),['rhythm','quick','last','weight']);
    assert.equal(await one('#fp-home-last').isVisible(),false);
    await pref('Главная');await click('.fp-layout-reset');await save();
    assert.deepEqual(await order('home'),['rhythm','food','last','quick','weight']);
    assert.equal(await one('#fp-home-last').isVisible(),true);
    await page('plan');
    assert.deepEqual(await order('plan'),['mine','tools','ready']);
    assert.equal(await one('#fp-plan-ready').isVisible(),false);
    await fold('plan-ready');
    assert.deepEqual(await ready(),width===400?all:swapped);
    assert.equal(await one('[data-ready=basic-strength] h3').textContent(),name);
    assert.equal(await journal(),before,'editing templates and layout must preserve the diary');
    await click('[data-ready=basic-strength] [data-fp-action=template]');
    assert.equal(await one('#n8ProgName').inputValue(),name);
    const copy=await p.evaluate(()=>state.programs.at(-1));
    assert.equal(copy.days[0].name,'Тяга в понедельник');
    await back();
    await readyMenu(first);await sheet('restoreReady');
    assert.notEqual(await one('[data-ready=basic-strength] h3').textContent(),name);
    assert.deepEqual(await p.evaluate(()=>state.programs.at(-1)),copy);
    await readyMenu('arm-luch');await sheet('editReady');
    await one('#n8ProgName').fill('Личный Луч');
    await click('#n8-program [onclick="n8SaveProgram()"]');
    await click('[data-ready=arm-luch] [data-fc=template]');
    assert.equal(await one('#fc-heading').textContent(),'Личный Луч');
    await click('#forge-cycle [data-fc=template-save]');
    const arm=await p.evaluate(()=>state.programs.at(-1));
    assert.equal(arm.name,'Личный Луч');
    assert.ok(Object.values(arm.days[0].exerciseConfig).some(cfg=>cfg.unit==='seconds' && !('reps' in cfg)));
    await back();await page('plan');
    await click('[data-ready=arm-luch] [data-fc=template]');await click('#forge-cycle [data-fc=template-save]');
    assert.equal(await p.evaluate(()=>state.programs.length),3,'do not duplicate an existing arm copy');
    await back();
    await scene(p,'workout');await bottom('workout',true);
    if(width===400){
      // Simulate a missing WebView cache after a process kill and a delayed
      // read of an old revision. The Android instrumentation uses real prefs.
      await p.addInitScript(()=>{
        window.ForgeNative={postMessage(raw){
          const msg=JSON.parse(raw);
          const send=data=>queueMicrotask(()=>ForgeNative.onmessage({data:JSON.stringify(data)}));
          if(msg.action==='readScreenLayout')send({kind:'screenLayout',payload:sessionStorage.getItem('test-native')});
          if(msg.action==='saveScreenLayout'){
            sessionStorage.setItem('test-native',msg.payload);
            send({kind:'screenLayoutSaved',ok:true,revision:msg.revision});
          }
        }};
      });
      await reboot();await page('home');
      const old=await p.evaluate(()=>sessionStorage.getItem('test-native'));
      assert.ok(old);
      await fold('home-rhythm');
      await p.evaluate(old=>{
        ForgeNative.onmessage({data:JSON.stringify({kind:'screenLayout',payload:old})});
        localStorage.removeItem('forge_screen_layout_v1');
      },old);
      await reboot();await page('home');
      assert.ok(await p.evaluate(()=>ForgeScreenLayout.saved && ForgeScreenLayout.collapsed('home','rhythm')));
      assert.equal(await one('#fp-home-rhythm').isVisible(),false);
      await page('plan');assert.equal(await one('[data-ready=arm-luch] h3').textContent(),'Личный Луч');
    }
    // Check the actual scroll owner of each modal. It can be a sheet nested
    // inside an overlay, or a full-height editor with its own fixed footer.
    for(const name of ['program','new-program','day','picker','cycle','exercise','recipes','recipe',
                       'portion','maxima','weight','custom-food','categories']){
      await scene(p,name);
      const measured=await p.evaluate(()=>{
        const id=ForgeNavigation.inspect().overlay,root=document.getElementById(id);
        if(!root || !root.getClientRects().length)return null;
        const gaps=[];
        for(const box of [root,...root.querySelectorAll('*')]){
          if(!box.offsetHeight||box.scrollHeight<=box.clientHeight+1||!['auto','scroll'].includes(getComputedStyle(box).overflowY))continue;
          box.scrollTop=box.scrollHeight;
          const row=[...box.children].filter(v=>v.offsetHeight>1&&!['absolute','fixed'].includes(getComputedStyle(v).position)).at(-1);
          if(row)gaps.push(Math.round(box.getBoundingClientRect().bottom-row.getBoundingClientRect().bottom));
        }
        return {id,gaps};
      });
      assert.ok(measured && measured.gaps.every(g=>g>=-1 && g<=40),width+' '+name+' '+JSON.stringify(measured));
    }
    assert.deepEqual(errors,[]);
    console.log('PASS',width,'x',height,size,'·',ids.length,'screens + dock + 13 overlays, Monday, layout, CRUD, offline and holds');
  } finally {await context.close();}
}
(async () => {
  const browser = await chromium.launch({executablePath:process.env.FORGE_CHROMIUM});
  try { for (const viewport of widths) await check(browser,viewport); }
  finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
