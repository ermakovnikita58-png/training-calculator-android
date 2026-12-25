// The journal owns saved cycles. Drafts remain in Studio's existing local slots.
window.installCycleLibrary = function ({cycles, drafts, writeDrafts, commit, fromCycle, editDraft, hubCard, activeCycle, activeStrength, dates, status, stage}) {

  const actions = ForgeActions, model = ForgeCycleModel;
  const nameOf = c => c.cfg?.name || c.name || 'Мой цикл';
  const archived = c => c.archived === true;
  const inProgress = id => state.active?.trainingCycle?.cycleId === id;
  const locate = (id, draft) => (draft ? drafts() : cycles()).find(c => c.id === id);
  const title = c => nameOf(c) + (c.cfg ? ' · черновик' : '');
  const more = '<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
    [5,12,19].map(y => '<circle cx="12" cy="'+y+'" r="2"/>').join('') + '</svg>';
  const decimal = new Intl.NumberFormat('ru-RU',{maximumFractionDigits:6});
  const amount = (low,high) => decimal.format(low)+(high!=null && high>low?'–'+decimal.format(high):'');
  let undo;

  function entry(c) {
    const draft = !!c.cfg;
    const label = draft ? (c.editing ? 'Черновик изменений' : 'Черновик')+' · этап '+(stage(c)+1)+' из 4' : status(c);
    const attrs = draft ? 'data-fc="resume-card" data-draft="' : 'data-fc="open-id" data-cycle="';
    const open = hubCard(nameOf(c), dates(c), label, attrs + esc(c.id) + '"', draft || c.status === 'draft');
    return '<div class="fl-cycle" data-library-id="'+esc(c.id)+'" data-kind="'+(draft?'draft':'plan')+'">' +
      (archived(c) ? '<button class="fh-entry" data-forge-more><span><b>'+esc(title(c))+'</b><small>'+esc(dates(c))+'</small></span></button>' : open) +
      '<button class="fl-more" data-forge-more aria-label="Действия · '+esc(title(c))+'" aria-haspopup="dialog">'+more+'</button></div>';
  }

  function spotlight(c){
    const overview=c.overview, {current,group,weeks}=overview;
    const visibleWeeks=weeks.length<=12?weeks.map((_,i)=>i):group?.weeks;
    const weekTiles=visibleWeeks?.map(i=>{
      const w=weeks[i];
      const route=c.strength==null?`data-fc="edit-week" data-cycle="${esc(c.id)}"`:`data-fc="edit-strength-week" data-block="${c.strength}"`;
      return `<button type="button" class="forge-hub-week" ${route} data-index="${i}"
        ${i===current?'aria-current="date"':''} aria-label="Неделя ${i+1} · ${esc(w.status)}"><span>Н${i+1}</span><strong>${w.percent}</strong></button>`;
    }).join('') || '';
    return `<article class="forge-active-cycle">
      <span class="forge-cycle-status">Активный цикл</span>
      ${c.strength==null?entry(c):hubCard(c.name,overview.period,'Силовая подготовка','data-fc="strength" data-index="'+c.strength+'"')}
      <div class="forge-inline"><span>${overview.done} из ${overview.planned} занятий</span>
        ${current==null?'':'<span>Неделя '+(current+1)+' из '+weeks.length+'</span>'}</div>
      <progress value="${overview.done}" max="${Math.max(1,overview.planned)}" aria-label="Занятия цикла"></progress>
      ${weeks.length!==visibleWeeks?.length && group ? '<p class="fp-caption">'+esc(group.name)+'</p>' : ''}
      <div class="forge-hub-weeks">${weekTiles}</div>
    </article>`;
  }
  function hub(active, empty) {
    const all = [...cycles(), ...drafts()];
    const archive = all.filter(archived);
    const featured=activeCycle() || activeStrength();
    if(featured?.strength!=null)active='';
    const others=all.filter(c=>!archived(c) && (c.cfg||c.id!==featured?.id));
    const cards=(featured?spotlight(featured):'')+
      (featured&&(others.length||active)?'<h3>Другие циклы</h3>':'')+active+others.map(entry).join('');
    return (undo ? '<button class="fp-btn fl-undo" data-fl="undo">Отменить удаление · '+esc(title(undo.item))+'</button>' : '') +
      (cards || empty) +
      (archive.length ? '<details class="fl-archive"><summary>Архив · '+archive.length+'</summary>'+archive.map(entry).join('')+'</details>' : '') +
      '<button type="button" class="fp-btn fl-restore" data-fl="restore">'+ForgePerformance.icon('clock')+'Восстановить цикл</button>';
  }
  function save(list, draft) {
    if (draft) {
      try { writeDrafts(list); renderAll(); return true; }
      catch { toast('Не удалось записать черновики. Проверь свободное место.'); return false; }
    }
    return commit({...state, trainingCycles:list});
  }
  function update(c, change) {
    const draft = !!c.cfg, list = draft ? drafts() : cycles();
    const i = list.findIndex(item => item.id === c.id);
    if (i < 0 || JSON.stringify(c) !== JSON.stringify(list[i])) return false;
    const copy = structuredClone(list[i]);
    change(copy);
    if (!draft && !model.validCycle(copy)) return false;
    const next = list.slice(); next[i] = copy;
    return save(next, draft);
  }
  function rename(c, name) {
    if (c.cfg) c.cfg.name = name;
    else {
      c.name = name;
      if (c.version === 2) c.config.name = name;
    }
  }
  function move(c) {
    const draft = !!c.cfg, all = draft ? drafts() : cycles();
    const items = all.filter(item=>!archived(item)).map(item=>({id:item.id, name:nameOf(item)}));
    actions.order({title:draft?'Порядок черновиков':'Порядок циклов',items,selected:c.id,onSave(ids) {
      const current = draft ? drafts() : cycles();
      if (JSON.stringify(current)!==JSON.stringify(all)) return false;
      const map = new Map(current.filter(t=>!archived(t)).map(item=>[item.id,item]));
      if (ids.length!==map.size || new Set(ids).size!==map.size || ids.some(id=>!map.has(id))) return false;
      let i=0;
      return save(current.map(item=>archived(item)?item:map.get(ids[i++])), draft);
    }});
  }
  function remove(c) {
    const draft=!!c.cfg;
    if (!draft && (inProgress(c.id) || drafts().some(d=>d.id===c.id && d.editing))) {
      return toast('Сначала заверши тренировку или сохрани изменения из черновика.');
    }
    if (!confirm('Удалить '+(draft?'черновик':'цикл')+' «'+nameOf(c)+'»? Программы и история тренировок сохранятся.')) return;
    const all=draft?drafts():cycles();
    const index=all.findIndex(item=>item.id===c.id);
    if (index<0) return;
    const previous=undo;
    undo={item:c,index};
    if (!save(all.filter(item=>item.id!==c.id), draft)) undo=previous;
  }
  function undoRemoval() {
    if (!undo) return;
    const {item,index}=undo, draft=!!item.cfg;
    if (locate(item.id,draft)) return toast('Такой цикл уже есть.');
    const list=(draft?drafts():cycles()).slice();
    list.splice(index,0,item);
    undo=null;
    if (!save(list,draft)) undo={item,index};
  }
  function copy(c) {
    if (!c.cfg) return fromCycle(c,true);
    const d=structuredClone(c);
    d.id=uid(); d.editing=false;
    delete d.replaceStrength; delete d.openedAt; delete d.archived;
    if (d.legacy) delete d.legacy.archived;
    rename(d,('Копия · '+nameOf(c)).slice(0,100));
    editDraft(d);
  }
  actions.bind('.fl-cycle', card=>{
    const draft=card.dataset.kind==='draft';
    const c=locate(card.dataset.libraryId,draft);
    if (!c) return;
    const blocked=!draft && inProgress(c.id), hidden=archived(c);
    const editing=!draft && drafts().some(d=>d.editing && d.id===c.id);
    actions.menu({title:title(c), subtitle:blocked?'Идёт тренировка. Архив и удаление доступны после завершения.':
      editing?'Есть черновик изменений. Заверши его перед переименованием, архивированием или удалением.':dates(c),
      actions:[
        !hidden && {label:'Редактировать',icon:'pen',run:()=>draft?editDraft(c):fromCycle(c)},
        {label:'Переименовать',icon:'plan',disabled:editing,run:()=>actions.edit({title:'Переименовать цикл',label:'Название цикла',value:nameOf(c),limit:100,
          onSave(name){ if(!update(c,item=>rename(item,name)))throw Error('Цикл изменился'); }})},
        !draft && {label:'Экспорт цикла в JSON',icon:'arrow',run:()=>exportCycle(c)},
        {label:'Копировать',icon:'copy',run:()=>copy(c)},
        !hidden && {label:'Переместить',icon:'swap',disabled:(draft?drafts():cycles()).filter(t=>!archived(t)).length<2,run:()=>move(c)},
        {label:hidden?'Вернуть из архива':'Архивировать',icon:'archive',disabled:blocked||editing||!!c.editing,run:()=>update(c,item=>{
          if(hidden)delete item.archived;else item.archived=true;
        })},
        {label:'Удалить',icon:'trash',danger:true,disabled:blocked||editing,run:()=>remove(c)}
      ]});
  });

  // A standalone plan can keep its identity on a new installation. Conflicts
  // with a draft, saved plan or an orphaned workout must get a fresh ID.
  function restore(entry) {
    const c=structuredClone(entry.cycle);
    const independent=locate(c.id,false) || locate(c.id,true) || entry.external &&
      (!entry.single || state.workouts.some(w=>w.trainingCycle?.cycleId===c.id) || inProgress(c.id));
    if (!confirm('Добавить «'+c.name+'» в архив? Открой архив, чтобы вернуть план в список. Дневник и действующие циклы не изменятся.')) return;
    if (independent) {
      c.id=uid();
      rename(c,('Копия · '+c.name).slice(0,100));
      c.schedule=Object.fromEntries(Object.entries(c.schedule)
        .filter(([,entry])=>entry.date)
        .map(([key,entry])=>[key,{date:entry.date}]));
      if (c.version===2) { c.locks={}; c.cutoff=''; }
      else { delete c.locks; delete c.cutoff; }
    }
    c.archived=true;
    if (!model.validCycle(c)) return toast('Не удалось проверить план. Текущие данные сохранены.');
    const list=cycles().slice();
    list.splice(entry.position??list.length,0,c);
    if (save(list,false)) {
      actions.dismiss();
      const archive=document.querySelector('#cycles .fl-archive');
      if(archive){archive.open=true; archive.scrollIntoView({block:'nearest'});}
      toast('Цикл добавлен в архив');
    }
  }

  function exportCycle(c) {
    // Program snapshots come from this revision, never from newer live programs.
    try {
      const data=ForgeCycleStudio.transfer(c);
      forgeExportJson(JSON.stringify(data,null,2),'forge-cycle-'+today()+'.json');
    } catch {toast('Не удалось подготовить копию цикла. Проверь данные плана.');}
  }
  function comparison(preview,current,incoming) {
    const diff=document.createElement('details');
    const title=document.createElement('summary');
    title.textContent='Было → Сейчас → Восстановить';
    diff.append(title);
    let count=0;
    const captions={weeks:'Недели',common:'Общая нагрузка',percent:'Процент',name:'Название',manualWeights:'Ручной вес',
      loads:'Упражнения',sets:'Подходы',reps:'Повторы',seconds:'Секунды',weight:'Вес',bases:'Замеры',date:'Дата',
      overrides:'Изменения',plan:'План',rules:'Исключения',schedule:'Расписание',start:'Начало',end:'Конец'};
    function compare(path,before,now) {
      if(Object.is(before,now))return;
      if(before && now && typeof before==='object' && typeof now==='object'){
        for(const key of new Set([...Object.keys(before),...Object.keys(now)])){
          const label=path==='Недели'?'Неделя '+(Number(key)+1):Object.hasOwn(captions,key)?captions[key]:key;
          compare(path?path+' · '+label:label,before[key],now[key]);
        }
        return;
      }
      count++;
      const line=document.createElement('p');
      line.textContent=path+' · '+(JSON.stringify(before)??'—')+' → '+(JSON.stringify(now)??'—');
      diff.append(line);
    }
    compare('',incoming,current);
    const replace=document.createElement('button');
    replace.type='button';replace.className='fp-btn';
    const conflict=drafts().some(d=>d.id===current.id);
    replace.disabled=!count || conflict || current.version!==incoming.version;
    replace.textContent=!count?'Данные совпадают':conflict?'Сначала сохрани или удали черновик изменений':
      replace.disabled?'Версии различаются · доступна копия':'Заменить будущий план · отличий '+count;
    const token=JSON.stringify(current);
    replace.onclick=()=>{
      if(replace.disabled || token!==JSON.stringify(locate(current.id,false)) || locate(current.id,true))
        return toast('План изменился. Открой сравнение заново.');
      try {
        const next=ForgeCycleStudio.restoreFuture(current,incoming,state.workouts,state.active,today());
        const list=cycles().map(item=>item.id===current.id?next:item);
        model.validateArchive({...state,trainingCycles:list});
        if(!confirm('Заменить будущий план «'+current.name+'»? Прежняя версия останется в локальных копиях. История и начатые занятия сохранятся.'))return;
        if(save(list,false)){actions.dismiss();toast('Будущий план восстановлен');}
      }catch(err){toast('Замена невозможна. '+err.message);}
    };
    diff.append(replace);
    preview.after(diff);
  }

  function versions() {
    let source=[], error='';
    try { source=ForgeDiaryStorage.cycleVersions(); }
    catch { error='Не удалось прочитать локальные копии. Выбери JSON.'; }
    const root=document.createElement('section');
    root.className='fl-versions';
    root.innerHTML='<div class="fp-grip"></div><h2 id="fp-sheet-heading">Восстановить цикл</h2>'+
      '<p class="fp-caption">Предыдущие версии хранятся на устройстве. Из JSON можно взять отдельный план без замены дневника.</p>'+
      '<input hidden type="file" accept=".json,application/json"><button class="fp-btn" data-fl="choose">Выбрать JSON</button>'+
      '<p role="status"></p><div class="fl-list"></div><button class="fp-btn quiet">Закрыть</button>';
    const file=root.querySelector('input'), list=root.querySelector('.fl-list'), msg=root.querySelector('[role=status]');
    root.querySelector('.quiet').onclick=actions.dismiss;
    root.querySelector('[data-fl=choose]').onclick=()=>file.click();
    function draw(entries) {
      list.replaceChildren();
      msg.textContent=entries.length?'Выбери версию для восстановления':'Сохранённых версий пока нет';
      for(const entry of entries){
        const c=entry.cycle, row=document.createElement('button');
        row.className='fp-btn';
        const label=document.createElement('span');
        label.textContent=c.name+' · '+dates(c);
        const info=document.createElement('small');
        info.textContent=entry.reason+(entry.at?' · '+new Date(entry.at).toLocaleString('ru-RU'):'');
        label.append(info);row.append(label);
        row.onclick=()=>restore(entry);
        const preview=document.createElement('details');
        const summary=document.createElement('summary');
        summary.textContent='Проверить недели и веса';
        preview.append(summary);
        preview.ontoggle=()=>{
          if (!preview.open || preview.childElementCount>1) return;
          const weeks=document.createElement('select');
          weeks.setAttribute('aria-label','Неделя резервной копии');
          c.weeks.forEach((week,i)=>weeks.add(new Option('Неделя '+(i+1),String(i))));
          const content=document.createElement('div');
          function describeWeek(){
            const i=Number(weeks.value);
            content.replaceChildren();
            if (model.weekKind(c,i)==='rest') {
              content.textContent='Отдых';
              return;
            }
            for(const day of c.days)for(const exercise of day.rows){
              const load=model.plannedLoad(c,i,exercise);
              const values=[exercise.name];
              if(load.percent!=null)values.push(amount(load.percent)+'%');
              if(load.basis)values.push('база '+amount(load.basis.adjustedValue??load.basis.value)+' кг');
              if(load.weight!=null)values.push(amount(load.weight)+' кг');
              if(load.sets && (load.seconds || load.reps)) {
                const target=load.seconds?amount(load.seconds,load.longest)+' с':amount(load.reps,load.upper);
                values.push(amount(load.sets,load.holdsMax)+' × '+target);
              }
              const line=document.createElement('p');
              line.textContent=values.join(' · ');
              content.append(line);
            }
          }
          weeks.onchange=describeWeek;
          preview.append(weeks,content);
          describeWeek();
        };
        list.append(row,preview);
        if(entry.external)preview.open=true;
        const current=locate(c.id,false);
        if(current)comparison(preview,current,c);
      }
    }
    let request=0;
    file.onchange=async()=>{
      const f=file.files[0]; file.value=''; if (!f) return;
      const id=++request;
      list.replaceChildren();
      msg.textContent='Проверяем файл…';
      try {
        if(f.size>20*1024*1024)throw Error('Размер файла превышает 20 МБ');
        const text=await f.text();
        if(id===request)draw(ForgeCycleStudio.readTransfer(JSON.parse(text)));
      } catch(err) {
        if(id!==request)return;
        list.replaceChildren();
        msg.textContent='Не удалось открыть копию. '+(err instanceof SyntaxError?'Проверь формат JSON.':err.message);
      }
    };
    draw(source); if(error)msg.textContent=error;
    actions.display(root);
  }
  document.addEventListener('click',e=>{
    const button=e.target.closest('#cycles [data-fl]');
    if(button?.dataset.fl==='restore')versions();
    if(button?.dataset.fl==='undo')undoRemoval();
  });
  return {hub};
};
