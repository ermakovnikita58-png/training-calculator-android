/* Device-only display choices. A ready program is a template, never a diary row.
   Program copies only enter the diary via the existing Add and Save actions. */
(() => {
  'use strict';
  const key='forge_screen_layout_v1';
  const record=v=>v && typeof v==='object' && !Array.isArray(v);
  const keys=v=>Array.isArray(v)?v.filter(k=>typeof k==='string'):[];
  let config={},confirmed=0;
  const revision=value=>Number.isSafeInteger(value?.revision)&&value.revision>0?value.revision:0;
  const bridge=window.AndroidBridge;
  try {
    const saved=JSON.parse(localStorage.getItem(key));
    if(record(saved)&&saved.version===1)config=saved;
  } catch { /* Corrupt display settings must not prevent opening the diary. */ }

  function writeThrough(){
    if(!bridge?.saveScreenLayout)return;
    try { bridge.saveScreenLayout(JSON.stringify(config),revision(config)); }
    catch { toast('Настройки остались только в памяти браузера.'); }
  }
  function receive(message){
    if(message.kind==='screenLayoutSaved'){
      if(message.ok)confirmed=Math.max(confirmed,revision(message));
      else if(message.revision===revision(config))toast('Android не подтвердил запись настроек. Проверь свободное место.');
      return;
    }
    let restored;
    try { restored=JSON.parse(message.payload||'null'); } catch { return; }
    const saved=record(restored)&&restored.version===1?revision(restored):0;
    confirmed=Math.max(confirmed,saved);
    // Never let an older asynchronous response undo a more recent change.
    if(saved<revision(config)){writeThrough();return;}
    if(saved===revision(config))return;
    config=restored;
    try { localStorage.setItem(key,JSON.stringify(config)); } catch {}
    window.dispatchEvent(new Event('forge-screen-layout-restored'));
  }
  function store(changes){
    const value={...config,...changes,version:1,revision:Math.max(Date.now(),revision(config)+1)};
    try {
      localStorage.setItem(key,JSON.stringify(value));
      config=value;
      writeThrough();
      return true;
    } catch {
      alert('Настройки не сохранены. Проверь свободное место на устройстве.');
      return false;
    }
  }

  const sections={
    home:{rhythm:'Недельный ритм',food:'Питание сегодня',last:'Последний результат',quick:'Быстрые действия',weight:'Коротко о прогрессе'},
    plan:{mine:'Мои программы',tools:'Инструменты',week:'Неделя',ready:'Готовые программы'}
  };
  function edited(id) {
    const p=config.templates?.[id];
    return record(p) && typeof p.name==='string' && Array.isArray(p.days) && p.days.length &&
      p.days.every(d=>record(d)&&Array.isArray(d.exercises)&&d.exercises.every(x=>typeof x==='string'))?p:null;
  }
  function templates(){
    const base=ForgePerformanceViews.templates.map((t,index)=>({id:t.readyId,index,name:t.name,arm:false}));
    const arm=window.ForgeCycles?.armPrograms()||[];
    return [...base,...arm].map(item=>{
      const changes=edited(item.id);
      return {...item,name:changes?.name||item.name,changed:!!changes};
    });
  }
  function entries(scope,defaults=false){
    const items=scope==='ready'?templates():Object.entries(sections[scope]).map(([id,name])=>({id,name}));
    const saved=defaults?{}:config[scope];
    const priority=new Map(keys(saved?.order).map((id,i)=>[id,i]));
    const hidden=new Set(keys(saved?.hidden));
    return items.map(item=>({...item,hidden:hidden.has(item.id)}))
      .sort((a,b)=>(priority.get(a.id)??Infinity)-(priority.get(b.id)??Infinity));
  }
  const visible=scope=>entries(scope).filter(item=>!item.hidden);
  function saveOrder(scope,order,hidden,reset=false){
    const prior=reset?{}:config[scope];
    return store({[scope]:{...prior,order:order.slice(),hidden:[...hidden]}});
  }
  function removeTemplate(id){
    const hidden=new Set(keys(config.ready?.hidden));
    hidden.add(id);
    return store({ready:{...config.ready,hidden:[...hidden]}});
  }
  const collapsed=(scope,id)=>keys(config[scope]?.collapsed).includes(id);
  function toggle(scope,id){
    const folded=new Set(keys(config[scope]?.collapsed));
    if(folded.has(id))folded.delete(id);else folded.add(id);
    if(!store({[scope]:{...config[scope],collapsed:[...folded]}}))return;
    const target=document.getElementById('fp-'+scope+'-'+id);
    target.hidden=folded.has(id);
    const trigger=document.querySelector('[aria-controls="'+target.id+'"]');
    trigger.setAttribute('aria-expanded',String(!target.hidden));
    trigger.setAttribute('aria-label',(target.hidden?'Показать':'Свернуть')+' · '+sections[scope][id]);
    window.ForgeNavigation?.persist();
  }

  function program(id) {
    const custom=edited(id);
    if(custom)return structuredClone(custom);
    const item=templates().find(t=>t.id===id);
    if(!item)return null;
    if(item.arm)return ForgeCycles.armProgram(item.index);
    const base=ForgePerformanceViews.templates[item.index];
    return {name:base.name,days:structuredClone(base.days),progression:{enabled:false,step:2.5,minRpe:8}};
  }
  function changeTemplate(id,program){
    if(!templates().some(t=>t.id===id))return false;
    const overrides={...config.templates};
    if(program){
      if(!program.name.trim()||!program.days.some(d=>d.exercises?.length)){
        alert('Укажи название и добавь хотя бы один день с упражнениями.');
        return false;
      }
      overrides[id]={name:program.name.trim(),days:structuredClone(program.days),
        progression:structuredClone(program.progression),revision:uid()};
    }else delete overrides[id];
    return store({templates:overrides});
  }

  // Local calendar dates avoid a UTC day shift on phones east of UTC.
  function week(today,shift) {
    const offset=(new Date(today+'T12:00:00').getDay()+6)%7;
    return Array.from({length:7},(_,i)=>shift(today,i-offset));
  }
  window.ForgeScreenLayout=Object.freeze({
    entries,visible,saveOrder,collapsed,toggle,removeTemplate,program,changeTemplate,edited,week,
    receive,get saved(){return !bridge?.saveScreenLayout||confirmed===revision(config);}
  });
  bridge?.readScreenLayout?.();
})();
