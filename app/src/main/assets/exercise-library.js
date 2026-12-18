(function(){
 'use strict';
 const data=ForgeExerciseVisualData,oldArt=ForgeArt,baseBridge=ForgeLibraryNavigation,$=id=>document.getElementById(id),KEY='forge_exercise_ui_v1';
 const norm=n=>String(n||'').toLowerCase().replaceAll('ё','е').trim(),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const aliases={'Бицепсы':'Бицепс','Трицепсы':'Трицепс','Квадрицепсы':'Квадрицепс','Задняя поверхность бедра':'Бицепс бедра','Предплечье':'Предплечья'};
 const labels={'Бицепс':'Бицепсы','Трицепс':'Трицепсы','Квадрицепс':'Квадрицепсы','Бицепс бедра':'Задняя поверхность бедра','Нижняя спина':'Разгибатели спины'};
 let view={group:'',query:'',equipment:'Все',movement:'Все',level:'Все',limit:40,groupY:0,searchOpen:false},details=new Map(),pendingDetails=[];
 try{pendingDetails=JSON.parse(localStorage.getItem('forge_navigation_v1')||'null')?.current?.surfaces||[];}catch{}
 try{const v=JSON.parse(localStorage.getItem(KEY)||'null');if(v?.version===1&&v.view&&typeof v.view.group==='string')view={...view,...v.view};}catch{}
 const order=['Плечи','Грудь','Спина','Бицепс','Трицепс','Предплечья','Пресс','Ягодицы','Квадрицепс','Бицепс бедра','Икры','Нижняя спина','Кардио','Мобильность'];
 const archived=name=>state.customExerciseDetails?.[name]?.libraryHidden===true;
 const catalog=()=>forgeRefreshCatalog().filter(x=>!x.custom||!archived(x.name));
 let removedExercise;
 function saveCustom(next){
  try{forgeCommitDiary({...state,...next});}
  catch{toast('Не удалось сохранить изменения');return false;}
  render();return true;
 }
 function archive(name,libraryHidden){
  if(!state.customExercises.includes(name))return;
  const details=state.customExerciseDetails||{};
  saveCustom({customExerciseDetails:{...details,[name]:{...details[name],libraryHidden}}});
 }
 function linked(name){
  const id=state.customExerciseDetails?.[name]?.id;
  const matches=x=>x===name||x?.name===name||x?.exercise===name||(id&&x?.exerciseId===id);
  const uses=d=>d?.exercises?.some(matches)||d?.exerciseRefs?.some(matches)||d?.rows?.some(matches);
  return state.n9UserPhotos?.[name]||state.n8ExerciseNotes?.[name]||uses(state.active)||
   state.plans.some(uses)||state.programs?.some(p=>p.days.some(uses))||
   state.trainingCycles?.some(c=>c.days.some(uses))||state.workouts.some(w=>uses(w)||w.sets?.some(matches))||
   ForgeScreenLayout.entries('ready').some(t=>ForgeScreenLayout.edited(t.id)?.days.some(uses));
 }
 function remove(name){
  const index=state.customExercises.indexOf(name);
  if(index<0||linked(name))return;
  if(!confirm('Удалить «'+name+'» из своих упражнений?'))return;
  const details={...state.customExerciseDetails}, previous=removedExercise;
  removedExercise={name,index,detail:details[name]};
  delete details[name];
  if(!saveCustom({customExercises:state.customExercises.filter(n=>n!==name),customExerciseDetails:details}))removedExercise=previous;
 }
 function undoRemoval(){
  if(!removedExercise)return;
  const {name,index,detail}=removedExercise;
  if(forgeRefreshCatalog().some(x=>forgeClean(x.name)===forgeClean(name)))return toast('Такое название уже есть');
  const customExercises=state.customExercises.slice(),customExerciseDetails={...state.customExerciseDetails};
  customExercises.splice(index,0,name);
  if(detail)customExerciseDetails[name]=detail;
  removedExercise=null;
  if(!saveCustom({customExercises,customExerciseDetails}))removedExercise={name,index,detail};
 }
 function archiveControls(){
  const hidden=state.customExercises?.filter(archived)||[];
  return (removedExercise?action('undoRemoval','Отменить удаление · '+removedExercise.name,[],'fp-full'):'')+
   (hidden.length?`<details class="fa-archive"><summary>Архив моих упражнений · ${hidden.length}</summary>${hidden.map(n=>action('reveal','Вернуть · '+n,[n],'fp-full')).join('')}</details>`:'');
 }
 ForgeActions.bind('[data-personal-exercise]',card=>{
  const name=card.dataset.personalExercise, names=state.customExercises;
  if(!names.includes(name))return;
  const inUse=linked(name);
  ForgeActions.menu({title:name,
   subtitle:inUse?'Есть связи с дневником, заметками или фото. Можно скрыть в библиотеке и вернуть из архива.':'Моё упражнение',
   actions:[
    {label:'Редактировать',icon:'pen',run:()=>f5EditCustom(name)},
    {label:'Переименовать',icon:'plan',run:()=>{f5EditCustom(name);$('f5Field_name').select();}},
    {label:'Копировать',icon:'copy',run:()=>f5EditCustom(name,true)},
    names.length>1&&{label:'Переместить',icon:'swap',run:()=>ForgeActions.order({
      title:'Порядок моих упражнений',selected:name,items:names.map(n=>({id:n,name:n})),
      onSave:customExercises=>saveCustom({customExercises})})},
    {label:'Архивировать в библиотеке',icon:'archive',run:()=>archive(name,true)},
    !inUse&&{label:'Удалить',icon:'trash',danger:true,run:()=>remove(name)}
   ]});
 });
 function persist(){baseBridge.setState(view.group,view.query);try{localStorage.setItem(KEY,JSON.stringify({version:1,view}));}catch{}}
 function info(name){const known=data.exercises[norm(name)];if(known)return known;const old=f5ExerciseInfo(name),own=state.customExerciseDetails?.[name];return {name,group:old.group||'Мои упражнения',equipment:own?.equipment||old.equipment||'Уточнить',level:own?.level||old.level||'Уточнить',movement:'Пользовательское упражнение',primary:[own?.group||old.group],secondary:own?.secondary?[own.secondary]:[],regions:[own?.group||old.group],support:[],contentStatus:'custom',reviewStatus:'requires-specialist-review',technique:own?.steps?{setup:'Пользовательское описание',sequence:own.steps.split(/\n+/).filter(Boolean),alignment:'Положение требует индивидуальной проверки.',breathing:'Контроль дыхания согласуйте с техникой.',finish:'Безопасно вернитесь к опоре.',mistakes:(own.mistakes||'').split(/\n+/).filter(Boolean),cues:own.description?[own.description]:[]}:null,image:{frames:[],kind:'custom',credit:'Пользовательское описание',status:'custom',sharedWith:[]}};}
 const photo=name=>state.n9UserPhotos?.[name]||null;
 const source=name=>ForgeArtStandards.systemSource(name);
 const artAttributes=name=>source(name)?'data-art-type="EXERCISE_TECHNIQUE_ART"':'data-art-placeholder="true"';
 function placeholder(name){return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 200"><rect width="240" height="200" rx="20" fill="#172019"/><path d="M58 42h42l-6 10H70v12h20l-6 10H70v18H58z" fill="#d1ff63"/><text x="120" y="121" text-anchor="middle" fill="#eff5e9" font-family="sans-serif" font-size="14">Контурная схема не готова</text><text x="120" y="147" text-anchor="middle" fill="#9ba99b" font-family="sans-serif" font-size="11">Нужна точная контурная иллюстрация</text></svg>`);}
 const muscle=ForgeArt.muscle;
 function imageStatus(x){return x.image.status==='missing-specific'?'Точная схема на доработке':x.image.kind==='schematic'?'Упрощённая схема · нужна сверка':x.image.sharedWith.length?'Базовая иллюстрация варианта':'Иллюстрация из лицензированного источника';}
 function gallery(name){
  const x=info(name),entry=ForgeArtStandards.exercise(name),samePhase=entry?.phaseStatus==='identical-source-frames',all=entry?.frames||[],frames=samePhase?all.slice(0,1):all;
  if(!frames.length)return `<div class="vs-placeholder" data-art-placeholder="true"><img src="${placeholder(name)}" alt="Контурная схема ${esc(name)} не готова" width="240" height="200"><p>НЕ ГОТОВО · ${esc(entry?.missingReason||'Нужна точная контурная схема этого движения и оборудования.')}</p></div>`;
  return `<div class="forge-art-gallery vs-gallery"><div class="forge-art-frames">${frames.map((f,i)=>`<figure><div class="vs-phase-image"><img src="${esc(f)}" data-art-type="EXERCISE_TECHNIQUE_ART" alt="${esc(name)} — положение ${i+1}" width="512" height="512" decoding="async"></div><figcaption>${samePhase?'Исходная схема':'Положение '+(i+1)}</figcaption></figure>`).join('')}${samePhase?'<figure class="vs-missing-phase"><div class="vs-phase-image"><p>Отдельная вторая фаза не подтверждена</p></div><figcaption>Нужна доработка</figcaption></figure>':''}</div><p class="vs-caption">Светлый контур · ${esc(x.image.credit)} · биомеханика требует экспертной сверки.</p>${x.image.sharedWith.length?'<p class="vs-caption">Базовые положения могут совпадать у вариантов темпа или паузы. Особенности хвата, стороны и опоры требуют отдельной проверки.</p>':''}</div>`;
 }
 function personalMarkup(name){return photo(name)?`<img class="vs-personal-image" data-vs-kind="personal" src="${esc(photo(name))}" alt="Моё изображение: ${esc(name)}"><p class="vs-caption">Ваше фото хранится отдельно от системной контурной схемы.</p>`:'';}
 window.ForgeArt={...oldArt,source,missingData:placeholder,picture:gallery,thumb:name=>`<img class="forge-exercise-art" ${artAttributes(name)} src="${esc(source(name)||placeholder(name))}" alt="${esc(name)}" width="112" height="112" loading="lazy">`,entry:name=>{const old=oldArt.entry(name);return old?{...old,frames:info(name).image.frames,audit:info(name).image.status}:null;}};
 const action=(name,title,args=[],kind='',icon='')=>`<button type="button" class="fp-btn ${kind}" data-vs-action="${name}" data-vs-args="${esc(JSON.stringify(args))}">${icon?`<span aria-hidden="true">${icon}</span>`:''}${esc(title)}</button>`;
 function showGroups(){view.group='';view.searchOpen=false;view.query='';view.equipment=view.movement=view.level='Все';view.limit=40;render();scrollTo(0,view.groupY||0);persist();}
 function openGroup(group,query){view.searchOpen=true;view.group=aliases[group]||group;if(typeof query==='string')view.query=query;else view.query='';view.equipment=view.movement=view.level='Все';view.limit=40;render();scrollTo(0,0);persist();}
 function chooseGroup(group){view.groupY=scrollY;openGroup(group,'');}
 function groupRows(){const counts=new Map();for(const x of catalog())counts.set(x.group,(counts.get(x.group)||0)+1);const groups=[...counts].sort((a,b)=>(order.indexOf(a[0])<0?999:order.indexOf(a[0]))-(order.indexOf(b[0])<0?999:order.indexOf(b[0])));return `<div class="vs-group-list">${groups.map(([g,n])=>`<button class="vs-group" data-vs-action="group" data-vs-args="${esc(JSON.stringify([g]))}">${muscle(g)}<span class="vs-group-title">${esc(labels[g]||g)}</span><span class="vs-count">${n}</span><span class="vs-chevron" aria-hidden="true">⌄</span></button>`).join('')}</div>`;}
 function results(){return catalog().filter(x=>!view.group||x.group===view.group).map(x=>info(x.name)).filter(x=>(!view.query||norm(x.name+' '+x.equipment+' '+x.group).includes(norm(view.query)))&&(view.equipment==='Все'||x.equipment===view.equipment)&&(view.movement==='Все'||x.movement===view.movement)&&(view.level==='Все'||x.level===view.level));}
 function updateResults(){const el=$('vs-results');if(!el)return;
  if(!view.group&&!view.query){el.innerHTML=groupRows();$('vs-result-count').textContent=`${catalog().length} упражнений · ${new Set(catalog().map(x=>x.group)).size} групп`;return;}
  const rows=results();$('vs-result-count').textContent=`${rows.length} упражнений${view.group?' · '+(labels[view.group]||view.group):''}`;
  el.innerHTML=rows.length?`<div class="vs-exercise-list">${rows.slice(0,view.limit).map(x=>`<article class="vs-exercise" ${x.contentStatus==='custom'?`data-personal-exercise="${esc(x.name)}"`:''}><button class="vs-thumb" data-vs-action="detail" data-vs-args="${esc(JSON.stringify([x.name]))}" aria-label="Открыть ${esc(x.name)}"><img src="${esc(source(x.name)||placeholder(x.name))}" data-vs-photo="${esc(x.name)}" ${artAttributes(x.name)} alt="${esc(x.name)}" width="104" height="104" loading="lazy" decoding="async"></button><div class="vs-exercise-copy"><button class="vs-name" data-vs-action="detail" data-vs-args="${esc(JSON.stringify([x.name]))}">${esc(x.name)}</button><p>${esc(labels[x.group]||x.group)} · ${esc(x.equipment)}</p><p>${esc(x.movement)} · ${esc(x.level)}</p></div>${x.contentStatus==='custom'?`<button type="button" class="fp-btn dots" data-forge-more aria-label="Действия упражнения · ${esc(x.name)}">⋯</button>`:action('detail','',[x.name],'quiet','ⓘ').replace('type="button"',`type="button" aria-label="Техника ${esc(x.name)}"`)}</article>`).join('')}</div>${rows.length>view.limit?action('more','Показать ещё',[],'fp-full'):''}`:`<div class="fp-empty"><h3>Нет совпадений</h3><p>Измени запрос или сбрось фильтры.</p>${action('reset','Сбросить фильтры')}</div>`;
 }
 function render(){
  const page=$('library');if(!page)return;let root=$('y8LibRoot');if(!root){root=document.createElement('div');root.id='y8LibRoot';page.append(root);}for(const el of page.children)if(el!==root&&!el.classList.contains('navhead'))el.hidden=true;
  const groupItems=catalog().filter(x=>!view.group||x.group===view.group).map(x=>info(x.name));
  const select=(key,label)=>`<label>${label}<select data-vs-filter="${key}"><option value="Все">Все</option>${[...new Set(groupItems.map(x=>x[key]))].sort((a,b)=>a.localeCompare(b,'ru')).map(v=>`<option ${view[key]===v?'selected':''}>${esc(v)}</option>`).join('')}</select></label>`;
  const iconButton=(name,label,icon)=>action(name,'',[],'quiet vs-icon',icon).replace('type="button"',`type="button" aria-label="${label}"`);
  root.innerHTML=`<div class="vs-library-head">${view.group?action('back','Группы',[],'quiet','←'):'<h2>Упражнения</h2>'}<div class="vs-header-tools">${view.group?'':iconButton('searchToggle','Поиск упражнений','⌕')}${iconButton('custom','Добавить своё упражнение','＋')}</div></div>${view.group?`<div class="vs-selected-group">${muscle(view.group)}<div><h2>${esc(labels[view.group]||view.group)}</h2><p>Выбери движение и проверь особенности варианта.</p></div></div>`:''}<label class="vs-search" ${view.group||view.query||view.searchOpen?'':'hidden'}><span>Поиск ${view.group?'в группе':'по каталогу'}</span><input type="search" id="vs-query" value="${esc(view.query)}" placeholder="Название или оборудование" autocomplete="off"></label>${view.group?`<details class="vs-filters" ${view.equipment!=='Все'||view.movement!=='Все'||view.level!=='Все'?'open':''}><summary>Фильтры</summary><div class="vs-filter-grid">${select('equipment','Оборудование')}${select('movement','Движение')}${select('level','Уровень')}</div>${action('reset','Сбросить',[],'quiet')}</details>`:''}<p id="vs-result-count" class="vs-caption" role="status" ${view.group||view.query||view.searchOpen?'':'hidden'}></p>${archiveControls()}<div id="vs-results"></div>`;
  $('vs-query').oninput=e=>{view.query=e.target.value;view.limit=40;updateResults();persist();};root.querySelectorAll('[data-vs-filter]').forEach(el=>el.onchange=()=>{view[el.dataset.vsFilter]=el.value;view.limit=40;updateResults();persist();});updateResults();baseBridge.setState(view.group,view.query);
 }
 function muscleIllustration(x){return ForgeArtStandards.muscleGroup(x.group)?muscle(x.group):'<p>Иллюстрация группы не готова.</p>';}
 function techniqueBlocks(x){const t=x.technique;if(!t)return `<section class="vs-card"><h2>Описание на доработке</h2><p>Название не определяет однозначную последовательность. Нужна проверка специалистом; универсальная инструкция здесь не подставляется.</p></section>`;
  const blocks=[['Исходное положение',[t.setup]],['Последовательность движения',t.sequence],['Корпус и суставы',[t.alignment]],['Контроль и дыхание',[t.breathing]],['Завершение повторения',[t.finish]],['Частые ошибки',t.mistakes],['Технические подсказки',t.cues]];
  return blocks.map(([title,items])=>`<section class="vs-card"><h2>${title}</h2>${items?.length?`<${title==='Последовательность движения'?'ol':'ul'}>${items.map(v=>`<li>${esc(v)}</li>`).join('')}</${title==='Последовательность движения'?'ol':'ul'}>`:'<p>Дополнительных указаний пока нет.</p>'}</section>`).join('');
 }
 function renderDetail(name,host='y8DetailBack',mode='info',preserve=false){const el=$(host);if(!el)return;const x=info(name),y=preserve?el.scrollTop:0,note=state.n8ExerciseNotes?.[name]||'';details.set(host,{name,mode});
  const active=state.active?.exercises?.find(e=>e.name===name),sets=active?.sets?.length,rest=active?.rest;
  el.innerHTML=`<div class="vs-detail"><header class="vs-tech-header">${action('close','',[host],'quiet','←').replace('type="button"','type="button" aria-label="Назад"')}<div><b>FORGE • ТЕХНИКА</b><small>Упражнение и особенности варианта</small></div>${action('close','',[host],'quiet','×').replace('type="button"','type="button" aria-label="Закрыть карточку"')}</header><div class="vs-detail-content"><div class="fp-eyebrow">Библиотека упражнений</div><h1>${esc(name)}</h1><div class="vs-tags"><span>${esc(labels[x.group]||x.group)}</span><span>${esc(x.level)}</span><span>${esc(x.movement)}</span></div>${gallery(name)}<div class="vs-stats"><div><small>Оборудование</small><b>${esc(x.equipment)}</b></div><div><small>Подходы</small><b>${sets?sets+' · ваша тренировка':'По программе'}</b></div><div><small>Отдых</small><b>${rest?rest+' с · ваш план':'Индивидуально'}</b></div></div><p class="vs-review">Материал требует проверки специалистом. Проверка пути файла и метаданных не подтверждает технику очно.</p>${x.image.correction?`<p class="vs-review">${esc(x.image.correction)}</p>`:''}<section class="vs-card"><h2>Работающие мышцы</h2><div class="vs-muscle-map">${muscleIllustration(x)}</div><p><span class="vs-dot primary"></span><b>Основные:</b> ${esc(x.primary.join(', '))}</p><p><span class="vs-dot secondary"></span><b>Вспомогательные:</b> ${esc(x.secondary.join(', ')||'Не уточнены')}</p><p class="vs-caption">Иллюстрация основной группы мышц, а не схема движения. Вспомогательные мышцы перечислены отдельно; проценты активации не назначаются.</p></section>${techniqueBlocks(x)}<section class="vs-card"><h2>Мои заметки</h2><label class="vs-note-label">Техника, ощущения и подсказки<textarea id="vs-note-${host}" data-vs-note="${esc(name)}" data-vs-host="${host}" rows="4">${esc(note)}</textarea></label><p class="vs-caption" id="vs-note-status-${host}" role="status">Сохраняются локально при вводе.</p></section><section class="vs-card"><h2>Своё изображение</h2>${personalMarkup(name)}<p>Можно добавить фото или рисунок. Он сохранится на устройстве и войдёт в JSON-копию.</p><div class="vs-photo-actions">${action('photo','Добавить фото',[name],'','＋')}${photo(name)?action('removePhoto','Удалить своё фото',[name],'quiet'):''}${(state.customExercises||[]).includes(name)?action('edit','Редактировать упражнение',[name],'quiet'):''}</div></section><section class="vs-license"><b>Источник иллюстрации</b><p>${esc(x.image.credit)}</p>${x.image.source?`<a href="${esc(x.image.source.url)}" target="_blank" rel="noopener">${esc(x.image.source.name)} ↗</a>`:''}<p>Редакционные инструкции FORGE — предварительный материал. Не продолжайте движение при боли или потере контроля; условия своего варианта уточните очно.</p></section></div><footer class="vs-detail-actions">${action('close','Назад',[host])}${mode==='picker'?action('add','Добавить упражнение',[host],'primary','＋'):''}</footer></div>`;el.classList.add('show');el.setAttribute('aria-hidden','false');el.scrollTop=y;
  ForgeNavigation.surfaceOpened(host,host==='x7DetailBack'?'x7OpenDetail':'y8OpenCard',host==='x7DetailBack'?[encodeURIComponent(name),mode==='picker']:[encodeURIComponent(name),'library',mode]);
 }
 const originalY8=y8OpenCard;window.y8OpenCard=function(enc,back,mode){originalY8(enc,back,mode);renderDetail(decodeURIComponent(enc),'y8DetailBack',mode||'info');};
 const originalX7=x7OpenDetail;window.x7OpenDetail=function(enc,picker){originalX7(enc,picker);renderDetail(decodeURIComponent(enc),'x7DetailBack',picker?'picker':'info');ForgeNavigation.surfaceOpened('x7DetailBack','x7OpenDetail',[enc,!!picker]);};
 window.f5OpenCard=(name,mode='info')=>window.y8OpenCard(encodeURIComponent(name),'library',mode);
 function close(host){if(host==='x7DetailBack')x7CloseDetail();else y8CloseDetail();}
 function refreshImage(name){for(const [host,d] of details)if(d.name===name&&$(host)?.classList.contains('show'))renderDetail(name,host,d.mode,true);document.querySelectorAll('[data-vs-photo]').forEach(img=>{if(img.dataset.vsPhoto===name){img.src=source(name)||placeholder(name);img.dataset.vsKind=source(name)?'vector':'missing';}});}
 const actions={undoRemoval,reveal:name=>archive(name,false),searchToggle:()=>{view.searchOpen=!view.searchOpen;render();if(view.searchOpen)$('vs-query').focus();persist();},group:chooseGroup,back:()=>f6HandleAndroidBack(),detail:name=>y8OpenCard(encodeURIComponent(name),'library','info'),custom:()=>f5EditCustom(''),more:()=>{view.limit+=40;updateResults();persist();},reset:()=>{view.query='';view.equipment=view.movement=view.level='Все';view.limit=40;render();persist();},close:host=>{const d=details.get(host);if(d)f6HandleAndroidBack();},photo:name=>n9UploadImage(encodeURIComponent(name)),removePhoto:name=>n9RemoveImage(encodeURIComponent(name)),edit:name=>{y8CloseDetail();x7CloseDetail();f5EditCustom(name);},add:host=>host==='x7DetailBack'?x7AddFromDetail():y8AddCurrent()};
 document.addEventListener('click',e=>{const b=e.target.closest('[data-vs-action]');if(!b)return;const fn=actions[b.dataset.vsAction];if(fn){e.preventDefault();fn(...JSON.parse(b.dataset.vsArgs||'[]'));}});
 document.addEventListener('input',e=>{if(!e.target.matches('[data-vs-note]'))return;const name=e.target.dataset.vsNote,host=e.target.dataset.vsHost,next={...(state.n8ExerciseNotes||{}),[name]:e.target.value};try{forgeCommitDiary({...state,n8ExerciseNotes:next});$('vs-note-status-'+host).textContent='Заметка сохранена.';ForgeNavigation.markSaved(host);}catch{$('vs-note-status-'+host).textContent='Не сохранено: недостаточно места. Прежняя заметка сохранена.';ForgeNavigation.markDirty(host);}});
 function localBack(){if(view.group){showGroups();return true;}if(view.query){view.query='';render();persist();return true;}return false;}
 window.ForgeLibraryNavigation={...baseBridge,snapshot:()=>({...view,search:view.query}),restore(v){view={...view,...v,query:v?.query??v?.search??''};render();persist();}};
 window.ForgeExerciseLibrary={render,showGroups,openGroup,back:localBack,snapshot:()=>({...view}),info,refreshImage,renderDetail};
 if($('library').classList.contains('active'))render();
 for(const s of pendingDetails){if(!$(s.id)?.classList.contains('show'))continue;try{const n=s.route.name==='f5OpenCard'?s.route.args[0]:decodeURIComponent(s.route.args[0]);if(['y8DetailBack','x7DetailBack'].includes(s.id))renderDetail(n,s.id,s.route.name==='x7OpenDetail'?(s.route.args[1]?'picker':'info'):s.route.args[2]||'info',true);}catch{}}
})();
