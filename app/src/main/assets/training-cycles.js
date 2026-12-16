(() => {
  'use strict';
  const M = ForgeCycleModel;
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
  const labels = { threeRM:'3ПМ', trainingMax: 'тренировочный максимум', fiveRM: '5ПМ', oneRM: '1ПМ', estimatedOneRM: 'расчётный 1ПМ', hold: 'контрольное удержание' };
  const sourceLabels = { known: 'известный максимум', journal: 'журнал', measurement: 'стартовый замер' };
  const weekLabels = { work: 'Рабочая', deload: 'Разгрузка', heavy: 'Тяжёлая', taper: 'Подводка' };
  const stages = ['Выбрать упражнения', 'Стартовые замеры', 'План по неделям'];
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
  let settingsDraft = null;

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

  function remember(id) {
    try {
      if (id) localStorage.setItem(pointer, id);
      else localStorage.removeItem(pointer);
    } catch { /* The saved diary does not depend on this pointer. */ }
  }

  function show(page, scroll = 0) {
    if (!dialog.open) {
      origin = document.activeElement;
      dialog.showModal();
    }
    view = page;
    editor = null;
    settingsDraft = null;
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
    settingsDraft = null;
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
  const levels=['Параметры подготовки','Редактор нагрузки','Программы','Предпросмотр'];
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
  const selected=d=>(state.programs||[]).filter(p=>d.programs.includes(p.id));
  const getInput=name=>body.querySelector(`[name="${name}"]`)?.value??'';
  const actionError=error=>{
    let message=body.querySelector('[data-builder-error]');
    if (!message) {message=document.createElement('p');message.className='fc-warning';message.dataset.builderError='';message.setAttribute('role','alert');body.prepend(message);}
    message.textContent=error.message;
    message.scrollIntoView({block:'center'});
  };
  let undoDraft;
  function saveDraft() {
    try {
      localStorage.setItem(draftKey,JSON.stringify(view.d));
      remember('@builder');
    } catch {throw Error('Не удалось записать черновик. Проверь место на устройстве.');}
  }
  function loadDraft() {
    try {const d=JSON.parse(localStorage.getItem(draftKey));return d?.schema===2 && d.cfg && Array.isArray(d.weeks)?d:null;} catch {return null;}
  }
  function editDraft(d) {
    undoDraft=null;
    if (d.form?.type === 'week') {
      const {index,params,scope,phase,title,targets} = d.form;
      d.weekIndex = index;
      d.weekEdits = { [index]:{params,scope,phase,title,targets} };
      delete d.form;
    }
    show({type:'builder',d});
    saveDraft();
  }
  function newBuilder(programId) {
    const saved=loadDraft();
    if (saved) return show({type:'resume',programId});
    editDraft({schema:2,id:uid(),step:0,cfg:{mode:'single',name:'Новый цикл',start:today(),end:'',competition:'',weigh:'',
      work:4,off:0,repeats:1,taper:0,rest:false,tail:'',progression:'fixed'},
      programs:programId?[programId]:[],profiles:{},days:{},blocks:{},programLoads:{},weeks:[]});
  }
  function fromCycle(c,copy=false,step=0,weekIndex=0) {
    const saved = loadDraft();
    if (saved?.editing && saved.id===c.id && !copy) {
      return show({type:'resume',cycleId:c.id,step,weekIndex,returnTo:view,returnScroll:pos()});
    }
    if (saved && !confirm('Заменить черновик конструктора? Сохранённые циклы останутся.')) return;
    const cfg=structuredClone(c.config);
    if (copy) cfg.name=('Копия · '+c.name).slice(0,100);
    const d={schema:2,id:copy?uid():c.id,editing:!copy,step,cfg,end:c.end,programs:c.programs.map(p=>p.id),
      days:Object.fromEntries(c.days.map(day=>[day.key,day.weekday])),
      profiles:Object.fromEntries(rows(c).map(row=>[row.key,structuredClone(row.spec)])),
      weeks:structuredClone(c.weeks),blocks:structuredClone(c.blocks),programLoads:structuredClone(c.programLoads)};
    d.weekIndex = weekIndex;
    d.repeatTaper = c.config.mode==='repeat' ? c.weeks.filter(w=>w.slot.startsWith('t') && w.kind==='taper').length : 0;
    d.extraDays={};
    for (const day of c.days) if(day.copyOf) (d.extraDays[day.copyOf]??=[]).push({id:day.key.split('@').at(-1),weekday:day.weekday});
    d.geometry=geometry(d);
    editDraft(d);
  }
  function builderBack(exit=false) {
    const d=view.d;
    if (d.form && !exit) {if (confirm('Отменить правку и вернуться?')) {delete d.form;refreshDraft();}return true;}
    if (d.step && !exit) {d.step--;refreshDraft();return true;}
    show({type:'exit-builder',returnTo:view});
    return true;
  }
  function refreshDraft(scroll=0) {
    saveDraft();renderAt(scroll);
  }
  const geometry=d=>JSON.stringify([d.cfg.mode,d.cfg.work,d.cfg.off,d.cfg.repeats,d.cfg.start,d.cfg.end,d.cfg.taper,d.cfg.competition,d.cfg.tail,d.cfg.rest,d.repeatTaper??0]);
  function syncCalendar(d) {
    if (!d.cfg.name.trim()) throw Error('Укажи название цикла.');
    if (d.cfg.mode==='repeat' && d.autoRepeats && !d.cfg.end) throw Error('Для автоматического числа блоков укажи дату окончания.');
    if (geometry(d)===d.geometry) {builderCalendar(d);return true;}
    const cal=builderCalendar(d);
    if (d.weeks.length && !confirm('Обновить календарь? Совпадающие недели сохранят настройки. Проверь изменения перед запуском.')) return false;
    flushWeeks(d);
    undoDraft=structuredClone(d);
    d.weeks=cal.weeks.map(w=>{
      const match=d.weeks.find(old=>w.slot===old.slot && w.block===old.block);
      if (match) return {...match,...w,kind:w.slot.startsWith('d')?w.kind:match.kind,plan:match.plan,overrides:match.overrides,rules:match.rules};
      const template=d.weeks.find(old=>old.slot===w.slot);
      return template?{...w,plan:structuredClone(template.plan)}:w;
    });
    d.end=cal.end;d.geometry=geometry(d);
    return true;
  }
  function calendarSummary(d) {
    try {
      if (d.cfg.mode==='repeat' && d.autoRepeats && !d.cfg.end) return 'Укажи дату окончания, чтобы рассчитать число блоков.';
      const c=builderCalendar(d);
      return `До ${dateText(c.end)} включительно · ${c.weeks.length} нед. · полных блоков ${c.full}`+
        (c.left?` · остаток ${c.left} нед.`:'')+(d.cfg.mode==='meet'?' · старт соревнований отдельно':'');
    } catch(e) {return e.message;}
  }
  function builderCalendar(d) {
    const { cfg } = d;
    if (cfg.mode === 'repeat' && d.repeatTaper === null) throw Error('Укажи длительность подводки от 0 до 51 недели.');
    if (cfg.mode !== 'repeat' || !d.repeatTaper) return M.calendar(cfg);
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
    return card('<p class="cb-step">Этап 1 из 4</p><h1>Параметры подготовки</h1>' +
      field('Название цикла','name','text',f.name,'maxlength="100" required') +
      `<div class="cb-date-pair">${field('Начало','start','date',f.start,d.editing?'disabled':'required')}${end}</div>` +
      `<div class="cb-mode">${planning}</div>` +
      compactNumber(single?'Продолжительность, нед.':'Рабочий блок, нед.', 'work', f.work, 1, 52) +
      recovery + repeat +
      (!single ? compactNumber('Подводка, нед.',meet?'taper':'repeat-taper',meet?f.taper:(d.repeatTaper??0),0,51) : '') +
      `<p data-calendar class="fc-muted" aria-live="polite">${esc(calendarSummary(d))}</p>` +
      `<details class="cb-advanced"${d.setupAdvanced?' open':''}><summary>Дополнительно</summary>` +
        (!single ? select('Между блоками','rest',f.rest,{false:'Разгрузка с тренировками',true:'Полный отдых'}) +
        select('Если остались неполные блоки','tail',f.tail,{'':'Выбрать при необходимости',short:'Укоротить последний блок',deload:'Дополнительная разгрузка',taper:'Продлить подводку',manual:'Настроить недели вручную'}) : '') +
        (meet ? field('Взвешивание · необязательно','weigh','date',f.weigh,'data-date-optional') : '') +
        select('Прогрессия между блоками','progression',f.progression,{fixed:'Оставить максимумы',results:'Предлагать по результатам',measure:'Контрольный замер',manual:'Настраивать вручную'}) +
        (!d.editing ? btn('Открыть классический конструктор 11.5','classic') : '') +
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
    const overrides = {...week.overrides};
    for (const [key, value] of Object.entries(pending.params)) {
      if (value === '') delete overrides[key];
      else overrides[key] = key === 'notes' ? value : M.num(value,...M.fields[key]);
    }
    const patched = {...week, overrides, kind:pending.phase??week.kind, name:pending.title??week.name};
    const previous = effective(d,week);
    for (const [upper, lower] of Object.entries(upperBounds)) {
      const changedLower = Object.hasOwn(pending.params,lower);
      if (pending.params[upper] === '') {
        const base = effective(d,patched)[lower];
        if (base != null) overrides[upper] = base;
      } else if (changedLower && !Object.hasOwn(pending.params,upper) && previous[upper]!=null && previous[upper]!==previous[lower]) {
        overrides[upper] = previous[upper];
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
    return d.editing && M.addDays(d.cfg.start,index*7+6) < today();
  }

  function weekTile(d, index, active) {
    const week = shownWeek(d,index);
    const params = effective(d,week);
    const tag = ['rest','deload','taper'].includes(week.kind) ? M.phases[week.kind] : `Неделя ${index+1}`;
    return `<button type="button" class="cb-week" data-cb="week" data-value="${index}" aria-pressed="${active===index}">
      <span>${esc(tag)}</span><strong data-week-percent class="${plannedPercent(params.percent,params.high).length>8?'cb-long-percent':''}">${week.kind==='rest'?'—':percentMarkup(params.percent,params.high)}</strong>
    </button>`;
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
    return `<span class="fc-muted">Расчёт до округления · пример 1ПМ</span>` +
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
    const name = actual ? `Интенсивность · % от ${labels[actual.load.basis.type]}` : 'Интенсивность · % от базы упражнения';
    const tools = `<details class="cb-advanced"${d.weekAdvanced?' open':''}><summary>Дополнительно</summary>
      ${grid(field('Название недели','week-title','text',edits.title??week.name,'data-week-meta maxlength="100"'),
        select('Тип недели','week-phase',edits.phase??week.kind,M.phases,'data-week-meta'),
        numeric('Отдых, с','rest',true),numeric('RPE','rpe',false),numeric('RIR','rir',true),
        numeric('Подходов удержания','holds',true),numeric('До подходов удержания','holdsMax',true),
        numeric('От базы удержания, %','effort',false),numeric('Негатив, с','tempo',false))}
      ${field('Заметки','notes','text',value('notes'),'data-week-input maxlength="500"')}
      ${select('Применить нагрузку','week-scope',edits.scope??'week',
        {week:'Эта неделя',block:'Этот блок',future:'Эта и будущие повторения',source:'Только шаблон'},'data-week-meta')}
      ${panel(btn('Применить','apply-week'),btn('Вернуть настройки шаблона','reset-week'))}
      ${field('Скопировать в недели','week-targets','text',edits.targets,'data-week-meta placeholder="2, 4, 6"')}
      ${panel(btn('Скопировать','copy-many'),btn('Раньше','up'),btn('Позже','down'),btn('Дублировать','duplicate'),btn('Удалить','remove'))}
    </details>`;
    return card(`<h2>Настройки недели ${index+1}</h2>` +
      (past ? note('Период завершён. Нагрузку можно изменить в будущей неделе.') : '') +
      pair(name,'percent','high',false) +
      (!actual ? note('1ПМ, 5ПМ или другую базу можно задать на этапе «Программы».') : '') +
      `<div class="cb-volume">${numeric('Подходы','sets',true)}${pair('Повторения','reps','upper',true)}</div>` +
      pair('Время удержания, с','seconds','longest',true) +
      `<div class="cb-preview">${number('Пример максимума, кг','example-kg',d.exampleKg??40,false,'min="0.001" max="1500"')}` +
      `<div data-week-calculation>${weekLoadPreview(d,index,sources)}</div>` +
      (sources.length ? select('Расчёт для упражнения','preview-row',actual.row.key,
        Object.fromEntries(sources.map(({row})=>[row.key,row.name]))) : '') +
      '</div>' + (past ? '' : tools));
  }

  function weeksStep(d) {
    const saved = state.cycleTemplates || [];
    const index = activeWeek(d);
    const groups = groupWeeks({ weeks:d.weeks, config:d.cfg });
    const group = groups.find(item=>item.weeks.includes(index));
    if (!group) throw Error('Сначала проверь длительность подготовки.');
    return (groups.length>1 ? `<div class="cb-block-selector">${select('Блок','load-block',group.key,
      Object.fromEntries(groups.map(item=>[item.key,item.name])))}</div>` : '') +
      `<div class="cb-week-grid" aria-label="Недели блока">${group.weeks.map(i=>weekTile(d,i,index)).join('')}</div>` +
      weekEditor(d,index) +
      `<details class="cb-advanced"${d.templateAdvanced?' open':''}><summary>Шаблоны и календарь</summary>` +
      panel(btn('Армрестлинг · 7 + 1','arm'),btn('Удержания · 7','holds')) +
      (saved.length ? select('Мои шаблоны','library',saved[0].id,Object.fromEntries(saved.map(t=>[t.id,t.name]))) + btn('Взять за основу','apply-template') : '') +
      panel(btn('＋ Неделя','append'),btn('＋ Разгрузка','deload'),btn('Копировать блок','copy-block'),btn('Сохранить шаблон','save-template')) +
      '</details>';
  }

  function updateWeekSummary(d) {
    const index = activeWeek(d);
    const tile = body.querySelector(`.cb-week[data-value="${index}"] [data-week-percent]`);
    const week = shownWeek(d,index);
    const params = effective(d,week);
    if (tile) {
      tile.innerHTML = week.kind==='rest'?'—':percentMarkup(params.percent,params.high);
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
    const available=(state.programs||[]).filter(p=>p.days?.some(day=>day.exercises?.length));
    let out=card('<h3>Мои программы</h3>'+ (available.map(p=>`<div class="fc-choice"><label><input name="program-v2" type="checkbox" value="${esc(p.id)}" ${d.programs.includes(p.id)?'checked':''}>${esc(p.name)}</label></div>`).join('')||note('Сохрани черновик и добавь программу на экране «Планы».')));
    if (!selected(d).length) return out;
    const c=M.buildCycle(selected(d),d);
    out+=card(`<h3>${c.days.length} занятий в рабочую неделю</h3>`+
      note('Каждый выбранный день программы — отдельное занятие. Замеры добровольны. Можно заполнять в разные дни или внести рабочий вес в зале.')+
      c.days.map(day=>grid(select(day.name+' · '+c.programs.find(p=>p.id===day.programId).name,'weekday',day.weekday,M.weekdays,`data-day="${esc(day.key)}"`),day.copyOf?btn('Убрать повтор','remove-day',day.key):btn('＋ Ещё день','extra-day',day.key))).join(''));
    return out+c.days.map(day=>card(`<h3>${esc(day.name)}</h3>`+btn('Нагрузка программы','program-rule',day.rows[0].programKey)+day.rows.map(row=>{
      const s=row.spec, control=s.history.filter(b=>b.side===s.side).at(-1);
      return `<button class="cb-row" data-cb="profile" data-value="${esc(row.key)}"><span>${esc(row.name)}<small>${motions[s.motion]} · ${esc(control?labels[control.type]+' '+control.value+' кг':s.manual?weightText(s.manual):'Настроить вес')}</small></span>›</button>`;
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
      p.range?'Диапазон '+rangeLabel(...p.range)+' кг':'',loadText(p),
      p.side!=='both'?sides[p.side]:'',p.tempo?'Негатив '+p.tempo+' с':'',p.rest?'Отдых '+p.rest+' с':'',
      p.rir!=null?'RIR '+p.rir:'',p.rpe?'RPE '+p.rpe:'',p.notes].filter(Boolean).join(' · ');
  }
  function warnings(c,items) {
    const warnings=new Set();
    for (const item of items) {
      if (item.state!=='pending' || item.locked) continue;
      for (const row of item.day.rows) {
        const p=M.plannedLoad(c,item.week,row);
        const max=M.parameters(c,c.weeks[item.week],row).values.high;
        if (p.weight==null) warnings.add('Пустой вес — укажи максимум или введи вес в тренировке.');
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
      return `<details><summary>${changed?'Δ ':''}${dateText(s.date)} · ${esc(s.day.name)} · ${s.snapshot?'зафиксировано':esc(localLabel(c.weeks[s.week]))}</summary>`+
        snap.rows.map(p=>`<p><b>${esc(p.name)}</b> · ${esc(detailLoad(p))}</p>`).join('')+'</details>';
    });
    view.canLaunch=all.length>0;
    const blocks=Math.max(...c.weeks.map(w=>w.block));
    return card(`<h3>${esc(c.name)}</h3>`+note(`${dateText(c.start)} — ${dateText(c.end)} · ${c.weeks.length} нед. · блоков ${blocks} · занятий ${all.length}`)+
      note(`Разгрузка и отдых · ${c.weeks.filter(w=>['rest','deload'].includes(w.kind)).length} нед. · подводка ${c.weeks.filter(w=>w.kind==='taper').length} нед.`)+
      (c.competition?note('Соревнования · '+dateText(c.competition)):'')+'</div>'+charts(c)+
      alerts.map(text=>`<p class="fc-warning">${esc(text)}</p>`).join('')+
      (old?note('Δ — изменённые или новые занятия. Сохранённые результаты не меняются.')+
        [...before.values()].map(s=>note('Убрать из плана · '+dateText(s.date)+' · '+s.day.name)).join(''):'')+
      (all.length?'':note('Для выбранных дат нет занятий. Измени дни.')))+
      card('<h3>Календарь</h3>'+display.join(''));
  }
  function renderBuilder(d) {
    heading.textContent = d.step === 0 ? 'Конструктор цикла' : levels[d.step];
    const form = d.form;
    const step = `<p class="cb-step">Этап ${d.step+1} из 4</p>`;
    try {
      body.innerHTML = (d.step===0 && !form?'':step) + (form ? (form.type==='profile' ? profileForm(d,form) : ruleForm(d,form)) :
        [settingsStep,weeksStep,programStep,preview][d.step](d));
      const next = ['Далее · Настройка нагрузки','Далее · Программы','Далее · Предпросмотр'][d.step];
      const primary = form ? '' : d.step<3 ? btn(next,'forward','',true) :
        view.canLaunch ? btn(d.editing?'Сохранить изменения':'Начать цикл','launch','',true) : '';
      footer.innerHTML = `<div class="cb-step-actions">${primary}<div class="cb-step-aux">` +
        (form ? btn('Отменить правку','cancel-form') : undoDraft ? btn('Отменить последнее','undo') : '') +
        btn('Сохранить черновик','draft') + '</div></div>';
    } catch (error) {
      body.innerHTML = step + btn('Вернуться','previous');
      actionError(error);
    }
  }

  function weekNumber(c,i) {
    const w=c.weeks[i];
    return `Блок ${w.block} из ${Math.max(...c.weeks.map(v=>v.block))} · ${localLabel(w)} ${w.local} из ${w.size} · Общая неделя ${i+1} из ${c.weeks.length}`;
  }
  function dataCard(c,s) {
    const info=s.snapshot||M.snapshot(c,s);
    const actions=panel(s.workout?journalButton(s.workout):
      (s.state!=='skipped' && c.status==='active'?button(s.state==='started'?'Продолжить':'Начать тренировку','session-start',`data-session="${s.key}"`,true):''),
      s.locked||s.snapshot?'':s.state==='skipped'?button('Вернуть','session-unskip',`data-session="${s.key}"`):
      button('Перенести','session-move',`data-session="${s.key}"`)+button('Пропустить','session-skip',`data-session="${s.key}"`));
    return card(`<h3>${esc(s.day.name)} · ${dateText(s.date)}</h3>`+
      info.rows.map(r=>`<div class="fc-load"><b>${esc(r.name)}</b>${note(detailLoad(r))}`+
        note(Object.entries(r.origins||{}).filter(([k])=>['percent','sets','reps','seconds','weight','tempo'].includes(k) && (k!=='percent' || r.basis) && (k!=='seconds'||r.unit) && (k!=='reps'||!r.unit) && (k!=='tempo'||r.motion==='eccentric')).map(([k,v])=>captions[k]+' — '+v).join(' · '))+'</div>').join('')+actions);
  }
  function groupWeeks(plan) {
    const groups = new Map();
    const classic = plan.version === 1;
    let classicBlock = 1;
    let previousKind;
    for (const [index, week] of plan.weeks.entries()) {
      const kind = classic ? M.weekKind(plan,index) : week.kind;
      const prep = kind === 'taper';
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

  function graphWeeks(cycle) {
    if (cycle.version === 2) return cycle.weeks.map(week => ({ kind:week.kind, ...effective(cycle,week) }));
    const template = { ...cycle, weeks:cycle.weeks.map(week => ({ ...week, loads:{} })) };
    const percentRows = rows(cycle).filter(row => row.selected);
    return template.weeks.map((_,index) => {
      const values = percentRows.map(row => M.plannedLoad(template,index,row).percent);
      return { kind:M.weekKind(template,index), percent:values.length ? Math.min(...values) : null,
        high:values.length ? Math.max(...values) : null };
    });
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

  function overview(c) {
    const draft=c.status==='draft', classic=c.version===1;
    const all=sessions(c), next=nextSession(c);
    const current=Math.floor((M.dayNumber(today())-M.dayNumber(c.start))/7);
    view.index??=draft?c.week:next?.week??(c.weeks[current]?current:0);
    if(!c.weeks[view.index])view.index=0;
    const i=view.index, week=c.weeks[i], items=all.filter(s=>s.week===i);
    const kind=M.weekKind(c,i);
    const completed=new Set(all.filter(s=>s.state==='done').map(s=>s.week)
      .filter(n=>all.every(s=>s.week!==n||s.state==='done')));
    const weeks=graphWeeks(c);
    const summary=cycleStatus(c)+' · '+c.weeks.length+' '+weekNoun(c.weeks.length);
    heading.textContent=c.name;
    const details=classic?items.map(s=>dayPlan(c,s,draft)).join(''):items.map(s=>dataCard(c,s)).join('');
    const config=classic?panel(button('Стартовые замеры','classic-bases'),button('Упражнения цикла','classic-rows')):
      panel(btn('Повторить неделю','repeat-week',i),btn('Пропустить неделю','skip-week',i),
        btn('Создать копию','clone'),c.status!=='finished'?btn(c.status==='paused'?'Возобновить':'Приостановить','pause'):'',
        c.status!=='finished'?btn('Завершить досрочно','end'):'');
    body.innerHTML='<div class="cb-overview-hero">'+note(summary+' · '+dateText(c.start)+' – '+dateText(M.endDate(c)))+
      (c.competition?note('Соревнования · '+dateText(c.competition)):'')+
      personalNav(c,i)+weekHead(i,kind,btn('Изменить нагрузку','plan',i))+
      (!classic?note(localLabel(week)+' · '+(kind==='rest'?'Без тренировок':labelPlan(effective(c,week)))):'')+
      (details||note('В эту неделю нет занятий.'))+
      (classic?weekOptions(c,i):'')+
      (draft?settings(c)+draftControls(c,all):'')+
      '<details class="cb-advanced"><summary>Дополнительно</summary>'+config+'</details>'+
      '<details class="cb-chart-panel"><summary>График нагрузки</summary>'+
      note(classic?'% по шаблону · диапазон по упражнениям':'% по шаблону недели')+
      groupWeeks(c).map(group=>blockGraph(c,weeks,group,current,completed)).join('')+'</details>';
    footer.innerHTML=draft?button('Сохранить черновик','close','',true):
      '<div class="cb-overview-actions">'+btn('Редактировать цикл','edit')+btn('Прогресс','stats')+'</div>';
  }

  function weekOptions(c,i){
    const choices=c.weeks.map((_,n)=>n===i?'':option(n,false,'Неделя '+(n+1))).join('');
    return '<details class="cb-advanced"><summary>Настройки недели</summary>'+
      select('Тип недели','kind',c.weeks[i].kind||'',{'':'По шаблону',...weekLabels})+
      (choices?'<label class="fc-field">Скопировать настройки в<select name="copy-to">'+choices+'</select></label>'+
        button('Копировать','copy-week'):'')+'</details>';
  }
  function draftControls(c,all){
    const missing=[...groups(c)].filter(([k])=>!c.bases[k]).map(([,g])=>g.row.name);
    const blocked=[...new Set([...missing,...M.readiness(c,all)])];
    return '<p class="fc-warning" data-readiness'+(blocked.length?'':' hidden')+'>Проверь замеры и вес · '+esc(blocked.join(', '))+'</p>'+
      button('Запустить цикл','activate',blocked.length||!nextSession(c)?'disabled':'',true);
  }
  function classicStep(c,step){
    heading.textContent=c.name;
    body.innerHTML=note(cycleStatus(c)+' · '+dateText(c.start)+' – '+dateText(M.endDate(c)))+
      personalNav(c,view.index??c.week)+weekHead(view.index??c.week,M.weekKind(c,view.index??c.week),'')+
      '<h2>'+stages[step]+'</h2>'+[selection,measurements][step](c);
    footer.innerHTML=panel(button('Далее','next','',true),button(c.status==='draft'?'Сохранить черновик':'Готово','close'));
    previewBasis();
  }

  function weekDetails(c) {
    const index = view.index;
    const week = c.weeks[index];
    const items = sessions(c).filter(item=>item.week===index);
    heading.textContent = `Неделя ${index+1}`;
    if (c.version === 1) {
      body.innerHTML = card(`<h1>${M.phases[M.weekKind(c,index)]}</h1>` +
        note(`${dateText(weekStart(c,index))} — ${dateText(weekEnd(c,index))}`)) +
        (items.length ? items.map(item=>dayPlan(c,item,false)).join('') : note('В эту неделю нет занятий.'));
      footer.innerHTML = btn('Редактировать нагрузку','plan',index,true);
      return;
    }
    const percent = effective(c,week);
    body.innerHTML = card(`<h1>${esc(localLabel(week))}</h1>${note(weekNumber(c,index))}` +
      note(`${dateText(weekStart(c,index))} — ${dateText(weekEnd(c,index))}`) +
      (week.kind === 'rest' ? note('Отдых. Занятия не назначены.') :
        `<strong>${esc(labelPlan(percent))}</strong>` + note('Шаблон недели. Индивидуальная нагрузка указана по упражнениям.'))) +
      items.map(item=>dataCard(c,item)).join('') +
      (!items.length && week.kind!=='rest' ? note('В эту неделю нет занятий.') : '') +
      `<details class="cb-advanced"><summary>Действия с неделей</summary>`+
      panel(btn('Повторить неделю','repeat-week',index),btn('Пропустить неделю','skip-week',index))+'</details>';
    footer.innerHTML = btn('Редактировать нагрузку','plan',index,true);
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
      case 'resume':return editDraft(loadDraft());
      case 'fresh': {
        localStorage.removeItem(draftKey);
        const original = cycleById(view.cycleId);
        return original ? fromCycle(original,false,view.step,view.weekIndex) : newBuilder(view.programId);
      }
      case 'keep':saveExit(true);return;
      case 'discard':saveExit(false);return;
      case 'jump': return show({type:'week',id:c.id,index:+value,returnTo:view,returnScroll:pos()});
      case 'stats':return show({type:'stats',id:c.id,returnTo:view});
      case 'plan':return c.version===1 ? openClassicLoad(c,+value) : fromCycle(c,false,1,Number(value)||0);
      case 'edit':return c.version===1 ? show({type:'classic-settings',id:c.id,returnTo:view}) : fromCycle(c);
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
        if (c.competition) throw Error('При фиксированном старте скопируй нагрузку в свободную неделю через «План по неделям».');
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
    const draft=view?.d??view?.returnTo?.d;
    const original=draft?.editing && cycleById(draft.id);
    if (!keep) localStorage.removeItem(draftKey);
    if (original) {remember(original.id); return show({type:'cycle',id:original.id});}
    close();renderAll();
  }
  function editAction(act,value) {
    const d = view.d;
    const f = d.form;
    const i = activeWeek(d);
    const w = d.weeks[i];
    const checkpoint=()=>{undoDraft=structuredClone(d);delete undoDraft.form;};
    switch(act) {
      case 'previous':return builderBack();
      case 'classic':localStorage.removeItem(draftKey);remember(null);return show({type:'setup',programId:d.programs[0],start:today(),end:M.addDays(today(),55)});
      case 'length':d.cfg.work=+value;d.cfg.end='';break;
      case 'draft':saveDraft();return saveExit(true);
      case 'forward':
        if (!d.step && !syncCalendar(d)) return;
        if (d.step===1) flushWeeks(d);
        if (d.step===2) candidate(d);
        d.step++;break;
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
        d.weekIndex = +value;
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
          for (const n of targets) if (!pastWeek(d,n-1)) d.weeks = M.applyWeek(d.weeks,n-1,change);
        } else if (scope==='block' && act==='apply-week') {
          const patch = Object.fromEntries(Object.keys(pending.params).filter(key=>overrides[key]!=null)
            .map(key=>[key,overrides[key]]));
          d.blocks[w.block] = {...d.blocks[w.block],...patch};
        } else {
          const firstEditable = d.weeks.findIndex((_,index)=>!pastWeek(d,index));
          d.weeks = M.applyWeek(d.weeks,i,change,act==='reset-week'?'week':scope,firstEditable);
        }
        d.weekAdvanced = false;
        break;
      }
      case 'up':case 'down': {
        const j=i+(act==='up'?-1:1);
        if (!d.weeks[j] || pastWeek(d,i) || pastWeek(d,j)) return;
        checkpoint();
        flushWeeks(d);
        const swap=(a,b)=>({...a,kind:b.kind,name:b.name,plan:b.plan,rules:b.rules,overrides:b.overrides});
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
      case 'launch':{
        const cycle=candidate(d);
        const alerts=warnings(cycle,sessions(cycle));
        const confirmation = d.editing ? 'Сохранить изменения будущих занятий?' : 'Начать цикл с указанными значениями?';
        if ((d.editing || alerts.length) && !confirm([confirmation,...alerts].join('\n'))) return;
        const old=cycleById(cycle.id);
        if (old && !d.editing) throw Error('Такой идентификатор уже существует. Начни новый цикл.');
        if (old) {
          const removed=rows(old).filter(r=>!rows(cycle).some(n=>n.key===r.key));
          if (removed.length && !confirm('В новом плане отсутствуют упражнения · '+removed.map(r=>r.name).join(', ')+'. Сохранить замену программы?')) return;
          localStorage.setItem('forge_cycle_before_edit_v2',JSON.stringify(old));
        }
        if (!put(cycle)) throw Error('План не сохранён. Проверь данные и свободное место.');
        localStorage.removeItem(draftKey);remember(cycle.id);renderStrength();
        window.ForgeCycleWorkout.repaintProgram();
        return show({type:'cycle',id:cycle.id});
      }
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
      if (form) {
        if (target.hasAttribute('data-param')) form.params[name] = value;
        else if (['motion','side','round','pick','timed'].includes(name)) form.spec[name] = name==='timed' ? value==='true' : value;
        else if (name==='focus') {
          form.focus = value;
          form.params = {...ruleTarget(d,form)[ruleKey(form)]};
        } else form[name] = value;
        redraw = ['motion','method','side','focus'].includes(name);
      } else if (target.hasAttribute('data-week-input')) {
        weekChanges(d,activeWeek(d)).params[name] = value;
        updateWeekSummary(d);
      } else if (target.hasAttribute('data-week-meta')) {
        const key = name.replace('week-','');
        weekChanges(d,activeWeek(d))[key] = value;
        updateWeekSummary(d);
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
    const cycle = cycles().find(item => M.includesProgram(item, program.id));
    if(!summaryOnly&&(references(program.id).length>1||draftFor(program.id)))return card(button('Связанные циклы','open','data-program="'+esc(program.id)+'"'));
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
    if(!newCycle&&references(programId).length>1)return show({type:'linked',programId});
    if(!newCycle&&draftFor(programId))return editDraft(loadDraft());
    const cycle = !newCycle && linked(programId)[0];
    if (!cycle) return newBuilder(programId);
    remember(cycle.id);
    show({ type: 'cycle', id: cycle.id });
  }

  function templateCards() {
    return ARM_PROGRAM_TEMPLATES.map((template, index) => card(
      '<h3>' + esc(template.name) + '</h3><p class="fc-muted">Армрестлинг · ' + template.exercises.length + ' упражнений</p>' +
      button('Открыть шаблон', 'template', 'data-index="' + index + '"'))).join('');
  }

  function templateRows(template) {
    const catalog = new Map(forgeRefreshCatalog().map(entry => [forgeClean(entry.name), entry.name]));
    return template.exercises.map(row => ({ ...row,
      matched: catalog.get(forgeClean(row.name)) || catalog.get(forgeClean(row.catalogName || '')),
    }));
  }

  function renderTemplate(index) {
    const template = ARM_PROGRAM_TEMPLATES[index];
    heading.textContent = template.name;
    const previous = state.programs.some(program => program.templateSource === template.id);
    body.innerHTML = card('<h3>День 1 · ' + template.day + '</h3><ol class="fc-facts">' +
      templateRows(template).map(row => '<li>' + esc(row.name) +
        (row.unit ? ' · удержание' : '') + (!row.matched ? ' · своё упражнение' : '') + '</li>').join('') + '</ol>' +
      '<p class="fc-muted">Подходы, нагрузка и повторы или секунды задаются в программе либо в плане цикла.</p>' +
      button(previous ? 'Открыть мою копию' : 'Добавить в мои программы', 'template-save', '', true));
  }

  function saveTemplate(index) {
    const template = ARM_PROGRAM_TEMPLATES[index];
    const previous = state.programs.find(program => program.templateSource === template.id);
    if (previous) { close(); return n8OpenProgram(previous.id); }
    const rows = templateRows(template);
    const customExercises = state.customExercises.slice();
    const customExerciseDetails = { ...state.customExerciseDetails };
    for (const row of rows) {
      if (!row.matched && !customExercises.includes(row.name)) {
        customExercises.push(row.name);
        customExerciseDetails[row.name] = {id: 'custom-' + uid(), group: 'Предплечья', equipment: 'Другое'};
      }
    }
    const exercises = rows.map(row => row.matched || row.name);
    const exerciseConfig = Object.fromEntries(rows.map((row, i) => [exercises[i],
      {sets:null, weight:null, ...(row.unit ? {unit:'seconds', seconds:null} : {reps:null})}]));
    const exerciseRefs = exercises.map(name => ({ exerciseId: customExerciseDetails[name]?.id || forgeExerciseId(name), sourceName: name }));
    const program = { id: uid(), name: template.name, templateSource: template.id,
      days: [{day: template.day, name: template.name, focus:'Армрестлинг', exercises, exerciseConfig, exerciseRefs}],
      progression: {enabled:false, step:2.5} };
    if (!commit({...state, customExercises, customExerciseDetails, programs:[...state.programs, program]})) return;
    window.ForgeAnalytics?.('program_created');
    close();
    n8OpenProgram(program.id);
  }
  const glyph = path => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>';
  const barbell=glyph('M2 10v4m3-7v10M8 5v14m0-7h8m0-7v14m3-12v10m3-7v4');
  const icons=[barbell,glyph('M4 20v-4m5 4v-9m5 9V7m5 13V3'),glyph('M6 4h12v5a6 6 0 0 1-12 0zM6 6H2q0 6 5 6m11-6h4q0 6-5 6m-5 3v6m-4 0h8'),glyph('M14 2 4 14h7l-1 8 10-12h-8z')];
  const layers=glyph('m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5');
  const draftFor=id=>{const d=loadDraft();return d?.programs?.includes(id)?d:null};
  const linked=id=>cycles().filter(c=>M.includesProgram(c,id));
  const references=id=>linked(id).map(c=>(c.status==='draft'?'черновик ':'цикл ')+c.name)
    .concat(draftFor(id)?['черновик конструктора']:[]);
  const cycleStatus=c=>c.status==='draft'?'Черновик':c.status==='paused'?'На паузе':
    c.status==='finished'||!nextSession(c)?'Завершён':'Активен';
  function hubCard(name,dates,status,attrs,draft){
    return `<button class="fh-entry" ${attrs}>${layers}<span><b>${esc(name)}</b>
      <small>${esc(dates)}</small><small>${esc(status)}</small>
      ${draft?'<strong>Продолжить настройку</strong>':''}</span>›</button>`;
  }
  function personalList(items,d){
    return items.map(c=>hubCard(c.name,dateText(c.start)+' – '+dateText(M.endDate(c)),
      c.weeks.length+' '+weekNoun(c.weeks.length)+' · '+cycleStatus(c),
      'data-fc="open-id" data-cycle="'+esc(c.id)+'"',c.status==='draft')).join('')+
      (d?hubCard(d.cfg.name||'Мой цикл',[d.cfg.start,d.cfg.end||d.end].filter(Boolean).map(dateText).join(' – '),
        'Черновик · этап '+(d.step+1)+' из 4','data-fc="resume-card"',true):'');
  }
  function calendarBlock(){
    const items=personalList(cycles(),loadDraft());
    return `<div class="fh-hub">${button('＋ Создать цикл','new','',true)}
      <h2>Мои циклы</h2>${items||note('Здесь появятся твои циклы и черновики.')}
      <h2>Готовая силовая подготовка</h2><div class="fh-blocks">
      ${PL_CYCLES.map((c,i)=>blockButton(c.name,i,'strength',pl().active&&pl().cycle===i,icons[i])).join('')}</div></div>`;
  }
  function blockButton(name,index,action,selected,icon=barbell){
    return `<button data-fc="${action}" data-index="${index}" aria-pressed="${selected}">${icon}<b>${esc(name)}</b></button>`;
  }
  const phaseNames={...M.phases,test5:'Тест 5ПМ',test1:'Тест 1ПМ',competition:'Соревнования'};
  const marks={deload:'↓',rest:'Ⅱ',test:'★',test1:'★',test5:'★',competition:'⚑',taper:'↘',heavy:'↑'};
  function navigator(blocks,active,indices,index,kindAt){
    return `<h2>Блоки подготовки</h2><div class="fh-blocks">${blocks.map((name,i)=>blockButton(name,i,'block',active===i)).join('')}</div>
      <h2>Недели программы</h2><div class="fh-weeks">${indices.map(i=>{
        const kind=kindAt(i);
        return `<button data-fc="pick-week" data-index="${i}" aria-pressed="${i===index}"
          aria-label="Неделя ${i+1} · ${esc(phaseNames[kind])}">${i+1}${marks[kind]?' '+marks[kind]:''}</button>`;
      }).join('')}</div>`;
  }
  function weekHead(index,kind,action){
    return `<div class="fh-week-head"><div><h2>Неделя ${index+1}</h2>${note(phaseNames[kind]+(kind==='work'?' неделя':''))}</div>${action}</div>`;
  }
  function personalNav(c,index){
    const blocks=groupWeeks(c),active=blocks.findIndex(b=>b.weeks.includes(index));
    return navigator(blocks.map(b=>b.name),active,blocks[active].weeks,index,i=>M.weekKind(c,i));
  }

  // Preview only a clone. Partially configured plans need not have programs yet.
  function draftOverview(saved){
    const d=structuredClone(saved);
    try{
      if(!d.weeks.length||geometry(d)!==d.geometry){
        const calendar=builderCalendar(d);
        d.weeks=calendar.weeks;
        d.end=calendar.end;
      }else flushWeeks(d);
    }catch{return editDraft(saved)}
    if(!d.weeks.length)return editDraft(saved);
    remember('@preview');
    show({type:'draft-summary',d,index:activeWeek(d)});
  }
  function renderDraftSummary(){
    const {d,index}=view,week=d.weeks[index];
    heading.textContent=d.cfg.name||'Мой цикл';
    let days='';
    if(d.programs.length){
      try{
        const cycle=candidate(d);
        days=sessions(cycle).filter(item=>item.week===index).map(item=>{
          const plan=item.snapshot||M.snapshot(cycle,item);
          return card('<h3>'+esc(item.day.name)+' · '+dateText(item.date)+'</h3>'+
            plan.rows.map(row=>'<b>'+esc(row.name)+'</b>'+note(detailLoad(row))).join(''));
        }).join('');
      }catch{days=note('Для расчёта проверь параметры упражнений в конструкторе.')}
    }
    body.innerHTML=note('Черновик · '+dateText(d.cfg.start)+' – '+dateText(d.end))+
      personalNav({weeks:d.weeks,config:d.cfg},index)+weekHead(index,week.kind,'')+
      (week.kind==='rest'?note('Без тренировок'):note(labelPlan(effective(d,week)))+
        (days||note('Выбери программу на этапе 3, чтобы увидеть занятия.')));
    footer.innerHTML=button('Продолжить настройку','continue-builder','',true);
  }
  function showStrength(block,index){
    const s=pl();
    index??=s.cycle===block?s.week:0;
    remember('@strength:'+block+':'+index);
    show({type:'strength',block,index});
  }
  function strengthView(){
    const {block,index}=view, s=pl(), c=PL_CYCLES[block], w=plWeek(block,index);
    const active=s.active&&s.cycle===block;
    const records=state.workouts.filter(row=>row.cycleMeta?.cycle===block&&row.cycleMeta.week===index);
    heading.textContent=c.name;
    const pick=navigator(PL_CYCLES.map(item=>item.name),block,c.weeks.map((_,i)=>i),index,i=>c.weeks[i][2]||(block===3?'taper':'work'));
    const days=PL_KEYS.map((key,i)=>{
      const lift=PL_LIFTS[key],code=plPlanKey(block,index,key),manual=s.overrides[code]!=null;
      const meta=state.active?.cycleMeta;
      const running=meta?.cycle===block&&meta.week===index&&meta.lift===key;
      const history=records.filter(row=>row.cycleMeta.lift===key);
      const load=w[0]?w[1][i]+' · '+plFormat(plWeight(key,block,index))+' кг':
        w[2]==='competition'?'27 мая 2027':phaseNames[w[2]];
      return card(`<h3>${lift.day} · ${esc(lift.name)}</h3><b>${esc(lift.exercise)}</b>
        ${note(load)}${w[0]?note((manual?'Задан вручную · шаблон ':'')+w[0][i]+'% от ТМ · '+plFormat(plBase(key))+' кг'):''}
        ${s.completed[code]?note('Выполнено · '+s.completed[code]):''}
        ${history.map(row=>'<details><summary>История · '+dateText(row.date)+'</summary>'+note(row.cycleMeta.sets+' × '+row.cycleMeta.reps+' · '+row.cycleMeta.prescribed+' кг по плану')+
          (row.exercises||[]).map(ex=>note(ex.name+' · '+ex.sets.filter(set=>set.done).map(set=>set.weight+' кг × '+set.reps).join(', '))).join('')+'</details>').join('')}
        ${button(running?'Продолжить':w[0]?(state.active?'К текущей тренировке':'Начать'):w[2]==='competition'?'Попытки':'Записать тест','lift','data-key="'+key+'"',true)}`);
    }).join('');
    body.innerHTML=note('Силовая подготовка · '+c.period+' · '+(active?'Активен':'Просмотр'))+pick+
      weekHead(index,w[2]||(block===3?'taper':'work'),w[0]?button('Изменить нагрузку','weights'):'')+days+
      panel(button(active?'Остановить цикл':'Выбрать цикл','strength-toggle'),button('Следующая неделя','advance'))+
      '<details class="cb-advanced"><summary>Дополнительно</summary>'+note(c.description)+
      note('Подсобные упражнения добавляются в журнале. Для них можно задать вес вручную.')+
      s.logs.filter(x=>x.cycle===block).map(x=>note(dateText(x.date)+' · '+PL_LIFTS[x.lift]?.name+' · '+x.value+' кг')).join('')+'</details>';
    footer.innerHTML=button('Тренировочные максимумы','maxima');
  }
  function strengthForm(){
    const {type,block,index,key}=view,s=pl();
    if(type==='attempt'){
      heading.textContent='Результат · '+PL_LIFTS[key].name;
      const a=plWeek(block,index),base=s.one[key]>0?s.one[key]:plEstimated1(key);
      body.innerHTML=card(note(phaseNames[a[2]])+(a[2]==='competition'?note('Попытки от '+(s.one[key]>0?'фактического':'расчётного')+' 1ПМ · '+[90,95,100].map(p=>p+'% — '+plFormat(plRound(base*p/100))+' кг').join(' · ')):'')+number('Успешный вес, кг','test',null,false));
    }else if(type==='weights'){
      heading.textContent='Нагрузка · неделя '+(index+1);
      body.innerHTML=card(note('Пустое поле возвращает расчёт по максимуму.')+PL_KEYS.map(k=>
        number(PL_LIFTS[k].name+' · кг',k,s.overrides[plPlanKey(block,index,k)],false,'placeholder="'+plWeight(k,block,index)+'"')).join('')+button('Вернуть автоматический расчёт','reset-weight'));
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
    }else if(type==='weights'){
      for(const k of PL_KEYS){
        const id=plPlanKey(block,index,k);
        if(read(k)==='')delete s.overrides[id];else s.overrides[id]=+read(k);
      }
    }else{
      s.mode=read('mode');
      for(const k of PL_KEYS)for(const kind of ['five','one'])s[kind][k]=+read(kind+k);
    }
    if(confirm('Применить изменения к будущим тренировкам?')&&commit({...state,strength:s}))back();
  }

  function nextAction() {
    return cycles().filter(cycle => cycle.status === 'active')
      .map(cycle => ({ cycle, session: nextSession(cycle) }))
      .filter(item => item.session).sort((a, b) => a.session.date.localeCompare(b.session.date))[0] || null;
  }

  function renderSetup() {
    const available = (state.programs || []).filter(program => program.days?.some(day => day.exercises?.length));
    heading.textContent = 'Создать цикл';
    body.innerHTML = card('<div class="fc-grid fc-settings-grid">' +
      field('Начало цикла', 'start', 'date', view.start) + field('Конец цикла', 'end', 'date', view.end) + '</div>' +
      '<p class="fc-muted" data-length aria-live="polite"></p>') +
      card('<label class="fc-field"><span>Модель нагрузки</span><select name="preset">' +
        Object.entries(M.presets).map(([id, preset]) => option(id, id === 'general', preset.label)).join('') +
        '</select></label><p class="fc-muted" data-preset-explanation aria-live="polite"></p>') +
      card('<h3>Программы</h3><p class="fc-muted">Выбери одну или несколько программ.</p>' +
        (available.length ? available.map(program => '<div class="fc-choice"><label><input type="checkbox" name="program" value="' +
          esc(program.id) + '"' + (program.id === view.programId ? ' checked' : '') + '><span>' + esc(program.name) +
          '<small>' + program.days.filter(day => day.exercises?.length).map(day => esc(day.day || day.name)).join(' · ') +
          '</small></span></label></div>').join('') : '<p class="fc-warning">Сначала добавь готовую программу или создай свою.</p>')) +
      '<p data-setup-error class="fc-warning" role="status"></p>' +
      panel(button('Далее', 'create', '', true), button('Отмена', 'close'));
    updateSetup();
  }

  function updateSetup() {
    const start = body.querySelector('[name="start"]').value;
    const end = body.querySelector('[name="end"]').value;
    const count = M.weekCount(start, end);
    body.querySelector('[data-length]').textContent = count ? 'Недель в плане: ' + count : 'Выбери период от одного дня до 52 недель.';
    body.querySelector('[data-preset-explanation]').textContent = M.presets[body.querySelector('[name="preset"]').value].description;
    body.querySelector('[data-fc="create"]').disabled = !count || !body.querySelector('[name="program"]:checked');
  }

  function create() {
    const selected = new Set([...body.querySelectorAll('[name="program"]:checked')].map(input => input.value));
    try {
      const cycle = M.createCycle(state.programs.filter(program => selected.has(program.id)),
        body.querySelector('[name="start"]').value, uid(), body.querySelector('[name="end"]').value,
        body.querySelector('[name="preset"]').value);
      if (!put(cycle)) return;
      remember(cycle.id);
      show({ type: 'cycle', id: cycle.id });
    } catch (error) { body.querySelector('[data-setup-error]').textContent = error.message; }
  }

  function stage(index) {
    if (view.type === 'classic') {
      if(index===2)return show(view.returnTo);
      view.stage = index;
      return show(view);
    }
    if (!update(cycle => { cycle.stage = index; })) return;
    show(view);
  }

  function allowCloseClassic() {
    if (view?.type === 'classic-load' && classicLoadChanged()) return confirm('Выйти без сохранения нагрузки?');
    if (view?.type === 'classic-settings' && settingsDraft) return confirm('Выйти без сохранения параметров цикла?');
    return true;
  }

  function back() {
    if (!dialog.open) return false;
    if (view?.type==='builder') return builderBack();
    if (!allowCloseClassic()) return true;
    const cycle = cycleById(view?.id);
    if (editor) {
      editor = null;
      renderAt(pos());
    } else if (view?.returnTo) {
      show(view.returnTo,view.returnScroll??0);
    } else if (view?.type === 'cycle' && cycle?.status === 'draft' && cycle.stage > 0) {
      stage(cycle.stage - 1);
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
    const hold = groups(cycleById(view.id)).get(editor.key).row.unit === 'seconds';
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
    return format(load.percent) + '% от ' + labels[load.basis.type] + ' · ' + format(kg) + ' кг → ' +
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

  function settings(cycle, modern = false) {
    const draft = settingsDraft || { ...cycle, end: M.endDate(cycle) };
    const dates = field('Начало цикла', 'start', 'date', draft.start) +
      field('Конец цикла', 'end', 'date', draft.end);
    const competition = field('Дата соревнований', 'competition', 'date', draft.competition, 'data-date-optional');
    const loading = number('Шаг веса, кг', 'step', draft.step, false, 'min="0.01" max="100"') +
      '<label class="fc-field"><span>Режим прогрессии</span><select name="mode">' +
      option('fixed', draft.mode === 'fixed', 'Фиксированный') +
      option('flexible', draft.mode === 'flexible', 'Гибкий') + '</select></label>';
    const flexible = '<div class="fc-flex-options"' + (draft.mode === 'fixed' ? ' hidden' : '') + '>' +
      '<p class="fc-muted">Если все рабочие подходы выполнены, FORGE может предложить увеличить будущие веса. Для упражнения в каждом подходе нужен запас выше указанной цели или достаточно дополнительных повторов.</p>' +
      grid(number('Целевой запас (RIR)', 'targetRir', draft.targetRir, true),
        number('Доп. повторы в подходе', 'extraReps', draft.extraReps, true),
        number('Увеличение базы, %', 'increase', draft.increase, false)) + '</div>';
    const error = '<p class="fc-warning" data-settings-error hidden role="status"></p>';
    if (modern) return '<section class="fc-card fc-settings cb-legacy-settings"><h1>Параметры подготовки</h1>' +
      field('Название цикла','name','text',draft.name,'maxlength="200" required') +
      `<div class="cb-date-pair">${dates}</div>${competition}` +
      (cycle.preset ? note('Модель нагрузки · '+M.presets[cycle.preset].label) : '') +
      '<details class="cb-advanced"><summary>Дополнительно</summary>'+grid(loading)+flexible+'</details>'+error+'</section>';
    return '<details class="fc-card fc-settings"><summary>Настройки цикла</summary>' +
      grid(dates,competition,loading) +
      '<p class="fc-muted">Чтобы оставить время до соревнований, выбери более раннюю тяжёлую неделю и подводку в конце.</p>' +
      flexible + error +
      panel(button('Сохранить настройки', 'save-settings', '', true)) + '</details>';
  }

  function loadInputs(row, load, attrs = '', basisLabel = 'От базы, %') {
    const duration = M.durationKey(row);
    return number('Подходы','sets',load.sets,true,'min="1" max="30" placeholder="—" data-load-field '+attrs) +
      number(duration === 'seconds' ? 'Удержание, с' : 'Повторы',duration,load[duration],true,
        'min="1" max="'+M.limits[duration]+'" placeholder="—" data-load-field '+attrs) +
      (row.selected ? number(basisLabel,'percent',load.percent,false,'min="1" max="100" data-load-field '+attrs)
        : number('Вес, кг','weight',load.weight,false,'min="0" max="1500" placeholder="—" data-load-field '+attrs));
  }

  function dayPlan(cycle, session, editable = true) {
    const { day, week, key, date, snapshot, state: status, workout } = session;
    const captions = { pending: 'По плану', skipped: 'Пропущено', started: 'В процессе', done: 'Завершено' };
    const props = 'data-session="' + key + '"';
    const actions = {
      pending: (cycle.status === 'active' ? button('Начать тренировку', 'session-start', props, true) : '') +
        button('Перенести', 'session-move', props) + button('Отметить пропуск', 'session-skip', props),
      skipped: button('Вернуть в расписание', 'session-unskip', props),
      started: button('Продолжить тренировку', 'session-start', props, true),
      done: journalButton(workout),
    };
    const summaryLine = (row, load) => '<div class="fc-load"><strong>' + esc(row.name) + '</strong>' +
      note(volumeText(load) + ' · ' + loadText(load)) + '</div>';
    return card('<div class="fc-day-title"><div><h3>' + esc(day.name) + '</h3><small class="fc-muted">' +
      esc([dateText(date), programName(cycle, day)].filter(Boolean).join(' · ')) + '</small></div><span class="fc-tag">' + captions[status] + '</span></div>' +
      (snapshot ? snapshot.rows.map(row => summaryLine(row,row)).join('') : day.rows.map(row => {
        const load = M.plannedLoad(cycle, week, row);
        if (!editable) return summaryLine(row,load);
        return '<div class="fc-load" data-load="' + row.id + '"><strong>' + esc(row.name) + '</strong><div class="fc-grid">' +
          loadInputs(row,load) +
          '</div><p class="fc-muted" data-load-summary>' + esc(loadText(load)) + '</p></div>';
      }).join('')) + panel(actions[status]));
  }

  function openClassicLoad(cycle, index) {
    show({ type:'classic-load', id:cycle.id, index, source:cycle, example:40,
      draft:{ ...cycle, weeks:structuredClone(cycle.weeks) }, returnTo:view, returnScroll:pos() });
  }

  function canEditLoad(session) {
    return session?.state === 'pending' && session.date >= today();
  }

  function classicExercise(week) {
    const options = sessions(view.draft).filter(item=>item.week===week)
      .flatMap(item=>item.day.rows.map(row=>({row,item})));
    const current = options.find(option=>option.row.id===view.rowId) ?? options[0];
    return {options,current};
  }

  function classicLoadChanged() {
    return JSON.stringify(view.source.weeks) !== JSON.stringify(view.draft.weeks);
  }

  function classicTilePercent(cycle, index, row) {
    const percent = row ? M.plannedLoad(cycle,index,row).percent : null;
    return percent === null ? '—' : percentMarkup(percent);
  }

  function classicPreview({row,item}) {
    const load = item.snapshot?.rows.find(value=>value.rowId===row.id) ?? M.plannedLoad(view.draft,view.index,row);
    if (load.percent === null) return note(weightText(load.weight));
    const base = M.num(view.example,.001,M.limits.weight);
    const sample = M.calculate(base,load.percent,view.draft.step);
    return '<span class="fc-muted">Расчёт до округления · пример</span>' +
      `<strong data-week-result>${sample ? format(sample.raw)+' кг' : '—'}</strong>` +
      (sample ? note(`${format(base)} кг × ${plannedPercent(load.percent)}`) : note('Введи положительный вес.')) +
      `<div class="cb-real-load">${note(loadText(load))}</div>`;
  }

  function renderClassicLoad() {
    const {draft,index} = view;
    const {options,current} = classicExercise(index);
    const groups = groupWeeks(draft);
    const group = groups.find(item=>item.weeks.includes(index));
    heading.textContent = 'Редактор нагрузки';
    const picker = groups.length > 1 ? '<div class="cb-block-selector">' +
      select('Блок','classic-group',group.key,Object.fromEntries(groups.map(item=>[item.key,item.name]))) + '</div>' : '';
    const tiles = '<div class="cb-week-grid">' + group.weeks.map(week => {
      const kind = M.weekKind(draft,week);
      const tag = ['deload','taper'].includes(kind) ? M.phases[kind] : `Неделя ${week+1}`;
      return `<button type="button" class="cb-week" data-fc="classic-week" data-index="${week}" aria-pressed="${week===index}">
        <span>${tag}</span><strong>${classicTilePercent(draft,week,current?.row)}</strong></button>`;
    }).join('') + '</div>';
    let editorCard = note('В эту неделю нет занятий.');
    if (current) {
      const {row,item} = current;
      const load = item.snapshot?.rows.find(value=>value.rowId===row.id) ?? M.plannedLoad(draft,index,row);
      const editable = canEditLoad(item);
      editorCard = card(`<h2>Настройки недели ${index+1}</h2>` +
        note(`${dateText(weekStart(draft,index))} — ${dateText(weekEnd(draft,index))}`) +
        select('Упражнение','classic-row',row.id,Object.fromEntries(options.map(({row,item}) =>
          [row.id,`${row.name} · ${item.day.name}`]))) +
        (!editable ? note('Параметры доступны для просмотра. Изменения применяются к предстоящим тренировкам.') : '') +
        `<div data-load="${row.id}" class="fc-grid fc-settings-grid">` +
        loadInputs(row,load,editable?'':'disabled',load.basis ? `От базы «${labels[load.basis.type]}», %` : 'От базы упражнения, %') + '</div>' +
        '<div class="cb-preview">' + (row.selected ? number('Пример максимума, кг','classic-example',view.example,false,'min="0.001" max="1500"') : '') +
        `<div data-week-calculation>${classicPreview(current)}</div></div>`);
    }
    body.innerHTML = picker + tiles + editorCard;
    footer.innerHTML = button('Сохранить нагрузку','classic-save',classicLoadChanged()?'':'disabled',true);
  }

  function saveClassicLoad(cycle) {
    if (!classicLoadChanged()) return;
    if (cycle !== view.source) return actionError(Error('План изменился. Открой редактор заново.'));
    const schedule = sessions(cycle);
    for (const [index,week] of view.draft.weeks.entries()) {
      for (const [id,load] of Object.entries(week.loads)) {
        if (JSON.stringify(load) === JSON.stringify(cycle.weeks[index].loads[id])) continue;
        const item = schedule.find(s=>s.week===index && s.day.rows.some(row=>row.id===id));
        if (!canEditLoad(item)) return actionError(Error('Изменения можно сохранить для предстоящих тренировок.'));
      }
    }
    if (!confirm('Сохранить новые нагрузки для предстоящих тренировок?')) return;
    if (put({...cycle,weeks:view.draft.weeks})) {
      const destination = ['week','cycle'].includes(view.returnTo.type) ? view.returnTo : {type:'cycle',id:cycle.id,index:view.index};
      show(destination);
      toast('Нагрузка сохранена');
    }
  }

  function renderAt(scroll = pos()) {
    const settingsOpen = body.querySelector('.fc-settings')?.open;
    render();
    if (settingsOpen && body.querySelector('.fc-settings')) body.querySelector('.fc-settings').open = true;
    scroller().scrollTop = scroll;
  }

  function render() {
    dialog.classList.add('fc-modern');
    if(view?.type==='draft-summary')return renderDraftSummary();
    if(view?.type==='strength')return strengthView();
    if(['weights','maxima','attempt'].includes(view?.type))return strengthForm();
    if(view?.type==='linked'){
      heading.textContent='Связанные циклы';
      footer.replaceChildren();
      body.innerHTML=personalList(linked(view.programId),draftFor(view.programId));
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
    if (view?.type === 'setup') return renderSetup();
    if (view?.type === 'workout') return renderJournal(view.workoutId);
    if (view?.type === 'template') return renderTemplate(view.index);
    const cycle = cycleById(view?.id);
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
    if(view.type==='cycle' && (cycle.status!=='draft'||cycle.stage===2||view.preview))return overview(cycle);
    if (view.type==='classic-load') return renderClassicLoad();
    if (view.type==='classic-settings') {
      heading.textContent = 'Конструктор цикла';
      body.innerHTML = settings(cycle,true);
      footer.innerHTML = button('Далее · Настройка нагрузки','classic-next','',true);
      return;
    }
    const step = view.type==='classic' ? view.stage : cycle.stage;
    if(step===2)return show({type:'cycle',id:cycle.id,index:view.index});
    return classicStep(cycle,step);
  }

  function saveSettings(advance = false) {
    const settings = body.querySelector('.fc-settings');
    const read = name => settings.querySelector('[name="' + name + '"]').value;
    const start = read('start'), end = read('end'), competition = read('competition');
    const length = M.weekCount(start, end);
    const step = M.num(read('step'), 0.01, M.limits.step);
    const mode = read('mode');
    const targetRir = M.num(read('targetRir'), 0, 10, true);
    const extraReps = M.num(read('extraReps'), 1, 10, true);
    const increase = M.num(read('increase'), 0.5, 10);
    const cycle = cycleById(view.id);
    const name = advance ? read('name').trim() : cycle.name;
    const report = message => {
      const target = settings.querySelector('[data-settings-error]');
      target.hidden = false;
      target.textContent = message;
    };
    if (!length ||
      (competition && (!M.dateOK(competition) || competition < start))) {
      return report('Выбери период до 52 недель и укажи дату соревнований не раньше старта.');
    }
    if ([step, targetRir, extraReps, increase].includes(null)) {
      return report('Шаг веса: 0,01–100 кг. Запас: 0–10. Дополнительные повторы: 1–10. Повышение: 0,5–10%.');
    }
    if (!name) return report('Укажи название цикла.');
    const next = {name,start,end,competition,step,mode,targetRir,extraReps,increase};
    if (advance && Object.entries(next).every(([key,value]) => value === (key==='end' ? M.endDate(cycle) : cycle[key]))) {
      settingsDraft = null;
      return openClassicLoad(cycle,cycle.week);
    }
    const shortened = sessions(cycle).some(item => ['started', 'done'].includes(item.state) &&
      (item.week >= length || item.date < start || item.date > end));
    if (shortened) return report('Сохрани в диапазоне уже начатые и завершённые занятия.');
    if (advance) {
      const message = length < cycle.weeks.length ? 'Сохранить параметры? Настройки последних недель будут удалены.' : 'Сохранить параметры цикла?';
      if (!confirm(message)) return;
    } else if (length < cycle.weeks.length && !confirm('Удалить настройки последних недель?')) return;
    if (!update(draft => {
      Object.assign(draft,next);
      draft.weeks = Array.from({ length }, (_, i) => draft.weeks[i] || { kind: null, loads: {} });
      draft.week = Math.min(draft.week, length - 1);
      for (const [key, entry] of Object.entries(draft.schedule)) {
        if (Number(key.split(':')[0]) >= length) delete draft.schedule[key];
        else if (entry.date && (entry.date < start || entry.date > end)) delete entry.date;
      }
    })) return;
    settingsDraft = null;
    if (advance) {
      const saved = cycleById(view.id);
      return openClassicLoad(saved,saved.week);
    }
    renderAt();
    body.querySelector('.fc-settings').open = false;
    toast('Настройки цикла сохранены');
  }

  function copyWeek(cycle) {
    const source=view.index??cycle.week;
    const target = Number(body.querySelector('[name="copy-to"]').value);
    if (target === source || !cycle.weeks[target]) return;
    if (sessions(cycle).some(item => item.week === target && (item.snapshot || (cycle.status!=='draft'&&item.date<today())))) {
      return toast('На выбранной неделе уже есть начатые занятия. Будущие дни можно отредактировать отдельно.');
    }
    if (!confirm('Скопировать план в неделю ' + (target + 1) + ' с заменой её настроек?')) return;
    if (update(draft => {
      const loads = {};
      for (const day of cycle.days) {
        for (const row of day.rows) {
          const plan = M.plannedLoad(cycle, source, row);
          const duration = M.durationKey(row);
          const fields = ['sets', duration, row.selected ? 'percent' : 'weight'];
          loads[row.id] = Object.fromEntries(fields.filter(key => plan[key] !== null).map(key => [key, plan[key]]));
        }
      }
      draft.weeks[target] = { kind: M.weekKind(cycle, source), loads };
      draft.week = target;
    })) {view.index=target;renderAt();}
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

  function startSession(cycle, item) {
    if (!item || !['pending', 'started'].includes(item.state) || cycle.status !== 'active') return;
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
      if (!commit({ ...state, active, activeNote: '' })) return;
      window.ForgeCycleWorkout.reset();
      window.ForgeAnalytics?.('workout_started');
    }
    close();
    n8CloseOverlay();
    showPage('workout');
    window.scrollTo(0, 0);
  }

  function finish(active) {
    const workout = forgeWorkoutRecord(active);
    delete workout.cycleRestUntil;
    if (!commit({ ...state, active: null, activeNote: '', workouts: [workout, ...state.workouts] })) return;
    window.ForgeCycleWorkout.reset();
    window.ForgeAnalytics?.('workout_completed');
    showPage('progress');
    window.scrollTo(0, 0);
    show({ type: 'workout', workoutId: workout.id });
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

  function selectWeek(index) {
    if (update(cycle => { cycle.week = index; })) renderAt();
  }

  function readLoadValue(input) {
    const value = M.num(input.value,Number(input.min),Number(input.max),input.step === '1');
    return {value, valid:value !== null || (input.value === '' && input.name !== 'percent')};
  }

  function updateWeekLoad(cycle, index, row, field, value) {
    const loads = cycle.weeks[index].loads;
    const change = { ...loads[row.id] };
    if (value === null) delete change[field];
    else change[field] = value;
    loads[row.id] = change;
  }

  function updateLoad(input) {
    const container = input.closest('[data-load]');
    const cycle = cycleById(view.id);
    const row = cycle.days.flatMap(day => day.rows).find(item => item.id === container.dataset.load);
    const original = M.plannedLoad(cycle, cycle.week, row);
    const {value,valid} = readLoadValue(input);
    if (!valid) {
      toast('Допустимое значение: ' + input.min + '–' + input.max);
      input.value = original[input.name];
      return;
    }
    if (value === original[input.name]) return;
    if (!update(draft => updateWeekLoad(draft,draft.week,row,input.name,value))) {
      input.value = original[input.name];
      return;
    }
    const saved = cycleById(view.id);
    const plan = M.plannedLoad(saved, saved.week, row);
    input.value = plan[input.name] ?? '';
    container.querySelector('[data-load-summary]').textContent = loadText(plan);
    const blocked = M.readiness(saved, sessions(saved));
    const warning = body.querySelector('[data-readiness]');
    warning.hidden = !blocked.length;
    warning.textContent = blocked.length ? 'Проверь базу и рассчитанный вес: ' + blocked.join(', ') : '';
    const activate = body.querySelector('[data-fc="activate"]');
    if (activate) activate.disabled = blocked.length > 0 || !nextSession(saved);
  }

  function updateClassicLoad(input, settled) {
    const {draft,index} = view;
    const {current} = classicExercise(index);
    if (!current) return;
    const {row,item} = current;
    if (input.name === 'classic-example') view.example = input.value;
    else if (canEditLoad(item)) {
      const {value,valid} = readLoadValue(input);
      const currentValue = M.plannedLoad(draft,index,row)[input.name];
      if (!valid) {
        if (settled) {
          toast('Допустимое значение: ' + input.min + '–' + input.max);
          input.value = currentValue ?? '';
        }
        return;
      }
      if (value !== currentValue) updateWeekLoad(draft,index,row,input.name,value);
      if (settled) input.value = M.plannedLoad(draft,index,row)[input.name] ?? '';
    }
    body.querySelector('[data-week-calculation]').innerHTML = classicPreview(current);
    body.querySelector('.cb-week[aria-pressed="true"] strong').innerHTML = classicTilePercent(draft,index,row);
    footer.querySelector('[data-fc="classic-save"]').disabled = !classicLoadChanged();
  }

  document.addEventListener('click', event => {
    const control = event.target.closest('[data-fc]');
    if (!control) return;
    const { fc: action, program, cycle: id, workout, key, source, session } = control.dataset;
    if(action==='continue-builder')return editDraft(loadDraft());
    if(action==='strength'||action==='resume-card'){
      if(action==='strength')return showStrength(Number(control.dataset.index));
      if(loadDraft())return draftOverview(loadDraft());
      return;
    }
    if (action === 'template') return show({type:'template', index:Number(control.dataset.index)});
    if (action === 'template-save' && view?.type === 'template') return saveTemplate(view.index);
    if (action === 'open' || action === 'new') return openCycle(program, action === 'new');
    if (action === 'open-id' && cycleById(id)) {
      remember(id);
      return show({ type: 'cycle', id,returnTo:view?.type==='linked'?view:null });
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
      if(view.type==='strength')return action==='block'?showStrength(index):showStrength(view.block,index);
      if(view.type==='draft-summary'){
        view.index=action==='block'?groupWeeks({weeks:view.d.weeks,config:view.d.cfg})[index].weeks[0]:index;
        return renderAt();
      }
      const c=cycleById(view.id);
      if(editor)return;
      const target=action==='block'?groupWeeks(c)[index].weeks[0]:index;
      if(c.status==='draft'&&!update(d=>{d.week=target}))return;
      view.index=target;
      if(!view.preview && (view.type==='classic' || (c.status==='draft'&&c.stage<2))){
        return show({type:'cycle',id:c.id,index:target,preview:true,returnTo:view});
      }
      renderAt();
      return;
    }
    if(['weights','maxima'].includes(action))return show({...view,type:action,returnTo:view,returnScroll:pos()});
    if(action==='reset-weight')return body.querySelectorAll('input').forEach(el=>{el.value=''});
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
      if(!plWeek(b,i)[0])return show({...view,type:'attempt',key,returnTo:view});
      if(state.active){close();return showPage('workout')}
      if(s.active&&s.cycle!==b&&!confirm('Переключить активный блок подготовки?'))return;
      if(!commit({...state,strength:{...s,cycle:b,week:i}}))return;
      close();return plStartDay(key);
    }
    if (action === 'back') return back();
    if (action === 'close') {
      if (view?.type==='builder') return builderBack(true);
      if (allowCloseClassic()) return close();
      return;
    }
    if (action === 'create' && view.type === 'setup') return create();
    if (action === 'adjust-yes' || action === 'adjust-no') return adjust(action === 'adjust-yes');
    const cycle = cycleById(view.id);
    if (!cycle) return;
    switch (action) {
      case 'next': return stage((view.type==='classic' ? view.stage : cycle.stage) + 1);
      case 'classic-rows':
      case 'classic-bases':
      return show({type:'classic',id:cycle.id,
        stage:action==='classic-rows'?0:1,index:view.index,returnTo:view,returnScroll:pos()});
      case 'classic-next': return saveSettings(true);
      case 'classic-save': return saveClassicLoad(cycle);
      case 'classic-week':
        view.index = Number(control.dataset.index);
        renderAt();
        return body.querySelector('.cb-week[aria-pressed="true"]')?.focus({preventScroll:true});
      case 'base-open':
        editor = { key, source: cycle.bases[key]?.source || (M.journalSets(state.workouts, groups(cycle).get(key).row, key, cycle.id).length ? 'journal' : 'known') };
        renderAt();
        return;
      case 'base-source':
        editor.source = source;
        return renderAt();
      case 'base-cancel':
        editor = null;
        return renderAt();
      case 'base-save': {
        const base = previewBasis();
        if (base && (cycle.status==='draft'||confirm('Применить замер к будущим тренировкам?')) && update(draft => { draft.bases[editor.key] = base; })) {
          editor = null;
          renderAt();
        }
        return;
      }
      case 'save-settings': return saveSettings();
      case 'week-prev': return selectWeek(cycle.week - 1);
      case 'week-next': return selectWeek(cycle.week + 1);
      case 'copy-week': return copyWeek(cycle);
      case 'activate':
        if ([...groups(cycle).keys()].some(key => !cycle.bases[key]) || M.readiness(cycle, sessions(cycle)).length) return;
        if (update(draft => { draft.status = 'active'; })) {
          // Refresh the program overlay, which holds its own unsaved program editor.
          window.ForgeCycleWorkout.repaintProgram();
          show(view);
          toast('Цикл запущен');
        }
        return;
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
    if (view?.type==='builder') return;
    if (view?.type === 'classic-load') {
      if (target.name === 'classic-group') {
        view.index = groupWeeks(view.draft).find(group=>group.key===target.value).weeks[0];
      } else if (target.name === 'classic-row') {
        view.rowId = target.value;
      } else if (target.matches('[data-load-field]')) return updateClassicLoad(target,true);
      else return;
      renderAt();
      body.querySelector(`[name="${target.name}"]`)?.focus({preventScroll:true});
      return;
    }
    if (view?.type==='workout' && target.name==='recovery') {
      const workouts=state.workouts.map(w=>w.id===view.workoutId?{...w,recovery:target.value}:w);
      if (commit({...state,workouts})) renderAt();
      return;
    }
    if (view?.type === 'setup') return updateSetup();
    if (target.matches('[data-select], [data-separate]')) {
      const id = target.dataset.select || target.dataset.separate;
      const key = target.dataset.select ? 'selected' : 'separate';
      if(cycleById(view.id).status!=='draft'&&!confirm('Изменить выбор для будущих тренировок?')){
        target.checked=!target.checked;return;
      }
      const saved = update(cycle => {
        const row = cycle.days.flatMap(day => day.rows).find(item => item.id === id);
        row[key] = target.checked;
      });
      if (saved) {
        renderAt();
        body.querySelector('[data-' + (key === 'selected' ? 'select' : 'separate') + '="' + id + '"]').focus({ preventScroll: true });
      } else target.checked = !target.checked;
      return;
    }
    if (target.matches('[data-load-field]')) return updateLoad(target);
    if (target.name === 'week') return selectWeek(Number(target.value));
    if(target.name==='kind'){
      const c=cycleById(view.id),i=view.index??c.week;
      if(c.status!=='draft'&&(sessions(c).some(s=>s.week===i&&(s.snapshot||s.date<today()))||!confirm('Изменить тип предстоящей недели?'))){
        target.value=c.weeks[i].kind||'';return;
      }
      if(update(d=>{d.weeks[i].kind=target.value||null}))renderAt();
    }
    if (target.name === 'mode') body.querySelector('.fc-flex-options').hidden = target.value !== 'flexible';
    if (target.closest('.fc-base-form')) previewBasis();
  });
  body.addEventListener('input', ({ target }) => {
    if (view?.type === 'setup') updateSetup();
    if (view?.type === 'classic-load' && target.matches('[data-load-field],[name="classic-example"]')) {
      return updateClassicLoad(target,false);
    }
    if (target.closest('.fc-base-form')) previewBasis();
    const settings = target.closest('.fc-settings');
    if (settings && target.name) settingsDraft = Object.fromEntries([...settings.querySelectorAll('[name]')].map(control => [control.name, control.value]));
  });
  dialog.addEventListener('cancel', event => { event.preventDefault(); back(); });

  function restored() {
    if(localStorage.getItem(pointer)==='@preview'&&loadDraft()){showPage('cycles');return draftOverview(loadDraft())}
    const strength=/^@strength:([0-3]):(\d+)$/.exec(localStorage.getItem(pointer));
    if(strength&&PL_CYCLES[+strength[1]].weeks[+strength[2]]){showPage('cycles');return showStrength(+strength[1],+strength[2]);}
    if (localStorage.getItem(pointer)==='@builder' && loadDraft()) {showPage('cycles');return editDraft(loadDraft());}
    const cycle = cycleById(localStorage.getItem(pointer));
    if (cycle) {
      showPage('cycles');
      show({ type: 'cycle', id: cycle.id });
    } else remember(null);
  }

  window.ForgeCycles = { references, detailLoad, calendarBlock, nextAction, templateCards, programBlock, journalButton, finish, editSet, close,
    back, isOpen: () => dialog.open };
  renderAll();
  restored();
})();
