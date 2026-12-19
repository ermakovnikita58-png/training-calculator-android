(() => {
  'use strict';
  const M = ForgeCycleModel;
  const Studio = ForgeCycleStudio;
  const {icon,movementIcon} = ForgePerformance;
  const ARM_PROGRAM_TEMPLATES=[
   {id:'arm-luch',name:'Луч',day:'ПН',exercises:[
    'Пронатор в блоке через кисть',
    'Пронатор в блоке',
    'Подъём на луч',
    'Подтягивания',
    {name:'Статическое удержание на луч',unit:'seconds'},
    'Подъём через отведение',
    'Луч в блоке',
    'Сгибание с конусной ручкой',
    {name:'Разведение рук в стороны с гантелями стоя',catalogName:'Разведение гантелей в стороны стоя'},
    {name:'Разгибание на трицепс вниз на блоке используя канатную рукоять',catalogName:'Разгибание рук на блоке с канатом'},
   ]},
   {id:'arm-bok',name:'Бок',day:'СР',exercises:[
    'Бок с верхнего блока',
    'Бок с нижнего блока',
    {name:'Статика на бок в блоке',unit:'seconds'},
    'Отведение',
    'Подъём штанги на бицепс',
    'Пальцы в блоке с радиусной ручкой',
    'Тяга гантели в наклоне',
    'Жим штанги лёжа средним хватом',
    {name:'Разгибание на трицепс вниз на блоке используя канатную рукоять',catalogName:'Разгибание рук на блоке с канатом'},
    {name:'Разведение рук в стороны с гантелями стоя',catalogName:'Разведение гантелей в стороны стоя'},
   ]},
   {id:'arm-kist',name:'Кисть',day:'ПТ',exercises:['Сгибание с конусной ручкой']},
  ].map(template=>({...template,exercises:template.exercises.map(value=>typeof value==='string'?{name:value}:value)}));
  const $ = id => document.getElementById(id);
  const format = value => Number(value).toLocaleString('ru-RU', { maximumFractionDigits: 6 });
  const fromLabel = type => ({trainingMax:'тренировочного максимума',estimatedOneRM:'расчётного 1ПМ',hold:'контрольного удержания'})[type]||labels[type];
  const labels = { threeRM:'3ПМ', trainingMax: 'тренировочный максимум', fiveRM: '5ПМ', oneRM: '1ПМ', estimatedOneRM: 'расчётный 1ПМ', hold: 'контрольное удержание' };
  const sourceLabels = { known: 'известный максимум', journal: 'журнал', measurement: 'стартовый замер' };
  const weekLabels = { work: 'Рабочая', deload: 'Разгрузка', heavy: 'Тяжёлая', taper: 'Подводка' };
  const pointer = 'forge_cycle_open_v1';
  const cycles = () => Array.isArray(state.trainingCycles) ? state.trainingCycles : [];
  const cycleById = id => cycles().find(cycle => cycle.id === id);
  const sessions = cycle => M.sessions(cycle, state.workouts, state.active);
  const nextSession = cycle => {
    const all = sessions(cycle);
    return all.find(item => item.state === 'started') || all.find(item => item.state === 'pending');
  };

  const dialog = document.createElement('dialog');
  dialog.id = 'forge-cycle';
  dialog.className = 'fc-dialog';
  dialog.setAttribute('aria-labelledby', 'fc-heading');
  dialog.innerHTML = '<div class="fc-panel"><header class="fc-header"><button type="button" class="btn secondary small" data-fc="back" aria-label="Назад">←</button><h2 id="fc-heading" tabindex="-1"></h2><button type="button" class="btn secondary small" data-fc="close" aria-label="Закрыть">×</button></header><div id="fc-body"></div><footer id="fc-footer"></footer></div>';
  document.body.append(dialog);
  const heading = $('fc-heading');
  const body = $('fc-body');
  const footer = $('fc-footer');
  let view = null;
  let origin = null;
  let editor = null;
  dialog.querySelector('[data-fc=back]').innerHTML=icon('back');
  dialog.querySelector('[data-fc=close]').innerHTML=icon('close');

  const button = (label, action, props = '', primary = false) =>
    '<button type="button" data-fc="' + action + '" ' + props + ' class="btn ' + (primary ? 'primary' : 'secondary') + '">' + label + '</button>';
  const card = content => '<section class="fc-card">' + content + '</section>';
  const option = (value, selected, label) =>
    '<option value="' + esc(value) + '"' + (selected ? ' selected' : '') + '>' + esc(label) + '</option>';
  const field = (label, name, type, value, attrs = '') =>
    '<label class="fc-field"><span>' + label + '</span><input name="' + name + '" ' + attrs + ' type="' + type + '" value="' + esc(value ?? '') + '"></label>';
  const number = (label, name, value, integer, attrs = '') =>
    field(label, name, 'number', value, 'inputmode="' + (integer ? 'numeric' : 'decimal') + '" step="' + (integer ? '1' : 'any') + '" ' + attrs);
  const panel = (...items) => '<div class="fc-actions">' + items.join('') + '</div>';
  const scroller = () => dialog.classList.contains('fc-modern') ? body : dialog;
  const pos = () => scroller().scrollTop;

  function rememberWeek(id,index){
    try{localStorage.setItem(pointer+'_week',JSON.stringify({id,index}))}catch{}
  }
  function remember(id) {
    try {
      if (id) localStorage.setItem(pointer, id);
      else {localStorage.removeItem(pointer);localStorage.removeItem(pointer+'_week')}
    } catch { /* The saved diary does not depend on this pointer. */ }
  }

  function show(page, scroll = 0) {
    if (!dialog.open) {
      origin = document.activeElement;
      dialog.showModal();
    }
    view = page;
    editor = null;
    render();
    scroller().scrollTop = scroll;
    heading.focus({ preventScroll: true });
    window.ForgeNavigation?.notify();
  }

  function close() {
    remember(null);
    const wasOpen = dialog.open;
    view = null;
    editor = null;
    if (wasOpen) {dialog.close();renderStrength();}
    if (origin?.isConnected) origin.focus({ preventScroll: true });
    if (wasOpen && $('n8-program')?.classList.contains('show')) window.ForgeCycleWorkout.repaintProgram();
    window.ForgeNavigation?.notify();
  }

  function commit(next, repaint = true) {
    try {
      forgeCommitDiary(next);
    } catch {
      toast('Не удалось сохранить изменения. Проверь свободное место на устройстве.');
      return false;
    }
    if (repaint) renderAll();
    return true;
  }

  function put(cycle) {
    if (!M.validCycle(cycle)) return false;
    const all = cycles().slice();
    const index = all.findIndex(item => item.id === cycle.id);
    if (index < 0) all.unshift(cycle);
    else all[index] = cycle;
    return commit({ ...state, trainingCycles: all });
  }

  function update(mutate) {
    const current = cycleById(view.id);
    if (!current) return false;
    const draft = structuredClone(current);
    mutate(draft);
    return put(draft);
  }

  const draftKey='forge_cycle_builder_v2';
  const levels=['Параметры','Недели и нагрузка','Программы и упражнения','Предпросмотр'];
  const position=d=>Studio.order.indexOf(d.step);
  const modes={single:'Одиночный цикл',repeat:'Повторяющийся цикл',meet:'Подготовка к соревнованиям'};
  const motions={dynamic:'Динамика',hold:'Удержание',eccentric:'Эксцентрика',body:'Свой вес',band:'Резина'};
  const sides={both:'Без разделения',left:'Левая',right:'Правая'};
  const captions={percent:'От базы, %',high:'До, %',sets:'Подходы',reps:'Повторы',upper:'До повторов',
    rest:'Отдых, с',rir:'Запас (RIR)',rpe:'Усилие (RPE)',tempo:'Негатив, с',holds:'Статика, подх.',
    holdsMax:'До подходов',seconds:'Удержание, с',longest:'До секунд',effort:'От статики, %',weight:'Вручную, кг'};
  const btn=(title,act,value='',primary=false)=>`<button type="button" class="btn ${primary?'primary':'secondary'}" data-cb="${act}" data-value="${esc(value)}">${esc(title)}</button>`;
  const select=(title,name,value,items,attrs='')=>`<label class="fc-field"><span>${esc(title)}</span><select name="${name}" ${attrs}>${Object.entries(items).map(([k,v])=>option(k,k===String(value),v)).join('')}</select></label>`;
  const grid=(...items)=>`<div class="fc-grid fc-settings-grid">${items.join('')}</div>`;
  const note=text=>`<p class="fc-muted">${esc(text)}</p>`;
  const rangeLabel=(a,b)=>a==null?'—':a+(b!=null && b!==a?'–'+b:'');
  const labelPlan=p=>`${rangeLabel(p.percent,p.high)}% · ${p.sets} × ${rangeLabel(p.reps,p.upper)}`;
  const merged=(...params)=>{
    const result={};
    for (const p of params) if (p) {
      Object.assign(result,p);
      for (const [a,b] of [['percent','high'],['reps','upper'],['seconds','longest'],['holds','holdsMax']])
        if (p[a]!=null && p[b]==null) result[b]=p[a];
    }
    return result;
  };
  const effective=(d,w)=>merged(w.plan,d.blocks[w.block],w.overrides);
  const localLabel=w=>w.name||M.phases[w.kind];
  const rows=c=>c.days.flatMap(d=>d.rows);
  const selected=d=>Studio.selected(d,state.programs||[]);
  const getInput=name=>body.querySelector(`[name="${name}"]`)?.value??'';
  const actionError=error=>{
    let message=body.querySelector('[data-builder-error]');
    if (!message) {message=document.createElement('p');message.className='fc-warning';message.dataset.builderError='';message.setAttribute('role','alert');body.prepend(message);}
    message.textContent=error.message;
    message.scrollIntoView({block:'center'});
  };
  let undoDraft;
  // A second creation or edit must never silently replace the first draft.
  // Keep the 11.7 slot for restore and park other drafts by ID.
  const shelfKey=draftKey+'_shelf';
  function loadDraft() {
    try {const d=JSON.parse(localStorage.getItem(draftKey));return d?.schema===2 && d.cfg && Array.isArray(d.weeks)?d:null;} catch {return null;}
  }
  function drafts(){
    let shelf=[];
    try{const values=JSON.parse(localStorage.getItem(shelfKey));if(Array.isArray(values))shelf=values;}catch{}
    const current=loadDraft();
    return [current,...shelf.filter(d=>d?.id!==current?.id)].filter(d=>d?.schema===2 && d.cfg && Array.isArray(d.weeks));
  }
  function saveDraft(reopen=true) {
    try {
      const d=view.d, previous=loadDraft();
      if(previous?.id!==d.id) writeDrafts([d,...drafts().filter(old=>old.id!==d.id)]);
      else localStorage.setItem(draftKey,JSON.stringify(d));
      remember(reopen?'@builder':null);
    } catch {throw Error('Не удалось записать черновик. Проверь место на устройстве.');}
  }
  function writeDrafts(list) {
    // Restore the first slot if writing the second runs out of storage.
    const before=localStorage.getItem(draftKey);
    if(list.length) localStorage.setItem(draftKey,JSON.stringify(list[0]));
    else localStorage.removeItem(draftKey);
    try { localStorage.setItem(shelfKey,JSON.stringify(list.slice(1))); }
    catch(error) {
      if(before==null) localStorage.removeItem(draftKey);
      else localStorage.setItem(draftKey,before);
      throw error;
    }
  }
  function dropDraft(id){ writeDrafts(drafts().filter(d=>d.id!==id)); }
  function editDraft(d,originView) {
    undoDraft=null;
    if (d.form?.type === 'week') {
      const {index,params,scope,phase,title,targets} = d.form;
      d.weekIndex = index;
      d.weekEdits = { [index]:{params,scope,phase,title,targets} };
      delete d.form;
    }
    // Before 11.8 a draft could have reached load settings before choosing a program.
    if(!Studio.order.includes(d.step))d.step=0;
    if(d.step===1 && !d.programs.length && !d.form)d.step=2;
    show({type:'builder',d,originView,id:d.id});
    saveDraft();
  }
  function newBuilder(programId) {
    show({type:'choose',programId});
  }
  function strengthDraft(index){
    const block=PL_CYCLES[index];
    const competition=index===3 && today()<='2027-05-27'?'2027-05-27':'';
    // The final template's dated event belongs to the last week of the block.
    // Once that event has passed, start an undated copy in the current week.
    const anchor=competition?M.addDays(competition,-7*(block.weeks.length-1)):today();
    const start=M.addDays(anchor,-((M.dayNumber(anchor)+3)%7));
    const s=pl();
    const d=Studio.strength({id:uid(),start,index,block,keys:PL_KEYS,lifts:PL_LIFTS,measured:today(),
      bases:Object.fromEntries(PL_KEYS.map(k=>[k,plBase(k)])),overrides:s.overrides,
      competition});
    d.geometry=geometry(d);
    return d;
  }
  function fromCycle(c,copy=false,step=0,weekIndex=view?.index??0) {
    const saved=drafts().find(d=>d.editing && d.id===c.id);
    if (saved && !copy) return show({type:'resume',saved,cycleId:c.id,step,weekIndex,returnTo:view,returnScroll:pos()});
    const d=Studio.read(c,copy?uid():c.id,step,weekIndex);
    if(step===1&&!copy)d.openedAt=step;
    d.geometry=geometry(d);
    editDraft(d,view);
  }
  function builderBack(exit=false) {
    const d=view.d;
    if(editor&&!exit){editor=null;delete d.measurement;refreshDraft();return true;}
    if (d.form && !exit) {if (confirm('Отменить правку и вернуться?')) {delete d.form;refreshDraft();}return true;}
    const current=position(d);
    if (current>0 && !exit && d.openedAt!==d.step) {d.step=Studio.order[current-1];refreshDraft();return true;}
    show({type:'exit-builder',returnTo:view,returnScroll:pos()});
    return true;
  }
  function refreshDraft(scroll=0) {
    saveDraft();renderAt(scroll);
  }
  const geometry=d=>JSON.stringify([d.cfg.mode,d.cfg.work,d.cfg.off,d.cfg.repeats,d.cfg.start,d.cfg.end,d.cfg.taper,d.cfg.competition,d.cfg.tail,d.cfg.rest,d.repeatTaper??0]);
  function syncCalendar(d) {
    if(d.legacy){
      const resized=Studio.resizeLegacy(d);
      if (resized.weeks.length<d.weeks.length && !confirm('Сократить календарь? Настройки последних недель останутся в сохранённом плане до подтверждения.'))return false;
      d.weeks=resized.weeks;d.end=resized.end;d.weekIndex=activeWeek(d);
      d.cfg.work=d.weeks.length;d.geometry=geometry(d);return true;
    }
    if (!d.cfg.name.trim()) throw Error('Укажи название цикла.');
    if (d.cfg.mode==='repeat' && d.autoRepeats && !d.cfg.end) throw Error('Для автоматического числа блоков укажи дату окончания.');
    if (geometry(d)===d.geometry) {builderCalendar(d);return true;}
    const cal=builderCalendar(d);
    if (d.weeks.length && !confirm('Обновить календарь? Правки останутся по номерам недель. Для сменивших тип недель проверь шаблон.'+
      (cal.weeks.length<d.weeks.length?' Будут убраны недели после № '+cal.weeks.length+'.':''))) return false;
    flushWeeks(d);
    undoDraft=structuredClone(d);
    d.weeks=Studio.reconcileWeeks(d.weeks,cal.weeks);
    d.weekIndex=activeWeek(d);
    d.end=cal.end;d.geometry=geometry(d);
    return true;
  }
  function calendarSummary(d) {
    try {
      if(d.legacy){const c=Studio.resizeLegacy(d);return 'До '+dateText(c.end)+' включительно · '+c.weeks.length+' нед.';}
      if (d.cfg.mode==='repeat' && d.autoRepeats && !d.cfg.end) return 'Укажи дату окончания, чтобы рассчитать число блоков.';
      const c=builderCalendar(d);
      return `До ${dateText(c.end)} включительно · ${c.weeks.length} нед. · полных блоков ${c.full}`+
        (c.left?` · остаток ${c.left} нед.`:'')+(d.cfg.mode==='meet'?' · старт соревнований отдельно':'');
    } catch(e) {return e.message;}
  }
  function builderCalendar(d) {
    const { cfg } = d;
    if (cfg.mode === 'repeat' && d.repeatTaper === null) throw Error('Укажи длительность подводки от 0 до 51 недели.');
    if (cfg.mode !== 'repeat' || !d.repeatTaper) {
      const calendar=M.calendar(cfg);
      if (cfg.mode!=='meet' && cfg.eventDate && (!M.dateOK(cfg.eventDate)||cfg.eventDate<cfg.start||cfg.eventDate>calendar.end))
        throw Error('Укажи дату соревнований в пределах цикла или очисти её.');
      return calendar;
    }
    const working = cfg.end || M.calendar(cfg).end;
    const finish = cfg.end ? working : M.addDays(working, d.repeatTaper * 7);
    // Use the existing taper and partial-block rules, with a cutoff after the
    // last training day. The saved repeat cycle still has no competition.
    return M.calendar({ ...cfg, mode:'meet', competition:M.addDays(finish, 1), weigh:'', taper:d.repeatTaper });
  }

  function settingsStep(d) {
    const f = d.cfg;
    const meet = f.mode === 'meet';
    const single = f.mode === 'single';
    const auto = d.autoRepeats ?? Boolean(f.end);
    const end = meet
      ? field('Соревнования', 'competition', 'date', f.competition, 'required')
      : single || auto
        ? field(single ? 'Окончание · необязательно' : 'Окончание', 'end', 'date', f.end, single ? 'data-date-optional' : 'required')
        : '';
    const line = (name, control) => `<div class="cb-setting"><span aria-hidden="true">${name}</span>${control}</div>`;
    const compactNumber = (name, key, value, low, high) =>
      line(name, number(name, key, value, true, `min="${low}" max="${high}"`));
    const planning = select('Режим планирования', 'mode', f.mode, modes);
    const manual = !single && !meet && !auto;
    const recovery = !single ? compactNumber(f.rest ? 'Отдых, нед.' : 'Разгрузка, нед.', 'off', f.off, 0, 51) : '';
    const repeat = single ? '' : meet
      ? line('Повторы блока', '<span class="cb-value">По датам</span>')
      : line('Повторы блока', select('Повторы блока','repeat-mode',auto?'auto':'manual',{auto:'По датам',manual:'Вручную'})) +
        (manual ? compactNumber('Число повторов','repeats',f.repeats,1,52) : '');
    const legacyControls=d.legacy?(`
      <div class="cb-mode">${select('Схема нагрузки','compat-preset',d.legacy.preset??'',{'':'Исходная схема',...Object.fromEntries(Object.entries(M.presets).map(([k,v])=>[k,v.label]))})}</div>
      ${field('Дата соревнований · необязательно','competition','date',f.competition,'data-date-optional')}
      <details class="cb-advanced"${d.setupAdvanced?' open':''}><summary>Дополнительно</summary>
      ${number('Шаг веса, кг','compat-step',d.compat.step,false)}
      ${select('Прогрессия','compat-mode',d.compat.mode,{fixed:'По плану',flexible:'По результатам'})}
      ${grid(number('Запас (RIR)','compat-targetRir',d.compat.targetRir,true),number('Дополнительные повторы','compat-extraReps',d.compat.extraReps,true),number('Повышение, %','compat-increase',d.compat.increase,false))}
      </details>`):'';
    const title=cardRoot();
    function cardRoot(){
      return '<h1>Параметры подготовки</h1>'+
      field('Название цикла','name','text',f.name,'maxlength="100" required') +
      `<div class="cb-date-pair">${field('Начало','start','date',f.start,d.editing&&d.legacy?.status!=='draft'?'disabled':'required')}${end}</div>`;
    }
    const summary=`<p data-calendar class="fc-muted" aria-live="polite">${esc(calendarSummary(d))}</p>`;
    if(d.legacy)return card(title+compactNumber('Продолжительность, нед.','work',f.work,1,52)+summary+legacyControls);
    return card(title+(Number.isInteger(f.strengthBlock)&&!meet&&f.strengthBlock===3?
      field('Соревнования · необязательно','eventDate','date',f.eventDate,'data-date-optional'):'')+
      `<div class="cb-mode">${planning}</div>` +
      compactNumber(single?'Продолжительность, нед.':'Рабочий блок, нед.', 'work', f.work, 1, 52) +
      recovery + repeat +
      (!single ? compactNumber('Подводка, нед.',meet?'taper':'repeat-taper',meet?f.taper:(d.repeatTaper??0),0,51) : '') +
      summary +
      `<details class="cb-advanced"${d.setupAdvanced?' open':''}><summary>Дополнительно</summary>` +
        (!single ? select('Между блоками','rest',f.rest,{false:'Разгрузка с тренировками',true:'Полный отдых'}) +
        select('Если остались неполные блоки','tail',f.tail,{'':'Выбрать при необходимости',short:'Укоротить последний блок',deload:'Дополнительная разгрузка',taper:'Продлить подводку',manual:'Настроить недели вручную'}) : '') +
        (meet ? field('Взвешивание · необязательно','weigh','date',f.weigh,'data-date-optional') : '') +
        select('Прогрессия между блоками','progression',f.progression,{fixed:'Оставить максимумы',results:'Предлагать по результатам',measure:'Контрольный замер',manual:'Настраивать вручную'}) +
      '</details>');
  }

  function chart(title,points,unit) {
    const max=Math.max(1,...points.filter(Number.isFinite));
    return `<figure class="cb-chart"><figcaption>${esc(title)} · ${esc(unit)}</figcaption><div>${points.map((v,i)=>
      `<i title="${i+1} · ${v??'—'}" style="height:${v==null?0:Math.min(100,Math.max(3,100*v/max))}%"></i>`).join('')}</div><small>${points.map(v=>v==null?'—':format(v)).join(' · ')}</small></figure>`;
  }
  function charts(d) {
    const values=d.weeks.map(w=>w.kind==='rest'?null:effective(d,w));
    return grid(chart('План · от базы',values.map(p=>p?.percent),'%'),chart('Объём · минимум',values.map(p=>p?p.sets*p.reps:null),'повт.'));
  }
  const upperBounds = { high:'percent', upper:'reps', longest:'seconds', holdsMax:'holds' };

  function activeWeek(d) {
    return Math.max(0, Math.min(d.weeks.length-1, d.weekIndex??0));
  }

  function weekChanges(d, index) {
    d.weekEdits ??= {};
    return d.weekEdits[index] ??= {params:{}, scope:'week'};
  }

  function changedWeek(d, index) {
    const week = d.weeks[index];
    const pending = d.weekEdits?.[index];
    if (!pending) return week;
    const overrides = {...(d.legacy?week.common:week.overrides)};
    for (const [key, value] of Object.entries(pending.params)) {
      if (value === '') delete overrides[key];
      else overrides[key] = key === 'notes' ? value : M.num(value,...M.fields[key]);
    }
    if (d.legacy) {
      if (!M.validParams(overrides))throw Error(`Неделя ${index+1}. Проверь процент, объём и длительность.`);
      return {...week,common:overrides};
    }
    const patched = {...week, overrides, kind:pending.phase??week.kind, name:pending.title??week.name};
    for (const key of ['percent','sets']) if(Object.hasOwn(pending.params,key)){
      patched.shareWithHolds={...patched.shareWithHolds};
      Studio.flag(patched,'shareWithHolds',key,overrides[key]!=null);
    }
    const previous = effective(d,week);
    for (const [upper, lower] of Object.entries(upperBounds)) {
      const changedLower = Object.hasOwn(pending.params,lower);
      if (pending.params[upper] === '') {
        const base = effective(d,patched)[lower];
        if (base != null) overrides[upper] = base;
      } else if (changedLower && !Object.hasOwn(pending.params,upper)) {
        if (previous[upper]!=null && previous[upper]!==previous[lower] && overrides[lower]!=null) overrides[upper] = previous[upper];
        else delete overrides[upper];
      }
    }
    if (!M.validWeek(patched) || !M.validParams(effective(d,patched))) {
      throw Error(`Неделя ${index+1}. Проверь границы диапазонов и значения.`);
    }
    return patched;
  }

  function shownWeek(d, index) {
    try { return changedWeek(d,index); } catch { return d.weeks[index]; }
  }

  function flushWeeks(d) {
    if (!Object.keys(d.weekEdits||{}).length) return;
    d.weeks = d.weeks.map((week,index)=>pastWeek(d,index) ? week : changedWeek(d,index));
    d.weekEdits = {};
  }

  function pastWeek(d, index) {
    return d.editing && d.legacy?.status!=='draft' && M.addDays(d.cfg.start,index*7+6) < today();
  }

  function previewSources(d, index) {
    if (!selected(d).length) return [];
    try {
      const current = shownWeek(d,index);
      const schedule = d.weeks.map((week,i)=>i===index?current:week);
      const candidateDraft = {...d, weeks:schedule};
      const cycle = M.buildCycle(selected(d),candidateDraft);
      return rows(cycle).map(row=>({row,load:M.plannedLoad(cycle,index,row)}))
        .filter(({load})=>load.motion==='dynamic' && load.basis);
    } catch { return []; }
  }

  function weekLoadPreview(d, index, sources = previewSources(d,index)) {
    let draftWeek;
    try { draftWeek = changedWeek(d,index); }
    catch (error) { return `<p class="fc-warning">${esc(error.message)}</p>`; }
    if (draftWeek.kind==='rest') return note('Отдых. Занятия не назначены.');
    const { percent, high } = effective(d,draftWeek);
    const input = M.num(d.exampleKg??40,.001,M.limits.weight);
    const lowWeight = input === null ? null : M.calculate(input,percent,1)?.raw;
    const highWeight = input === null ? null : M.calculate(input,high??percent,1)?.raw;
    const actual = sources.find(item=>item.row.key===d.previewRow) || sources[0];
    const load = actual?.load;
    return `<span class="fc-muted">Расчёт до округления · пример${load ? ` от ${esc(fromLabel(load.basis.type))}` : ''}</span>` +
      `<strong data-week-result>${lowWeight==null?'—':`${esc(rangeLabel(format(lowWeight),format(highWeight)))} кг`}</strong>` +
      (lowWeight==null ? note('Введи положительный вес для примера.') :
        note(`${format(input)} кг × ${plannedPercent(percent,high)}`)) +
      (load ? `<div class="cb-real-load"><b>${esc(actual.row.name)} · ${esc(labels[load.basis.type])} ${format(load.basis.value)} кг</b>
        ${note(plannedPercent(load.percent)+(load.range?` · ${rangeLabel(format(load.range[0]),format(load.range[1]))} кг до округления`:''))}
        ${note(load.weight==null?'При этом шаге вес не назначен.':
          `${format(load.weight)} кг после округления · шаг ${format(load.step)} кг`)}</div>` : '');
  }

  function weekEditor(d, index) {
    const week = shownWeek(d,index);
    const params = effective(d,week);
    const edits = d.weekEdits?.[index] || {params:{}};
    const value = key => Object.hasOwn(edits.params,key) ? edits.params[key] :
      (upperBounds[key] && params[key]===params[upperBounds[key]] ? '' : params[key]);
    const past = pastWeek(d,index);
    const numeric = (name,key,integer,attributes='') => number(name,key,value(key),integer,
      `data-week-input ${past?'disabled':''} ${attributes}`);
    const pair = (title,lower,upper,integer) =>
      `<fieldset class="cb-range"><legend>${esc(title)}</legend>
        <div class="cb-range-inputs">${numeric('От',lower,integer)}<span aria-hidden="true">–</span>${numeric('До',upper,integer,'placeholder="—"')}</div>
      </fieldset>`;
    const sources = previewSources(d,index);
    const actual = sources.find(({row})=>row.key===d.previewRow) || sources[0];
    const tools = `<details class="cb-advanced gs-week-tools"${d.weekAdvanced?' open':''}><summary>${icon('settings')} Действия недели</summary>
      ${grid(field('Название недели','week-title','text',edits.title??week.name,'data-week-meta maxlength="100"'),
        numeric('Отдых, с','rest',true),numeric('RPE','rpe',false),numeric('RIR','rir',true),
        numeric('Подходов удержания','holds',true),numeric('До подходов удержания','holdsMax',true),
        numeric('От базы удержания, %','effort',false),numeric('Негатив, с','tempo',false))}
      ${select('Применить нагрузку','week-scope',edits.scope??'week',
        {week:'Эта неделя',block:'Этот блок',future:'Эта и будущие повторения',source:'Только шаблон'},'data-week-meta')}
      ${panel(btn('Применить','apply-week'),btn('Вернуть настройки шаблона','reset-week'))}
      ${field('Скопировать в недели','week-targets','text',edits.targets,'data-week-meta placeholder="2, 4, 6"')}
      ${panel(btn('Скопировать','copy-many'),btn('Раньше','up'),btn('Позже','down'),btn('Дублировать','duplicate'),btn('Удалить','remove'))}
    </details>`;
    const event=eventName(week);
    return card(`<h2>Общая нагрузка недели ${index+1}</h2>` +
      select('Тип недели','week-phase',edits.phase??week.kind,M.phases,'data-week-meta '+(past?'disabled':''))+
      (event?note(event+' · рабочий вес определяется по результату попытки.'):'') +
      (past ? note('Период завершён. Нагрузку можно изменить в будущей неделе.') : '') +
      (event||week.kind==='rest'?'':note('Для всех программ. Каждое упражнение берёт свой максимум. Индивидуальные значения сохраняются.')+
      (!actual ? note('1ПМ, 5ПМ или другую базу можно задать на этапе «Программы».') : '') +
      `<div class="cb-volume">${numeric('Подходы','sets',true)}${pair('Повторения','reps','upper',true)}</div>` +
      pair('Время удержания, с','seconds','longest',true) +
      `<div class="cb-preview">${number('Пример максимума, кг','example-kg',d.exampleKg??40,false,'min="0.001" max="1500"')}` +
      `<div data-week-calculation>${weekLoadPreview(d,index,sources)}</div>` +
      (sources.length ? select('Расчёт для упражнения','preview-row',actual.row.key,
        Object.fromEntries(sources.map(({row})=>[row.key,row.name]))) : '') +
      '</div>') + field('Комментарий недели','notes','text',value('notes'),'data-week-input maxlength="500" '+(past?'disabled':'')) +
      (past ? '' : tools));
  }

  function legacyWeekEditor(d,c,i) {
    const w=c.weeks[i], past=pastWeek(d,i), attrs=past?'disabled':'';
    const shared=(title,key)=>number(title,'common-'+key,d.weekEdits?.[i]?.params[key]??w.common?.[key],!!M.fields[key][2],
      'data-week-input placeholder="Шаблон" '+attrs);
    return card(`<h2>Общая нагрузка недели ${i+1}</h2>`+
      select('Тип недели','kind',w.kind||'',{'':'По шаблону',...weekLabels},attrs)+
      note('Для упражнений со стартовыми замерами во всех программах. Пустое поле оставляет шаблон. Личные правки важнее.')+
      grid(shared('Подходы','sets'),shared('Повторения','reps'),shared('Удержание, с','seconds'))+
      field('Комментарий недели','common-notes','text',w.common?.notes,'data-week-input maxlength="500" '+attrs));
  }

  function loadTable(d,index,cycle){
    if(M.weekKind(cycle,index)==='rest')return '<p>Отдых · занятий нет</p>';
    const week=cycle.weeks[index];
    const rows=exerciseChoices(cycle,index,d).optionRows.map(({day,row,load})=>{
      const basis=load.basis || savedBasis(cycle,week,row);
      const basisLabel=basis?`${format(basis.adjustedValue??basis.value)} кг · ${labels[basis.type]}`:'—';
      const weight=load.weight==null?'—':format(load.weight)+' кг';
      return `<tr><th scope="row">${esc(row.name)}<small>${esc(day.name)}${load.percent!=null?' · '+plannedPercent(load.percent):''}</small></th>
        <td>${esc(basisLabel)}</td><td><strong>${weight}</strong></td></tr>`;
    });
    return `<table class="forge-load-table"><thead><tr><th scope="col">Упражнение</th><th scope="col">База</th><th scope="col">Рабочий вес</th></tr></thead>
      <tbody>${rows.join('')}</tbody></table>`;
  }
  function savedBasis(c,week,row){
    if(c.version===1)return row.selected?c.bases[M.basisKey(row)]:null;
    const spec=row.spec;
    return spec.history.filter(b=>b.side===spec.side && b.block<=week.block && (b.type==='hold')===(spec.motion==='hold'))
      .sort((a,b)=>a.block-b.block).at(-1);
  }
  function weekLoadControl(d,index,c){
    if(M.weekKind(c,index)==='rest' || eventName(c.weeks[index]))return '';
    const percent=weekTemplate(c,index);
    const max=percent.high>percent.percent?percent.high:M.fields.percent[1];
    const locked=pastWeek(d,index), week=c.weeks[index];
    const edits=d.weekEdits?.[index]?.params||{};
    const attrs='data-week-input '+(locked?'disabled':'');
    const exact=d.legacy?
      number('От базы, %','common-percent',edits.percent??week.common?.percent,false,attrs+' placeholder="Шаблон"'):
      grid(number('От базы, %','percent',edits.percent??percent.percent,false,attrs),
        number('До, %','high',edits.high??(percent.high!==percent.percent?percent.high:''),false,attrs+' placeholder="—"'));
    return `<div class="forge-load-control"><div class="forge-inline"><b>Нагрузка недели ${index+1}</b>
      <output data-forge-load-value>${weekPercent(c,index)}</output></div>
      <input type="range" min="${M.fields.percent[0]}" max="${max}" step="0.5" value="${percent.percent??M.fields.percent[0]}"
        data-forge-week-load aria-label="Общая нагрузка недели, проценты" ${locked?'disabled':''}>
      ${exact}
      <div data-forge-load-table aria-label="Рабочие веса выбранной недели">${loadTable(d,index,c)}</div></div>`;
  }
  function refreshLoadControl(d,index){
    const wrapper=body.querySelector('.forge-load-control');
    if(!wrapper)return;
    const c=editorCycle(d), percent=weekTemplate(c,index);
    const range=wrapper.querySelector('[data-forge-week-load]');
    range.max=percent.high>percent.percent?percent.high:M.fields.percent[1];
    range.value=percent.percent??M.fields.percent[0];
    wrapper.querySelector('output').innerHTML=weekPercent(c,index);
    wrapper.querySelector('[data-forge-load-table]').innerHTML=loadTable(d,index,c);
  }
  body.addEventListener('input',event=>{
    if(!event.target.matches('[data-forge-week-load]') || view?.type!=='builder')return;
    const field=body.querySelector('[data-week-input][name='+ (view.d.legacy?'common-percent':'percent')+']');
    if(!field || field.disabled)return;
    field.value=event.target.value;
    field.dispatchEvent(new Event('input',{bubbles:true}));
  });

  function exerciseChoices(c,index,d){
    const optionRows=c.days.flatMap(day=>day.rows.map(row=>({day,row,load:M.plannedLoad(c,index,row)})));
    const current=optionRows.find(e=>e.row.id===d.exerciseId)||optionRows[0];
    return {optionRows,current};
  }
  function editorCycle(d){
    const draft={...d,weeks:d.weeks.map((w,i)=>shownWeek(d,i))};
    return d.legacy ? Studio.legacyPlan(draft) : M.buildCycle(selected(d),draft);
  }
  function exerciseEditor(d,i){
    const c=editorCycle(d), {current,optionRows}=exerciseChoices(c,i,d);
    if(!current)return '';
    const {day,row,load}=current;
    const saved=d.editing&&cycleById(d.id);
    const locked=pastWeek(d,i) || saved && saved.status!=='draft' && sessions(saved).some(s=>s.week===i &&
      ((s.day.key && day.key)?s.day.key===day.key:s.day.id===day.id) && (s.date<today()||s.snapshot));
    const key=M.durationKey(load);
    const id=row.id;
    const w=c.weeks[i];
    const fields=d.legacy?w.loads[id]||{}:w.rules[row.key]||{};
    const control=load.basis || savedBasis(c,w,row);
    const excluded=!!w.excluded?.[row.key||id];
    const timed=key==='seconds';
    const overrides=timed&&!d.legacy?{sets:'holds',percent:'effort'}:{};
    const input=(title,fieldName,value)=>{
      const actual=overrides[fieldName]||fieldName;
      const [min,max,integer]=M.fields[actual];
      return number(title,actual,value,!!integer,`data-load-field min="${min}" max="${max}" ${locked||excluded&&fieldName==='percent'?'disabled':''}`);
    };
    const manualValue=d.legacy?(row.selected?w.manualWeights?.[id]:load.weight):fields.weight;
    const showPercent=d.legacy?row.selected:['hold','dynamic'].includes(row.spec?.motion)&&!eventName(w);
    const raw=d.legacy?null:M.parameters(c,w,row).values;
    const percent=timed?raw?.effort:raw?.percent;
    return card(`<h3>Нагрузка упражнения</h3>`+
      select('Упражнение','week-row',id,Object.fromEntries(optionRows.map(({row,day})=>[row.id,row.name+' · '+day.name])))+
      `<div class="gs-current-row${row.name.length>26?' gs-long-row':''}">${movementIcon({...row,...load})}<strong>${esc(row.name)}</strong></div>`+
      (locked?note('Исходный план этого занятия уже зафиксирован.'):'')+
      (showPercent?`<label class="wl-exclude"><input type="checkbox" name="exclude-percent" ${excluded?'checked':''} ${locked?'disabled':''}>Без процента на этой неделе</label>`:'')+
      `<div data-load="${id}" class="fc-grid fc-settings-grid">`+
      input('Подходы','sets',load.sets)+input(timed?'Удержание, с':'Повторы',key,load[key])+
      (showPercent?input('% от '+(control?fromLabel(control.type):'базы'),'percent',fields[overrides.percent||'percent']??percent??load.percent??(d.legacy?M.plannedLoad({...c,weeks:c.weeks.map(week=>({...week,manualWeights:{}}))},i,row).percent:null)):'')+
      input('Вес вручную, кг','weight',manualValue)+'</div>'+
      '<div class="cb-preview" data-row-calculation>'+exerciseSummary(load,control)+rowSources(c,i,row,load)+'</div>'+
      (showPercent?note('Вес вручную важнее процента. Очисти поле веса, чтобы снова использовать расчёт.'):'')+
      (!locked?btn(d.legacy&&!row.selected?'Убрать правку упражнения':'Взять общую нагрузку недели','reset-row',id):'')+
      (d.legacy&&row.selected?'<div class="cb-preview">'+number('Пример максимума, кг','example-kg',d.exampleKg??40,false)+
        '<div data-week-calculation>'+legacyExample(d,load)+'</div></div>':''));
  }
  function legacyExample(d,load){
    const raw=M.calculate(M.num(d.exampleKg??40,.001,M.limits.weight),load.percent,1)?.raw;
    return note('Расчёт до округления · пример')+'<strong data-week-result>'+(raw==null?'—':format(raw)+' кг')+'</strong>';
  }
  function exerciseSummary(load,control){
    return (control?note(labels[control.type]+' · '+weightText(control.adjustedValue??control.value)):'')+
      '<strong>'+esc(weightText(load.weight))+'</strong>'+note(detailLoad(load));
  }
  function rowSources(c,index,row,load) {
    const w=c.weeks[index], id=row.key||row.id, timed=load.unit==='seconds';
    const local=row.key?w.rules[id]||{}:w.loads[id]||{};
    const fixed=load.basis==null && load.weight!=null;
    const source=key=>{
      if(local[key]!=null)return 'личное';
      if(!row.key)return !row.selected?'программа':w.common?.[key]!=null?'неделя':'шаблон';
      const owner=load.origins?.[key];
      return owner?.startsWith('Упражнение')?'личное':owner?.startsWith('Программа')?'программа':
        owner==='Блок'?'блок':owner==='Шаблон'?'шаблон':owner==='Неделя'?'неделя':'упражнение';
    };
    const active=row.key?['dynamic','hold'].includes(row.spec.motion)&&!eventName(w):row.selected;
    const rate=timed&&row.key?'effort':'percent';
    const message=w.excluded?.[id]?'Процент отключён':fixed?'Фиксированный вес':
      load.basis||!active?'':timed?'Укажи замер на это время в «Программах» или задай вес вручную.':
      'Вес не рассчитан. Проверь максимум и режим расчёта в «Программах».';
    return `<div class="wl-sources">${[
      active && !fixed && !w.excluded?.[id]?'% · '+source(rate):'',
      'Подходы · '+source(timed&&row.key?'holds':'sets'),
      (timed?'Время':'Повторы')+' · '+source(M.durationKey(load))
    ].filter(Boolean).map(s=>'<span>'+esc(s)+'</span>').join('')}</div>`+(message?note(message):'');
  }
  function setExerciseField(d,target){
    const i=activeWeek(d),c=editorCycle(d),{current:{row}}=exerciseChoices(c,i,d);
    const {value,valid}=readLoadValue(target);
    if (!valid && !(target.value===''&&!target.validity.badInput)) {
      target.setCustomValidity('Проверь значение.');target.reportValidity();return false;
    }
    target.setCustomValidity('');
    if (d.legacy&&row.selected&&target.name==='weight'){
      const manual=d.weeks[i].manualWeights??={};
      if(value===null)delete manual[row.id];else manual[row.id]=value;
    } else if (d.legacy) updateWeekLoad(d,i,row,target.name,value);
    else {
      const w=d.weeks[i];
      const rule=w.rules[row.key]??={};
      const pair={percent:'high',reps:'upper',holds:'holdsMax',seconds:'longest'}[target.name];
      if(pair)delete rule[pair];
      if(value===null)delete rule[target.name];else rule[target.name]=value;
    }
    const next=editorCycle(d);
    const updated=exerciseChoices(next,i,d).current.load;
    body.querySelector('[data-row-calculation]').innerHTML=exerciseSummary(updated,updated.basis)+rowSources(next,i,row,updated);
    if(d.legacy)updateWeekSummary(d);
    return true;
  }
  function editorNav(d,c,i){
    const groups=groupWeeks(c),group=groups.find(g=>g.weeks.includes(i));
    if(!group)throw Error('Сначала проверь длительность подготовки.');
    const blocks=groups.length>1?`<div class="fh-blocks gs-editor-blocks">${groups.map(g=>
      `<button type="button" data-cb="week" data-value="${g.weeks[0]}" aria-pressed="${group===g}">${icon(g.key==='taper'?'taper':'block')}<b>${esc(g.name)}</b></button>`).join('')}</div>`:'';
    const stats=weekStats(c);
    const tiles=group.weeks.map(n=>weekTile(c,n,i,stats[n],true)).join('');
    return blocks+`<div class="cb-week-grid" aria-label="Недели блока">${tiles}</div>`+weekInfo(c,i,stats[i],true);
  }
  function weeksStep(d) {
    const saved = state.cycleTemplates || [];
    const index = activeWeek(d);
    const c=editorCycle(d);
    const nav=editorNav(d,c,index);
    const entry=M.weekKind(c,index)==='rest'?'':exerciseEditor(d,index);
    const main=nav+weekLoadControl(d,index,c);
    if(d.legacy) return main+legacyWeekEditor(d,c,index)+entry+(pastWeek(d,index)?'':weekOptions(c,index));
    return main+
      weekEditor(d,index)+entry +
      `<details class="cb-advanced"${d.templateAdvanced?' open':''}><summary>Шаблоны и календарь</summary>` +
      panel(btn('Армрестлинг · 7 + 1','arm'),btn('Удержания · 7','holds')) +
      (saved.length ? select('Мои шаблоны','library',saved[0].id,Object.fromEntries(saved.map(t=>[t.id,t.name]))) + btn('Взять за основу','apply-template') : '') +
      panel(btn('＋ Неделя','append'),btn('＋ Разгрузка','deload'),btn('Копировать блок','copy-block'),btn('Сохранить шаблон','save-template')) +
      '</details>';
  }

  function updateWeekSummary(d) {
    const index = activeWeek(d);
    refreshLoadControl(d,index);
    if(d.legacy){
      const c=editorCycle(d);
      const load=exerciseChoices(c,index,d).current.load;
      const preview=body.querySelector('[data-week-calculation]');
      if(preview)preview.innerHTML=legacyExample(d,load);
      const tile=body.querySelector('.cb-week[aria-pressed=true] [data-week-percent]');
      if(tile)tile.innerHTML=weekPercent(c,index);
      return;
    }
    const tile = body.querySelector(`.cb-week[data-value="${index}"] [data-week-percent]`);
    const week = shownWeek(d,index);
    const params = effective(d,week);
    if (tile) {
      tile.innerHTML = eventName(week)||(week.kind==='rest'?'Отдых':percentMarkup(params.percent,params.high));
      tile.classList.toggle('cb-long-percent',tile.textContent.length>8);
    }
    const preview = body.querySelector('[data-week-calculation]');
    if (preview) preview.innerHTML = weekLoadPreview(d,index);
  }

  function paramFields(p,includeKg=false) {
    const group=keys=>grid(...keys.map(k=>number(captions[k],k,p[k],!!M.fields[k][2],'data-param')));
    return group(['percent','high','sets','reps','upper','rest'])+
      '<details><summary>Статика и эксцентрика</summary>'+group(['holds','holdsMax','seconds','longest','effort','tempo'])+
      note('Усилие в % от отдельного замера при том же времени. Для негатива задай вес вручную.')+'</details>'+
      group(['rpe','rir',...(includeKg?['weight']:[])])+field('Техника, угол, заметки','notes','text',p.notes,'data-param maxlength="500"');
  }

  function programStep(d) {
    const available=[...Studio.library(d,state.programs||[]).values()];
    let out=card('<h3>Выбери программы</h3>'+(available.map(p=>`<div class="fc-choice"><label><input name="program-v2" type="checkbox" value="${esc(p.id)}" ${d.programs.includes(p.id)?'checked':''}><span>${esc(p.name)}${p.id==='strength-'+d.id?'<small>Из силового шаблона</small>':''}</span></label></div>`).join('')||note('Создай программу с упражнениями. Черновик цикла сохранится.'))+
      btn('Создать программу','new-program'));
    if (!selected(d).length) return out;
    const c=d.legacy?Studio.legacyPlan(d):M.buildCycle(selected(d),d);
    out+=card('<h3>Дни тренировок</h3>'+
      note('Остальные дни свободны для отдыха. Для каждого упражнения можно выбрать свою базу.')+
      c.days.map(day=>grid(select(day.name+' · '+c.programs.find(p=>p.id===(day.programId||c.programId))?.name,'weekday',day.weekday,
        day.weekday<0?{'-1':'По расписанию',...M.weekdays}:M.weekdays,`data-day="${esc(day.key||day.id)}"`),
        d.legacy?'':day.copyOf?btn('Убрать повтор','remove-day',day.key):btn('＋ Ещё день','extra-day',day.key))).join(''));
    if(d.legacy)return out+'<h2>Упражнения</h2>'+selection(c)+'<h2>Стартовые замеры</h2>'+measurements(c);
    return out+c.days.map(day=>card(`<h3>${esc(day.name)}</h3>`+btn('Нагрузка программы','program-rule',day.rows[0].programKey)+day.rows.map(row=>{
      const s=row.spec, control=s.history.filter(b=>b.side===s.side).at(-1);
      return `<button class="cb-row" data-cb="profile" data-value="${esc(row.key)}">${movementIcon(row.original.unit?row:{...row,unit:s.motion==='hold'?'seconds':null})}<span>${esc(row.name)}<small>${motions[s.motion]} · ${esc(control?labels[control.type]+' '+control.value+' кг':s.manual?weightText(s.manual):'Настроить вес')}</small></span>${icon('chevron')}</button>`;
    }).join(''))).join('');
  }

  function profileForm(d,f) {
    const s=f.spec, hold=s.motion==='hold';
    const previous=cycles().filter(c=>c.version===2 && c.id!==d.id).flatMap(rows)
      .filter(r=>r.key===f.key).flatMap(r=>r.spec.history);
    const entries=[...s.history,...previous].filter(b=>b.side===s.side && (b.type==='hold')===hold);
    return card(`<h3>${esc(f.name)}</h3>`+
      grid(select('Движение','motion',s.motion,motions),select('Сторона','side',s.side,sides))+
      (['body','band'].includes(s.motion)?select('Считать','timed',s.timed,{false:'Повторы',true:'Секунды'}):'')+
      number('Рабочий вес вручную, кг','manual',s.manual,false)+
      (['dynamic','hold'].includes(s.motion)?grid(select('Выбор в диапазоне','pick',s.pick,{low:'Нижняя граница',mid:'Середина',high:'Верхняя граница',manual:'Ручной вес'}),
        select('Округление','round',s.round,{down:'Вниз',nearest:'Ближайшее',up:'Вверх'}),
        number('Шаг, кг','increment',s.step,false,'list="cb-steps"')+'<datalist id="cb-steps">'+[.25,.5,1,1.25,2.5,5].map(x=>option(x,false,x)).join('')+'</datalist>'):'')+
      note('Ручной вес используется без максимума или при ручном выборе. На каждую сторону сохраняется свой замер.'))+
      (['dynamic','hold'].includes(s.motion)?card('<h3>Контрольный результат</h3>'+
        entries.map(b=>`<div class="fc-muted">${esc([dateText(b.date),labels[b.type],weightText(b.value),b.seconds?b.seconds+' с':'','Б'+b.block,b.gear,b.technique].filter(Boolean).join(' · '))}${btn('Использовать','prior',JSON.stringify(b))}</div>`).join('')+
        select('Метод','method',hold?'hold':f.method,hold?{hold:'Удержание'}:{oneRM:'Известный 1ПМ',trainingMax:'Тренировочный максимум',threeRM:'3ПМ',fiveRM:'5ПМ',estimatedOneRM:'Оценить 1ПМ по подходу'})+
        note(hold?'Задай усилие в настройках статики. Расчёт только для совпадающего времени.':'3ПМ и 5ПМ — прямые базы. Только режим оценки использует формулу Эпли по весу и повторам.')+
        grid(number('Вес замера, кг','kg',f.kg,false),hold?number('Секунды','duration',f.duration,true):
          f.method==='estimatedOneRM'?number('Повторы, 2–15','count',f.count,true):'',
          field('Дата замера','measured','date',f.measured,'max="'+today()+'"'),number('Начиная с блока','since',f.since,true))+
        field('Ручка или инвентарь','gear','text',f.gear,'maxlength="300"')+
        field('Примечание','technique','text',f.technique,'maxlength="300"')+
        btn('Добавить замер','measure')):'')+
      panel(btn('По неделям и индивидуально','exercise-rule'),btn('Сохранить упражнение','save-profile','',true));
  }
  function ruleForm(d,f) {
    return card(`<h3>${esc(f.name)}</h3>`+
      select('Где действует','focus',f.focus,{all:'Все недели',...Object.fromEntries(d.weeks.map((w,i)=>[i,'Неделя '+(i+1)+' · '+localLabel(w)]))})+
      note('Заполни только отличающиеся параметры. Пустое поле берётся из предыдущего уровня.')+
      paramFields(f.params,f.scope==='exercise')+
      panel(btn('Применить','apply-rule','',true),btn('Вернуть настройки шаблона','reset-rule')));
  }
  function ruleTarget(d,f) {
    if (f.focus!=='all') return d.weeks[+f.focus].rules;
    return f.scope==='program'?d.programLoads:d.profiles[f.key];
  }
  const ruleKey=f=>f.focus==='all' && f.scope==='exercise'?'params':f.key;
  function candidate(d) {
    if (d.legacy) {
      const c=Studio.legacyPlan(d);
      const old=d.editing?cycleById(d.id):null;
      if(d.editing&&!old)throw Error('Исходный цикл отсутствует.');
      if(old)Studio.pinLegacy(old,c,state.workouts,state.active,today());
      c.stage=2;
      if(!M.validCycle(c))throw Error('Проверь параметры, даты и нагрузку.');
      return c;
    }
    if (!selected(d).length || selected(d).length!==d.programs.length) throw Error('Выбери доступные программы.');
    const config = d.cfg.mode==='repeat' && d.repeatTaper
      ? {...d.cfg,end:d.end,tail:d.cfg.tail||'manual'}
      : d.cfg;
    const c=M.buildCycle(selected(d),{...d,cfg:config});
    if (c.days.length>M.limits.days || rows(c).length>M.limits.rows) throw Error('Максимум 28 занятий и 160 упражнений в неделю.');
    if (d.editing) {
      const current = cycleById(c.id);
      if (!current) throw Error('Исходный цикл отсутствует. Открой актуальный план.');
      c.status=current.status;
      M.freezePast(current,c,state.workouts,state.active,today());
    }
    if (!M.validCycle(c)) throw Error('Проверь данные программы, недели и диапазоны.');
    return c;
  }
  function detailLoad(p) {
    const units=p.unit==='seconds';
    return [rangeLabel(p.sets,p.holdsMax)+' × '+(units?rangeLabel(p.seconds,p.longest)+' с':rangeLabel(p.reps,p.upper)),
      p.range && p.range[0]!==p.range[1]?'Диапазон '+rangeLabel(...p.range.map(format))+' кг':'',loadText(p),
      p.side!=='both'?sides[p.side]:'',p.tempo?'Негатив '+p.tempo+' с':'',p.rest?'Отдых '+p.rest+' с':'',
      p.rir!=null?'RIR '+p.rir:'',p.rpe?'RPE '+p.rpe:'',p.notes].filter(Boolean).join(' · ');
  }
  function warnings(c,items) {
    if(c.version===1)return M.readiness(c,items).map(name=>'Проверь базу и вес · '+name);
    const warnings=new Set();
    for (const item of items) {
      if (item.state!=='pending' || item.locked) continue;
      for (const row of item.day.rows) {
        const p=M.plannedLoad(c,item.week,row);
        const max=M.parameters(c,c.weeks[item.week],row).values.high;
        if (p.weight==null&&!eventName(c.weeks[item.week])) warnings.add('Пустой вес — укажи максимум или введи вес в тренировке.');
        if (p.motion==='hold' && p.effort && !p.basis) warnings.add('Проверь вес и время удержания. Усилие применяется только к замеру той же длительности.');
        if (p.motion==='dynamic' && ((max>=90 && p.sets>=2 && (p.upper??p.reps)>=5) ||
            (M.sensitive(row.name) && max>=80))) warnings.add(row.name+' · высокая нагрузка. Проверь проценты, объём и индивидуальные ограничения.');
        if (p.motion==='eccentric' && !p.tempo) warnings.add('Задай темп негатива в секундах для эксцентрики.');
      }
    }
    return [...warnings];
  }
  function preview(d) {
    const c=candidate(d), all=sessions(c), alerts=warnings(c,all);
    const old=d.editing?cycleById(d.id):null;
    const before=new Map(old?sessions(old).filter(s=>!s.snapshot && s.date>=today()).map(s=>[s.key,s]):[]);
    const display=all.map(s=>{
      const prev=before.get(s.key);
      before.delete(s.key);
      const snap=s.snapshot||M.snapshot(c,s);
      const changed=old && !s.snapshot && (!prev || JSON.stringify(M.snapshot(old,prev))!==JSON.stringify(snap));
      return `<details class="gs-calendar-day"><summary>${icon('calendar')}<span>${changed?'Δ ':''}${dateText(s.date)} · ${esc(s.day.name)}<small>Неделя ${s.week+1} · ${s.snapshot?'зафиксировано':esc(phaseNames[visualKind(c,s.week)])}</small></span></summary>`+
        snap.rows.map(loadRow).join('')+'</details>';
    });
    view.canLaunch=all.length>0&&(!d.legacy||!alerts.length);
    return card(`<h2>${esc(c.name)}</h2>`+note(`${dateText(c.start)} — ${dateText(M.endDate(c))} · ${c.weeks.length} нед. · занятий ${all.length}`)+
      (c.competition||c.config?.eventDate?note('Соревнования · '+dateText(c.competition||c.config.eventDate)):'')+
      alerts.map(text=>`<p class="fc-warning">${esc(text)}</p>`).join('')+
      (old?note('Δ — новые или изменённые занятия. Начатые и завершённые тренировки сохранят план и результаты.')+
        [...before.values()].map(s=>note('Убрать из плана · '+dateText(s.date)+' · '+s.day.name)).join(''):'')+
      (all.length?'':note('Для выбранных дат нет занятий. Измени дни.')))+
      (!d.legacy?'<details class="cb-chart-panel"><summary>График нагрузки</summary>'+charts(c)+'</details>':'')+
      card('<h3>Календарь</h3>'+display.join(''));
  }
  function renderBuilder(d) {
    const stepNumber=position(d)+1;
    heading.textContent = d.step===0?'Конструктор цикла':levels[d.step];
    const form=d.form;
    const step=`<div class="gs-step"><p class="cb-step">Этап ${stepNumber} из 4</p><div aria-hidden="true">${Studio.order.map((s,i)=>'<i class="'+(i<stepNumber?'done':'')+'"></i>').join('')}</div></div>`;
    view.canLaunch=false;
    try {
      if(d.measurement&&d.legacy)editor=d.measurement;
      const content=form?(form.type==='profile'?profileForm(d,form):ruleForm(d,form)):
        editor&&d.legacy?measurements(Studio.legacyPlan(d)):[settingsStep,weeksStep,programStep,preview][d.step](d);
      body.innerHTML=step+content;
      if(editor&&d.legacy) {
        for(const [name,v] of Object.entries(editor.values||{})){
          const input=Array.from(body.querySelectorAll('.fc-base-form [name]')).find(el=>el.name===name);
          if(input){if(input.type==='checkbox')input.checked=v;else input.value=v;}
        }
        previewBasis();
      }
      const next=['Далее · Программы','Далее · Предпросмотр','Далее · Недели и нагрузка'][d.step];
      const launch=d.editing&&d.legacy?.status!=='draft'?'Применить изменения':'Запустить цикл';
      const primary=form||editor?'':d.step!==3?btn(next,'forward','',true):view.canLaunch?btn(launch,'launch','',true):'';
      footer.innerHTML = `<div class="cb-step-actions">${primary}<div class="cb-step-aux">` +
        (form?btn('Отменить правку','cancel-form'):undoDraft?btn('Отменить последнее','undo'):'') +
        (d.editing&&!form&&!editor?btn('Отмена','cancel-edit'):'')+
        btn('Сохранить черновик','draft','',!primary&&!form&&!editor)+'</div></div>';
    } catch (error) {
      body.innerHTML = step+btn('Вернуться','previous');
      actionError(error);
    }
  }

  function weekNumber(c,i) {
    const w=c.weeks[i];
    return `Блок ${w.block} из ${Math.max(...c.weeks.map(v=>v.block))} · ${localLabel(w)} ${w.local} из ${w.size} · Общая неделя ${i+1} из ${c.weeks.length}`;
  }
  function loadRow(row) {
    const hold=row.unit==='seconds';
    const quantity=hold?rangeLabel(row.seconds,row.longest)+' с':rangeLabel(row.reps,row.upper);
    const percent=row.percent!=null&&row.basis?format(row.percent)+'% от '+(row.basis.type==='trainingMax'?'ТМ':fromLabel(row.basis.type)):'';
    const origins=Object.entries(row.origins||{}).filter(([k])=>['percent','sets','reps','seconds','weight','tempo'].includes(k)
      &&(k!=='percent'||row.basis)&&(k!=='seconds'||hold)&&(k!=='reps'||!hold)&&(k!=='tempo'||row.motion==='eccentric'))
      .map(([k,v])=>captions[k]+' — '+v).join(' · ');
    return `<details class="gs-exercise fc-load" data-load="${esc(row.rowId||row.id)}"><summary>${movementIcon(row)}
      <span><b>${esc(row.name)}</b><span class="gs-reps">${esc(rangeLabel(row.sets,row.holdsMax))} × ${esc(quantity)} · <strong>${esc(weightText(row.weight))}</strong></span>
      ${percent?'<small>'+esc(percent)+'</small>':''}</span>${icon('chevron')}</summary>
      <p class="fc-muted" data-load-summary>${esc(detailLoad(row))}</p>${origins?note(origins):''}</details>`;
  }
  // All saved plans, previews and built-in blocks use the same day and week surfaces.
  function dayPanel(day,detail,loads,actions,tag=''){
    return card(`<div class="gs-day"><div class="fc-day-title">${icon('workout')}<div><h3>${esc(day.name)}</h3>
      <small>${esc(detail)}</small></div>${tag?'<span class="fc-tag">'+esc(tag)+'</span>':''}</div>
      ${loads.map(loadRow).join('')}${actions}</div>`);
  }
  function scheduleView(c,index,{summary,period,settings,nav,action,days,extra='',stats=weekStats(c)}) {
    heading.textContent=c.name;
    const date=c.competition||c.config?.eventDate;
    const kind=visualKind(c,index);
    body.innerHTML='<div class="cb-overview-hero">'+statusHeader(summary,period,settings)+
      (date?note('Соревнования · '+dateText(date)):'')+'</div>'+
      (nav||personalNav(c,index,stats))+weekHead(index,kind,action)+weekInfo(c,index,stats[index])+
      (days||note('В эту неделю нет занятий.'))+extra;
  }
  function dataCard(c,s,main=false,readonly=false) {
    const info=s.snapshot||M.snapshot(c,s);
    const attrs='data-session="'+esc(s.key)+'"';
    const title={pending:'По плану',started:'В процессе',done:'Завершено',skipped:'Пропущено'};
    const start=s.state==='started'?'Продолжить тренировку':'Начать тренировку';
    const available=c.status==='active'&&['pending','started'].includes(s.state);
    const actions=readonly?'':panel(s.workout?journalButton(s.workout):available?
      button(start,'session-start',attrs,main):'',s.locked||s.snapshot||c.status==='draft'?'':s.state==='skipped'?
      button('Вернуть','session-unskip',attrs):
      '<details class="gs-day-actions"><summary>Действия с занятием</summary>'+panel(button('Перенести','session-move',attrs),button('Пропустить','session-skip',attrs))+'</details>');
    const detail=[M.weekdays[(M.dayNumber(s.date)+3)%7],dateText(s.date),programName(c,s.day)].filter(Boolean).join(' · ');
    return dayPanel(s.day,detail,info.rows,actions,readonly?'':title[s.state]);
  }
  function groupWeeks(plan) {
    const groups = new Map();
    const classic = plan.version === 1;
    let classicBlock = 1;
    let previousKind;
    for (const [index, week] of plan.weeks.entries()) {
      const kind = classic ? M.weekKind(plan,index) : week.kind;
      const prep = kind === 'taper' && plan.config?.strengthBlock!==3;
      if (classic && previousKind === 'deload' && kind !== 'deload' && !prep) classicBlock++;
      const block = classic ? classicBlock : week.block;
      const key = prep ? 'taper' : String(block);
      if (!groups.has(key)) {
        const name = prep ? 'Подводка' : plan.config?.mode === 'single' ? 'Одиночный блок' : `Блок ${block}`;
        groups.set(key, { key, name, weeks:[] });
      }
      groups.get(key).weeks.push(index);
      previousKind = kind;
    }
    return [...groups.values()];
  }

  function weekTemplate(c,index) {
    const w=c.weeks[index];
    if (c.version===2) return {kind:w.kind,...effective(c,w)};
    const weeks=c.weeks.slice();
    weeks[index]={...w,loads:{},manualWeights:{},excluded:{}};
    const template={...c,weeks};
    const values=rows(c).filter(row=>row.selected).map(row=>M.plannedLoad(template,index,row));
    const percentages=values.map(p=>p.percent).filter(Number.isFinite);
    const common=key=>{
      const options=new Set(values.map(p=>p[key]).filter(Number.isFinite));
      return options.size===1?[...options][0]:null;
    };
    return {kind:M.weekKind(c,index),percent:percentages.length?Math.min(...percentages):null,
      high:percentages.length?Math.max(...percentages):null,sets:common('sets'),reps:common('reps'),
      seconds:common('seconds'),notes:w.common?.notes};
  }
  function graphWeeks(cycle) {
    return cycle.weeks.map((_,index)=>weekTemplate(cycle,index));
  }

  const plannedPercent = (lower, upper) =>
    `${format(lower)}${upper != null && upper !== lower ? '–'+format(upper) : ''}%`;
  // A range can break between its endpoints. Keep each number and its percent sign together.
  const percentMarkup = (lower, upper) => upper == null || upper === lower
    ? `<span class="cb-percent-piece">${esc(format(lower))}%</span>`
    : `<span class="cb-percent-piece">${esc(format(lower))}–</span><wbr><span class="cb-percent-piece">${esc(format(upper))}%</span>`;
  const weekStart = (c, index) => M.addDays(c.start, index * 7);
  const weekEnd = (c, index) => {
    const first = weekStart(c,index);
    return M.addDays(first,Math.min(6,M.dayNumber(M.endDate(c))-M.dayNumber(first)));
  };
  const dateShort = value => dateText(value).slice(0,5);
  const longDate = new Intl.DateTimeFormat('ru-RU', { day:'numeric', month:'long', year:'numeric', timeZone:'UTC' });
  const calendarLabel = value => longDate.format(new Date(value+'T00:00:00Z')).replace(/\sг\.$/u,'');
  const weeksWord = new Intl.PluralRules('ru-RU');
  const weekNoun = count => ({one:'неделя',few:'недели',many:'недель',other:'недели'})[weeksWord.select(count)];

  function blockGraph(c, weeks, group, current, completed) {
    const first = group.weeks[0];
    const last = group.weeks.at(-1);
    const hasGap = group.weeks.some((index, pos) => index !== first + pos);
    const wide = group.weeks.some(index=>{
      const {percent,high} = weeks[index];
      return percent !== null && plannedPercent(percent,high).length>7;
    });
    const interval = hasGap ? group.weeks.map(index => dateShort(weekStart(c,index))).join(' · ')
      : `${dateShort(weekStart(c,first))} – ${dateShort(weekEnd(c,last))}`;
    return `<section class="cb-block">
      <div class="cb-block-heading"><h3>${esc(group.name)}</h3><span>${interval}</span></div>
      <div class="cb-bars${wide?' cb-decimal-bars':''}">
        ${group.weeks.map(index => {
          const {kind,percent,high} = weeks[index];
          const isRest = kind === 'rest';
          const value = isRest ? 'Отдых' : percent === null ? 'По весу' : plannedPercent(percent,high);
          // The bar marks the lower endpoint of the weekly template, never a set result.
          const style = ['rest','taper','deload'].includes(kind) ? kind
            : kind === 'heavy' || percent >= 80 ? 'heavy' : percent >= 70 ? 'strong' : 'work';
          const done = completed.has(index);
          const aria = `Неделя ${index+1} · ${M.phases[kind]} · ${value}${done?' · выполнена':''}`;
          return `<button type="button" class="cb-bar ${style}" data-cb="jump" data-value="${index}"
            aria-label="${esc(aria)}" ${current===index?'aria-current="date"':''}>
            <span class="cb-bar-value">${isRest?'Отдых':percent===null?'кг':percentMarkup(percent,high)}</span>
            <span class="cb-bar-track"><span style="--load-level:${isRest ? 9 : (percent ?? 0)}%"></span></span>
            <span class="cb-bar-index">${index+1}${done?'<span class="cb-done" aria-hidden="true">✓</span>':''}</span>
          </button>`;
        }).join('')}
      </div>
    </section>`;
  }

  function overview(c, draftData=null) {
    const draft=c.status==='draft'||!!draftData;
    const all=sessions(c), next=nextSession(c);
    const current=Math.floor((M.dayNumber(today())-M.dayNumber(c.start))/7);
    view.index??=draft?c.week:next?.week??(c.weeks[current]?current:0);
    if(!c.weeks[view.index])view.index=0;
    const i=view.index,items=all.filter(s=>s.week===i);
    const completed=new Set(all.filter(s=>s.state==='done').map(s=>s.week)
      .filter(n=>all.every(s=>s.week!==n||s.state==='done')));
    const weeks=graphWeeks(c);
    const summary=(draft?'Черновик':cycleStatus(c))+' · '+c.weeks.length+' '+weekNoun(c.weeks.length);
    const preferred=items.find(s=>s.state==='started')||items.find(s=>s.state==='pending');
    const config=(c.version===1?panel(button('Стартовые замеры','classic-bases'),button('Упражнения цикла','classic-rows')):
      panel(btn('Повторить неделю','repeat-week',i),btn('Пропустить неделю','skip-week',i),
        c.status!=='finished'?btn(c.status==='paused'?'Возобновить':'Приостановить','pause'):'',
        c.status!=='finished'?btn('Завершить досрочно','end'):''))+
      panel(btn('Создать копию','clone'),btn('Прогресс','stats'));
    const control=draftData?button('Изменить нагрузку','draft-load'):btn('Изменить нагрузку','plan',i);
    scheduleView(c,i,{summary,period:dateText(c.start)+' – '+dateText(M.endDate(c)),settings:draftData?'draft-settings':'edit',
      action:control,days:items.map(s=>dataCard(c,s,preferred===s,draft)).join(''),
      extra:(draftData?'':'<details class="cb-advanced"><summary>Управление циклом</summary>'+config+'</details>')+
      '<details class="cb-chart-panel"><summary>График нагрузки</summary>'+
      note(c.version===1?'% по шаблону · диапазон по упражнениям':'% по шаблону недели')+
      groupWeeks(c).map(group=>blockGraph(c,weeks,group,current,completed)).join('')+'</details>'});
    footer.innerHTML=draft?button('Продолжить настройку',draftData?'continue-builder':'continue-v1','',true):'';
  }
  function weekOptions(c,i){
    const choices=c.weeks.map((_,n)=>n===i?'':option(n,false,'Неделя '+(n+1))).join('');
    return '<details class="cb-advanced gs-week-tools"'+(view.d.weekAdvanced?' open':'')+'><summary>'+icon('settings')+' Действия недели</summary>'+
      (choices?'<label class="fc-field"><span>Скопировать настройки в</span><select name="copy-to">'+choices+'</select></label>'+
        button('Копировать','copy-week'):'')+'</details>';
  }
  function weekDetails(c) {
    const index=view.index,week=c.weeks[index];
    const items=sessions(c).filter(item=>item.week===index);
    heading.textContent='Неделя '+(index+1);
    body.innerHTML=card('<h2>'+esc(phaseNames[visualKind(c,index)])+'</h2>'+
      note(dateText(weekStart(c,index))+' — '+dateText(weekEnd(c,index)))+
      (c.version===2&&!eventName(week)&&week.kind!=='rest'?note(weekNumber(c,index))+
        note(labelPlan(effective(c,week))+' · Шаблон недели. Индивидуальная нагрузка указана по упражнениям.'):'') )+
      (items.length?items.map(s=>dataCard(c,s,false,!!view.d)).join(''):note('В эту неделю нет занятий.'));
    footer.innerHTML=view.d?button('Изменить нагрузку','draft-load','',true):btn('Изменить нагрузку','plan',index,true);
  }

  function summarize(w) {
    const sets=w.sets.filter(s=>s.done!==false);
    const volume=sets.filter(s=>s.unit!=='seconds' && s.motion!=='eccentric' && s.motion!=='band' && s.motion!=='body').reduce((n,s)=>n+s.weight*s.reps,0);
    const seconds=sets.reduce((n,s)=>n+(s.unit==='seconds'?s.seconds:0),0);
    return {volume,seconds,count:sets.length};
  }
  function journalExtras(w,c) {
    const snap=w.trainingCycle;
    if (snap.version!==2) return '';
    const sums=summarize(w);
    const previous=state.workouts.filter(x=>x.start<w.start && x.trainingCycle?.cycleId===snap.cycleId);
    return card(`<h3>Выполнено ${sums.count} из ${snap.rows.reduce((n,r)=>n+r.sets,0)} подходов</h3>`+
      note(`Динамика ${format(sums.volume)} кг · статика ${sums.seconds} с`)+
      snap.rows.map(p=>{
        const set=w.sets.find(s=>s.cycleRowId===p.rowId), old=previous.find(x=>x.trainingCycle.rows.some(r=>r.key===p.key && r.motion===p.motion && r.side===p.side));
        const oldId=old?.trainingCycle.rows.find(r=>r.key===p.key)?.rowId;
        const prior=old?.sets.find(s=>s.cycleRowId===oldId);
        return note(p.name+' · первый подход · '+(!set?'пропущен':(p.weight==null?'без планового веса':'от плана '+format(set.weight-p.weight)+' кг')+
          (prior?' · от прошлого '+format(set.weight-prior.weight)+' кг':'')));
      }).join('')+
      select('Восстановление','recovery',w.recovery||'',{'':'Без отметки',good:'Хорошее',poor:'Плохое',pain:'Боль'})+
      (c?.config.progression==='results'?suggestions(c,snap.block):''));
  }
  function suggestions(c,block) {
    return rows(c).map(row=>{
      const advice=M.feedback(c,state.workouts,row,block);
      if (!advice) return '';
      return note(row.name+' · '+advice.message)+(advice.value && c.weeks.some(w=>w.block===block+1) &&
        !row.spec.history.some(b=>b.side===row.spec.side && b.block>block)?
        btn(`Проверить ${advice.before} → ${advice.value} кг · блок ${block+1}`,'suggest',JSON.stringify([row.key,block])):'');
    }).join('');
  }
  function progressScreen(c) {
    const all=sessions(c), done=all.filter(s=>s.workout);
    heading.textContent='Прогресс';
    const result = `<h3>${done.length} из ${all.length} · ${Math.round(100*done.length/Math.max(1,all.length))}%</h3>` +
      note('Пропуски · '+all.filter(s=>s.state==='skipped').length);
    if (c.version === 1) {
      body.innerHTML = card(result) + (done.length ? done.slice().reverse().map(s =>
        card(`<h3>${esc(s.day.name)} · ${dateText(s.date)}</h3>` + journalButton(s.workout))).join('')
        : note('Первые результаты появятся после завершения тренировки.'));
      return;
    }
    const grouped=c.weeks.map((_,i)=>done.filter(s=>s.week===i).map(s=>summarize(s.workout)));
    const totals=(list,k)=>list.length?list.reduce((n,x)=>n+x[k],0):null;
    body.innerHTML=card(result+charts(c)+
      chart('Факт · тоннаж динамики',grouped.map(g=>totals(g,'volume')),'кг')+
      chart('Факт · удержания',grouped.map(g=>totals(g,'seconds')),'с'))+
      [...new Set(c.weeks.map(w=>w.block))].map(b=>{
        const list=done.filter(s=>s.snapshot.block===b), data=list.map(s=>summarize(s.workout));
        return card(`<h3>Блок ${b} · ${list.length} занятий</h3>`+
          note(`${format(totals(data,'volume')||0)} кг · ${totals(data,'seconds')||0} с`)+
          list.map(s=>{
            const w=s.workout,date=w.date.slice(0,10),weight=state.weights.find(a=>a.date?.slice(0,10)===date)?.weight;
            const cal=state.foods.filter(v=>v.date?.slice(0,10)===date).reduce((n,v)=>n+Number(v.cal||0),0);
            return note([dateText(date),({pain:'Боль',poor:'Плохое восстановление',good:'Восстановился'})[w.recovery],w.note,
              weight?weight+' кг массы':'',cal?format(cal)+' ккал':''].filter(Boolean).join(' · '))+
              w.trainingCycle.rows.map(p=>note(p.name+' · '+w.sets.filter(set=>set.cycleRowId===p.rowId)
                .map(set=>weightText(set.weight)+' × '+durationText(set)).join(', '))).join('')+journalButton(w);
          }).join('')+(c.config.progression==='results'?suggestions(c,b):''));
      }).join('')+card('<h3>Контрольные результаты</h3>'+rows(c).filter(r=>r.spec.history.length).map(r=>note(r.name+' · '+
        r.spec.history.map(b=>`${dateText(b.date)} · ${sides[b.side]} · ${labels[b.type]} ${b.value} кг ${b.seconds?b.seconds+' с':''}`).join(' → '))).join(''));
  }
  function getParams(f) {
    const p={};
    for (const [k,v] of Object.entries(f.params)) {
      if (v==='' || v==null) continue;
      p[k]=k==='notes'?v:M.num(v,...M.fields[k]);
    }
    if (!M.validParams(p)) throw Error('Проверь диапазоны, подходы и повторы.');
    return p;
  }
  function changeLength(d,index,remove,added) {
    if (index>d.weeks.length) throw Error('Сначала продли цикл до будущей недели.');
    const n=d.weeks.length-remove+added.length;
    if (n<1 || n>52 || d.cfg.mode==='meet') throw Error('Для смены длительности проверь даты, подводку и лимит 52 недели на первом шаге.');
    if (d.editing && M.addDays(d.cfg.start,index*7)<today()) throw Error('Менять длину можно только для будущих недель.');
    d.weeks.splice(index,remove,...structuredClone(added));
    d.weekIndex = activeWeek(d);
    // Structural edits are an explicit manual allocation of any remainder.
    d.cfg.end=d.end=M.addDays(d.cfg.start,n*7-1);
    d.cfg.tail='manual';
    d.geometry=geometry(d);
    for (const week of d.weeks) {
      const group=d.weeks.filter(w=>w.block===week.block && w.slot[0]===week.slot[0]);
      week.local=group.indexOf(week)+1;week.size=group.length;
    }
  }
  function saveLoadTemplate(d,weeks=d.weeks) {
    const name=prompt('Имя нового шаблона',d.cfg.name);
    if (!name?.trim()) return false;
    const template={id:uid(),name:name.trim().slice(0,100),weeks:weeks.map(w=>({...w,plan:effective(d,w),overrides:{},rules:{}}))};
    const next={...state,cycleTemplates:[template,...state.cycleTemplates||[]]};
    M.validateArchive(next);
    return commit(next);
  }
  function readProfile(f) {
    const s=f.spec;
    s.manual=f.manual===''?null:M.num(f.manual,.001,1500);
    s.step=M.num(f.increment,.01,100);
    if ((s.manual==null && f.manual!=='') || !M.validSpec(s)) throw Error('Проверь вес и шаг.');
    return s;
  }
  function addMeasurement(d,f) {
    const hold=f.spec.motion==='hold';
    const base=hold?M.holdBasis('known',f.measured,f.kg,f.duration):
      f.method==='estimatedOneRM'?M.basisFromSet('measurement',f.measured,f.kg,f.count,window.ForgeCycleWorkout.estimate):
        {type:f.method,date:f.measured,source:'known',value:M.num(f.kg,.001,1500)};
    const block=M.num(f.since,1,Math.max(...d.weeks.map(w=>w.block)),true);
    if (!base || !block || !M.validBasis(base) || f.measured>today() || (!hold && f.method==='estimatedOneRM' && base.reps<2))
      throw Error('Проверь дату замера, положительный вес, блок и повторы или время.');
    f.spec.history.push({...base,block,side:f.spec.side,gear:f.gear||'',technique:f.technique||''});
    f.kg='';f.count='';f.duration='';
  }
  function navigationAction(act,value) {
    const c=cycleById(view?.id || (view?.workoutId && findWorkout(view.workoutId)?.trainingCycle?.cycleId));
    const backTo=()=>show({type:'cycle',id:c.id});
    switch(act) {
      case 'resume':return editDraft(view.saved||loadDraft(),view.returnTo);
      case 'fresh': {
        dropDraft(view.cycleId);
        const original=cycleById(view.cycleId),dest=view.returnTo,index=view.weekIndex,step=view.step;
        if(!original)return close();
        view=dest||{type:'cycle',id:original.id,index};
        return fromCycle(original,false,step,index);
      }
      case 'keep':saveExit(true);return;
      case 'discard':saveExit(false);return;
      case 'jump': return show({type:'week',id:c?.id,index:+value,d:view.d,returnTo:view,returnScroll:pos()});
      case 'stats':return show({type:'stats',id:c.id,returnTo:view});
      case 'plan':return fromCycle(c,false,1,Number(value)||0);
      case 'edit':return fromCycle(c,false,0,view.index??0);
      case 'clone':return fromCycle(c,true);
      case 'pause':case 'end':
        if (act==='end' && !confirm('Завершить цикл? История сохранится.')) return;
        if (put({...c,status:act==='end'?'finished':c.status==='paused'?'active':'paused'})) backTo();return;
      case 'skip-week': {
        const skip=sessions(c).filter(s=>s.week===+value && s.state==='pending' && !s.locked);
        if (!skip.length || !confirm('Пропустить занятия · '+skip.map(s=>dateText(s.date)).join(', ')+'?')) return;
        const next=structuredClone(c);
        for (const s of skip) next.schedule[s.key]={...next.schedule[s.key],skipped:true};
        if (put(next)) renderAt();return;
      }
      case 'repeat-week': {
        if (c.competition) throw Error('При фиксированном старте скопируй нагрузку через «Действия недели».');
        fromCycle(c,false,1);
        if (view.type!=='builder') return;
        const d=view.d;
        changeLength(d,Math.max(+value+1,Math.ceil((M.dayNumber(today())-M.dayNumber(c.start))/7)),0,[{...c.weeks[+value],slot:'u'+uid()}]);
        return refreshDraft();
      }
      case 'suggest': {
        const [key,block]=JSON.parse(value),row=rows(c).find(r=>r.key===key);
        const suggestion=M.feedback(c,state.workouts,row,block);
        if (!suggestion?.value) return;
        fromCycle(c,false,3);
        if (view.type!=='builder') return;
        view.d.profiles[key].history.push({block:block+1,side:row.spec.side,date:today(),type:'trainingMax',value:suggestion.value,source:'known',technique:'По двум тренировкам'});
        return refreshDraft();
      }
      default:return editAction(act,value);
    }
  }
  function saveExit(keep) {
    const builder=view?.d?view:view.returnTo;
    const d=builder.d;
    const original=d.editing && cycleById(d.id);
    if (!keep)dropDraft(d.id);
    if (original) {
      const index=original.weeks[d.weekIndex]?d.weekIndex:original.week;
      remember(original.id);rememberWeek(original.id,index);
      renderStrength();
      return show({type:'cycle',id:original.id,index});
    }
    if(!keep&&builder.originView?.type==='strength')return showStrength(builder.originView.block,builder.originView.index);
    close();renderAll();
  }
  function finishDraft(d) {
    flushWeeks(d);
    const c=candidate(d);
    const alerts=warnings(c,sessions(c));
    if (d.legacy && alerts.length)throw Error(alerts.join(' · '));
    if (!sessions(c).length)throw Error('Для выбранных дат нет занятий.');
    const old=cycleById(c.id);
    if(old&&!d.editing)throw Error('Такой идентификатор уже существует.');
    const retiring=d.replaceStrength && pl().active && pl().cycle===d.cfg.strengthBlock;
    const confirmation=old?.status==='active' || old?.status==='paused' || old?.status==='finished'?
      'Применить изменения только к будущим занятиям?':'Запустить цикл с указанными настройками?';
    if(!confirm([confirmation,...alerts,...(retiring?['Дальнейшие занятия будут в личном цикле. Результаты силовой подготовки сохранятся.']:[])].join('\n')))return;
    if(old){
      const removed=rows(old).filter(r=>!rows(c).some(n=>(n.key||n.id)===(r.key||r.id)));
      if(removed.length && !confirm('В новом плане отсутствуют упражнения · '+removed.map(r=>r.name).join(', ')+'. Сохранить замену программы?'))return;
      // ForgeDiaryStorage protects outgoing plans, including imports.
    }
    if(c.status==='draft')c.status='active';
    if (!M.validCycle(c))throw Error('Проверь данные программы и план.');
    const list=cycles().slice();
    if(old)list[list.findIndex(v=>v.id===c.id)]=c;else list.unshift(c);
    // Materialize the template's program only at launch, in the same journal write.
    const programs=(state.programs||[]).slice();
    for(const source of d.sources||[])if(source.id==='strength-'+d.id&&d.programs.includes(source.id)&&!programs.some(p=>p.id===source.id)){
      programs.push({...source,days:source.days.map(day=>({...day,exercises:day.exercises.map(r=>r.name)}))});
    }
    if(!commit({...state,programs,trainingCycles:list,...(retiring?{strength:{...state.strength,active:false}}:{})}))return;
    // A successful plan commit is independent of cleanup in the two draft slots.
    try { dropDraft(d.id); }
    catch { toast('План сохранён. Не удалось убрать черновик.'); }
    remember(c.id);rememberWeek(c.id,activeWeek(d));renderStrength();
    window.ForgeCycleWorkout.repaintProgram();
    show({type:'cycle',id:c.id,index:activeWeek(d)});
  }
  function continueWithProgram(id,program){
    const d=drafts().find(d=>d.id===id);
    if(!d)return false;
    if(program?.days?.some(day=>day.exercises?.length) && !d.programs.includes(program.id)){
      if(d.legacy)Studio.addLegacyProgram(d,program);
      d.programs.push(program.id);
    }
    showPage('cycles');
    editDraft(d);
    return true;
  }
  function editAction(act,value) {
    const d = view.d;
    const f = d.form;
    const i = activeWeek(d);
    const w = d.weeks[i];
    const checkpoint=()=>{undoDraft=structuredClone(d);delete undoDraft.form;};
    switch(act) {
      case 'previous':return builderBack();
      case 'classic':d.step=2;if(!syncCalendar(d))return;break;
      case 'new-program':{
        saveDraft();close();renderAll();
        return ForgeProgramWizard.open(d.id);
      }
      case 'cancel-edit':if(confirm('Отменить правки и вернуться к сохранённому циклу?'))saveExit(false);return;
      case 'reset-row':{
        checkpoint();const row=rows(editorCycle(d)).find(r=>r.id===value);
        Studio.resetRow(w,row);break;
      }
      case 'length':d.cfg.work=+value;d.cfg.end='';break;
      case 'draft':saveDraft(false);return saveExit(true);
      case 'forward':
        if(d.step===0&&!syncCalendar(d))return;
        if(d.step===2)candidate(d);
        if(d.step===1){
          const invalid=body.querySelector('[data-load-field]:invalid');
          if(invalid){invalid.reportValidity();return;}
          flushWeeks(d);candidate(d);
        }
        d.step=Studio.order[position(d)+1];break;
      case 'undo':view.d=undoDraft;undoDraft=null;break;
      case 'cancel-form':delete d.form;break;
      case 'arm':case 'holds':case 'apply-template': {
        const source=state.cycleTemplates?.find(t=>t.id===getInput('library'));
        flushWeeks(d);
        if (!confirm('Заменить общую схему? Индивидуальные настройки сохранятся.')) return;
        checkpoint();
        d.weeks=d.weeks.map((week,j)=>{
          if (pastWeek(d,j)) return week;
          if (act==='apply-template' && week.kind!=='taper') {
            const base=source.weeks[j%source.weeks.length];
            return {...week,kind:base.kind,name:base.name,plan:structuredClone(base.plan),overrides:{}};
          }
          if (week.kind==='taper'||week.kind==='rest') return week;
          const slot=week.kind==='deload'?7:week.local-1;
          if (slot>7) return week;
          const {holds,holdsMax,seconds,longest,...dynamic}=M.armPlan(slot);
          const patch=act==='arm'?dynamic:holds?{holds,holdsMax,seconds,longest}:{};
          return {...week,plan:{...week.plan,...patch},overrides:Object.fromEntries(Object.entries(week.overrides).filter(([k])=>!(k in patch)))};
        });break;
      }
      case 'week': {
        const invalid=body.querySelector('[data-load-field]:invalid');
        if(invalid){invalid.reportValidity();return;}
        d.weekIndex=+value;
        refreshDraft(pos());
        body.querySelector(`.cb-week[data-value="${d.weekIndex}"]`)?.focus({preventScroll:true});
        return;
      }
      case 'apply-week':
      case 'copy-many':
      case 'reset-week': {
        if (pastWeek(d,i)) return;
        const pending = weekChanges(d,i);
        const scope = pending.scope;
        const changed = act==='reset-week' ? {...shownWeek(d,i),overrides:{}}
          : changedWeek(d,i);
        const {kind,name,overrides} = changed;
        const change = {kind,name,overrides};
        if (scope==='source' && act==='apply-week') {
          if (!saveLoadTemplate(d,M.applyWeek(d.weeks,i,change))) return;
          delete d.weekEdits[i];
          break;
        }
        let targets = [];
        if (act==='copy-many') {
          targets = String(pending.targets||'').split(',').map(text=>M.num(text.trim(),1,d.weeks.length,true));
          if (targets.includes(null)) throw Error('Укажи номера недель через запятую.');
        }
        checkpoint();
        if (act==='reset-week') delete d.weekEdits[i];
        flushWeeks(d);
        if (act==='copy-many') {
          for (const n of targets) if (!pastWeek(d,n-1)) {
            const source=d.weeks[i];
            d.weeks[n-1]=Studio.copyLoad(source,d.weeks[n-1]);
          }
        } else if (scope==='block' && act==='apply-week') {
          const patch = Object.fromEntries(Object.keys(pending.params).filter(key=>overrides[key]!=null)
            .map(key=>[key,overrides[key]]));
          d.blocks[w.block] = {...d.blocks[w.block],...patch};
        } else {
          const firstEditable = d.weeks.findIndex((_,index)=>!pastWeek(d,index));
          if(scope==='future' && act==='apply-week'){
            // Repeat only fields edited here. Each target retains its comment and unrelated settings.
            for(let j=i+1;j<d.weeks.length;j++) {
              const target=d.weeks[j];
              if(target.slot!==w.slot||pastWeek(d,j))continue;
              if(pending.phase)target.kind=kind;
              if(pending.title!=null)target.name=name;
              for (const key of Object.keys(pending.params)){
                if(overrides[key]==null)delete target.overrides[key];
                else target.overrides[key]=overrides[key];
                if(['percent','sets'].includes(key))Studio.flag(target,'shareWithHolds',key,overrides[key]!=null);
                for(const [top,low] of Object.entries(upperBounds))if(low===key&&overrides[top]==null)delete target.overrides[top];
              }
            }
          } else d.weeks = M.applyWeek(d.weeks,i,change,'week',firstEditable);
        }
        d.weekAdvanced = false;
        break;
      }
      case 'up':case 'down': {
        const j=i+(act==='up'?-1:1);
        if (!d.weeks[j] || pastWeek(d,i) || pastWeek(d,j)) return;
        checkpoint();
        flushWeeks(d);
        const swap=(a,b)=>({...a,kind:b.kind,name:b.name,plan:b.plan,rules:b.rules,overrides:b.overrides,event:b.event});
        const source=d.weeks[i];
        d.weeks[i]=swap(source,d.weeks[j]);d.weeks[j]=swap(d.weeks[j],source);
        d.weekIndex=j;
        delete d.form;break;
      }
      case 'duplicate':case 'remove':case 'append':case 'deload':case 'copy-block': {
        checkpoint();
        flushWeeks(d);
        if (act==='remove') changeLength(d,i,1,[]);
        else if (act==='duplicate') changeLength(d,i+1,0,[{...d.weeks[i],slot:'u'+uid()}]);
        else if (act==='copy-block') {
          const max=Math.max(...d.weeks.map(v=>v.block));
          const n=M.num(prompt('Какой блок скопировать?',1),1,max,true);
          if (!n) return;
          const list=d.weeks.filter(v=>v.block===n).map(v=>({...v,block:max+1}));
          changeLength(d,d.weeks.length,0,list);
          if (d.blocks[n]) d.blocks[max+1]=structuredClone(d.blocks[n]);
        } else changeLength(d,d.weeks.length,0,[{...d.weeks.at(-1),slot:'u'+uid(),name:'',kind:act==='deload'?'deload':'work',
          plan:act==='deload'?M.armPlan(7):d.weeks.at(-1).plan,rules:{},overrides:{}}]);
        delete d.form;break;
      }
      case 'save-template': flushWeeks(d); if (saveLoadTemplate(d)) toast('Шаблон сохранён');break;
      case 'extra-day': {
        const c=M.buildCycle(selected(d),d),day=c.days.find(d=>d.key===value);
        if (!day || c.days.length>=M.limits.days || rows(c).length+day.rows.length>M.limits.rows) throw Error('Максимум 28 занятий и 160 упражнений в неделю.');
        checkpoint();
        d.extraDays??={};
        const weekday=(day.weekday+3)%7;
        (d.extraDays[value]??=[]).push({id:uid(),weekday});
        break;
      }
      case 'remove-day': {
        checkpoint();
        const key=value.split('@')[0];
        d.extraDays[key]=d.extraDays[key].filter(slot=>key+'@'+slot.id!==value);
        break;
      }
      case 'profile': {
        const row=rows(M.buildCycle(selected(d),d)).find(r=>r.key===value);
        const spec=row.spec;
        d.form={type:'profile',name:row.name,spec,key:value,increment:spec.step,manual:spec.manual??'',measured:today(),since:1,method:'oneRM'};
        break;
      }
      case 'prior':{
        const base=JSON.parse(value);
        f.spec.history.push({...base,block:M.num(f.since,1,52,true)??1});break;
      }
      case 'measure':addMeasurement(d,f);break;
      case 'save-profile':case 'exercise-rule':
        if (f.kg) throw Error('Сначала нажми «Добавить замер» или очисти вес замера.');
        checkpoint();d.profiles[f.key]=readProfile(f);
        d.form=act==='save-profile'?null:{type:'rule',scope:'exercise',focus:'all',name:f.name,key:f.key,params:{...f.spec.params}};
        break;
      case 'program-rule':d.form={type:'rule',scope:'program',focus:'all',name:'Нагрузка программы',key:value,params:{...d.programLoads[value]}};break;
      case 'apply-rule':case 'reset-rule':
        checkpoint();ruleTarget(d,f)[ruleKey(f)]=act==='apply-rule'?getParams(f):{};delete d.form;break;
      case 'launch':return finishDraft(d);
    }
    refreshDraft(d.step===1 && !['forward','undo'].includes(act) ? pos() : 0);
  }

  dialog.addEventListener('click', event => {
    const control = event.target.closest('[data-cb]');
    if (!control) return;
    try {
      navigationAction(control.dataset.cb,control.dataset.value);
    } catch (error) {
      actionError(error);
    }
  });

  body.addEventListener('toggle', event => {
    if (view?.type!=='builder' || !event.target.matches('.cb-advanced') || !event.target.isConnected) return;
    const d = view.d;
    const summary = event.target.querySelector('summary')?.textContent;
    const key = d.step===0 ? 'setupAdvanced' : summary==='Шаблоны и календарь' ? 'templateAdvanced' : 'weekAdvanced';
    if (Boolean(d[key]) === event.target.open) return;
    d[key] = event.target.open;
    try { saveDraft(); } catch (error) { actionError(error); }
  }, true);

  body.addEventListener('input', ({target}) => {
    if (view?.type!=='builder' || !target.name) return;
    const d = view.d;
    const form = d.form;
    const {name, value} = target;
    let redraw = false;
    try {
      if (target.closest('.fc-base-form')&&editor) {
        (editor.values??={})[name]=target.type==='checkbox'?target.checked:value;
        d.measurement=editor;
      } else if (target.matches('[data-load-field]')) {
        if(!setExerciseField(d,target))return;
      } else if(name==='exclude-percent'){
        const i=activeWeek(d),{current:{row}}=exerciseChoices(editorCycle(d),i,d);
        Studio.flag(d.weeks[i],'excluded',row.key||row.id,target.checked);
        redraw=true;
      } else if(name==='week-row'){
        d.exerciseId=value;
        redraw=true;
      } else if(name==='kind' && d.legacy){
        d.weeks[activeWeek(d)].kind=value||null;redraw=true;
      } else if(name.startsWith('compat-')&&d.legacy){
        const field=name.slice(7);
        if(field==='preset'){if(value)d.legacy.preset=value;else delete d.legacy.preset;}
        else d.compat[field]=field==='mode'?value:(value===''?null:Number(value));
      } else if (form) {
        if (target.hasAttribute('data-param')) form.params[name] = value;
        else if (['motion','side','round','pick','timed'].includes(name)) form.spec[name] = name==='timed' ? value==='true' : value;
        else if (name==='focus') {
          form.focus = value;
          form.params = {...ruleTarget(d,form)[ruleKey(form)]};
        } else form[name] = value;
        redraw = ['motion','method','side','focus'].includes(name);
      } else if (target.hasAttribute('data-week-input')) {
        weekChanges(d,activeWeek(d)).params[name.replace(/^common-/,'')] = value;
        updateWeekSummary(d);
        const card=body.querySelector('[data-row-calculation]')?.closest('.fc-card');
        if(card)card.outerHTML=exerciseEditor(d,activeWeek(d));
      } else if (target.hasAttribute('data-week-meta')) {
        const key = name.replace('week-','');
        weekChanges(d,activeWeek(d))[key]=value;
        updateWeekSummary(d);
        if(name==='week-phase')redraw=true;
      } else if (name==='load-block') {
        const group = groupWeeks({weeks:d.weeks,config:d.cfg}).find(item=>item.key===value);
        d.weekIndex = group.weeks[0];
        redraw = true;
      } else if (name==='preview-row') {
        d.previewRow = value;
        redraw = true;
      } else if (name==='example-kg') {
        d.exampleKg = value;
        updateWeekSummary(d);
      } else if (name==='program-v2') {
        if(d.legacy&&target.checked)Studio.addLegacyProgram(d,Studio.library(d,state.programs).get(value));
        d.programs = target.checked ? [...new Set([...d.programs,value])] : d.programs.filter(id=>id!==value);
        redraw = true;
      } else if (name==='weekday') {
        d.days[target.dataset.day] = +value;
      } else if (name==='repeat-mode') {
        d.autoRepeats = value==='auto';
        if (!d.autoRepeats) d.cfg.end = '';
        redraw = true;
      } else if (name==='repeat-taper') {
        d.repeatTaper = M.num(value,0,51,true);
        body.querySelector('[data-calendar]').textContent = calendarSummary(d);
      } else if (Object.hasOwn(d.cfg,name)) {
        d.cfg[name] = target.type==='number' ? M.num(value,0,52,true) : name==='rest' ? value==='true' : value;
        if(name==='work'&&d.cfg.mode==='single'&&d.cfg.end){
          d.cfg.end='';
          const input=body.querySelector('[name=end]');if(input){input.value='';input.dispatchEvent(new Event('change',{bubbles:true}));}
        }
        body.querySelector('[data-calendar]')?.replaceChildren(calendarSummary(d));
        redraw = name==='mode' || name==='rest';
      }
      saveDraft();
      if (redraw) {
        renderAt(pos());
        const replacement = [...body.querySelectorAll('input,select')].find(input=>input.name===name &&
          (name!=='program-v2' || input.value===value));
        replacement?.focus({preventScroll:true});
      }
    } catch (error) {
      actionError(error);
    }
  });

  function status(cycle) {
    if (cycle.status==='paused') return 'На паузе';
    if (cycle.status==='finished') return 'Завершён досрочно';
    const item = nextSession(cycle);
    return item ? 'Неделя ' + (item.week + 1) + ' из ' + cycle.weeks.length + ' · ' + item.date + ' · ' + item.day.name
      : 'Цикл завершён';
  }

  function programBlock(program, summaryOnly = false) {
    if (!program || program._new) return '';
    const cycle = linked(program.id)[0];
    if(!summaryOnly&&(linked(program.id).length>1||draftFor(program.id)))return card(button('Связанные циклы','open','data-program="'+esc(program.id)+'"'));
    if (summaryOnly) return cycle?.status === 'active' ? '<small class="fc-program-status">' + esc(status(cycle)) + '</small>' : '';
    const props = 'data-program="' + esc(program.id) + '"';
    if (!cycle) return program.days?.some(day => day.exercises?.length)
      ? card(button('Создать цикл', 'open', props, true)) : '';
    const nearest = cycle.status === 'active' && nextSession(cycle);
    return card('<strong>' + esc(cycle.status === 'draft' ? 'Черновик цикла' : status(cycle)) + '</strong>' +
      panel(nearest ? button('Начать тренировку', 'nearest', 'data-cycle="' + esc(cycle.id) + '"', true) : '',
        button(cycle.status === 'draft' ? 'Продолжить настройку' : 'Открыть цикл', 'open', props),
        cycle.status === 'active' && !nearest ? button('Создать цикл', 'new', props) : ''));
  }

  function openCycle(programId, newCycle = false) {
    if (window.ForgeNavigation?.allowCloseEditor() === false) return;
    if(!newCycle&&linked(programId).length+(draftFor(programId)?1:0)>1)return show({type:'linked',programId});
    if(!newCycle&&draftFor(programId))return draftOverview(draftFor(programId));
    const cycle = !newCycle && linked(programId)[0];
    if (!cycle) return newBuilder(programId);
    remember(cycle.id);
    openSaved(cycle);
  }

  // Armwrestling templates share the catalogue and editor with the other
  // programs. Materialise custom exercise IDs only after explicitly adding.
  const armPrograms=()=>ARM_PROGRAM_TEMPLATES.map((t,index)=>({
    id:t.id,index,name:t.name,arm:true,count:t.exercises.length
  }));
  function armProgram(index) {
    const template=ARM_PROGRAM_TEMPLATES[index];
    const rows=templateRows(template);
    const exercises=rows.map(row=>row.matched||row.name);
    const exerciseConfig=Object.fromEntries(rows.map((row,i)=>[exercises[i],
      {sets:null,weight:null,...(row.unit?{unit:'seconds',seconds:null}:{reps:null})}]));
    return {name:template.name,days:[{day:template.day,name:template.name,focus:'Армрестлинг',exercises,exerciseConfig}],
      progression:{enabled:false,step:2.5}};
  }
  function templateRows(template) {
    const catalog = new Map(forgeRefreshCatalog().map(entry => [forgeClean(entry.name), entry.name]));
    return template.exercises.map(row => ({ ...row,
      matched: catalog.get(forgeClean(row.name)) || catalog.get(forgeClean(row.catalogName || '')),
    }));
  }
  function existingCopy(id,revision){
    return state.programs.find(p=>p.templateSource===id && p.templateRevision===revision);
  }
  function renderTemplate(index) {
    const {id}=ARM_PROGRAM_TEMPLATES[index];
    const program=ForgeScreenLayout.program(id);
    heading.textContent=program.name;
    const previous=existingCopy(id,program.revision);
    const catalog=new Set(forgeRefreshCatalog().map(entry=>entry.name));
    body.innerHTML=program.days.map((d,i)=>card(
      '<h3>День '+(i+1)+' · '+esc(d.day||d.name)+'</h3><ol class="fc-facts">'+
      d.exercises.map(name=>'<li>'+esc(name)+
        (d.exerciseConfig?.[name]?.unit==='seconds'?' · удержание':'')+(!catalog.has(name)?' · своё упражнение':'')+'</li>').join('')+
      '</ol>')).join('')+note('Подходы, нагрузка и повторы или секунды задаются в программе либо в плане цикла.')+
      button(previous?'Открыть мою копию':'Добавить в мои программы','template-save','',true);
  }
  function saveTemplate(index,cycleId) {
    const {id}=ARM_PROGRAM_TEMPLATES[index];
    const draft=ForgeScreenLayout.program(id);
    const previous=existingCopy(id,draft.revision);
    if(previous){
      close();
      if(cycleId && continueWithProgram(cycleId,previous))return;
      return n8OpenProgram(previous.id);
    }
    const catalog=new Set(forgeRefreshCatalog().map(entry=>entry.name));
    const customExercises=state.customExercises.slice();
    const customExerciseDetails={...state.customExerciseDetails};
    for(const d of draft.days) {
      d.exerciseRefs=d.exercises.map((name,i)=>{
        if(!catalog.has(name) && !customExercises.includes(name)){
          customExercises.push(name);
          customExerciseDetails[name]={id:'custom-'+uid(),group:'Предплечья',equipment:'Другое'};
        }
        return {...d.exerciseRefs?.[i],exerciseId:customExerciseDetails[name]?.id || d.exerciseRefs?.[i]?.exerciseId || forgeExerciseId(name),sourceName:name};
      });
    }
    const program={id:uid(),name:draft.name,templateSource:id,...(draft.revision?{templateRevision:draft.revision}:{}),
      days:draft.days,progression:draft.progression};
    if (!commit({...state,customExercises,customExerciseDetails,programs:[...state.programs,program]}))return;
    window.ForgeAnalytics?.('program_created');
    close();
    if(cycleId && continueWithProgram(cycleId,program))return;
    n8OpenProgram(program.id);
  }
  const icons=['barbell','volume','medal','speed'].map(icon);
  const layers=icon('block');
  const draftFor=id=>drafts().find(d=>!d.archived&&d.programs?.includes(id));
  const linked=id=>cycles().filter(c=>!c.archived && M.includesProgram(c,id));
  const references=id=>cycles().filter(c=>M.includesProgram(c,id)).map(c=>(c.status==='draft'?'черновик ':'цикл ')+c.name)
    .concat(drafts().filter(d=>d.programs?.includes(id)).map(d=>'черновик '+d.cfg.name));
  const cycleStatus=c=>c.status==='draft'?'Черновик':c.status==='paused'?'На паузе':
    c.status==='finished'||!nextSession(c)?'Завершён':'Активен';
  function hubCard(name,dates,status,attrs,draft){
    return `<button class="fh-entry" ${attrs}>${attrs.includes('scratch')?icon('plus'):layers}<span><b>${esc(name)}</b>
      <small>${esc(dates)}</small><small>${esc(status)}</small>
      ${draft?'<strong>Продолжить настройку</strong>':''}</span>${icon('chevron')}</button>`;
  }
  function personalList(items,list){
    return items.map(c=>hubCard(c.name,dateText(c.start)+' – '+dateText(M.endDate(c)),
      c.weeks.length+' '+weekNoun(c.weeks.length)+' · '+cycleStatus(c),
      'data-fc="open-id" data-cycle="'+esc(c.id)+'"',c.status==='draft')).join('')+
      list.map(d=>hubCard(d.cfg.name||'Мой цикл',[d.cfg.start,d.cfg.end||d.end].filter(Boolean).map(dateText).join(' – '),
        (d.editing?'Черновик изменений':'Черновик')+' · этап '+(position(d)+1)+' из 4','data-fc="resume-card" data-draft="'+esc(d.id)+'"',true)).join('');
  }
  function templates(){
    const saved=state.cycleTemplates||[];
    return `<h2>Силовая подготовка</h2><div class="fh-blocks">
      ${PL_CYCLES.map((c,i)=>blockButton(c.name,i,'strength',pl().active&&pl().cycle===i,icons[i],c.weeks.length)).join('')}</div>
      ${saved.length?'<h2>Мои шаблоны</h2>'+saved.map(t=>hubCard(t.name,t.weeks.length+' '+weekNoun(t.weeks.length),'Шаблон нагрузки','data-fc="load-template" data-id="'+esc(t.id)+'"')).join(''):''}
      <details class="cb-advanced gs-more"><summary>Другие схемы нагрузки</summary>
      ${Object.entries(M.presets).map(([id,t])=>hubCard(t.label,t.description,'','data-fc="preset" data-id="'+id+'"')).join('')}</details>`;
  }
  function calendarBlock(){
    const s=pl();
    const active=s.active?hubCard(PL_CYCLES[s.cycle].name,PL_CYCLES[s.cycle].period,'Активен · неделя '+(s.week+1),'data-fc="strength" data-index="'+s.cycle+'"'):'';
    const items=library.hub(active,note('Здесь появятся твои циклы и черновики.'));
    return `<div class="fh-hub">${button(icon('plus')+' Создать цикл','new','',true)}
      <h2>Мои циклы</h2>${items}${templates()}</div>`;
  }
  function chooseStart(){
    heading.textContent='Создать цикл';
    body.innerHTML='<div class="gs-choice">'+hubCard('С нуля','Задай период, выбери программы и настрой нагрузку.','','data-fc="scratch"')+
      hubCard('Из шаблона','Посмотри готовый план и подстрой его под себя.','','data-fc="browse"')+'</div>';
  }
  function usePreset(name,programId){
    const d=Studio.blank(uid(),today(),programId);
    const end=M.addDays(d.cfg.start,55);
    Object.assign(d.cfg,{name:M.presets[name].label,work:8});
    const options={mode:'fixed',step:2.5,targetRir:2,extraReps:1,increase:2.5};
    d.compat={...options};
    d.legacy={...options,version:1,id:d.id,status:'draft',preset:name,start:d.cfg.start,end,
      name:d.cfg.name,days:[],programs:[],week:0,stage:0,bases:{},schedule:{},weeks:[]};
    if(programId)Studio.addLegacyProgram(d,state.programs.find(p=>p.id===programId));
    editDraft(d,view);
  }
  function useTemplate(id,programId){
    const t=state.cycleTemplates.find(item=>item.id===id);
    const d=Studio.blank(uid(),today(),programId);
    d.cfg.name=t.name;
    d.cfg.work=t.weeks.length;
    d.end=M.calendar(d.cfg).end;
    d.weeks=structuredClone(t.weeks);
    d.geometry=geometry(d);
    editDraft(d,view);
  }
  function blockButton(name,index,action,selected,picture=layers,size){
    return `<button data-fc="${action}" data-index="${index}" aria-pressed="${selected}">${picture}<b>${esc(name)}</b>${size?'<small>'+size+' '+weekNoun(size)+'</small>':''}</button>`;
  }
  const phaseNames={...M.phases,test5:'Тест 5ПМ',test1:'Тест 1ПМ',competition:'Соревнования'};
  const eventName=w=>w?.kind==='test'&&['test1','test5','competition'].includes(w.event)?phaseNames[w.event]:'';
  const visualKind=(c,i)=>eventName(c.weeks[i])?c.weeks[i].event:M.weekKind(c,i);
  const mark=kind=>['test5','test1','test'].includes(kind)?icon('test'):['heavy','rest','deload','taper','competition'].includes(kind)?icon(kind):'';
  function statusHeader(summary,period,action){
    return `<div class="gs-status"><div><b>${esc(summary)}</b><small>${esc(period)}</small></div>
      <button class="gs-settings" ${action==='edit'?'data-cb="edit"':'data-fc="'+action+'"'} aria-label="Настройки">${icon('settings')}<span>Настройки</span></button></div>`;
  }
  function weekStats(c,block) {
    const stats=c.weeks.map(()=>({planned:0,done:0,skipped:0}));
    for (const item of sessions(c)) {
      const stat=stats[item.week];
      stat.planned++;
      if (item.state==='done'||item.state==='skipped')stat[item.state]++;
    }
    if(block!=null){
      for (const [i,stat] of stats.entries())stat.done=PL_KEYS.filter(lift=>
        pl().completed[plPlanKey(block,i,lift)]||state.workouts.some(w=>
          w.cycleMeta?.cycle===block&&w.cycleMeta.week===i&&w.cycleMeta.lift===lift)).length;
    }
    const now=today();
    stats.forEach((s,i)=>{
      s.current=now>=weekStart(c,i)&&now<=weekEnd(c,i);
      s.complete=s.done>0 && s.done===s.planned;
      s.status=s.complete?'Выполнена':s.current?'Сейчас':now<weekStart(c,i)?'Предстоит':
        s.planned===0?'Без занятий':s.done?'Частично':'Прошла';
    });
    return stats;
  }
  function weekPercent(c,i) {
    const w=c.weeks[i];
    if (eventName(w))return w.event==='competition'?'Старт':'Тест';
    if(w.kind==='rest')return 'Отдых';
    const p=weekTemplate(c,i);
    return p.percent==null?'—':percentMarkup(p.percent,p.high);
  }
  function weekTile(c,i,selected,stat,editor=false){
    const kind=visualKind(c,i), html=weekPercent(c,i);
    const value=html.replace(/<[^>]+>/g,'');
    const action=editor?`class="cb-week wl-tile" data-cb="week" data-value="${i}"`:`class="wl-tile" data-fc="pick-week" data-index="${i}"`;
    const label=`Неделя ${i+1} · ${phaseNames[kind]} · ${value} · ${stat.status} · ${stat.done} из ${stat.planned}`;
    return `<button type="button" ${action} aria-pressed="${i===selected}" aria-label="${esc(label)}"
      ${stat.current?'aria-current="date"':''} data-phase="${esc(kind)}">
      <span>${i+1} ${mark(kind)}${stat.complete?' ✓':''}</span>
      <strong data-week-percent class="${value.length>8?'cb-long-percent':''}">${html}</strong></button>`;
  }
  function weekInfo(c,i,stat,editor=false){
    const p=weekTemplate(c,i), kind=visualKind(c,i);
    const period=dateShort(weekStart(c,i))+' – '+dateShort(weekEnd(c,i));
    const summary=[editor?phaseNames[kind]:'',period,stat.status].filter(Boolean).join(' · ');
    const template=kind==='rest'||eventName(c.weeks[i])||editor?'':[
      p.percent!=null?plannedPercent(p.percent,p.high):'',
      p.sets && p.reps?p.sets+' × '+rangeLabel(p.reps,p.upper):'',
      p.seconds?(p.holds?p.holds+' × ':'')+rangeLabel(p.seconds,p.longest)+' с':''
    ].filter(Boolean).join(' · ');
    return `<section class="wl-summary"><span>${esc(summary)}</span>
      ${template?'<b>Шаблон · '+esc(template)+'</b>':''}
      <div>Занятия · ${stat.done} из ${stat.planned}${stat.skipped?' · пропусков '+stat.skipped:''}
      ${stat.planned?`<progress value="${stat.done}" max="${stat.planned}" aria-label="Выполнено занятий"></progress>`:''}</div>
      ${!editor&&p.notes?note(p.notes):''}</section>`;
  }
  function navigator(c,blocks,active,indices,index,stats){
    return `<h2>Блоки подготовки</h2><div class="fh-blocks">${blocks.map((name,i)=>blockButton(name,i,'block',active===i)).join('')}</div>
      <h2>Недели программы</h2><div class="fh-weeks">${indices.map(i=>weekTile(c,i,index,stats[i])).join('')}</div>`;
  }
  function weekHead(index,kind,action){
    return `<div class="fh-week-head"><div><h2>Неделя ${index+1}</h2>${note(phaseNames[kind]+(kind==='work'?' неделя':''))}</div>${action}</div>`;
  }
  function personalNav(c,index,stats){
    const blocks=groupWeeks(c),active=blocks.findIndex(b=>b.weeks.includes(index));
    return navigator(c,blocks.map(b=>b.name),active,blocks[active].weeks,index,stats);
  }

  function openSaved(c,index,returnTo=null){
    if(c.status==='draft'&&c.stage<2){
      const saved=drafts().find(d=>d.id===c.id);
      if(saved)return editDraft(saved);
      return fromCycle(c,false,2,index??c.week);
    }
    remember(c.id);
    show({type:'cycle',id:c.id,index,returnTo});
  }
  function draftOverview(saved){
    const d=structuredClone(saved);
    if(!d.weeks.length || geometry(d)!==d.geometry || !d.programs.length||d.form||d.measurement)return editDraft(saved);
    try{flushWeeks(d);candidate(d);}catch{return editDraft(saved);}
    remember('@preview:'+d.id);
    show({type:'draft-summary',d,index:activeWeek(d)});
  }
  function renderDraftSummary(){
    const {d}=view;
    return overview(candidate(d),d);
  }
  function showStrength(block,index,returnTo=null){
    if(!PL_CYCLES[block])return;
    const s=pl();
    index??=s.cycle===block?s.week:0;
    remember('@strength:'+block+':'+index);
    const d=strengthDraft(block);
    show({type:'strength',block,index,d,returnTo});
  }
  function strengthView(){
    const {block,index,d}=view, s=pl(), template=PL_CYCLES[block], w=plWeek(block,index);
    const active=s.active&&s.cycle===block;
    const records=state.workouts.filter(row=>row.cycleMeta?.cycle===block&&row.cycleMeta.week===index);
    const c=editorCycle(d);
    const stats=weekStats(c,block);
    const pick=navigator(c,PL_CYCLES.map(item=>item.name),block,c.weeks.map((_,i)=>i),index,stats);
    const days=c.days.map((day,i)=>{
      const key=PL_KEYS[i],code=plPlanKey(block,index,key),manual=s.overrides[code]!=null;
      const meta=state.active?.cycleMeta;
      const running=meta?.cycle===block&&meta.week===index&&meta.lift===key;
      const history=records.filter(row=>row.cycleMeta.lift===key);
      const frozen=running?meta:history.at(0)?.cycleMeta;
      const row=day.rows[0];
      const plan=M.plannedLoad(c,index,row);
      const load=frozen?{sets:frozen.sets,reps:frozen.reps,weight:frozen.prescribed,percent:null}:plan;
      const attempt=w[0]?'':button(w[2]==='competition'?'Попытки':'Записать тест','lift','data-key="'+key+'"');
      return dayPanel(day,PL_LIFTS[key].day,[{name:row.name,rowId:row.id,...load}],
        `${frozen?note('Исходный план сохранён.'):manual?note('Задан вручную · шаблон '+w[0]?.[i]+'% от ТМ'):''}
        ${s.completed[code]?note('Выполнено · '+s.completed[code]):''}
        ${history.map(row=>'<details><summary>История · '+dateText(row.date)+'</summary>'+note(row.cycleMeta.sets+' × '+row.cycleMeta.reps+' · '+row.cycleMeta.prescribed+' кг по плану')+
          (row.exercises||[]).map(ex=>note(ex.name+' · '+ex.sets.filter(set=>set.done).map(set=>set.weight+' кг × '+set.reps).join(', '))).join('')+'</details>').join('')}
        ${attempt||((active||running)?button(running?'Продолжить тренировку':'Начать тренировку','lift','data-key="'+key+'"',running):'')}`);
    }).join('');
    scheduleView(c,index,{
      summary:active?'Активен · силовая подготовка':'Шаблон · '+c.weeks.length+' '+weekNoun(c.weeks.length),
      period:template.period,settings:'template-settings',nav:pick,action:button('Изменить нагрузку','weights'),days,stats,
      extra:'<details class="cb-advanced"><summary>Дополнительно</summary>'+note(template.description)+
      (active?button('Остановить цикл','strength-toggle'):'')+button('Следующая неделя','advance')+
      s.logs.filter(x=>x.cycle===block).map(x=>note(dateText(x.date)+' · '+PL_LIFTS[x.lift]?.name+' · '+x.value+' кг')).join('')+'</details>'});
    footer.innerHTML='<div class="cb-step-actions">'+button(active?'Настроить цикл':'Создать свой цикл','use-strength','',true)+button('Тренировочные максимумы','maxima')+'</div>';
  }
  function strengthForm(){
    const {type,block,index,key}=view,s=pl();
    if(type==='attempt'){
      heading.textContent='Результат · '+PL_LIFTS[key].name;
      const a=plWeek(block,index),base=s.one[key]>0?s.one[key]:plEstimated1(key);
      body.innerHTML=card(note(phaseNames[a[2]])+(a[2]==='competition'?note('Попытки от '+(s.one[key]>0?'фактического':'расчётного')+' 1ПМ · '+[90,95,100].map(p=>p+'% — '+plFormat(plRound(base*p/100))+' кг').join(' · ')):'')+number('Успешный вес, кг','test',null,false));
    }else{
      heading.textContent='Тренировочные максимумы';
      body.innerHTML=card(select('Основа расчёта','mode',s.mode,{five:'От 5ПМ',one:'Фактический 1ПМ, если задан'})+
        note('ТМ от 5ПМ рассчитывается с округлением вниз до 2,5 кг. Закреплённые веса сохраняются.'))+
        PL_KEYS.map(k=>card('<h3>'+PL_LIFTS[k].name+'</h3>'+note('ТМ · '+plFormat(plBase(k))+' кг · расчётный 1ПМ ≈ '+plFormat(plEstimated1(k))+' кг')+
          grid(number('5ПМ, кг','five'+k,s.five[k],false),number('1ПМ, кг','one'+k,s.one[k],false)))).join('');
    }
    body.insertAdjacentHTML('beforeend','<p role="alert" class="fc-warning"></p>');
    footer.innerHTML=button('Сохранить','strength-save','',true);
  }
  function strengthSave(){
    const {type,block,index,key}=view,s=structuredClone(pl());
    const read=n=>body.querySelector('[name="'+n+'"]').value;
    if([...body.querySelectorAll('input')].some(i=>i.validity.badInput||+i.value<0||+i.value>1500||(type==='attempt'&&!+i.value))){
      body.querySelector('[role=alert]').textContent='Проверь вес в кг, максимум 1500.';return;
    }
    if(type==='attempt'){
      const kind=plWeek(block,index)[2]==='test5'?'five':'one';
      s[kind][key]=+read('test');
      s.logs.unshift({date:today(),lift:key,kind,value:s[kind][key],cycle:block,week:index});
    }else{
      s.mode=read('mode');
      for(const k of PL_KEYS)for(const kind of ['five','one'])s[kind][k]=+read(kind+k);
    }
    if(confirm('Применить изменения к будущим тренировкам?')&&commit({...state,strength:s})){
      if(view.returnTo?.type==='strength')view.returnTo.d=strengthDraft(view.block);
      back();
    }
  }

  function cycleOverview(cycle,strength){
    const stats=weekStats(cycle,strength);
    const current=strength==null?stats.findIndex(stat=>stat.current):Math.min(pl().week,stats.length-1);
    const group=groupWeeks(cycle).find(g=>g.weeks.includes(current)) || groupWeeks(cycle).at(current<0 && today()>M.endDate(cycle)?-1:0);
    return {
      current:current<0?null:current,
      period:dateText(cycle.start)+' – '+dateText(M.endDate(cycle)),
      done:stats.reduce((sum,stat)=>sum+stat.done,0),
      planned:stats.reduce((sum,stat)=>sum+stat.planned,0),
      weeks:stats.map((stat,i)=>({percent:weekPercent(cycle,i),status:stat.status})),
      group
    };
  }
  function activeCycle() {
    const cycle=cycles().find(c=>!c.archived && c.id===state.active?.trainingCycle?.cycleId)
      || nextAction()?.cycle || cycles().find(c=>!c.archived && c.status==='active');
    return cycle?{...cycle,overview:cycleOverview(cycle)}:null;
  }
  function activeStrength(){
    if(!pl().active)return null;
    const strength=pl().cycle;
    const template=PL_CYCLES[strength];
    if(!template)return null;
    const cycle=editorCycle(strengthDraft(strength));
    const overview=cycleOverview(cycle,strength);
    overview.period=template.period;
    return {...cycle,name:template.name,strength,overview};
  }
  function openMeasurements(){
    const cycle=activeCycle() || cycles().find(c=>!c.archived && c.status!=='draft');
    if(cycle)return fromCycle(cycle,false,2,cycle.overview?.current??cycle.week??0);
    return openStrength('edit');
  }

  function nextAction() {
    return cycles().filter(cycle => !cycle.archived && cycle.status === 'active')
      .map(cycle => ({ cycle, session: nextSession(cycle) }))
      .filter(item => item.session).sort((a, b) => a.session.date.localeCompare(b.session.date))[0] || null;
  }

  function back() {
    if (!dialog.open) return false;
    if (view?.type==='builder') return builderBack();
    if (editor) {
      editor = null;
      renderAt(pos());
    } else if (view?.returnTo) {
      show(view.returnTo,view.returnScroll??0);
      if(view.type==='cycle')remember(view.id);
      if(view.type==='strength')remember('@strength:'+view.block+':'+view.index);
    } else {
      close();
    }
    return true;
  }

  function selection(cycle) {
    return '<p class="fc-muted">Отметь упражнения с нагрузкой в процентах. Для остальных перенесём подходы, повторы и вес из программы.</p>' +
      cycle.days.map(day => card('<h3>' + esc(day.name) + '</h3><small class="fc-muted">' +
        esc([programName(cycle, day), M.weekdays[day.weekday]].filter(Boolean).join(' · ')) + '</small>' +
        day.rows.map(row => '<div class="fc-choice"><label><input type="checkbox" data-select="' + row.id + '"' +
          (row.selected ? ' checked' : '') + '><span>' + esc(row.name) + '<small>' +
          esc([volumeText(row.original), weightText(row.original.weight)].join(' · ')) + '</small></span></label>' +
          (row.selected ? '<label class="fc-separate"><input type="checkbox" data-separate="' + row.id +
            '"' + (row.separate ? ' checked' : '') + '> Независимый замер для этого дня или стороны</label>' : '') + '</div>').join(''))).join('');
  }

  function groups(cycle) {
    const bases = new Map();
    for (const day of cycle.days) {
      for (const row of day.rows) {
        if (!row.selected) continue;
        const key = M.basisKey(row);
        if (!bases.has(key)) bases.set(key, { row, days: [] });
        bases.get(key).days.push(day.name);
      }
    }
    return bases;
  }

  function summary(base) {
    const actual = base.type === 'hold' ? ' · ' + base.seconds + ' с' :
      base.weight === undefined ? '' : ' · ' + format(base.weight) + ' кг × ' + base.reps;
    const adapted = base.adjustedValue === undefined ? '' : ' · рабочая база ' + format(base.adjustedValue) + ' кг';
    const derived = base.origin ? ' · ' + format(base.origin.percent) + '% от ' + format(base.origin.value) +
      ' кг (' + labels[base.origin.type] + ')' : '';
    return labels[base.type] + ' · ' + format(base.value) + ' кг · ' + sourceLabels[base.source] + ' · ' + base.date + actual + derived + adapted;
  }

  function measurements(cycle) {
    const all = groups(cycle);
    if (!all.size) return card('<p>Все упражнения выполняются с обычным рабочим весом.</p>');
    return '<p class="fc-muted">Подтверди базу каждого выбранного упражнения.</p>' + [...all].map(([key, group]) => {
      const base = cycle.bases[key];
      return card('<h3>' + esc(group.row.name) + '</h3><p class="fc-muted">' + esc(group.days.join(' · ')) + '</p>' +
        '<p class="' + (base ? 'fc-base' : 'fc-warning') + '">' + (base ? esc(summary(base)) : 'Нужен подтверждённый замер') + '</p>' +
        (editor?.key === key ? baseForm(cycle, group, base) : button(base ? 'Изменить базу' : 'Задать базу', 'base-open', 'data-key="' + key + '"', !base)));
    }).join('');
  }

  function baseForm(cycle, group, base) {
    const source = editor.source;
    const hold = group.row.unit === 'seconds';
    const duration = M.durationKey(group.row);
    let inputs;
    if (source === 'journal') {
      editor.entries = M.journalSets(state.workouts, group.row, editor.key, cycle.id);
      inputs = editor.entries.length ? '<label class="fc-field"><span>Подход из журнала</span><select name="entry">' + option('', true, 'Выбери подход') +
        editor.entries.map((set, index) => option(String(index), false, set.name + ' · ' + set.date + ' · ' + format(set.weight) + ' кг × ' +
          set[duration] + (hold ? ' с' : ''))).join('') +
        '</select></label>' : '<p class="fc-warning">' + (hold ? 'Нет записанных удержаний с весом.' : 'Нет подходов для оценки (1–15 повторов с положительным весом).') + '</p>';
    } else {
      const previous = base?.source === source ? base : null;
      inputs = hold ? number('Контрольное удержание, с', 'seconds', previous?.seconds, true) :
        source === 'known' ? '<label class="fc-field"><span>Тип максимума</span><select name="type">' +
        M.types.filter(type => !['estimatedOneRM', 'hold'].includes(type)).map(type =>
          option(type, type === (previous?.origin?.type || previous?.type), labels[type])).join('') +
        '</select></label>' : number('Фактические повторы', 'reps', previous?.reps, true);
      inputs += number(source === 'known' ? 'Известный вес, кг' : 'Фактический вес, кг', 'weight',
        source === 'known' || hold ? previous?.origin?.value ?? previous?.value : previous?.weight, false) +
        field('Дата результата', 'date', 'date', previous?.date || today(), 'max="' + today() + '"');
    }
    return '<div class="fc-base-form">' + panel(...[['journal', 'Взять из журнала'], ['known', 'Ввести известный максимум'],
      ['measurement', 'Записать замер']].map(([key, label]) => button(label, 'base-source',
      'aria-pressed="' + (source === key) + '" data-source="' + key + '"', source === key))) +
      inputs + (hold ? '' : '<div class="fc-choice"><label><input type="checkbox" name="derive-tm"' +
        (base?.origin && base.source === source ? ' checked' : '') + '><span>Рассчитать тренировочный максимум от 1ПМ</span></label></div>' +
        number('Доля 1ПМ для тренировочного максимума, %', 'tm-percent', base?.origin?.percent || 90)) +
      '<p data-base-preview class="fc-base" aria-live="polite"></p>' +
      panel(button('Подтвердить базу', 'base-save', 'disabled', true), button('Отмена', 'base-cancel')) + '</div>';
  }

  function previewBasis() {
    const form = body.querySelector('.fc-base-form');
    if (!form || !editor) return null;
    const value = name => form.querySelector('[name="' + name + '"]')?.value;
    const estimate = window.ForgeCycleWorkout.estimate;
    const source = editor.source;
    const hold = groups(Studio.legacyPlan(view.d)).get(editor.key).row.unit === 'seconds';
    let base;
    if (source === 'journal') {
      const entry = value('entry');
      const set = entry && editor.entries[Number(entry)];
      base = set && (hold ? M.holdBasis(source, set.date, set.weight, set.seconds)
        : M.basisFromSet(source, set.date, set.weight, set.reps, estimate));
    } else if (hold) {
      base = M.holdBasis(source, value('date'), value('weight'), value('seconds'));
    } else if (source === 'measurement') {
      base = M.basisFromSet(source, value('date'), value('weight'), value('reps'), estimate);
    } else {
      base = { type: value('type'), date: value('date'), source, value: M.num(value('weight'), 0.001, M.limits.weight) };
    }
    const derive = form.querySelector('[name="derive-tm"]')?.checked;
    const percent = form.querySelector('[name="tm-percent"]');
    if (percent) percent.disabled = !derive;
    if (derive) base = M.trainingMaxFrom(base, value('tm-percent'));
    if (!base || base.date > today() || !M.validBasis(base)) base = null;
    form.querySelector('[data-fc="base-save"]').disabled = !base;
    form.querySelector('[data-base-preview]').textContent = base ? summary(base) +
      (base.type === 'estimatedOneRM' || base.origin?.type === 'estimatedOneRM' ? ' · оценка FORGE по формуле Эпли' : '') :
      derive ? 'Для расчёта нужны известный или оценочный 1ПМ и доля от 70 до 95%.' : 'Выбери или введи корректный результат.';
    return base;
  }

  function loadText(load) {
    if (load.percent === null) return weightText(load.weight);
    if (!load.basis) return 'Подтверди стартовый замер';
    if (!(load.weight > 0)) return 'Уменьши шаг округления или проверь базу';
    const kg = load.basis.adjustedValue ?? load.basis.value;
    return format(load.percent) + '% от ' + fromLabel(load.basis.type) + ' · ' + format(kg) + ' кг → ' +
      format(load.raw) + ' кг до округления → ' + format(load.weight) + ' кг';
  }

  function dateText(value) {
    return value.split('-').reverse().join('.');
  }

  function weightText(weight) {
    return weight === null ? 'Вес не задан' : format(weight) + ' кг';
  }

  function durationText(set) {
    const key = M.durationKey(set);
    const amount = set[key];
    return amount === null || amount === undefined ? 'не задано' : amount + (key === 'seconds' ? ' с' : ' повт.');
  }

  function volumeText(load) {
    const count = load.sets === null ? 'Подходы не заданы' : load.sets + ' подх.';
    return count + ' × ' + durationText(load);
  }

  function programName(cycle, day) {
    return cycle.programs?.length > 1 ? cycle.programs.find(program => program.id === day.programId)?.name : '';
  }

  function renderAt(scroll = pos()) {
    render();
    scroller().scrollTop = scroll;
  }

  function render() {
    dialog.classList.add('fc-modern');
    dialog.dataset.screen=view?.type||'';
    footer.replaceChildren();
    if(view.type==='choose')return chooseStart();
    if(view.type==='browse'){
      heading.textContent='Из шаблона';
      body.innerHTML='<div class="fh-hub">'+templates()+'</div>';
      return;
    }
    if(view?.type==='draft-summary')return renderDraftSummary();
    if(view?.type==='strength')return strengthView();
    if(['maxima','attempt'].includes(view?.type))return strengthForm();
    if(view?.type==='linked'){
      heading.textContent='Связанные циклы';
      footer.replaceChildren();
      body.innerHTML=personalList(linked(view.programId),drafts().filter(d=>!d.archived&&d.programs.includes(view.programId)));
      return;
    }
    footer.replaceChildren();
    if (view?.type==='builder') return renderBuilder(view.d);
    if (view?.type==='exit-builder') {
      heading.textContent='Выйти из редактора?';
      body.innerHTML=card(panel(btn('Сохранить черновик','keep','',true),btn('Отменить изменения','discard'),button('Вернуться','back')));return;
    }
    if (view?.type==='resume') {
      heading.textContent='Есть черновик';
      body.innerHTML=card(panel(btn('Продолжить настройку','resume','',true),btn('Удалить черновик и начать заново','fresh')));return;
    }
    if (view?.type === 'workout') return renderJournal(view.workoutId);
    if (view?.type === 'template') return renderTemplate(view.index);
    const cycle = view.type==='week'&&view.d?candidate(view.d):cycleById(view?.id);
    if (!cycle) return close();
    if (view.type === 'move') {
      const item = sessions(cycle).find(session => session.key === view.key);
      if (!item || item.state !== 'pending') return show(view.returnTo);
      heading.textContent = 'Перенести тренировку';
      body.innerHTML = card('<h3>' + esc(item.day.name) + '</h3>' +
        field('Новая дата', 'move-date', 'date', item.date, 'min="' + cycle.start + '" max="' + M.endDate(cycle) + '"') +
        '<p class="fc-muted">Дата соревнований и номер недели останутся прежними.</p>' +
        panel(button('Сохранить дату', 'save-move', '', true), button('Отмена', 'back')));
      return;
    }
    if (view.type==='stats') return progressScreen(cycle);
    if (view.type==='week') return weekDetails(cycle);
    return overview(cycle);
  }

  function findWorkout(id) {
    return state.workouts.find(workout => workout.id === id && workout.trainingCycle);
  }

  function journalButton(workout) {
    return workout?.trainingCycle ? button('План и факт', 'journal', 'data-workout="' + esc(workout.id) + '"') : '';
  }

  function adjustments(cycle, workout) {
    if (!cycle || workout.cycleAdjustment) return [];
    const plan = sessions(cycle);
    const date = workout.date.slice(0, 10);
    // Once a later session has started, an older result cannot trigger another increase.
    if (plan.some(item => item.snapshot && item.key !== M.sessionKey(workout.trainingCycle.week, workout.trainingCycle.dayId) &&
      (item.workout?.start ?? state.active?.start ?? 0) > workout.start)) return [];
    return M.progress(cycle, workout, plan, date);
  }

  function renderJournal(id) {
    const workout = findWorkout(id);
    if (!workout) return close();
    const plan = workout.trainingCycle;
    const cycle = cycleById(plan.cycleId);
    heading.textContent = 'План и факт';
    const facts = (sets, noSets = 'Подходы не отмечены') => sets.length ?
      '<ul class="fc-facts">' + sets.map(set => '<li>' + esc(weightText(set.weight) + ' × ' + durationText(set)) +
        (set.rir === undefined ? '' : ' · запас ' + set.rir) + '</li>').join('') + '</ul>' : '<p>' + noSets + '</p>';
    const extra = workout.sets.filter(set => !plan.rows.some(row => row.rowId === set.cycleRowId));
    const proposals = adjustments(cycle, workout);
    const result = workout.cycleAdjustment === 'accepted' ? 'Изменение применено к будущим занятиям.' :
      workout.cycleAdjustment === 'declined' ? 'Предложение отклонено. Будущие веса остались прежними.' : '';
    body.innerHTML = '<p class="fc-step">' + esc(plan.name) + ' · Неделя ' + (plan.week + 1) + '</p>' +
      card('<h3>' + esc(plan.dayName) + '</h3><p>План · ' + dateText(plan.date) +
        '<br>Фактически · ' + dateText(workout.date.slice(0, 10)) + '</p>') +
      journalExtras(workout,cycle)+plan.rows.map(row => card('<h3>' + esc(row.name) + '</h3><div class="fc-compare"><div><b>План</b><p>' +
        esc(volumeText(row) + ' · ' + loadText(row)) + '</p></div><div><b>Факт</b>' +
        facts(workout.sets.filter(set => set.cycleRowId === row.rowId)) + '</div></div>')).join('') +
      (extra.length ? card('<h3>Дополнительные упражнения</h3>' + extra.map(set => '<p>' + esc(set.exercise) + ' · ' +
        esc(weightText(set.weight) + ' × ' + durationText(set)) + '</p>').join('')) : '') +
      (result ? card('<p>' + result + '</p>') : '') +
      (proposals.length ? card('<h3>Предложение гибкого режима</h3><p>' + (cycle.preset ?
        'Текущие подходы выполнены с нужным запасом, и есть сопоставимый результат в журнале цикла.' :
        'Рабочие подходы выполнены с нужным запасом или дополнительными повторами.') +
        ' Посмотри, как изменятся веса следующих занятий.</p>' +
        proposals.map(change => '<details><summary>' + esc(change.name) + ' · база ' + format(change.before) + ' → ' +
          format(change.base.adjustedValue) + ' кг</summary><ul class="fc-facts">' + change.previews.map(item =>
            '<li>' + dateText(item.date) + ' · ' + esc(item.name) + ' · ' + format(item.from) + ' → ' + format(item.to) + ' кг</li>').join('') +
          '</ul></details>').join('') + panel(button('Применить к будущим занятиям', 'adjust-yes', '', true),
          button('Оставить текущий план', 'adjust-no'))) : '') +
      panel(button('Готово', 'back'));
  }

  function adjust(accept) {
    const workout = findWorkout(view.workoutId);
    const cycle = cycleById(workout?.trainingCycle.cycleId);
    const changes = workout ? adjustments(cycle, workout) : [];
    if (!changes.length) return renderAt();
    const next = {
      ...state,
      workouts: state.workouts.map(item => item === workout ? { ...item, cycleAdjustment: accept ? 'accepted' : 'declined' } : item),
    };
    if (accept) next.trainingCycles = cycles().map(item => item === cycle ? {
      ...item, bases: { ...cycle.bases, ...Object.fromEntries(changes.map(change => [change.key, change.base])) },
    } : item);
    if (commit(next)) renderAt();
  }

  function startSession(cycle, item, legacyLift=null) {
    if (!item || !['pending', 'started'].includes(item.state) || cycle.archived || cycle.status !== 'active') return;
    if (item.state === 'pending') {
      if (state.active) return toast('Сначала заверши текущую тренировку.');
      const missing = M.readiness(cycle, [item]);
      if (missing.length) return toast('Проверь базу и вес: ' + missing.join(', '));
      const snapshot = item.snapshot||M.snapshot(cycle, item);
      const active = {
        id: uid(), name: item.day.name, date: today(), start: Date.now(), sets: [], trainingCycle: snapshot,
        exercises: snapshot.rows.map((row, index) => ({
          name: row.name, cycleRowId: row.rowId, ...(row.exerciseId ? { exerciseId: row.exerciseId } : {}),
          ...(row.unit ? { unit: row.unit } : {}),
          ...((row.rest||item.day.rows[index].rest) ? { rest: row.rest||item.day.rows[index].rest } : {}),
          ...(row.motion?{motion:row.motion,side:row.side,tempo:row.tempo}:{}),
          sets: Array.from({ length: row.sets ?? 1 }, () => ({
            weight: row.weight, ...(row.motion?{motion:row.motion,side:row.side}:{}), [M.durationKey(row)]: row[M.durationKey(row)],
            ...(row.unit ? { unit: row.unit, reps: 0 } : {}), done: false })),
        })),
      };
      // Existing active strength blocks keep their old lift references for the coach
      // and the results ledger, alongside the same immutable plan as new cycles.
      let strength=state.strength;
      if(legacyLift) {
        const {cycle:block,week,lift}=legacyLift;
        const row=snapshot.rows[0];
        active.cycleMeta={...legacyLift,prescribed:row.weight,reps:row.reps,sets:row.sets,
          percent:plWeek(block,week)[0][PL_KEYS.indexOf(lift)],base:plBase(lift)};
        strength={...pl(),cycle:block,week};
      }
      if (!commit({ ...state, strength, active, activeNote: '' })) return;
      window.ForgeCycleWorkout.reset();
      window.ForgeAnalytics?.('workout_started');
    }
    close();
    n8CloseOverlay();
    showPage('workout');
    window.scrollTo(0, 0);
  }

  function finish(active, note, ended) {
    const workout = forgeWorkoutRecord(active, note, ended);
    delete workout.cycleRestUntil;
    let strength=state.strength;
    const m=active.cycleMeta;
    if(m && active.exercises.some(e=>e.name===PL_LIFTS[m.lift]?.exercise&&e.sets.some(set=>set.done))) {
      const key=plPlanKey(m.cycle,m.week,m.lift);
      strength={...pl(),completed:{...pl().completed,[key]:(pl().completed[key]||0)+1}};
    }
    if (!commit({ ...state, strength, active: null, activeNote: '', workouts: [workout, ...state.workouts] })) return false;
    window.ForgeCycleWorkout.reset();
    window.ForgeAnalytics?.('workout_completed');
    showPage('progress');
    window.scrollTo(0, 0);
    if (workout.trainingCycle) show({ type: 'workout', workoutId: workout.id });
    return true;
  }

  function editSet(ei, si, key, value) {
    const active = structuredClone(state.active);
    const set = active?.exercises[ei]?.sets[si];
    if (!set) return;
    if (key === 'rir' && value === '') delete set.rir;
    else {
      const max = { weight: M.limits.weight, reps: M.limits.reps, seconds: M.limits.seconds, rir: 10 }[key];
      const parsed = M.num(value, 0, max, key !== 'weight');
      if (value !== '' && parsed === null) return toast('Проверь значение в подходе');
      if (value === '' && set.done) {
        toast('Сними отметку подхода, чтобы очистить значение.');
        return false;
      }
      set[key] = parsed;
    }
    return commit({ ...state, active }, false);
  }

  function readLoadValue(input) {
    const value = M.num(input.value,Number(input.min),Number(input.max),input.step === '1');
    return {value, valid:value !== null || (input.value === '' && !input.validity.badInput)};
  }

  function updateWeekLoad(cycle, index, row, field, value) {
    const loads = cycle.weeks[index].loads;
    const change = { ...loads[row.id] };
    if (value === null) delete change[field];
    else change[field] = value;
    loads[row.id] = change;
  }

  function openStrength(mode,lift,block=pl().cycle) {
    if(!PL_CYCLES[block])return;
    if(mode==='start' && state.active){close();return showPage('workout');}
    showPage('cycles');
    showStrength(block);
    if(mode==='edit'||mode==='create')return beginStrength(mode==='edit'?1:0);
    if(PL_KEYS.includes(lift) && (mode==='test'||pl().active))return openLift(lift);
  }
  function openLift(lift) {
    const {block,index,d}=view;
    if(!plWeek(block,index)[0])return show({...view,type:'attempt',key:lift,returnTo:view,returnScroll:pos()});
    if(state.active){close();return showPage('workout');}
    if(!pl().active || pl().cycle!==block)return;
    const c=editorCycle(d);
    const day=c.days[PL_KEYS.indexOf(lift)];
    const item=M.sessions(c).find(s=>s.week===index && s.day===day);
    return startSession(c,item,{cycle:block,week:index,lift});
  }
  function beginStrength(step){
    const d=structuredClone(view.d);
    const requested=view.returnTo?.programId;
    if(requested&&!d.programs.includes(requested)&&state.programs.some(program=>program.id===requested && program.days.some(day=>day.exercises?.length))) {
      d.programs.push(requested);
    }
    d.step=step;d.weekIndex=view.index;
    d.replaceStrength=pl().active&&pl().cycle===view.block;
    if(step===1)d.openedAt=1;
    editDraft(d,view);
  }
  function handleBuilder(action,key,source){
    const d=view.d;
    if(!d.legacy)return;
    const c=editorCycle(d);
    switch(action){
      case 'copy-week':{
        const i=activeWeek(d),target=Number(getInput('copy-to'));
        if(!d.weeks[target]||target===i)return;
        if(pastWeek(d,target))throw Error('Неделя уже прошла.');
        if(!confirm('Скопировать нагрузку в неделю '+(target+1)+'? Изменения пока только в черновике.'))return;
        undoDraft=structuredClone(d);
        flushWeeks(d);
        d.weeks[target]=Studio.copyLoad(Studio.legacyCopy(c,i),d.weeks[target]);d.weekIndex=target;break;
      }
      case 'base-open':
        editor={key,source:c.bases[key]?.source||(M.journalSets(state.workouts,groups(c).get(key).row,key,c.id).length?'journal':'known')};
        d.measurement=editor;break;
      case 'base-source':
        editor.source=source;delete editor.values;break;
      case 'base-cancel':editor=null;delete d.measurement;break;
      case 'base-save':{
        const base=previewBasis();if(!base)return;
        d.legacy.bases[editor.key]=base;
        editor=null;delete d.measurement;break;
      }
      default:return;
    }
    refreshDraft();
    if(editor)body.querySelector('.fc-base-form')?.scrollIntoView({block:'start'});
  }

  document.addEventListener('click', event => {
    const control = event.target.closest('[data-fc]');
    if (!control) return;
    const { fc: action, program, cycle: id, workout, key, source, session } = control.dataset;
    if(action==='scratch')return editDraft(Studio.blank(uid(),today(),view.programId),view);
    if(action==='browse')return show({type:'browse',programId:view.programId,returnTo:view});
    if(action==='preset')return usePreset(control.dataset.id,dialog.open?view?.programId:null);
    if(action==='load-template')return useTemplate(control.dataset.id,dialog.open?view?.programId:null);
    if(action==='use-strength'||action==='template-settings')return beginStrength(0);
    if(action==='weights'&&view.type==='strength')return beginStrength(1);
    if(action==='continue-v1')return fromCycle(cycleById(view.id),false,1,view.index);
    if(['continue-builder','draft-load','draft-settings'].includes(action)){
      const d=drafts().find(d=>d.id===view.d.id);
      if(!d)return close();
      d.weekIndex=view.index;
      if(action!=='continue-builder')d.step=action==='draft-load'?1:0;
      return editDraft(d,view);
    }
    if(action==='strength')return showStrength(Number(control.dataset.index),undefined,view?.type==='browse'?view:null);
    if(action==='resume-card'){
      const d=drafts().find(d=>d.id===control.dataset.draft);
      if(d)return draftOverview(d);
      return;
    }
    if (action === 'template') return show({type:'template', index:Number(control.dataset.index)});
    if (action === 'template-save' && view?.type === 'template') return saveTemplate(view.index);
    if (action === 'open' || action === 'new') return openCycle(program, action === 'new');
    if(action==='edit-strength-week'){
      const block=Number(control.dataset.block), index=Number(control.dataset.index);
      if(!PL_CYCLES[block]?.weeks[index])return;
      showStrength(block,index);
      return beginStrength(1);
    }
    if (action === 'edit-week' && cycleById(id)) {
      const cycle=cycleById(id), index=Number(control.dataset.index);
      if(!cycle.weeks[index])return;
      if(M.addDays(cycle.start,index*7+6)<today())return openSaved(cycle,index);
      if(state.active?.trainingCycle?.cycleId===id)return openSaved(cycle,index);
      return fromCycle(cycle,false,1,index);
    }
    if (action === 'open-id' && cycleById(id)) {
      return openSaved(cycleById(id),undefined,view?.type==='linked'?view:null);
    }
    if (action === 'journal') {
      const returnTo = dialog.open ? view : null;
      return show({ type: 'workout', workoutId: workout, returnTo });
    }
    if (action === 'nearest') {
      const selected = cycleById(id);
      if (selected) startSession(selected, nextSession(selected));
      return;
    }
    if (!dialog.open || !dialog.contains(control)) return;
    const index=Number(control.dataset.index);
    if(action==='block'||action==='pick-week'){
      if(view.type==='strength')return action==='block'?showStrength(index,undefined,view.returnTo):showStrength(view.block,index,view.returnTo);
      const c=view.type==='draft-summary'?candidate(view.d):cycleById(view.id);
      if(editor||!c)return;
      const target=action==='block'?groupWeeks(c)[index].weeks[0]:index;
      rememberWeek(c.id,target);
      view.index=target;
      renderAt();
      return;
    }
    if(action==='maxima')return show({...view,type:action,returnTo:view,returnScroll:pos()});
    if(action==='strength-save')return strengthSave();
    if(view.type==='strength'&&['advance','strength-toggle','lift'].includes(action)){
      const b=view.block,i=view.index,s=pl();
      if(action==='advance'){
        if(i+1<PL_CYCLES[b].weeks.length)return showStrength(b,i+1);
        if(b<PL_CYCLES.length-1)return showStrength(b+1,0);
        return;
      }
      if(action==='strength-toggle'){
        const active=!(s.active&&s.cycle===b);
        if(commit({...state,strength:{...s,cycle:b,week:i,active}}))renderAt();
        return;
      }
      return openLift(key);
    }
    if (action === 'back') return back();
    if (action === 'close') {
      if (view?.type==='builder') return builderBack(true);
      return close();
      return;
    }
    if(view.type==='builder'){
      try{return handleBuilder(action,key,source);}catch(error){actionError(error);return;}
    }
    if (action === 'adjust-yes' || action === 'adjust-no') return adjust(action === 'adjust-yes');
    const cycle = cycleById(view.id);
    if (!cycle) return;
    switch (action) {
      case 'classic-rows':case 'classic-bases':return fromCycle(cycle,false,2,view.index??cycle.week);
      case 'classic-next':case 'classic-load':case 'next':return fromCycle(cycle,false,1,view.index??cycle.week);
      case 'session-start': return startSession(cycle, sessions(cycle).find(item => item.key === session));
      case 'session-move': return show({ type: 'move', id: cycle.id, key: session, returnTo: view });
      case 'save-move': {
        const date = body.querySelector('[name="move-date"]').value;
        if (!M.dateOK(date) || date < cycle.start || date > M.endDate(cycle)) return toast('Укажи дату внутри цикла.');
        if (update(draft => { draft.schedule[view.key] = { date }; })) show(view.returnTo);
        return;
      }
      case 'session-skip':
      case 'session-unskip':
        if (action === 'session-skip' && !confirm('Отметить занятие пропущенным?')) return;
        if (update(draft => { draft.schedule[session] = { ...draft.schedule[session], skipped: action === 'session-skip' }; })) renderAt();
    }
  });

  body.addEventListener('change', ({ target }) => {
    if(view?.type==='builder'){
      if(target.matches('[data-select],[data-separate]')&&view.d.legacy){
        const id=target.dataset.select||target.dataset.separate;
        const row=rows(view.d.legacy).find(r=>r.id===id);
        row[target.dataset.select?'selected':'separate']=target.checked;
        refreshDraft(pos());
        body.querySelector('[data-'+(target.dataset.select?'select':'separate')+'="'+id+'"]')?.focus({preventScroll:true});
      }
      return;
    }
    if (view?.type==='workout' && target.name==='recovery') {
      const workouts=state.workouts.map(w=>w.id===view.workoutId?{...w,recovery:target.value}:w);
      if (commit({...state,workouts})) renderAt();
      return;
    }
  });
  body.addEventListener('input',({target})=>{if(target.closest('.fc-base-form'))previewBasis();});
  dialog.addEventListener('cancel', event => { event.preventDefault(); back(); });

  function restored() {
    const preview=localStorage.getItem(pointer);
    if(preview?.startsWith('@preview')){
      const d=preview==='@preview'?loadDraft():drafts().find(d=>d.id===preview.slice(9));
      if(d){
        showPage('cycles');
        try{const saved=JSON.parse(localStorage.getItem(pointer+'_week'));if(saved?.id===d.id)d.weekIndex=saved.index;}catch{}
        return draftOverview(d);
      }
    }
    const strength=/^@strength:([0-3]):(\d+)$/.exec(localStorage.getItem(pointer));
    if(strength&&PL_CYCLES[+strength[1]].weeks[+strength[2]]){showPage('cycles');return showStrength(+strength[1],+strength[2]);}
    if (localStorage.getItem(pointer)==='@builder' && loadDraft()) {showPage('cycles');return editDraft(loadDraft());}
    const cycle = cycleById(localStorage.getItem(pointer));
    if (cycle && !cycle.archived) {
      showPage('cycles');
      let saved;
      try{saved=JSON.parse(localStorage.getItem(pointer+'_week'))}catch{}
      openSaved(cycle,saved?.id===cycle.id&&cycle.weeks[saved.index]?saved.index:undefined);
    } else remember(null);
  }

  const library=installCycleLibrary({
    cycles, drafts, writeDrafts, commit, fromCycle, editDraft, hubCard, activeCycle, activeStrength, stage: position,
    dates: c=>c.cfg ? [c.cfg.start,c.cfg.end||c.end].filter(Boolean).map(dateText).join(' – ') :
      dateText(c.start)+' – '+dateText(M.endDate(c)),
    status: c=>c.weeks.length+' '+weekNoun(c.weeks.length)+' · '+cycleStatus(c)
  });
  window.ForgeCycles = { references, detailLoad, calendarBlock, nextAction, armPrograms, armProgram, addArmProgram:saveTemplate, programBlock, journalButton, finish, editSet, close,
    continueWithProgram,openStrength,activeCycle,activeStrength,openMeasurements,back, isOpen: () => dialog.open };
  renderAll();
  restored();
})();
