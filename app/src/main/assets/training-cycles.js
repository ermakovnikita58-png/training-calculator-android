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
  dialog.innerHTML = '<div class="fc-panel"><header class="fc-header"><button type="button" class="btn secondary small" data-fc="back" aria-label="Назад">←</button><h2 id="fc-heading" tabindex="-1"></h2><button type="button" class="btn secondary small" data-fc="close" aria-label="Закрыть">×</button></header><div id="fc-body"></div></div>';
  document.body.append(dialog);
  const heading = $('fc-heading');
  const body = $('fc-body');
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
  const pos = () => dialog.scrollTop;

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
    dialog.scrollTop = scroll;
    heading.focus({ preventScroll: true });
    window.ForgeNavigation?.notify();
  }

  function close() {
    remember(null);
    const wasOpen = dialog.open;
    view = null;
    editor = null;
    settingsDraft = null;
    if (wasOpen) dialog.close();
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
  const levels=['Параметры подготовки','План по неделям','Программы и максимумы','Предпросмотр'];
  const modes={single:'Одиночный',repeat:'Повторяющийся',meet:'К соревнованиям'};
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
    show({type:'builder',d});
    saveDraft();
  }
  function newBuilder(programId) {
    const saved=loadDraft();
    if (saved) return show({type:'resume',programId});
    editDraft({schema:2,id:uid(),step:0,cfg:{mode:'repeat',name:'Новый цикл',start:today(),end:'',competition:'',weigh:'',
      work:7,off:1,repeats:2,taper:2,rest:false,tail:'',progression:'fixed'},
      programs:programId?[programId]:[],profiles:{},days:{},blocks:{},programLoads:{},weeks:[]});
  }
  function fromCycle(c,copy=false,step=0) {
    if (loadDraft() && !confirm('Заменить черновик конструктора? Сохранённые циклы останутся.')) return;
    const cfg=structuredClone(c.config);
    if (copy) cfg.name=('Копия · '+c.name).slice(0,100);
    const d={schema:2,id:copy?uid():c.id,editing:!copy,step,cfg,end:c.end,programs:c.programs.map(p=>p.id),
      days:Object.fromEntries(c.days.map(day=>[day.key,day.weekday])),
      profiles:Object.fromEntries(rows(c).map(row=>[row.key,structuredClone(row.spec)])),
      weeks:structuredClone(c.weeks),blocks:structuredClone(c.blocks),programLoads:structuredClone(c.programLoads)};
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
  const geometry=d=>JSON.stringify([d.cfg.mode,d.cfg.work,d.cfg.off,d.cfg.repeats,d.cfg.start,d.cfg.end,d.cfg.taper,d.cfg.competition,d.cfg.tail,d.cfg.rest]);
  function syncCalendar(d) {
    if (!d.cfg.name.trim()) throw Error('Укажи название цикла.');
    if (geometry(d)===d.geometry) {M.calendar(d.cfg);return;}
    const cal=M.calendar(d.cfg);
    if (d.weeks.length && !confirm('Обновить календарь? Совпадающие недели сохранят настройки. Проверь изменения перед запуском.')) return false;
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
      const c=M.calendar(d.cfg);
      return `До ${dateText(c.end)} включительно · ${c.weeks.length} нед. · полных блоков ${c.full}`+
        (c.left?` · остаток ${c.left} нед.`:'')+(d.cfg.mode==='meet'?' · старт соревнований отдельно':'');
    } catch(e) {return e.message;}
  }
  function settingsStep(d) {
    const f=d.cfg, meet=f.mode==='meet', single=f.mode==='single';
    return card(field('Название','name','text',f.name,'maxlength="100"')+select('Тип цикла','mode',f.mode,modes)+
      grid(field('Начало','start','date',f.start,d.editing?'disabled':''),
        meet?field('Соревнования','competition','date',f.competition):field('Конец, можно не указывать','end','date',f.end))+
      (meet?grid(field('Взвешивание, если нужно','weigh','date',f.weigh),number('Недели подводки','taper',f.taper,true)):'')+
      grid(number(single?'Недель':'Рабочих недель','work',f.work,true),single?'':number('Недель разгрузки','off',f.off,true),
        single||meet?'':number('Повторений блока','repeats',f.repeats,true,f.end?'disabled':''))+
      `<div class="cb-chips">${[4,6,7,8,10,12].map(i=>btn(i,'length',i,f.work===i)).join('')}</div>`+
      (single?'':select('Восстановление','rest',f.rest,{false:'Разгрузка с тренировками',true:'Полный отдых'})+
      select('Если остались неполные блоки','tail',f.tail,{'':'Выбрать при необходимости',short:'Укоротить последний блок',deload:'Дополнительная разгрузка',taper:'Продлить подводку',manual:'Настроить недели вручную'}))+
      select('Изменение нагрузки между блоками','progression',f.progression,{fixed:'Оставить максимумы',results:'Предлагать по результатам',measure:'Контрольный замер',manual:'Настраивать вручную'})+
      `<p data-calendar class="fc-base" aria-live="polite">${esc(calendarSummary(d))}</p>`+
      note(meet?'Последняя неделя может быть неполной. Соревнования исключены из тренировок.':'Заданная дата конца имеет приоритет над числом недель и повторов.'))+
      (!d.editing?btn('Классический план 11.5','classic'):'');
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
  function weeksStep(d) {
    const saved=state.cycleTemplates||[];
    return card('<h3>Шаблон нагрузки</h3>'+panel(btn('Армрестлинг · 7 + 1','arm'),btn('Удержания · 7','holds'))+
      note('Пользовательские схемы. Статика требует своей базы. Для бокового давления, пальцев и кисти проверь интенсивность отдельно.')+
      (saved.length?select('Мои шаблоны','library',saved[0].id,Object.fromEntries(saved.map(t=>[t.id,t.name])))+btn('Взять за основу','apply-template'):'')+
      charts(d))+
      card(d.weeks.map((w,i)=>
        `<button class="cb-week" data-cb="week" data-value="${i}"><b>${i+1}</b><span>${esc(localLabel(w))}<small>${dateText(M.addDays(d.cfg.start,7*i))} · Б${w.block}</small></span><strong>${w.kind==='rest'?'—':esc(labelPlan(effective(d,w)))}</strong></button>`).join('')+
        panel(btn('＋ Неделя','append'),btn('＋ Разгрузка','deload'),btn('Копировать блок','copy-block'),btn('Сохранить шаблон','save-template'))+
        note('Открой строку для правки. Графики показывают общую схему до индивидуальных настроек.'));
  }
  function paramFields(p,includeKg=false) {
    const group=keys=>grid(...keys.map(k=>number(captions[k],k,p[k],!!M.fields[k][2],'data-param')));
    return group(['percent','high','sets','reps','upper','rest'])+
      '<details><summary>Статика и эксцентрика</summary>'+group(['holds','holdsMax','seconds','longest','effort','tempo'])+
      note('Усилие в % от отдельного замера при том же времени. Для негатива задай вес вручную.')+'</details>'+
      group(['rpe','rir',...(includeKg?['weight']:[])])+field('Техника, угол, заметки','notes','text',p.notes,'data-param maxlength="500"');
  }
  function weekForm(d,f) {
    const w=d.weeks[f.index];
    return card(`<h3>Неделя ${f.index+1} · блок ${w.block}</h3>`+
      select('Применить','scope',f.scope,{week:'Эта неделя',block:'Этот блок',future:'Эта и будущие повторения',source:'Только исходный шаблон'})+
      field('Название недели','title','text',f.title,'maxlength="100"')+select('Тип','phase',f.phase,M.phases)+
      note('Тип не меняет проценты. Отдых исключает занятия.')+paramFields(f.params)+
      panel(btn('Готово','apply-week','',true),btn('Вернуть настройки шаблона','reset-week')))+
      card(grid(field('Скопировать в недели','targets','text',f.targets,'placeholder="2, 4, 6"'),btn('Скопировать','copy-many'))+
        panel(btn('↑ Раньше','up'),btn('↓ Позже','down'),btn('Дублировать','duplicate'),btn('Удалить','remove')));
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
          field('Дата замера','measured','date',f.measured),number('Начиная с блока','since',f.since,true))+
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
    const c=M.buildCycle(selected(d),d);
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
    const blocks=Math.max(...c.weeks.map(w=>w.block));
    return card(`<h3>${esc(c.name)}</h3>`+note(`${dateText(c.start)} — ${dateText(c.end)} · ${c.weeks.length} нед. · блоков ${blocks} · занятий ${all.length}`)+
      note(`Разгрузка и отдых · ${c.weeks.filter(w=>['rest','deload'].includes(w.kind)).length} нед. · подводка ${c.weeks.filter(w=>w.kind==='taper').length} нед.`)+
      (c.competition?note('Соревнования · '+dateText(c.competition)):'')+charts(c)+
      alerts.map(text=>`<p class="fc-warning">${esc(text)}</p>`).join('')+
      (old?note('Δ — изменённые или новые занятия. Сохранённые результаты не меняются.')+
        [...before.values()].map(s=>note('Убрать из плана · '+dateText(s.date)+' · '+s.day.name)).join(''):'')+
      (all.length?btn(old?'Сохранить изменения':'Начать цикл','launch','',true):note('Для выбранных дат нет занятий. Измени дни.')))+
      card('<h3>Календарь</h3>'+display.join(''));
  }
  function renderBuilder(d) {
    heading.textContent=levels[d.step];
    const f=d.form;
    const top=`<div class="cb-progress" aria-label="Шаг ${d.step+1} из 4">${levels.map((_,i)=>`<i class="${i<=d.step?'on':''}"></i>`).join('')}</div>`+
      `<p class="fc-step">Шаг ${d.step+1} из 4 · ${esc(modes[d.cfg.mode])}</p>`;
    try {
      body.innerHTML=top+(f?(f.type==='week'?weekForm(d,f):f.type==='profile'?profileForm(d,f):ruleForm(d,f)):
        [settingsStep,weeksStep,programStep,preview][d.step](d))+
        panel(f?btn('Отменить правку','cancel-form'):d.step<3?btn('Далее','forward','',true):'',
          !f && undoDraft?btn('Отменить изменение','undo'):'',btn('Сохранить черновик','draft'));
    } catch(e) {body.innerHTML=top+btn('Вернуться','previous');actionError(e);}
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
  function overview(c) {
    const all=sessions(c), next=nextSession(c);
    const current=Math.min(c.weeks.length-1,Math.max(0,Math.floor((M.dayNumber(today())-M.dayNumber(c.start))/7)));
    const i=view.index??current,w=c.weeks[i];
    const items=all.filter(s=>s.week===i);
    const rail=c.weeks.map((week,j)=>{
      const ss=all.filter(s=>s.week===j),done=ss.length && ss.every(s=>s.state==='done');
      const intensity=effective(c,week).percent;
      const style=['rest','taper','deload'].includes(week.kind)?week.kind:intensity>=80?'heavy':intensity<65?'light':'medium';
      return `<button data-cb="jump" data-value="${j}" class="${style}" aria-pressed="${i===j}">${done?'✓ ':''}${j+1}${j===current?' •':''}<small>${esc(localLabel(week))}</small></button>`;
    }).join('');
    heading.textContent='Подготовка';
    body.innerHTML=card(`<h3>${esc(c.name)}</h3>`+note(weekNumber(c,i))+
      `<strong class="fc-base">${w.kind==='rest'?'Отдых':labelPlan(effective(c,w))}</strong>`+
      (c.competition?note(`Соревнования ${dateText(c.competition)} · дней до старта ${Math.max(0,M.dayNumber(c.competition)-M.dayNumber(today()))}`):'')+
      (next&&c.status==='active'?note('Следующая · '+next.day.name+' · '+dateText(next.date))+
       button(next.state==='started'?'Продолжить':'Начать тренировку','nearest',`data-cycle="${esc(c.id)}"`,true):note(status(c)))+
      (['measure','manual'].includes(c.config.progression)?note('Проверь замеры и ручные веса перед следующим блоком в разделе «Программы и максимумы».'):'')+
      panel(btn('План по неделям','plan'),btn('Редактировать цикл','edit'),btn('Прогресс','stats')))+
      `<div class="cb-rail">${rail}</div>`+note('• текущая неделя · ✓ выполнено')+
      items.map(s=>dataCard(c,s)).join('')+
      card(panel(btn('Повторить неделю','repeat-week',i),btn('Пропустить неделю','skip-week',i),btn('Создать копию','clone'),
        c.status!=='finished'?btn(c.status==='paused'?'Возобновить':'Приостановить','pause'):'',
        c.status!=='finished'?btn('Завершить досрочно','end'):''));
    const marked=body.querySelector('[aria-pressed=true]');
    if (marked) marked.parentElement.scrollLeft=Math.max(0,marked.offsetLeft-100);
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
    const grouped=c.weeks.map((_,i)=>done.filter(s=>s.week===i).map(s=>summarize(s.workout)));
    const totals=(list,k)=>list.length?list.reduce((n,x)=>n+x[k],0):null;
    heading.textContent='Прогресс';
    body.innerHTML=card(`<h3>${done.length} из ${all.length} · ${Math.round(100*done.length/Math.max(1,all.length))}%</h3>`+
      note('Пропуски · '+all.filter(s=>s.state==='skipped').length)+charts(c)+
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
      case 'fresh':localStorage.removeItem(draftKey);return newBuilder(view.programId);
      case 'keep':saveExit(true);return;
      case 'discard':saveExit(false);return;
      case 'jump':view.index=+value;return renderAt();
      case 'stats':return show({type:'stats',id:c.id,returnTo:view});
      case 'plan':return fromCycle(c,false,1);
      case 'edit':return fromCycle(c);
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
    if (!keep) localStorage.removeItem(draftKey);
    close();renderAll();
  }
  function editAction(act,value) {
    const d=view.d,f=d.form,i=f?.index,w=d.weeks[i];
    const checkpoint=()=>{undoDraft=structuredClone(d);delete undoDraft.form;};
    switch(act) {
      case 'previous':return builderBack();
      case 'classic':localStorage.removeItem(draftKey);remember(null);return show({type:'setup',programId:d.programs[0],start:today(),end:M.addDays(today(),55)});
      case 'length':d.cfg.work=+value;d.cfg.end='';break;
      case 'draft':saveDraft();return saveExit(true);
      case 'forward':
        if (!d.step && !syncCalendar(d)) return;
        if (d.step===2) candidate(d);
        d.step++;break;
      case 'undo':view.d=undoDraft;undoDraft=null;break;
      case 'cancel-form':delete d.form;break;
      case 'arm':case 'holds':case 'apply-template': {
        const source=state.cycleTemplates?.find(t=>t.id===getInput('library'));
        if (!confirm('Заменить общую схему? Индивидуальные настройки сохранятся.')) return;
        checkpoint();
        d.weeks=d.weeks.map((week,j)=>{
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
        const source=d.weeks[+value];
        d.form={type:'week',index:+value,scope:'week',phase:source.kind,title:source.name||'',params:effective(d,source)};
        break;
      }
      case 'apply-week':case 'copy-many':case 'reset-week': {
        const p=act==='reset-week'?{}:getParams(f);
        const change={kind:f.phase,name:f.title||'',overrides:p};
        if (f.scope==='source') {
          if (!saveLoadTemplate(d,M.applyWeek(d.weeks,i,change))) return;
        } else {
          checkpoint();
          if (act==='copy-many') {
            const targets=String(f.targets||'').split(',').map(x=>M.num(x.trim(),1,d.weeks.length,true));
            if (targets.includes(null)) throw Error('Укажи номера недель через запятую.');
            for (const n of targets) d.weeks=M.applyWeek(d.weeks,n-1,change);
          } else if (f.scope==='block') d.blocks[w.block]=p;
          else d.weeks=M.applyWeek(d.weeks,i,change,f.scope);
        }
        delete d.form;break;
      }
      case 'up':case 'down': {
        const j=i+(act==='up'?-1:1);
        if (!d.weeks[j]) return;
        checkpoint();
        const swap=(a,b)=>({...a,kind:b.kind,name:b.name,plan:b.plan,rules:b.rules,overrides:b.overrides});
        d.weeks[i]=swap(w,d.weeks[j]);d.weeks[j]=swap(d.weeks[j],w);
        delete d.form;break;
      }
      case 'duplicate':case 'remove':case 'append':case 'deload':case 'copy-block': {
        checkpoint();
        if (act==='remove') changeLength(d,i,1,[]);
        else if (act==='duplicate') changeLength(d,i+1,0,[{...w,slot:'u'+uid()}]);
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
      case 'save-template':if (saveLoadTemplate(d)) toast('Шаблон сохранён');break;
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
        if (alerts.length && !confirm(alerts.join('\n')+'\nСохранить план с указанными значениями?')) return;
        const old=cycleById(cycle.id);
        if (old && !d.editing) throw Error('Такой идентификатор уже существует. Начни новый цикл.');
        if (old) {
          const removed=rows(old).filter(r=>!rows(cycle).some(n=>n.key===r.key));
          if (removed.length && !confirm('В новом плане отсутствуют упражнения · '+removed.map(r=>r.name).join(', ')+'. Сохранить замену программы?')) return;
          localStorage.setItem('forge_cycle_before_edit_v2',JSON.stringify(old));
        }
        if (!put(cycle)) throw Error('План не сохранён. Проверь данные и свободное место.');
        localStorage.removeItem(draftKey);remember(cycle.id);
        window.ForgeCycleWorkout.repaintProgram();
        return show({type:'cycle',id:cycle.id});
      }
    }
    refreshDraft();
  }

  body.addEventListener('click',e=>{
    const button=e.target.closest('[data-cb]');
    if (!button) return;
    try {navigationAction(button.dataset.cb,button.dataset.value);}
    catch(error) {actionError(error);}
  });
  body.addEventListener('input',({target:t})=>{
    if (view?.type!=='builder' || !t.name) return;
    const {d}=view,f=d.form,k=t.name,v=t.value;
    try {
      if (f) {
        if (t.hasAttribute('data-param')) f.params[k]=v;
        else if (['motion','side','round','pick','timed'].includes(k)) f.spec[k]=k==='timed'?v==='true':v;
        else if (k==='focus') {
          f.focus=v;f.params={...ruleTarget(d,f)[ruleKey(f)]};
        } else f[k]=v;
      } else if (k==='program-v2') {
        d.programs=t.checked?[...new Set([...d.programs,v])]:d.programs.filter(id=>id!==v);
      } else if (k==='weekday') d.days[t.dataset.day]=+v;
      else if (Object.hasOwn(d.cfg,k)) {
        d.cfg[k]=t.type==='number'?M.num(v,0,52,true):k==='rest'?v==='true':v;
        const summary=body.querySelector('[data-calendar]');
        if (summary) summary.textContent=calendarSummary(d);
        if (k==='end' && body.querySelector('[name=repeats]')) body.querySelector('[name=repeats]').disabled=!!v;
      }
      saveDraft();
      if (['mode','motion','method','side','focus','program-v2'].includes(k)) renderAt(pos());
    } catch(e) {actionError(e);}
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
    const cycle = !newCycle && cycles().find(item => M.includesProgram(item, programId));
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
  function calendarBlock() {
    const entries = cycles().map(cycle => card('<strong>' + esc(cycle.name) + '</strong>' +
      '<p class="fc-muted">' + dateText(cycle.start) + ' – ' + dateText(M.endDate(cycle)) +
      ' · ' + (cycle.status === 'draft' ? 'Черновик' : esc(status(cycle))) + '</p>' +
      button('Открыть цикл', 'open-id', 'data-cycle="' + esc(cycle.id) + '"'))).join('');
    return '<section class="n8-surface"><div class="n8-row"><b class="n8-grow">Тренировочные циклы</b>' +
      button('Создать цикл', 'new', '', true) + '</div>' + entries + '</section>';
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
    if (!update(cycle => { cycle.stage = index; })) return;
    show(view);
  }

  function back() {
    if (!dialog.open) return false;
    if (view?.type==='builder') return builderBack();
    if (editor) {
      editor = null;
      renderAt(pos());
    } else if (view?.returnTo) {
      show(view.returnTo);
    } else if (view?.type === 'cycle' && cycleById(view.id)?.stage > 0) {
      stage(cycleById(view.id).stage - 1);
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

  function settings(cycle) {
    const draft = settingsDraft || { ...cycle, end: M.endDate(cycle) };
    return '<details class="fc-card fc-settings"><summary>Настройки цикла</summary>' +
      '<div class="fc-grid fc-settings-grid">' +
      field('Начало цикла', 'start', 'date', draft.start) +
      field('Конец цикла', 'end', 'date', draft.end) +
      field('Дата соревнований', 'competition', 'date', draft.competition) +
      number('Шаг веса, кг', 'step', draft.step, false, 'min="0.01" max="100"') +
      '<label class="fc-field"><span>Режим прогрессии</span><select name="mode">' +
      option('fixed', draft.mode === 'fixed', 'Фиксированный') +
      option('flexible', draft.mode === 'flexible', 'Гибкий') + '</select></label></div>' +
      '<p class="fc-muted">Чтобы оставить время до соревнований, выбери более раннюю тяжёлую неделю и подводку в конце.</p>' +
      '<div class="fc-flex-options"' + (draft.mode === 'fixed' ? ' hidden' : '') + '>' +
      '<p class="fc-muted">Если все рабочие подходы выполнены, FORGE может предложить увеличить будущие веса. Для упражнения в каждом подходе нужен запас выше указанной цели или достаточно дополнительных повторов.</p>' +
      '<div class="fc-grid fc-settings-grid">' +
      number('Целевой запас (RIR)', 'targetRir', draft.targetRir, true) +
      number('Доп. повторы в подходе', 'extraReps', draft.extraReps, true) +
      number('Увеличение базы, %', 'increase', draft.increase, false) + '</div></div>' +
      '<p class="fc-warning" data-settings-error hidden role="status"></p>' +
      panel(button('Сохранить настройки', 'save-settings', '', true)) + '</details>';
  }

  function dayPlan(cycle, session) {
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
    return card('<div class="fc-day-title"><div><h3>' + esc(day.name) + '</h3><small class="fc-muted">' +
      esc([dateText(date), programName(cycle, day)].filter(Boolean).join(' · ')) + '</small></div><span class="fc-tag">' + captions[status] + '</span></div>' +
      (snapshot ? snapshot.rows.map(row => '<div class="fc-load"><strong>' + esc(row.name) + '</strong><p class="fc-muted">' +
        esc(volumeText(row)) + ' · ' + esc(loadText(row)) + '</p></div>').join('') : day.rows.map(row => {
        const load = M.plannedLoad(cycle, week, row);
        const duration = M.durationKey(row);
        return '<div class="fc-load" data-load="' + row.id + '"><strong>' + esc(row.name) + '</strong><div class="fc-grid">' +
          number('Подходы', 'sets', load.sets, true, 'min="1" max="30" placeholder="—" data-load-field') +
          number(duration === 'seconds' ? 'Удержание, с' : 'Повторы', duration, load[duration], true,
            'min="1" max="' + M.limits[duration] + '" placeholder="—" data-load-field') +
          (row.selected ? number('От базы, %', 'percent', load.percent, false, 'min="1" max="100" data-load-field')
            : number('Вес, кг', 'weight', load.weight, false, 'min="0" max="1500" placeholder="—" data-load-field')) +
          '</div><p class="fc-muted" data-load-summary>' + esc(loadText(load)) + '</p></div>';
      }).join('')) + panel(actions[status]));
  }

  function planning(cycle) {
    const plan = sessions(cycle);
    const week = cycle.week;
    const nearest = nextSession(cycle);
    const missing = M.readiness(cycle, plan);
    const missingBases = [...groups(cycle)].filter(([key]) => !cycle.bases[key]).map(([, group]) => group.row.name);
    const blocked = [...new Set([...missingBases, ...missing])];
    const weeks = Array.from({ length: cycle.weeks.length }, (_, index) => index);
    return (cycle.status === 'active' ? '<p class="fc-base">' + esc(status(cycle)) + '</p>' :
      '<p class="fc-muted">Подстрой пример под свою программу. Изменения сохраняются в черновике.</p>') +
      settings(cycle) + (cycle.competition ? '<p class="fc-muted">Соревнования · ' + dateText(cycle.competition) + '</p>' : '') +
      card('<div class="fc-week">' + button('←', 'week-prev', 'aria-label="Предыдущая неделя"' + (week === 0 ? ' disabled' : '')) +
        '<label class="fc-field"><span>Неделя плана</span><select name="week">' +
        weeks.map(index => option(String(index), index === week, 'Неделя ' + (index + 1) + ' из ' + weeks.length)).join('') + '</select></label>' +
        button('→', 'week-next', 'aria-label="Следующая неделя"' + (week === weeks.length - 1 ? ' disabled' : '')) + '</div>' +
        '<label class="fc-field"><span>Тип недели</span><select name="kind">' + option('', cycle.weeks[week].kind === null, 'По шаблону · ' + weekLabels[M.weekKind(cycle, week)]) +
        M.kinds.map(kind => option(kind, kind === cycle.weeks[week].kind, weekLabels[kind])).join('') + '</select></label>' +
        (weeks.length > 1 ? '<div class="fc-copy"><label class="fc-field"><span>Скопировать настройки в</span><select name="copy-to">' +
          weeks.filter(index => index !== week).map(index => option(String(index), index === week + 1, 'Неделя ' + (index + 1))).join('') +
          '</select></label>' + button('Копировать', 'copy-week') + '</div>' : '')) +
      plan.filter(item => item.week === week).map(item => dayPlan(cycle, item)).join('') +
      '<p class="fc-warning" data-readiness' + (blocked.length ? '' : ' hidden') + '>Проверь базу и рассчитанный вес: ' + esc(blocked.join(', ')) + '</p>' +
      panel(cycle.status === 'draft' ? button('Запустить цикл', 'activate', blocked.length || !nearest ? 'disabled' : '', true)
        : nearest ? button('Начать ближайшую тренировку', 'session-start', 'data-session="' + nearest.key + '"', true) : '',
      button(cycle.status === 'draft' ? 'Сохранить черновик' : 'Готово', 'close'));
  }

  function renderAt(scroll = pos()) {
    const settingsOpen = body.querySelector('.fc-settings')?.open;
    render();
    if (settingsOpen && body.querySelector('.fc-settings')) body.querySelector('.fc-settings').open = true;
    dialog.scrollTop = scroll;
  }

  function render() {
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
    if (cycle.version===2) return overview(cycle);
    heading.textContent = stages[cycle.stage];
    body.innerHTML = '<p class="fc-step">' + esc(cycle.name) + ' · ' + dateText(cycle.start) + ' – ' + dateText(M.endDate(cycle)) +
      ' · Шаг ' + (cycle.stage + 1) + ' из 3</p>' +
      (cycle.preset ? '<p class="fc-muted"><b>' + M.presets[cycle.preset].label + '</b> · ' + M.presets[cycle.preset].description + '</p>' : '') +
      [selection, measurements, planning][cycle.stage](cycle) +
      (cycle.stage !== 2 ? panel(button('Далее', 'next', '', true), button('Сохранить черновик', 'close')) : '');
    previewBasis();
  }

  function saveSettings() {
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
    const shortened = sessions(cycle).some(item => ['started', 'done'].includes(item.state) &&
      (item.week >= length || item.date < start || item.date > end));
    if (shortened) return report('Сохрани в диапазоне уже начатые и завершённые занятия.');
    if (length < cycle.weeks.length && !confirm('Удалить настройки последних недель?')) return;
    if (!update(draft => {
      Object.assign(draft, { start, end, competition, step, mode, targetRir, extraReps, increase });
      draft.weeks = Array.from({ length }, (_, i) => draft.weeks[i] || { kind: null, loads: {} });
      draft.week = Math.min(draft.week, length - 1);
      for (const [key, entry] of Object.entries(draft.schedule)) {
        if (Number(key.split(':')[0]) >= length) delete draft.schedule[key];
        else if (entry.date && (entry.date < start || entry.date > end)) delete entry.date;
      }
    })) return;
    renderAt();
    settingsDraft = null;
    renderAt();
    body.querySelector('.fc-settings').open = false;
    toast('Настройки цикла сохранены');
  }

  function copyWeek(cycle) {
    const target = Number(body.querySelector('[name="copy-to"]').value);
    if (target === cycle.week || !cycle.weeks[target]) return;
    if (sessions(cycle).some(item => item.week === target && ['started', 'done'].includes(item.state))) {
      return toast('На выбранной неделе уже есть начатые занятия. Будущие дни можно отредактировать отдельно.');
    }
    if (!confirm('Скопировать план в неделю ' + (target + 1) + ' с заменой её настроек?')) return;
    if (update(draft => {
      const loads = {};
      for (const day of cycle.days) {
        for (const row of day.rows) {
          const plan = M.plannedLoad(cycle, cycle.week, row);
          const duration = M.durationKey(row);
          const fields = ['sets', duration, row.selected ? 'percent' : 'weight'];
          loads[row.id] = Object.fromEntries(fields.filter(key => plan[key] !== null).map(key => [key, plan[key]]));
        }
      }
      draft.weeks[target] = { kind: M.weekKind(cycle, cycle.week), loads };
      draft.week = target;
    })) renderAt();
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

  function updateLoad(input) {
    const container = input.closest('[data-load]');
    const cycle = cycleById(view.id);
    const row = cycle.days.flatMap(day => day.rows).find(item => item.id === container.dataset.load);
    const original = M.plannedLoad(cycle, cycle.week, row);
    const clear = input.value === '' && input.name !== 'percent';
    const next = M.num(input.value, Number(input.min), Number(input.max), input.step === '1');
    if (next === null && !clear) {
      toast('Допустимое значение: ' + input.min + '–' + input.max);
      input.value = original[input.name];
      return;
    }
    if (next === original[input.name]) return;
    if (!update(draft => {
      const loads = draft.weeks[draft.week].loads;
      const change = { ...loads[row.id] };
      if (clear) delete change[input.name];
      else change[input.name] = next;
      loads[row.id] = change;
    })) {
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

  document.addEventListener('click', event => {
    const control = event.target.closest('[data-fc]');
    if (!control) return;
    const { fc: action, program, cycle: id, workout, key, source, session } = control.dataset;
    if (action === 'template') return show({type:'template', index:Number(control.dataset.index)});
    if (action === 'template-save' && view?.type === 'template') return saveTemplate(view.index);
    if (action === 'open' || action === 'new') return openCycle(program, action === 'new');
    if (action === 'open-id' && cycleById(id)) {
      remember(id);
      return show({ type: 'cycle', id });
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
    if (action === 'back') return back();
    if (action === 'close') return view?.type==='builder'?builderBack(true) : close();
    if (action === 'create' && view.type === 'setup') return create();
    if (action === 'adjust-yes' || action === 'adjust-no') return adjust(action === 'adjust-yes');
    const cycle = cycleById(view.id);
    if (!cycle) return;
    switch (action) {
      case 'next': return stage(cycle.stage + 1);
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
        if (base && update(draft => { draft.bases[editor.key] = base; })) {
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
    if (view?.type==='workout' && target.name==='recovery') {
      const workouts=state.workouts.map(w=>w.id===view.workoutId?{...w,recovery:target.value}:w);
      if (commit({...state,workouts})) renderAt();
      return;
    }
    if (view?.type === 'setup') return updateSetup();
    if (target.matches('[data-select], [data-separate]')) {
      const id = target.dataset.select || target.dataset.separate;
      const key = target.dataset.select ? 'selected' : 'separate';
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
    if (target.name === 'kind' && update(cycle => { cycle.weeks[cycle.week].kind = target.value || null; })) renderAt();
    if (target.name === 'mode') body.querySelector('.fc-flex-options').hidden = target.value !== 'flexible';
    if (target.closest('.fc-base-form')) previewBasis();
  });
  body.addEventListener('input', ({ target }) => {
    if (view?.type === 'setup') updateSetup();
    if (target.closest('.fc-base-form')) previewBasis();
    const settings = target.closest('.fc-settings');
    if (settings && target.name) settingsDraft = Object.fromEntries([...settings.querySelectorAll('[name]')].map(control => [control.name, control.value]));
  });
  dialog.addEventListener('cancel', event => { event.preventDefault(); back(); });

  function restored() {
    if (localStorage.getItem(pointer)==='@builder' && loadDraft()) {showPage('plan');return editDraft(loadDraft());}
    const cycle = cycleById(localStorage.getItem(pointer));
    if (cycle) {
      showPage('plan');
      show({ type: 'cycle', id: cycle.id });
    } else remember(null);
  }

  window.ForgeCycles = { detailLoad, calendarBlock, nextAction, templateCards, programBlock, journalButton, finish, editSet, close,
    back, isOpen: () => dialog.open };
  renderAll();
  restored();
})();
