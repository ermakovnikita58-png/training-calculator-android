/* FORGE Performance UI. Presentation over the existing diary and calculation engines. */
(function () {
  'use strict';
  const V=ForgePerformanceViews, $=id=>document.getElementById(id), KEY='forge_performance_ui_v1';
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt=(n,d=0)=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:d}).format(Number(n)||0);
  const day=d=>String(d||'').slice(0,10), validDate=d=>Number.isFinite(ForgeNutrition.dayNumber(d));
  const shift=(d,n)=>new Date((ForgeNutrition.dayNumber(d)+n)*86400000).toISOString().slice(0,10);
  const label=d=>new Date(d+'T12:00:00').toLocaleDateString('ru-RU',{day:'numeric',month:'short'});
  const sum=(rows,key)=>rows.reduce((s,r)=>s+(Number(r[key])||0),0);
  let prefs={date:today(),exercise:'',historyLimit:20}, pendingMeal=null, replacement=null;
  try{const saved=JSON.parse(localStorage.getItem(KEY)||'null');if(saved?.version===1){prefs={...prefs,...saved.prefs};if(state.active&&saved.workoutId===state.active.id)V.rest.restore(saved.rest);}}catch{}
  if(!validDate(prefs.date)||prefs.date>today())prefs.date=today();
  function persist() {
    const rest = V.rest.snapshot();
    try { localStorage.setItem(KEY, JSON.stringify({version:1,prefs,workoutId:state.active?.id,rest})); } catch {}
    window.AndroidBridge?.restDeadline?.(state.active && rest.running ? rest.until : 0);
  }
  const paths={pen:'M4 20l5-1L21 7l-4-4L5 15zM14 6l4 4',swap:'M3 7h17l-4-4M21 17H4l4 4',trash:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',home:'M3 10 12 3l9 7M5 9v12h5v-7h4v7h5V9',workout:'M3 8v8M6 5v14M18 5v14M21 8v8M6 12h12',nutrition:'M5 3v6c0 2 4 2 4 0V3M7 11v10M17 3c-4 4-4 9 0 9h2M19 3v18',plan:'M8 3h8v4H8zM8 5H5v16h14V5h-3M8 12h8M8 17h6',progress:'M4 20V4M4 20h17M7 15l4-5 4 2 5-7',user:'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21v-2a8 8 0 0 1 16 0v2',settings:'m10 3-1 3-3 1-3 3 2 3-1 3 3 3 3-1 3 2 3-2 3 1 3-3-1-3 2-3-3-3-3-1-1-3zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',arrow:'M5 12h14M13 6l6 6-6 6',plus:'M12 4v16M4 12h16',weight:'M4 7h16l-2 14H6zM9 7a3 3 0 0 1 6 0M12 12v4',search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6',book:'M4 3h12a4 4 0 0 1 4 4v14H7a3 3 0 0 1 0-6h13M4 3v15M8 7h8',check:'m4 12 5 5L20 6',clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 6v6l4 2',back:'m15 5-7 7 7 7',close:'m6 6 12 12M18 6 6 18'};
  Object.assign(paths,{
    copy:'M8 8h13v13H8zM4 16H3V3h13v1M6 3H3v13h1',archive:'M3 4h18v5H3zM5 9v11h14V9M10 13h4',
    eye:'M2 12Q12 -4 22 12Q12 28 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    hidden:'M3 3l18 18M9 5Q15 3 22 12l-3 4m-3 2Q9 23 2 12l4-5m4 3a3 3 0 0 0 4 4',
    block:'M3 7l9-5 9 5-9 5zM3 12l9 5 9-5M3 17l9 5 9-5',
    deload:'M12 3v15M5 11l7 7 7-7M5 22h14',rest:'M7 5h3v14H7zM14 5h3v14h-3z',
    test:'M12 2l3 6 6.5 1-4.8 4.7 1.2 6.8-5.9-3.2-5.9 3.2 1.2-6.8L2.5 9 9 8z',
    competition:'M5 22V3m0 1q4-3 8 0t7 0v10q-3 3-7 0t-8 0',
    taper:'M4 5l15 14M8 19h11V8',heavy:'M12 21V4m-7 7 7-7 7 7',
    volume:'M4 20v-4m5 4v-9m5 9V7m5 13V3',speed:'M14 2 4 14h7l-1 8 10-12h-8z',
    medal:'M6 4h12v5a6 6 0 0 1-12 0zM6 6H2q0 6 5 6m11-6h4q0 6-5 6m-5 3v6m-4 0h8',
    calendar:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M3 10h18M8 3v4M16 3v4',
    barbell:'M2 10v4m3-7v10M8 5v14m0-7h8m0-7v14m3-12v10m3-7v4',
    cable:'M4 21V4h12m4 0a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M18 7v7m-4 3 4-3 4 3M2 21h7',
    kettlebell:'M8 9C3 0 21 0 16 9M12 8a7 7 0 0 1 4 13H8a7 7 0 0 1 4-13z',
    bench:'M3 15h18v3H3zM6 18v3m12-3v3M5 15V4M3 7h15m-4-3v6m3-5v4',
    pull:'M2 4h20M6 4v5l6 4 6-4V4M12 13v8M10 8a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
    hand:'M6 12V6a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-6a1.5 1.5 0 0 1 3 0v6-4a1.5 1.5 0 0 1 3 0v8a6 6 0 0 1-10 5L3 14q-1-3 2-2l3 3',
    launch:'M6 3l14 9-14 9z',chevron:'m9 5 7 7-7 7',settings:'M4 6h7m4 0h5M4 12h1m4 0h11M4 18h10m4 0h2M11 4v4h4V4zM5 10v4h4v-4zM14 16v4h4v-4z'
  });
  const icon=name=>`<svg width="24" height="24" class="fp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]||paths.arrow}"/></svg>`;
  function movementIcon(row){
    const n=row.name||'';
    const key=row.unit==='seconds'?'clock':/подтягив/i.test(n)?'pull':/гир[яеюиь]/i.test(n)?'kettlebell':
      /блок|кроссовер|канат/i.test(n)?'cable':/жим.*л[её]жа|скамь/i.test(n)?'bench':
      /штанг|становая/i.test(n)?'barbell':/кист|пальц|пронац|отведени|луч|бок/i.test(n)?'hand':'workout';
    return icon(key);
  }
  const button=(action,text,params=[],kind='',ico='')=>`<button type="button" class="fp-btn ${kind}" data-fp-action="${action}" data-fp-params="${esc(JSON.stringify(params))}">${ico?icon(ico):''}${esc(text)}</button>`;
  const heading=(eyebrow,title,sub='')=>`<div class="fp-eyebrow">${esc(eyebrow)}</div><h1 class="n8-heading">${esc(title)}</h1>${sub?`<p class="n8-sub">${esc(sub)}</p>`:''}`;
  const section=(title,action='')=>`<div class="fp-section"><h2>${esc(title)}</h2>${action}</div>`;
  const card=html=>`<div class="fp-card">${html}</div>`;
  const metric=(name,value,unit='',caption='')=>card(`<div class="fp-label">${esc(name)}</div><div class="fp-value">${esc(value)} ${unit?`<small>${esc(unit)}</small>`:''}</div>${caption?`<p class="fp-caption">${esc(caption)}</p>`:''}`);
  const meter=(n,max)=>`<div class="fp-meter"><span style="width:${Math.min(100,Math.max(0,max>0?n/max*100:0))}%"></span></div>`;
  const empty=(title,text,action='',ico='progress')=>`<div class="fp-empty">${icon(ico)}<h3>${esc(title)}</h3><p>${esc(text)}</p>${action}</div>`;
  const root=(id,html)=>{$(id).querySelector('.n8-root').innerHTML=html;};
  const history=()=>[...(state.workouts||[])].sort((a,b)=>String(b.date).localeCompare(String(a.date)));
  const recent=(n)=>history().filter(w=>day(w.date)>=shift(today(),1-n)&&day(w.date)<=today());
  const training=d=>!!d?.exercises?.length;
  function foodTotals(date){const rows=(state.foods||[]).filter(f=>day(f.date)===date);return {rows,cal:sum(rows,'cal'),protein:sum(rows,'protein'),fat:sum(rows,'fat'),carbs:sum(rows,'carbs')};}
  const layout=ForgeScreenLayout;
  const byPage={home:'Главная',plan:'Программы',ready:'Готовые программы'};
  function configure(scope){
    return button('configure',scope==='ready'?'':'Настроить',[scope],'quiet fp-configure','settings')
      .replace('type="button"','type="button" aria-label="Настроить · '+byPage[scope]+'"');
  }
  function pageTitle(id,eyebrow,title,sub){
    return '<div class="fp-heading-row"><div class="fp-eyebrow">'+esc(eyebrow)+'</div>'+configure(id)+'</div>'+
      '<h1 class="n8-heading">'+esc(title)+'</h1>'+(sub?'<p class="n8-sub">'+esc(sub)+'</p>':'');
  }
  function panels(scope,parts){
    const rows=layout.visible(scope);
    if(!rows.length)return '<p class="fp-caption">Разделы скрыты. Вернуть их можно через «Настроить».</p>';
    return rows.map(({id,name})=>{
      const [contents,extra='']=parts[id], folded=layout.collapsed(scope,id);
      const ref='fp-'+scope+'-'+id;
      const toggle=button('fold',name,[scope,id],'fp-fold','chevron')
        .replace('type="button"','type="button" aria-controls="'+ref+'" aria-expanded="'+!folded+
          '" aria-label="'+(folded?'Показать':'Свернуть')+' · '+esc(name)+'"');
      return '<section class="fp-block" data-block="'+id+'"><div class="fp-section"><h2>'+toggle+'</h2>'+extra+
        '</div><div class="fp-block-body" id="'+ref+'"'+(folded?' hidden':'')+'>'+contents+'</div></section>';
    }).join('');
  }
  function rhythm(dates,ws,goal){
    const now=today(),names=['пн','вт','ср','чт','пт','сб','вс'];
    const days=dates.map((d,i)=>{
      const done=ws.some(w=>day(w.date)===d), current=d===now;
      const status=done?'Есть завершённая тренировка':d>now?'Предстоит':'Нет завершённой тренировки';
      return '<span data-date="'+d+'" class="'+(done?'done':'')+'"'+(current?' aria-current="date"':'')+'>'+
        '<span>'+names[i]+'</span><b>'+Number(d.slice(-2))+'</b><i aria-hidden="true"></i>'+
        '<span class="fp-sr">'+esc(label(d))+' · '+status+'</span></span>';
    }).join('');
    return card('<div class="fp-week-label"><span>'+esc(label(dates[0]))+' – '+esc(label(dates[6]))+
      '</span><b>'+ws.length+' / '+goal+'</b></div>'+meter(ws.length,goal)+'<div class="fp-week">'+days+'</div>');
  }
  function homeTraining(active, cycle, nextName, nextDetails, action) {
    const overview = cycle?.overview;
    const week = overview?.current;
    return `<article class="fp-card forge-today-training" id="fp-home-cycle">
      ${overview ? `<div class="fp-caption">Активный цикл</div>
        <button type="button" class="forge-cycle-link" ${cycle.strength!=null?'data-fc="strength" data-index="'+cycle.strength+'"':'data-fc="open-id" data-cycle="'+esc(cycle.id)+'"'}>${esc(cycle.name)}${icon('chevron')}</button>
        <div class="forge-inline"><span>${week == null ? esc(overview.period) : 'Неделя '+(week+1)+' из '+overview.weeks.length}</span>
          ${week == null ? '' : '<strong>'+overview.weeks[week].percent+'</strong>'}</div>
        ${meter(overview.done, overview.planned)}
        <p class="fp-caption">${overview.done} из ${overview.planned} занятий цикла</p><hr>` : ''}
      <div class="fp-caption">${active ? 'В процессе' : 'Следующая тренировка'}</div>
      <h2>${esc(nextName)}</h2>
      <p class="fp-caption">${esc(nextDetails)}</p>
      ${action}</article>`;
  }
  function homeNutrition(tot){
    return card(`<div class="forge-inline"><div class="fp-value">${fmt(tot.cal)} <small>/ ${fmt(state.goals.calories)} ккал</small></div>
        ${button('go','Дневник',['nutrition'],'quiet','chevron')}</div>
      ${meter(tot.cal,state.goals.calories)}
      <div class="forge-home-macros">${[['Б','Белки','protein'],['Ж','Жиры','fat'],['У','Углеводы','carbs']].map(([short,name,key])=>
        `<span aria-label="${name}">${short} <b>${fmt(tot[key],1)} г</b></span>`).join('')}</div>`);
  }
  function renderHome(){
    const dates=layout.week(today(),shift),rolling=recent(7),ws=rolling.filter(w=>day(w.date)>=dates[0]);
    const volume=rolling.reduce((total,row)=>total+V.volume(row),0);
    const tot=foodTotals(today()),last=history()[0],weights=[...(state.weights||[])].filter(w=>day(w.date)<=today()).sort((a,b)=>a.date.localeCompare(b.date));
    const wi=(new Date().getDay()+6)%7,plans=state.plans||[];
    const cycle=window.ForgeCycles?.nextAction(), active=state.active;
    const first=ForgeProgramWizard.showIntro();
    const fitness=window.ForgeCycles?.activeCycle?.() || window.ForgeCycles?.activeStrength?.();
    const planned=[...plans.slice(wi),...plans.slice(0,wi)].find(training);
    const chosen=cycle?.session;
    const nextName=active?.name || chosen?.day.name || (pl().active ? PL_CYCLES[pl().cycle].name : planned?.name) || 'Свободная тренировка';
    const nextDetails=active?'Продолжи с сохранённого подхода.':chosen?
      label(chosen.date)+' · '+chosen.day.rows.length+' упражнений':pl().active?'Силовая подготовка · неделя '+(pl().week+1):
      planned?planned.exercises.length+' упражнений · '+planned.day:'Выбери программу или добавь упражнения по ходу занятия.';
    const trainingAction=active?button('start','Продолжить тренировку',[],'primary fp-full','workout'):
      chosen?`<button type="button" class="fp-btn primary fp-full" data-fc="nearest" data-cycle="${esc(cycle.cycle.id)}">Начать тренировку</button>`:
      pl().active?`<button type="button" class="fp-btn primary fp-full" data-fc="strength" data-index="${pl().cycle}">Открыть тренировку</button>`:
      planned?button('chooseDay','Начать тренировку',[plans.indexOf(planned)],'primary fp-full','workout'):
      button('start','Начать тренировку',[],'primary fp-full','workout');
    const onboarding=first?'<article class="fp-card forge-onboarding"><h2>С чего начнём?</h2>'+
      '<button class="fp-btn primary fp-full" data-program-wizard="beginner">Только начинаю</button>'+
      '<button class="fp-btn fp-full" data-program-wizard="experienced">Уже тренируюсь</button>'+
      button('skipOnboarding','Пропустить',[],'quiet fp-full')+'</article>':'';
    const goal=Number(state.profile.weeklyGoal)||4;
    root('home',`${pageTitle('home',new Date().toLocaleDateString('ru-RU',{weekday:'long',day:'numeric',month:'long'}),'Сегодня')}
      ${onboarding}
      ${homeTraining(active,fitness,nextName,nextDetails,trainingAction)}
      ${panels('home',{
        food:[homeNutrition(tot)],
        rhythm:[rhythm(dates,ws,goal)+`<p class="fp-caption">${ws.length} / ${goal} тренировок за неделю · ${fmt(volume)} кг за 7 дней</p>`,button('go','Программы',['plan'],'quiet','arrow')],
        last:[last?card(`<div class="fp-label">${esc(label(day(last.date)))}</div><div class="fp-list-row"><div><b>${esc(last.name)}</b><p>${V.sets(last)} подходов · ${last.duration?fmt(last.duration)+' мин':'длительность не указана'}</p></div><strong>${fmt(V.volume(last))} кг</strong></div>${button('go','История тренировок',['progress'],'quiet','arrow')}`):empty('Первая запись впереди','После завершения тренировки здесь появится твой результат.',button('start','Начать',[],'','workout'))],
        quick:[`<div class="forge-shortcuts">${button('go','Программы',['plan'],'','plan')}${button('go','Мои циклы',['cycles'],'','calendar')}</div>
          <div class="fp-actions fp-quick">${button('food','Еда',[],'','plus')}${button('weight','Вес',[],'','weight')}<button type="button" class="fp-btn" data-forge-weekly>Недельный обзор</button></div>`],
        weight:[card(`<div class="fp-summary-row"><div><div class="fp-label">Последняя масса</div><div class="fp-value">${weights.length?fmt(weights.at(-1).weight,1):'—'} <small>кг</small></div><p class="fp-caption">${weights.length?esc(label(weights.at(-1).date)):'Добавь измерение, чтобы видеть динамику'}</p></div>${button('stats','Смотреть',['weight'],'quiet','arrow')}</div>`)]
      })}`);
  }
  // Presentation preferences are keyed by identity. The diary and weekly schedule keep their order.
  const programs = () => state.programs || [];
  const visiblePrograms = () => {
    const rank = new Map((prefs.programOrder || []).map((id,i)=>[id,i]));
    return programs().filter(p=>!prefs.hiddenPrograms?.includes(p.id))
      .sort((a,b)=>(rank.get(a.id)??Infinity)-(rank.get(b.id)??Infinity));
  };
  const {sheet, dismiss}=ForgeActions;
  let order, selected, drag, orderDirty=false, deletedProgram;
  function display(content){
    ForgeActions.display(content, {
      ordering:!!order, dirty:()=>orderDirty, save:saveOrder,
      onClose(){order=null;drag=null;sorting=null;orderDirty=false;}
    });
  }
  function programMenu(id){
    const p=programs().find(item=>item.id===id);
    if(!p)return;
    selected=id;order=null;sorting=null;
    display(`<div class="fp-grip"></div><h2 id="fp-sheet-heading">${esc(p.name)}</h2>
      ${button('editSelected','Редактировать',[],'','pen')}
      ${button('renameProgram','Переименовать',[],'','plan')}
      ${button('copyProgram','Копировать',[],'','copy')}
      ${visiblePrograms().length>1?button('reorder','Переместить',[],'','swap'):''}
      ${button('archiveProgram','Архивировать',[],'','archive')}
      ${button('removeProgram','Удалить',[],'remove','trash')}
      ${button('dismiss','Отмена',[],'quiet')}`);
  }
  let sorting=null;
  function readyMenu(id){
    const t=layout.entries('ready').find(t=>t.id===id);
    if(!t)return;
    selected=id;order=null;sorting=null;
    display(`<div class="fp-grip"></div><h2 id="fp-sheet-heading">${esc(t.name)}</h2>
      <p class="fp-caption">Готовая программа. Твои копии и тренировки останутся без изменений.</p>
      ${button('editReady','Редактировать',[id],'','pen')}
      ${button('copyProgram','Копировать в мои программы',[id],'','copy')}
      ${button('configure','Переместить',['ready',id],'','swap')}
      ${t.changed?button('restoreReady','Вернуть исходный шаблон',[id],'','back'):''}
      ${button('removeReady','Удалить из списка',[id],'remove','trash')}
      ${button('dismiss','Отмена',[],'quiet')}`);
  }
  function editReady(id){
    const draft=layout.program(id);
    if(!draft)return;
    dismiss();n8OpenReadyEditor(id,draft);
  }
  function removeReady(id){
    const item=layout.entries('ready').find(t=>t.id===id);
    if(!item||!confirm('Убрать «'+item.name+'» из готовых программ? Вернуть можно в настройках списка. Твои копии и тренировки сохранятся.'))return;
    if(layout.removeTemplate(id)){dismiss();renderPlan();}
  }
  function restoreReady(id){
    if(!confirm('Сбросить правки этого шаблона? Сохранённые копии не изменятся.'))return;
    if(layout.changeTemplate(id,null)){dismiss();renderPlan();}
  }
  function configureRows(scope,id,reset=false){
    const items=layout.entries(scope,reset);
    orderDirty=orderDirty||reset;
    sorting={scope,reset,names:new Map(items.map(t=>[t.id,t.name])),hidden:new Set(items.filter(t=>t.hidden).map(t=>t.id))};
    order=items.map(t=>t.id);
    moveSheet(id||order[0]);
  }
  function changeVisibility(id){
    if(!sorting)return;
    const {hidden}=sorting;
    orderDirty=true;
    if(hidden.has(id))hidden.delete(id);else hidden.add(id);
    moveSheet(id);
  }
  function saveOrder(){
    if(!order)return;
    const scope=sorting?.scope;
    if(sorting?.onSave){
      if(sorting.onSave(order.slice())===false)return;
      orderDirty=false;dismiss();return;
    }
    if(sorting){
      if(!layout.saveOrder(scope,order,sorting.hidden,sorting.reset))return;
    }else{
      prefs.programOrder=order.slice();persist();
    }
    const key=selected;
    orderDirty=false;dismiss();
    if(scope==='home')renderHome();else renderPlan();
    if(scope==='ready'){
      const cards=[...document.querySelectorAll('#plan [data-ready]')];
      const focus=cards.find(el=>el.dataset.ready===key)?.querySelector('.dots') || $('fp-plan-ready')?.previousElementSibling.querySelector('.fp-configure');
      focus?.focus({preventScroll:true});focus?.scrollIntoView({block:'nearest'});
    }
  }
  function moveSheet(id){
    selected=id;
    const scope=sorting?.scope;
    const title=esc(sorting?.title||(scope?byPage[scope]:'Изменить порядок'));
    const list=sheet.querySelector('.fp-move-list'),y=list?.scrollTop||0;
    display(`<div><h2 id="fp-sheet-heading">${title}</h2>
      <p class="fp-caption">${scope?'Перетащи строку или нажми стрелку. Глаз показывает и скрывает выбранный пункт.':'Перетаскивай за ручку или используй стрелки.'}</p></div>
      <div class="fp-move-list">${order.map((key,i)=>{
        const name=sorting?sorting.names.get(key):programs().find(item=>item.id===key)?.name;
        const hidden=sorting?.hidden.has(key);
        const arrow=(direction,label)=>button('move',direction<0?'↑':'↓',[i,direction])
          .replace('type="button"',`aria-label="${label} · ${esc(name)}" ${order[i+direction]==null?'disabled':''} type="button"`);
        const toggle=scope?button('visibility','',[key],'fp-eye',hidden?'hidden':'eye')
          .replace('type="button"',`type="button" aria-pressed="${!hidden}" aria-label="${hidden?'Показать':'Скрыть'} · ${esc(name)}"`):'';
        return `<div data-move-row="${i}" class="fp-move-row ${key===id?'moving':''} ${scope?'configurable':''} ${hidden?'muted':''}">
          <span class="fp-handle" aria-hidden="true">⠿</span><b>${esc(name)}${hidden?'<small>Скрыто</small>':''}</b>${toggle}${arrow(-1,'Выше')}${arrow(1,'Ниже')}</div>`;
      }).join('')}${scope?button('configure','Вернуть исходный порядок и показать всё',[scope,null,true],'fp-layout-reset'):''}</div>
      ${button('saveOrder','Готово',[],'primary')}${button('dismiss','Отмена')}`);
    const panel=sheet.querySelector('.fp-move-list');
    panel.scrollTop=y;
    sheet.querySelector('.moving')?.scrollIntoView({block:'nearest'});
  }
  function moveTo(i,j){
    if(order?.[i]==null||order[j]==null)return;
    if(i===j)return;
    orderDirty=true;
    const [item]=order.splice(i,1);order.splice(j,0,item);moveSheet(item);
  }
  sheet.onpointerdown=e=>{
    if(!e.target.closest('.fp-handle'))return;
    const row=e.target.closest('[data-move-row]');
    drag={from:+row.dataset.moveRow,to:+row.dataset.moveRow,id:e.pointerId};
    sheet.setPointerCapture(e.pointerId);row.classList.add('dragging');
  };
  sheet.onpointermove=e=>{
    if(drag?.id!==e.pointerId)return;
    const list=sheet.querySelector('.fp-move-list'),box=list.getBoundingClientRect();
    if(e.clientY<box.top+25)list.scrollTop-=14;
    if(e.clientY>box.bottom-25)list.scrollTop+=14;
    const row=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-move-row]');
    if(!row)return;
    drag.to=+row.dataset.moveRow;
    sheet.querySelector('.drop')?.classList.remove('drop');
    row.classList.add('drop');
  };
  sheet.onpointerup=e=>{
    if(drag?.id!==e.pointerId)return;
    const {from,to}=drag;drag=null;moveTo(from,to);
  };
  sheet.onpointercancel=()=>{if(drag){drag=null;moveSheet(selected)}};
  function dependencies(p){
    const uses=[];
    if(state.currentProgram===p.id)uses.push('выбранная программа');
    if(state.plans?.some(d=>d.programId ? d.programId===p.id : training(d)&&p.days.some(day=>
      day.id && d.id ? day.id===d.id :
        (!state.currentProgram||state.currentProgram===p.id)&&day.name===d.name&&day.day===d.day)))uses.push('недельный план');
    if(state.active && [state.active.programId,state.active.trainingCycle?.programId].includes(p.id))uses.push('текущая тренировка');
    if(state.active&&!state.active.programId&&p.days.some(day=>day.name===state.active.name))uses.push('текущая тренировка');
    return uses.concat(window.ForgeCycles?.references(p.id)||[]);
  }
  function removeProgram(){
    const p=programs().find(item=>item.id===selected);
    if(!p)return dismiss();
    const uses=dependencies(p);
    if(uses.length){
      if(!confirm('«'+p.name+'» используется — '+uses.join(', ')+'. Скрыть из списка? Восстановить можно в «Скрытых программах».'))return;
      prefs.hiddenPrograms=[...(prefs.hiddenPrograms||[]),p.id];
    }else{
      if(!confirm('Удалить программу «'+p.name+'»? История тренировок сохранится.'))return;
      const index=programs().indexOf(p);
      try{forgeCommitDiary({...state,programs:programs().filter(item=>item.id!==p.id)});deletedProgram={program:p,index};}
      catch{return toast('Не удалось сохранить изменения')}
    }
    persist();dismiss();renderAll();
  }
  function restoreDeleted(){
    if(!deletedProgram)return;
    const {program,index}=deletedProgram;
    if(programs().some(p=>p.id===program.id))return toast('Программа уже есть в списке');
    const next=programs().slice();
    next.splice(index,0,program);
    try{forgeCommitDiary({...state,programs:next});}
    catch{return toast('Не удалось восстановить программу');}
    deletedProgram=null;renderAll();
  }
  function renameProgram(){
    const program=programs().find(p=>p.id===selected);
    dismiss();
    if(!program)return;
    ForgeActions.edit({title:'Переименовать программу',label:'Название программы',value:program.name,
      onSave(name){
        if(!programs().includes(program))throw Error('Обнови список');
        forgeCommitDiary({...state,programs:programs().map(p=>p===program?{...p,name}:p)});
        renderAll();
      }});
  }
  function copyProgram(templateId){
    const original=templateId?layout.program(templateId):programs().find(p=>p.id===selected);
    dismiss();
    if(original)ForgeProgramActions.copy(original);
  }
  function archiveProgram(){
    prefs.hiddenPrograms=[...new Set([...(prefs.hiddenPrograms||[]),selected])];
    persist();dismiss();renderPlan();toast('Программу можно вернуть в «Скрытых программах»');
  }
  ForgeActions.order=({title,items,selected,onSave})=>{
    order=items.map(t=>t.id);
    sorting={title,names:new Map(items.map(t=>[t.id,t.name])),hidden:new Set(),onSave};
    moveSheet(selected??order[0]);
  };
  ForgeActions.bind('[data-owned]',card=>programMenu(JSON.parse(card.dataset.owned)));
  ForgeActions.bind('[data-ready]',card=>readyMenu(card.dataset.ready));
  ForgeActions.bind('[data-program-day]',ForgeProgramActions.dayMenu);
  function personalCard(p){
    return `<article class="fp-owned" data-owned="${esc(JSON.stringify(p.id))}">
      <button type="button" class="fp-open" data-fp-action="editProgram" data-fp-params="${esc(JSON.stringify([p.id]))}">
        ${icon('workout')}<span><b>${esc(p.name)}</b><small>${state.currentProgram===p.id?'Активная · ':''}${p.days.filter(training).length} дн./нед.</small></span></button>
      ${button('programMenu','⋯',[p.id],'dots').replace('type="button"',`aria-label="Действия · ${esc(p.name)}" type="button"`)}
    </article>`;
  }
  function readyCards(){
    const items=layout.visible('ready');
    if(!items.length)return empty('Список пуст','Нажми «Настроить список», чтобы вернуть программы.',button('configure','Настроить список',['ready']),'plan');
    return items.map(t=>{
      const program=layout.edited(t.id)||(t.arm?null:V.templates[t.index]);
      const days=program?.days||[];
      const desc=program?[...new Set(days.map(d=>d.focus||d.name).filter(Boolean))].join(' · '):'Армрестлинг';
      const count=program?days.filter(training).length+' дн./нед.':t.count+' упр.';
      const open=t.arm?
        '<button type="button" class="fp-btn" data-fc="template" data-index="'+t.index+'">Открыть шаблон</button>':
        button('template','Добавить в мои программы',[t.index],'','plus');
      const menu=button('readyMenu','⋯',[t.id],'dots').replace('type="button"','type="button" aria-label="Действия шаблона · '+esc(t.name)+'"');
      return `<article class="fp-card fp-program fp-ready" data-ready="${esc(t.id)}">
        <div class="fp-ready-title"><h3>${esc(t.name)}</h3>${menu}</div>
        <p class="fp-caption">${esc(count)}${t.changed?' · Изменено':''}${desc?' · '+esc(desc):''}</p>
        <div class="fp-actions">${open}</div></article>`;
    }).join('');
  }
  function renderPlan(){
    const visible=visiblePrograms(),hidden=programs().filter(p=>prefs.hiddenPrograms?.includes(p.id));
    root('plan',`${pageTitle('plan','План / подготовка','Программы')}
      <div class="fp-actions fp-create"><button type="button" class="fp-btn primary" data-program-wizard="open">Создать программу</button>${button('newProgram','Пустая программа',[],'quiet','plus')}</div>
      ${panels('plan',{
        mine:[`${deletedProgram?button('restoreDeleted','Отменить удаление · '+deletedProgram.program.name,[],'fp-full','back'):''}<div class="fp-stack">${visible.length?visible.map(personalCard).join(''):empty('Твой план начинается здесь','Выбери готовую программу ниже или создай свою.','<button type="button" class="fp-btn" data-program-wizard="open">Мастер программы</button>','plan')}</div>${hidden.length?'<details class="fp-hidden"><summary>Скрытые программы</summary>'+hidden.map(p=>button('reveal','Восстановить · '+p.name,[p.id])).join('')+'</details>':''}`],
        tools:[`<div class="fp-stack fp-tools">${button('go','Тренировочные циклы',['cycles'],'','progress')}${button('go','Библиотека упражнений',['library'],'','book')}</div>`],
        week:[`<div class="fp-card">${(state.plans||[]).map((d,i)=>`<div class="fp-day-row"><strong>${esc(d.day)}</strong><div><b>${esc(d.name)}</b><p>${esc(d.focus||'Восстановление')} · ${d.exercises?.length||0} упражнений</p></div><div class="fp-actions">${button('editDay','',[i],'', 'plan').replace('type="button"','type="button" aria-label="Редактировать '+esc(d.day)+'"')}${training(d)?button('chooseDay','',[i],'quiet','workout').replace('type="button"','type="button" aria-label="Начать '+esc(d.name)+'"'):''}</div></div>`).join('')}</div>`],
        ready:['<div class="fp-stack">'+readyCards()+'</div>',configure('ready')]
      })}`);
  }
  function shortcutNav(name, entries){
    return `<nav class="forge-sections" aria-label="${esc(name)}">${entries.map(([action,text,args,ico])=>button(action,text,args,'',ico)).join('')}</nav>`;
  }
  const trainingNav=()=>shortcutNav('Разделы тренировок', [
    ['go','Программы',['plan'],'plan'],['go','Циклы',['cycles'],'calendar'],
    ['go','Упражнения',['library'],'book'],['history','История',[],'clock']
  ]);
  function durationText(seconds){
    const digits=n=>String(n).padStart(2,'0');
    const base=digits(Math.floor(seconds/60)%60)+':'+digits(seconds%60);
    return seconds>=3600?Math.floor(seconds/3600)+':'+base:base;
  }
  function workoutHeader(a) {
    const sets=a.exercises.flatMap(ex=>ex.sets).filter(set=>set.type!=='warmup');
    const done=sets.filter(set=>set.done).length;
    return `<div class="forge-workout-metrics"><article><span>Время</span><strong data-fp-workout-clock>00:00</strong></article>
      <article><span>Подходы</span><strong>${done} / ${sets.length}</strong>${meter(done,sets.length)}</article></div>`;
  }
  function enhanceWorkout(){
    V.workout();
    const a=state.active,container=$('workout').querySelector('.n8-root');
    if(!a){
      container.querySelector('.n8-overline')?.remove();
      container.querySelector('h1').textContent='Тренировки';
      container.querySelector('h1').insertAdjacentHTML('afterend',trainingNav());
      return;
    }
    const chosen=a.exercises?.[V.index()];if(!chosen)return;
    const target=container.querySelector('.n8-surface'),prev=history().flatMap(w=>(w.sets||[]).filter(s=>window.ForgeProductCore.exerciseMatches(chosen,s)&&s.done!==false&&s.type!=='warmup').map(s=>({...s,date:day(w.date)}))).slice(0,3);
    if(target){
      target.insertAdjacentHTML('beforeend',`<details class="forge-workout-tools"><summary>Действия с упражнением</summary>
        ${prev.length?`<p class="fp-caption" id="fp-previous-result">Ранее · ${prev.map(s=>esc(`${fmt(s.weight,1)} кг × ${s.unit==='seconds'?fmt(s.seconds)+' с':fmt(s.reps)} (${label(s.date)})`)).join(' · ')}</p>`:''}
        <div class="fp-actions">${button('replaceExercise','Заменить',[],'quiet')}${button('removeSet','Удалить последний подход',[],'quiet')}</div></details>`);
      const tools=target.querySelector('.forge-workout-tools');
      for(const row of target.querySelectorAll('.n8-controls,.n8-secondary-buttons'))tools.append(row);
    }
    const titleRow=target?.querySelector('.n8-row');if(titleRow){titleRow.className='fp-current-heading';titleRow.innerHTML=`<img src="${esc(ForgeArt.source(chosen.name)||ForgeArt.missingData(chosen.name))}" alt="${esc(chosen.name)}"><div><div class="fp-eyebrow">${V.index()+1} / ${a.exercises.length}</div><h2>${esc(chosen.name)}</h2></div>${button('exerciseCard','',[chosen.name],'quiet','book').replace('type="button"','type="button" aria-label="Техника упражнения"')}`;}
    if(target){
      const planned=a.trainingCycle?.rows.find(r=>r.rowId===chosen.cycleRowId) || chosen.planned;
      const base=planned?.basis;
      const baseName=base?({oneRM:'1ПМ',fiveRM:'5ПМ',threeRM:'3ПМ',estimatedOneRM:'Расч. 1ПМ',trainingMax:'ТМ',hold:'Удержание'})[base.type]:'';
      target.classList.add('forge-current-exercise');
      if(planned)titleRow?.insertAdjacentHTML('afterend',`<div class="forge-exercise-plan">
        <p>${a.trainingCycle?'Неделя '+(a.trainingCycle.week+1)+' · ':''}${planned.sets??'—'} × ${planned.seconds!=null?planned.seconds+' с':planned.reps??'—'}</p>
        <dl><div><dt>Интенсивность</dt><dd>${Number.isFinite(planned.percent)?fmt(planned.percent,2)+'%':'—'}</dd></div>
        <div><dt>${baseName||'Максимум'}</dt><dd>${base?fmt(base.adjustedValue??base.value,2)+' кг':'—'}</dd></div>
        <div><dt>Рабочий вес</dt><dd>${Number.isFinite(planned.weight)?fmt(planned.weight,2)+' кг':'—'}</dd></div></dl></div>`);
      for(const row of target.querySelectorAll('.n8-setgrid')) {
        if(row.querySelector('button.done'))row.classList.add('forge-done-set');
      }
    }
    window.ForgeQuickLog?.decorate(target,a,chosen);
    const strip=container.querySelector('.n8-exstrip'),section=container.querySelector('.n8-section');
    if(strip&&target){const details=document.createElement('details');details.className='fp-card';details.innerHTML=`<summary>Упражнения · ${a.exercises.length}</summary>`;a.exercises.forEach((ex,i)=>{const pic=strip.children[i]?.querySelector('.pic');if(pic)pic.innerHTML=`<img src="${esc(ForgeArt.source(ex.name)||ForgeArt.missingData(ex.name))}" alt="${esc(ex.name)}"><small>${ex.sets.filter(s=>s.done).length}/${ex.sets.length}</small>`;});details.append(strip);if(section)details.append(section);target.after(details);}
    target?.insertAdjacentHTML('beforeend','<details class="fp-training-help"><summary>Что такое RPE и RIR?</summary><p>RPE — насколько тяжёлым был подход по шкале до 10. При 10 больше повторить не получится. RIR — сколько повторений ещё осталось в запасе. Эти оценки можно оставить незаполненными.</p></details>');
    const top=container.querySelector('.n8-worktop');
    top?.querySelector('.n8-overline')?.remove();
    top?.querySelector('.n8-sub')?.remove();
    const track=container.querySelector('.n8-progressline');
    if(track)track.outerHTML=workoutHeader(a);
    const rest=container.querySelector('#n8TimerDisplay')?.closest('.n8-surface');
    if(rest){
      rest.classList.add('forge-rest-card');
      const tools=rest.querySelector('.n8-timer-tools');
      tools.querySelector('[onclick="n8PlusRest(30)"]').outerHTML='<button onclick="n8PlusRest(-15)" aria-label="Убрать 15 секунд отдыха">−15 с</button><button onclick="n8PlusRest(15)" aria-label="Добавить 15 секунд отдыха">+15 с</button>';
      tools.querySelector('[onclick="n8StartRest()"]').setAttribute('aria-label','Запустить таймер отдыха');
      const next=rest.nextElementSibling;
      const following=a.exercises[V.index()+1];
      if(next?.querySelector('button[onclick^="n8ChooseExercise"]')){
        if(!following)next.remove();
        else{
          const plan=a.trainingCycle?.rows.find(row=>row.rowId===following.cycleRowId)||following.planned;
          next.classList.add('forge-next-exercise');
          if(plan)next.querySelector('.n8-grow')?.insertAdjacentHTML('beforeend',`<p class="fp-caption">${plan.sets??'—'} × ${plan.seconds!=null?plan.seconds+' с':plan.reps??'—'}${Number.isFinite(plan.percent)?' · '+fmt(plan.percent,2)+'%':''}</p>`);
          rest.before(next);
        }
      }
    }
    container.insertAdjacentHTML('beforeend',trainingNav());
    updateWorkoutClock();
    container.querySelectorAll('.n8-setgrid input').forEach((el,i)=>{el.inputMode=i%2?'numeric':'decimal';});updateChrome();
  }
  function initNutrition(){
    if($('fp-nutrition-date'))return;
    $('nutrition').innerHTML=`<h1 class="n8-heading">Питание</h1>
      <div class="fp-datebar">${button('dateShift','',[-1],'','back').replace('type="button"','type="button" aria-label="Предыдущий день"')}<label class="fp-sr" for="fp-nutrition-date">День питания</label><input id="fp-nutrition-date" type="date" required max="${today()}" aria-label="День питания">${button('dateShift','',[1],'','arrow').replace('type="button"','type="button" aria-label="Следующий день"')}</div>
      <div class="fp-card food-summary"><span class="fp-sr" id="fp-nutrition-period"></span><div class="fp-calories"><span id="caloriesEaten">0</span> <small>/ <span id="calorieGoal">0</span> ккал</small></div><p id="fp-calorie-remaining" class="fp-caption"></p><div class="progressbar" style="margin-top:8px"><span id="calorieBar"></span></div><div class="fp-macros">${[['protein','Белки'],['fat','Жиры'],['carb','Углеводы']].map(([id,name])=>`<div><div class="fp-macro-label"><span>${name}</span><b id="${id}Val"></b></div><div class="macro"><span id="${id}Bar"></span></div></div>`).join('')}</div></div>
      <div class="fp-actions food-pair"><button type="button" class="fp-btn" data-quick-food="repeat-breakfast">Повторить завтрак</button>${button('favorites','Избранное',[],'','book')}</div>
      <div data-quick-food-undo hidden></div>
      <div class="fp-section food-heading"><h2>Приёмы пищи</h2></div>
      <button type="button" class="fp-btn primary fp-full" data-quick-food="open">${icon('plus')}Добавить еду</button>
      <div class="fp-card" id="foodList"></div>
      ${shortcutNav('Разделы питания', [
        ['anchor','Дневник',['nutrition','fp-nutrition-date'],'plan'],['coach','КБЖУ',[],'progress'],
        ['go','Продукты',['foodcatalog'],'search'],['recipes','Рецепты',[],'book']
      ])}
      <button id="nc-entry" class="nc-entry" data-fp-action="coach"><span class="fp-eyebrow">Nutrition Coach</span><br>Персональная цель — по шагам →</button>
      <div class="fp-actions">${button('go','Рационы',['meals'],'','plan')}</div>
      <div class="fp-card" id="fp-water"><div class="fp-summary-row"><h2>Вода сегодня</h2><span class="fp-label" id="waterCupCount"></span></div><p class="fp-caption" id="waterVal"></p><div class="macro"><span id="waterBar"></span></div><div class="fp-actions" style="margin-top:16px"><button class="fp-btn" onclick="addWater(250)">+250 мл</button><button class="fp-btn" onclick="addWater(500)">+500 мл</button><button class="fp-btn quiet" onclick="addWater(-250)">−250 мл</button></div></div>`;
    $('fp-nutrition-date').onchange=e=>{if(validDate(e.target.value)&&e.target.value<=today()){prefs.date=e.target.value;persist();renderNutrition();}else e.target.value=prefs.date;};
  }
  const baseNutrition=renderNutrition;
  renderNutrition=function(){
    initNutrition();baseNutrition();const t=foodTotals(prefs.date);$('fp-nutrition-date').max=today();$('fp-nutrition-date').value=prefs.date;window.ForgeCalendar?.refresh($('fp-nutrition-date'));
    $('caloriesEaten').textContent=fmt(t.cal);$('fp-nutrition-period').textContent=prefs.date===today()?'Сегодня':label(prefs.date)+' · история';
    $('calorieBar').style.width=Math.min(100,t.cal/Math.max(1,state.goals.calories)*100)+'%';
    $('fp-calorie-remaining').textContent=prefs.date===today()?t.cal<=state.goals.calories?`До цели ${fmt(state.goals.calories-t.cal)} ккал`:`Выше цели на ${fmt(t.cal-state.goals.calories)} ккал`:'Сравнение с текущей целью; историческая цель могла отличаться.';
    for(const [id,key] of [['protein','protein'],['fat','fat'],['carb','carbs']]){$(id+'Val').textContent=`${fmt(t[key],1)} / ${fmt(state.goals[key],1)} г`;$(id+'Bar').style.width=Math.min(100,t[key]/Math.max(1,state.goals[key])*100)+'%';}
    $('fp-water').hidden=prefs.date!==today();
    $('nutrition').querySelector('[aria-label="Следующий день"]').disabled=prefs.date>=today();
    for(const action of $('nutrition').querySelectorAll('[data-quick-food="open"],.food-pair')){
      action.hidden=prefs.date!==today();
    }
    const meals=['Завтрак','Обед','Ужин','Перекус'],classify=f=>meals.includes(f.meal)?f.meal:'Перекус';
    $('foodList').innerHTML=meals.map(meal=>{const rows=t.rows.filter(f=>classify(f)===meal);return `<section class="fp-meal"><div class="fp-section"><h2>${meal}</h2><span class="fp-label">${rows.length?fmt(sum(rows,'cal'))+' ккал':'Нет записей'}</span></div>${rows.map(f=>`<div class="fp-list-row"><div><b>${esc(f.name)}</b><p>${f.milliliters?fmt(f.milliliters,1)+' мл · ':f.grams?fmt(f.grams,1)+' г · ':''}Б ${fmt(f.protein,1)} · Ж ${fmt(f.fat,1)} · У ${fmt(f.carbs,1)}</p></div><strong class="fp-number">${fmt(f.cal)}</strong>${button('removeFood','',[f.id],'quiet','close').replace('type="button"','type="button" aria-label="Удалить '+esc(f.name)+'"')}</div>`).join('')}${prefs.date===today()?button('food','Добавить',[meal],'quiet','plus'):''}</section>`;}).join('');
  };
  let chartCounter=0;
  function chart(points,unit,title){
    if(!points.length)return empty('Пока недостаточно данных','Добавь записи за выбранный период — здесь появится твоя динамика.');
    const id='fp-chart-'+(++chartCounter),lo=Math.min(...points.map(p=>p.v)),hi=Math.max(...points.map(p=>p.v)),spread=Math.max(1,hi-lo),coords=points.map((p,i)=>({x:28+i*288/Math.max(1,points.length-1),y:140-(p.v-lo)/spread*108}));
    return `<div class="fp-chart-widget" id="${id}" data-fp-points="${esc(JSON.stringify(points))}" data-fp-unit="${esc(unit)}"><svg class="fp-chart" viewBox="0 0 340 180" role="img" aria-label="${esc(title)}"><path class="fp-chart-grid" d="M28 32H316M28 86H316M28 140H316"/><text x="28" y="20">${esc(fmt(hi,1))} ${esc(unit)}</text><text x="28" y="165">${esc(label(points[0].date))}</text><text x="316" y="165" text-anchor="end">${esc(label(points.at(-1).date))}</text><polyline class="fp-chart-line" points="${coords.map(p=>p.x+','+p.y).join(' ')}"/>${coords.filter((_,i)=>points.length<32||i===points.length-1).map(p=>`<circle cx="${p.x}" cy="${p.y}" r="3"/>`).join('')}</svg><div class="fp-chart-control"><label class="fp-sr" for="${id}-range">Выбрать точку графика</label><input id="${id}-range" type="range" min="0" max="${points.length-1}" value="${points.length-1}" step="1" data-fp-chart-range aria-valuetext="${esc(label(points.at(-1).date)+': '+fmt(points.at(-1).v,1)+' '+unit)}"></div><output class="fp-chart-output" aria-live="polite">${esc(label(points.at(-1).date))} · ${fmt(points.at(-1).v,1)} ${esc(unit)}</output><details class="fp-chart-table"><summary>Данные таблицей</summary><table><thead><tr><th>Дата</th><th>${esc(unit)}</th></tr></thead><tbody>${points.map(p=>`<tr><td>${esc(p.date)}</td><td>${fmt(p.v,1)}</td></tr>`).join('')}</tbody></table></details></div>`;
  }
  ForgeActions.bind('[data-history-row]', card=>{
    const workout=state.workouts[+card.dataset.historyRow];
    if(!workout)return;
    ForgeActions.menu({title:workout.name,subtitle:label(day(workout.date))+' · '+V.sets(workout)+' подходов',
      actions:[
        {label:'Посмотреть подходы',icon:'workout',run:()=>{
          const rows=(workout.sets||[]).map(s=>`<div class="fp-list-row"><div><b>${esc(s.exercise||s.name)}</b><p>${fmt(s.weight,3)} кг × ${s.unit==='seconds'?fmt(s.seconds)+' с':fmt(s.reps)+' повт.'}</p></div></div>`).join('');
          display(`<div class="fp-grip"></div><h2 id="fp-sheet-heading">${esc(workout.name)}</h2><p class="fp-caption">${esc(workout.note||'')}</p>${rows||'Нет записанных подходов'}${button('dismiss','Закрыть')}`);
        }},
        {label:workout.note?'Изменить заметку':'Добавить заметку',icon:'pen',run:()=>ForgeActions.edit({
          title:'Заметка о тренировке',label:workout.name,value:workout.note||'',multiline:true,limit:2000,
          onSave:note=>{
            if(!state.workouts.includes(workout))throw Error('Обнови список');
            forgeCommitDiary({...state,workouts:state.workouts.map(w=>w===workout?{...w,note}:w)});
            renderProgress();
          }
        })}
      ]});
  });
  function historyRow(workout) {
    const imported = workout.importSource;
    const start = imported?.startedAtLocal?.slice(11, 16);
    const summary = `<div class="fp-list-row" ${!imported?`data-history-row="${state.workouts.indexOf(workout)}"`:''}><div><b>${esc(workout.name)}</b><p>${esc(label(day(workout.date)))}${start?' · '+esc(start):''} · ${V.sets(workout)} подходов</p></div><strong>${fmt(V.volume(workout), imported ? 2 : 0)} кг</strong>${imported?'':`<button type="button" class="fp-btn dots" data-forge-more aria-label="Действия записи · ${esc(workout.name)}">⋯</button>`}</div>`;
    if (!imported) return summary+(window.ForgeCycles?.journalButton(workout)||'');
    return `${summary}<details class="training-import-history"><summary>Детали импорта</summary>
      <p class="fp-caption">Исходная сводка · ${esc(imported.sourceSummary)}${imported.timeZone==='not_provided'?' · Часовой пояс не указан':''}</p>
      <ol>${(workout.exercises||[]).map(exercise => `<li><b>${esc(exercise.sourceName||exercise.name)}</b>
        ${exercise.importSource?.restSource ? `<p class="fp-caption">Таймеры из экспорта · ${esc(exercise.importSource.restSource)}</p>` : ''}
        ${exercise.sets?.length ? `<ul>${exercise.sets.map(set => `<li>${fmt(set.weight,3)} кг × ${fmt(set.reps)}${set.reps===0?' · Длительность не указана':''}${set.importSource?.trailingRaw?' · Пометка '+esc(set.importSource.trailingRaw):''}</li>`).join('')}</ul>` : '<p class="fp-caption">В экспорте нет записанных подходов.</p>'}
      </li>`).join('')}</ol></details>`;
  }
  function renderProgress(){
    const {tab,days}=V.stats(),dates=Array.from({length:days},(_,i)=>shift(today(),i-days+1)),ws=recent(days),weights=(state.weights||[]).filter(w=>dates.includes(day(w.date))).slice().sort((a,b)=>a.date.localeCompare(b.date));let main='';
    if(tab==='volume'){const points=dates.map(date=>({date,v:ws.filter(w=>day(w.date)===date).reduce((s,w)=>s+V.volume(w),0)}));main=card(`<div class="fp-label">Объём за ${days} дней</div><div class="fp-value">${fmt(sum(points,'v'))} <small>кг</small></div>${ws.length?chart(points,'кг','Тренировочный объём'):empty('История начинается с тренировки','Завершённые подходы появятся здесь.',button('start','Начать тренировку',[],'','workout'))}`)+`<div class="fp-grid">${metric('Тренировок',ws.length)}${metric('Подходов',ws.reduce((s,w)=>s+V.sets(w),0))}</div>`;}
    if(tab==='weight')main=card(`<div class="fp-label">Масса тела</div><div class="fp-value">${weights.length?fmt(weights.at(-1).weight,1):'—'} <small>кг</small></div>${chart(weights.map(w=>({date:day(w.date),v:Number(w.weight)})),'кг','Динамика массы тела')}${button('weight','Записать вес',[],'','plus')}`);
    if(tab==='strength'){
      const names=[...new Set(ws.flatMap(w=>(w.sets||[]).map(s=>s.exercise)))].filter(Boolean);if(!names.includes(prefs.exercise))prefs.exercise=names[0]||'';
      const points=ws.slice().reverse().map(w=>({date:day(w.date),v:Math.max(0,...(w.sets||[]).filter(s=>s.unit!=='seconds'&&(!s.motion||s.motion==='dynamic')&&s.exercise===prefs.exercise&&Number(s.reps)>0).map(s=>V.oneRM(Number(s.weight),Number(s.reps))))})).filter(p=>p.v>0),last=points.at(-1),first=points[0];
      main=card(`<div class="fp-label">Расчётный 1ПМ · существующая формула Эпли</div><p class="fp-caption">Ориентир по записанным подходам, а не измеренный максимум.</p>${names.length?`<label class="fp-field" style="margin-top:16px">Упражнение<select id="fp-strength-exercise">${names.map(n=>`<option ${n===prefs.exercise?'selected':''}>${esc(n)}</option>`).join('')}</select></label><div class="fp-value" style="margin-top:20px">${last?fmt(last.v,1):'—'} <small>кг</small></div><p class="fp-caption">${points.length>1?'Изменение за период: '+(last.v-first.v>=0?'+':'')+fmt(last.v-first.v,1)+' кг':'Нужно несколько тренировок для сравнения.'}</p>${chart(points,'кг','Изменение расчётного 1ПМ')}`:empty('Силовые результаты ещё впереди','Запиши подход с весом и повторениями в тренировке.')}${button('go','1ПМ / 5ПМ и циклы',['cycles'],'quiet','arrow')}`);
    }
    if(tab==='muscles'){
      const groups=new Map(forgeRefreshCatalog().map(x=>[x.name,x.group])),counts=new Map();for(const w of ws)for(const s of w.sets||[]){const g=groups.get(s.exercise)||'Другие';counts.set(g,(counts.get(g)||0)+1);}const rows=[...counts].sort((a,b)=>b[1]-a[1]),max=Math.max(1,...rows.map(x=>x[1]));
      main=card(`<div class="fp-label">Распределение записанных подходов</div><p class="fp-caption">Основная группа по каталогу. Это не измерение нагрузки на каждую мышцу.</p>${rows.map(([g,n])=>`<div class="fp-muscle-row"><b>${esc(g)}</b><strong>${n}</strong>${meter(n,max)}</div>`).join('')||empty('Пока нет подходов','После тренировок здесь появится распределение по группам.')}`);
    }
    if(tab==='nutrition'){
      const points=dates.map(date=>{const t=foodTotals(date);return {date,v:t.cal,...t};}).filter(p=>p.rows.length),n=points.length;
      main=card(`<div class="fp-label">Записанная калорийность</div><div class="fp-value">${n?fmt(sum(points,'cal')/n):'—'} <small>ккал / день</small></div><p class="fp-caption">Среднее по ${n} дням с записями. Полнота питания из наличия блюд не следует.</p>${chart(points.map(p=>({date:p.date,v:p.v})),'ккал','Калории по записанным дням')}${n?`<p class="fp-caption">Средние Б / Ж / У: ${fmt(sum(points,'protein')/n,1)} / ${fmt(sum(points,'fat')/n,1)} / ${fmt(sum(points,'carbs')/n,1)} г</p>`:''}${button('go','Открыть дневник',['nutrition'],'quiet','arrow')}`);
    }
    root('progress',`<h1 class="n8-heading">Прогресс</h1>
      ${shortcutNav('Разделы прогресса', [
        ['records','Рекорды',[],'medal'],['stats','Графики',['volume'],'progress'],
        ['stats','Вес тела',['weight'],'weight'],['measurements','Замеры',[],'plan']
      ])}
      ${prefs.showRecords && tab==='strength'?recordSummary(ws):''}<div class="fp-tabs" role="tablist" aria-label="Показатели прогресса">${[['strength','Сила'],['weight','Масса'],['volume','Объём'],['muscles','Мышцы'],['nutrition','Питание']].map(([id,name])=>`<button role="tab" aria-selected="${tab===id}" data-fp-action="stats" data-fp-params="${esc(JSON.stringify([id]))}">${name}</button>`).join('')}</div><label class="fp-field" style="margin:16px 0">Период<select id="fp-stats-range">${[[7,'Неделя'],[28,'4 недели'],[84,'12 недель']].map(([n,l])=>`<option value="${n}" ${days===n?'selected':''}>${l}</option>`).join('')}</select></label>${main}<div id="fp-history">${section('История тренировок',button('export','Экспорт',[],'quiet'))}</div>${history().length?card(history().slice(0,prefs.historyLimit).map(historyRow).join('')):empty('История пока пуста','Здесь будут твои завершённые тренировки.')}${history().length>prefs.historyLimit?button('moreHistory','Показать ещё',[],'fp-full'):''}`);
    $('fp-stats-range').onchange=e=>{n8StatsRange(Number(e.target.value));ForgeNavigation.persist();};
    if($('fp-strength-exercise'))$('fp-strength-exercise').onchange=e=>{prefs.exercise=e.target.value;persist();renderProgress();};
  }
  function recordSummary(workouts){
    const records=new Map();
    for(const workout of workouts)for(const set of workout.sets||[]){
      if(set.done===false || set.type==='warmup' || set.unit==='seconds' || !(set.weight>0 && set.reps>0))continue;
      const key=set.exercise+' · '+(set.side==='left'?'левая':set.side==='right'?'правая':'обе');
      if(!records.has(key) || records.get(key).weight<set.weight)records.set(key,set);
    }
    const items=[...records.values()].sort((a,b)=>b.weight-a.weight);
    return card(`<h2>Рекорды за период</h2><p class="fp-caption">Наибольший вес в записанном рабочем подходе.</p>
      ${items.map(set=>`<div class="fp-list-row"><b>${esc(set.exercise)}${set.side==='left'?' · слева':set.side==='right'?' · справа':''}</b><strong>${fmt(set.weight,2)} кг × ${fmt(set.reps)}</strong></div>`).join('') || '<p>Нет записанных подходов с отягощением.</p>'}`);
  }
  function showAnchor(page,id){
    showPage(page);
    $(id)?.scrollIntoView({block:'start'});
  }
  function addFood(meal=null){window.ForgeQuickFood.clearDestination();prefs.date=today();pendingMeal=meal;persist();renderNutrition();openModal('food');}
  const baseFood=forgeOpenFoodModal;forgeOpenFoodModal=function(...args){baseFood(...args);if(pendingMeal&&$('forgeFoodMeal'))$('forgeFoodMeal').value=pendingMeal;pendingMeal=null;window.ForgeQuickFood.addPortionOptions();const preview=$('forgeFoodPreview');if(preview){const edit=document.createElement('button');edit.type='button';edit.className='fp-btn';edit.textContent='Исправить КБЖУ по этикетке';edit.onclick=()=>{ForgeQuickFood.setDestination($('forgeFoodMeal').value);forgeNewCustomFood(args[0]);};preview.after(edit);}};
  const baseChoose=forgeChooseNamedExercise;forgeChooseNamedExercise=function(name){
    if(replacement){const target=replacement,a=state.active;replacement=null;if(a?.id!==target.workoutId)return;const ex=a.exercises[target.index];if(!ex||ex.sets.some(s=>s.done))return toast('Записанные подходы сохранены. Добавь новое упражнение отдельно.');if(!forgeRefreshCatalog().some(e=>e.name===name))return;ex.name=name;ex.exerciseId=forgeExerciseId(name)||undefined;delete ex.planned;save();closeModal();toast('Упражнение заменено');return;}
    return baseChoose(name);
  };
  const actions={
    programMenu,dismiss,removeProgram,restoreDeleted,renameProgram,copyProgram,archiveProgram,readyMenu,editReady,removeReady,restoreReady,
    fold:layout.toggle,configure:configureRows,visibility:changeVisibility,
    editSelected:()=>{dismiss();n8OpenProgram(selected)},
    reorder:()=>{order=visiblePrograms().map(p=>p.id);moveSheet(selected)},
    move:(i,delta)=>moveTo(i,i+delta),
    saveOrder,
    reveal:id=>{prefs.hiddenPrograms=prefs.hiddenPrograms.filter(key=>key!==id);persist();renderPlan()},
    skipOnboarding:()=>{ForgeProgramWizard.finishIntro();renderHome();},importDiary:()=>$('importFile').click(),
    go:id=>showPage(id),start:()=>n8QuickStart(),logSet:()=>n8LogNext(),
    changeRest:seconds=>{n8PlusRest(seconds);updateWorkoutClock();},exerciseCard:name=>n8ShowExerciseCard(encodeURIComponent(name)),weight:()=>openModal('weight'),food:addFood,coach:()=>ForgeCoach.open(),recipes:()=>n10OpenRecipes(),favorites:()=>{pendingMeal=null;openModal('food');forgeSetFoodTab('favorites');},
    newProgram:()=>n8NewProgram(),editProgram:id=>{if(!sheet.open)n8OpenProgram(id)},editDay:i=>n8EditWeeklyDay(i),chooseDay:i=>n8ChooseDay(i),template:i=>n8UseTemplate(i),activate:id=>n8ActivateProgram(id),export:()=>exportData(),
    anchor:showAnchor,
    history:()=>showAnchor('progress','fp-history'),
    records:()=>{prefs.showRecords=true;showPage('progress');n8StatsSelect('strength');ForgeNavigation.persist();},
    measurements:()=>{showPage('cycles');window.ForgeCycles?.openMeasurements();},
    stats:tab=>{prefs.showRecords=false;showPage('progress');n8StatsSelect(tab);ForgeNavigation.persist();},
    dateShift:n=>{const d=shift(prefs.date,n);if(d<=today()){prefs.date=d;persist();renderNutrition();}},
    removeFood:id=>{if(confirm('Удалить запись питания?'))removeFood(id);},moreHistory:()=>{prefs.historyLimit+=20;persist();renderProgress();},
    removeSet:()=>{const ex=state.active?.exercises?.[V.index()];if(!ex||ex.sets.length<2)return toast('Оставьте хотя бы один подход.');if(confirm('Удалить последний подход этого упражнения?')){ex.sets.pop();save();}},
    replaceExercise:()=>{const a=state.active,ex=a?.exercises?.[V.index()];if(!ex)return;if(ex.cycleRowId)return toast('Добавь замену отдельно, чтобы сохранить исходный план.');if(ex.sets.some(s=>s.done))return toast('В упражнении есть результаты. Добавь замену отдельно, чтобы сохранить их.');if(!confirm('Заменить упражнение? Настройки подходов останутся.'))return;replacement={index:V.index(),workoutId:a.id};forgeOpenExercisePicker('workout');},
    settings:()=>showAnchor('profile','fp-profile-settings')
  };
  document.addEventListener('click',e=>{const b=e.target.closest('[data-fp-action]');if(!b)return;let params=[];try{params=JSON.parse(b.dataset.fpParams||'[]');}catch{}const fn=actions[b.dataset.fpAction];if(fn){e.preventDefault();fn(...params);}});
  document.addEventListener('input',e=>{
    if(e.target.matches('#workout .n8-setgrid input')){if(state.active?.trainingCycle||state.active?.exercises[V.index()]?.unit==='seconds')return;const inputs=[...$('workout').querySelectorAll('.n8-setgrid input')],i=inputs.indexOf(e.target);if(i>=0)n8EditSet(V.index(),Math.floor(i/2),i%2?'reps':'weight',e.target.value);return;}
    if(!e.target.matches('[data-fp-chart-range]'))return;const widget=e.target.closest('.fp-chart-widget'),points=JSON.parse(widget.dataset.fpPoints),p=points[Number(e.target.value)],text=label(p.date)+' · '+fmt(p.v,1)+' '+widget.dataset.fpUnit;widget.querySelector('output').textContent=text;e.target.setAttribute('aria-valuetext',text);
  });
  function installChrome(){
    const brand=document.querySelector('.brand');brand.innerHTML=`<svg class="fp-logo" viewBox="0 0 32 36" aria-hidden="true"><path d="M4 3h25l-4 7H12v7h12l-4 7h-8v9H4z" fill="currentColor"/></svg><span>FORGE</span>`;
    const tabs=[['home','Главная'],['workout','Тренировки'],['nutrition','Питание'],['progress','Прогресс'],['profile','Профиль']];document.querySelector('.tabs').innerHTML=tabs.map(([id,name])=>`<button class="tab" data-page="${id}" onclick="showPage('${id}')"><span class="ico">${icon(id==='profile'?'user':id)}</span><span>${name}</span></button>`).join('');
    $('topAvatar').setAttribute('role','button');$('topAvatar').setAttribute('aria-label','Профиль');$('topAvatar').tabIndex=0;$('topAvatar').onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();showPage('profile');}};
    const timer=document.querySelector('.topright .iconbtn');if(timer){timer.innerHTML=icon('clock');timer.setAttribute('aria-label','Таймер отдыха');}
    if(!$('fp-settings')){const b=document.createElement('button');b.id='fp-settings';b.className='iconbtn';b.setAttribute('aria-label','Настройки');b.dataset.fpAction='settings';b.innerHTML=icon('settings');document.querySelector('.topright').insertBefore(b,$('topAvatar'));}
    const profile=$('profile');
    profile.querySelector('.eyebrow')?.remove();
    profile.querySelector('.subtitle')?.remove();
    profile.querySelector('h1').textContent='Профиль';
    profile.firstElementChild.insertAdjacentHTML('afterend',shortcutNav('Разделы профиля', [
      ['settings','Настройки',[],'settings'],['anchor','Мои данные',['profile','fp-profile-data'],'user'],
      ['export','Экспорт',[],'arrow'],['go','Синхронизация',['account'],'block']
    ]));
    profile.querySelector('#goalWorkouts')?.closest('.card')?.setAttribute('id','fp-profile-settings');
    $('fp-profile-settings')?.insertAdjacentHTML('beforeend','<button class="fp-btn fp-full" data-program-wizard="training">Пройти обучение</button>');
    profile.querySelector('#importFile')?.closest('.card')?.setAttribute('id','fp-profile-data');
    $('toast').setAttribute('role','status');$('toast').setAttribute('aria-live','polite');
  }
  function updateChrome(){
    const current=document.querySelector('.page.active')?.id,primary={nutritionCoach:'nutrition',foodcatalog:'nutrition',meals:'nutrition',library:'workout',cycles:'workout',plan:'workout',account:'profile'}[current]||current;
    document.querySelectorAll('.tab').forEach(b=>{const selected=b.dataset.page===primary;b.classList.toggle('active',selected);if(selected)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
    const activeWorkout=current==='workout'&&!!state.active?.exercises?.length;document.body.classList.toggle('fp-active-workout',activeWorkout);
    let dock=$('fp-workout-dock');if(!dock){dock=document.createElement('div');dock.id='fp-workout-dock';dock.className='fp-workout-dock';dock.innerHTML=`<div class="forge-rest-dock" hidden><span>Отдых <b data-fp-rest-clock></b></span>
      ${button('changeRest','−15 с',[-15])}${button('changeRest','+15 с',[15])}</div>`+
      button('go','Обзор',['home'],'','home')+button('logSet','Записать подход',[],'primary');document.body.append(dock);new ResizeObserver(()=>document.documentElement.style.setProperty('--fp-dock-height',dock.getBoundingClientRect().height+'px')).observe(dock);}
    if(activeWorkout){
      const ex=state.active.exercises[V.index()],s=ex?.sets.find(s=>!s.done)||ex?.sets.at(-1);
      const timed=ex?.unit==='seconds',unit=timed?'с':'повт.';
      const label=s?`${fmt(s.weight,3)} кг × ${fmt(timed?s.seconds:s.reps)} ${unit}`:'';
      const log=dock.querySelector('[data-fp-action="logSet"]');
      const pending=ex?.sets.some(set=>!set.done);
      log.textContent=pending?'Записать '+label:'Подходы записаны';
      const current=$('workout').querySelector('[data-set-current]');
      if(current && pending)current.textContent=label;
      log.setAttribute('aria-label',log.textContent);
      log.disabled=!ex?.sets.some(set=>!set.done);
    }
  }
  function classifyDialog(){
    if(replacement&&!['modalback','x7BrowserBack','x7DetailBack'].some(id=>$(id)?.classList.contains('show')))replacement=null;
    const m=$('modalback');if(m){const full=!!m.querySelector('#foodSearch,#x7BrowserRoot,#forgeExerciseSearch,#f5Field_name');if(m.classList.contains('fp-fullscreen')!==full)m.classList.toggle('fp-fullscreen',full);}
    const n=$('n9Modal');if(n){const sheet=!n.querySelector('#forgeReview')&&(!!n.querySelector('#n9RestGlobal,#n9WorkoutNote,#n9PlateGoal')||n.querySelectorAll('input,select,textarea').length>0&&n.querySelectorAll('input,select,textarea').length<5&&!n.querySelector('#n10RecipeName'));if(n.classList.contains('fp-sheet')!==sheet)n.classList.toggle('fp-sheet',sheet);}
  }
  V.install({home:renderHome,plan:renderPlan,workout:enhanceWorkout,progress:renderProgress});
  const previousRender=renderAll;renderAll=function(){previousRender();updateChrome();classifyDialog();window.ForgeQuickFood.updateUndo();};
  const observer=new MutationObserver(()=>{classifyDialog();updateChrome();});
  for(const id of ['modalback','n9Modal','x7BrowserBack','x7DetailBack'])if($(id))observer.observe($(id),{subtree:true,childList:true,attributes:true,attributeFilter:['class']});
  function updateSetView(){
    if(!$('workout').classList.contains('active')||!state.active?.exercises?.[V.index()])return false;
    const ex=state.active.exercises[V.index()],s=ex.sets.find(s=>!s.done)||ex.sets.at(-1);
    $('workout').querySelectorAll('.n8-setgrid input').forEach((el,i)=>{if(document.activeElement!==el)el.value=ex.sets[Math.floor(i/2)]?.[i%2?(ex.unit==='seconds'?'seconds':'reps'):'weight']??'';});
    const numbers=$('workout').querySelectorAll('.n8-step b');
    if(s&&numbers.length===2){numbers[0].textContent=s.weight??'—';numbers[1].textContent=s[ex.unit==='seconds'?'seconds':'reps']??'—';}updateChrome();return true;
  }
  window.ForgePerformance={icon,movementIcon,persist,updateSetView,showToday(){if(prefs.date!==today()){prefs.date=today();persist();renderNutrition();}},snapshot:()=>({...prefs}),render:()=>renderAll()};
  window.addEventListener('forge-screen-layout-restored',()=>{renderHome();renderPlan();});
  installChrome();renderAll();updateChrome();
  // Measure full label widths even when Android scales only text.
  function sizeTabs(){
    const tabs=document.querySelector('.tabs');
    const label=tabs.querySelector('[data-page=workout] span:last-child');
    if(!label)return;
    const probe=label.cloneNode(true);
    probe.style.cssText='position:fixed;visibility:hidden;white-space:nowrap;width:max-content;max-width:none;inset:0 auto auto 0';
    label.parentNode.append(probe);
    const wide=probe.getBoundingClientRect().width>tabs.clientWidth/5 && innerWidth<=430;
    probe.remove();
    document.body.classList.toggle('diary-wide-tabs',wide);
  }
  new ResizeObserver(sizeTabs).observe(document.querySelector('.tabs'));
  sizeTabs();
  addEventListener('pagehide',persist);
  function updateWorkoutClock(){
    const clock=document.querySelector('[data-fp-workout-clock]');
    if(clock && state.active)clock.textContent=durationText(Math.max(0,Math.floor((Date.now()-(state.active.start||Date.now()))/1000)));
    const rest=$('fp-workout-dock')?.querySelector('.forge-rest-dock');
    if(rest && state.active){
      const timer=V.rest.snapshot(), left=Math.max(0,Math.ceil((timer.until-Date.now())/1000));
      rest.hidden=!timer.running || !left;
      if(!rest.hidden)rest.querySelector('[data-fp-rest-clock]').textContent=durationText(left);
    }
  }
  setInterval(updateWorkoutClock,1000);
})();
