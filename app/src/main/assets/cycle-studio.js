// Storage adapters for the four-step editor. The saved version and calculation
// engine belong to the plan, never to the screen that happens to be open.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./training-cycles-core.js'));
  else root.ForgeCycleStudio = factory(root.ForgeCycleModel);
})(globalThis, M => {
  'use strict';
  const clone = value => structuredClone(value);
  // Step numbers are part of existing local drafts. Preserve their meaning.
  const order = [0, 2, 1, 3];
  const rows = c => c.days.flatMap(day => day.rows);
  const title = c => c.programs || [{id:c.programId, name:c.name}];
  const keyOf = day => day.key || day.id;

  function blank(id, start, programId) {
    return {schema:2, id, step:0, cfg:{mode:'single', name:'Новый цикл', start, end:'', competition:'', weigh:'',
      work:4, off:0, repeats:1, taper:0, rest:false, tail:'', progression:'fixed'},
      programs:programId?[programId]:[], profiles:{}, days:{}, blocks:{}, programLoads:{}, weeks:[]};
  }

  // An old plan owns its snapshot even when the program has since been edited,
  // hidden or removed. Never substitute the live program by name.
  function sources(c) {
    return title(c).map(p=>({...p,days:c.days.filter(day=>!day.copyOf && (day.programId||c.programId)===p.id)
      .map(day=>({name:day.name,day:M.weekdays[day.weekday],exercises:day.rows.map(row=>({
        name:row.name, ...clone(row.original), rest:row.rest, ...(row.exerciseId?{exerciseId:row.exerciseId}:{})
      }))}))}));
  }

  function library(d, programs) {
    const choices = new Map((d.sources||[]).map(p=>[p.id,p]));
    for (const p of programs) if (!choices.has(p.id) && p.days?.some(day=>day.exercises?.length)) choices.set(p.id,p);
    return choices;
  }
  function selected(d, programs) {
    const all=library(d, programs);
    return d.programs.map(id=>all.get(id)).filter(Boolean);
  }
  function read(c,id,step,weekIndex) {
    const d=blank(id,c.start);
    Object.assign(d,{editing:id===c.id, step, weekIndex, end:M.endDate(c), sources:sources(c),
      programs:title(c).map(p=>p.id), days:Object.fromEntries(c.days.map(day=>[keyOf(day),day.weekday])),
      extraDays:{}, weeks:clone(c.weeks)});
    if (c.version===1) {
      d.legacy=clone(c);
      if (!d.editing)delete d.legacy.archived;
      d.compat={mode:c.mode,step:c.step,targetRir:c.targetRir,extraReps:c.extraReps,increase:c.increase};
      Object.assign(d.cfg,{name:c.name,end:d.end,competition:c.competition,work:c.weeks.length});
    } else {
      d.cfg=clone(c.config);
      d.profiles=Object.fromEntries(rows(c).map(row=>[row.key,clone(row.spec)]));
      d.blocks=clone(c.blocks);
      d.programLoads=clone(c.programLoads);
      d.repeatTaper=c.config.mode==='repeat'?c.weeks.filter(w=>w.slot.startsWith('t')).length:0;
      for (const day of c.days) if (day.copyOf) (d.extraDays[day.copyOf]??=[]).push({id:day.key.split('@').at(-1),weekday:day.weekday});
    }
    if (!d.editing) d.cfg.name=('Копия · '+c.name).slice(0,100);
    return d;
  }

  // Session references, completed days and manual week edits use the absolute
  // week index. Block/slot is a calendar label and can change on a re-plan.
  function reconcileWeeks(previous, calendar) {
    return calendar.map((next,index)=>{
      const old=previous[index];
      if (!old) {
        const source=previous.find(w=>w.slot===next.slot && w.kind===next.kind);
        return source ? {...next,plan:clone(source.plan)} : next;
      }
      const sameRole=old.slot[0]===next.slot[0] && !(next.slot[0]==='d' &&
        ['rest','deload'].includes(old.kind) && old.kind!==next.kind);
      return {...clone(old),block:next.block,local:next.local,size:next.size,slot:next.slot,
        ...(sameRole ? {} : {kind:next.kind,plan:clone(next.plan)})};
    });
  }

  function flag(week,name,key,enabled) {
    if (enabled) (week[name]??={})[key]=true;
    else if (week[name]) {
      delete week[name][key];
      if (!Object.keys(week[name]).length) delete week[name];
    }
  }

  function resetRow(week,row) {
    const key=row.key||row.id;
    flag(week,'excluded',key,false);
    if (!row.key) {
      delete week.loads[key];
      if (week.manualWeights) delete week.manualWeights[key];
      return;
    }
    // Keep technique, equipment, rest and comments. Only this week's load
    // switches to inheritance, even with a program or exercise-wide rule.
    const rule=week.rules[key];
    if (rule) {
      for (const k of Object.keys(rule)) if (M.isLoadField(k)) delete rule[k];
      if (!Object.keys(rule).length) delete week.rules[key];
    }
    flag(week,'inherit',key,true);
  }

  function copyLoad(source,target) {
    const next=clone(source);
    if (next.rules) {
      Object.assign(next.rules,clone(target.rules));
      for(const field of ['block','local','size','slot'])next[field]=target[field];
      if (target.overrides.notes) next.overrides.notes=target.overrides.notes;
    } else {
      Object.assign(next.loads,clone(target.loads));
      if (target.manualWeights)next.manualWeights={...next.manualWeights,...target.manualWeights};
      if (target.common?.notes)(next.common??={}).notes=target.common.notes;
    }
    // Respect an explicit target row instead of copying a conflicting policy.
    const keys=new Set([target.rules,target.loads,target.manualWeights,target.excluded,target.inherit]
      .flatMap(map=>Object.keys(map||{})));
    for (const key of keys) {
      for (const name of ['excluded','inherit']) flag(next,name,key,!!target[name]?.[key]);
      if (target.loads?.[key] && next.manualWeights && target.manualWeights?.[key]==null)delete next.manualWeights[key];
      if (target.inherit?.[key] && !target.rules?.[key])delete next.rules[key];
    }
    return next;
  }

  // Supply an ordinary V2 program, per-lift measurements and week overrides.
  // Just viewing the template must not insert a program, workout or plan.
  function strength({id,start,index,block,keys,lifts,bases,overrides,measured,competition}) {
    const d=blank(id,start), programId='strength-'+id, weeks=block.weeks;
    d.cfg.name=block.name;
    d.cfg.work=weeks.length;
    d.cfg.strengthBlock=index;
    if (index===3) d.cfg.eventDate=competition||'';
    d.sources=[{id:programId,name:block.name,days:keys.map(k=>({name:lifts[k].name,day:lifts[k].day,
      exercises:[{name:lifts[k].exercise,weight:null}]}))}];
    d.programs=[programId];
    const calendar=M.calendar(d.cfg);
    d.end=calendar.end;
    d.weeks=calendar.weeks;
    const c=M.buildCycle(d.sources,d);
    c.days.forEach((day,i)=>{
      const row=day.rows[0], k=keys[i];
      d.days[day.key]=day.weekday;
      const value=bases[k];
      d.profiles[row.key]={...row.spec,step:2.5,round:'nearest',
        history:value>0?[{type:'trainingMax',value,date:measured,source:'known',side:'both',block:1}]:[]};
    });
    d.weeks.forEach((week,j)=>{
      const [percents,amounts,kind]=weeks[j];
      if (!percents) {
        week.kind='test';
        week.event=kind;
        // A 1RM / 5RM attempt has no prescribed working weight.
        week.plan={percent:100,sets:1,reps:kind==='test5'?5:1};
        return;
      }
      week.kind=kind || (index===3?'taper':'work');
      c.days.forEach((day,i)=>{
        const [sets,reps]=amounts[i].split('×').map(Number);
        const load={sets,reps,percent:percents[i]};
        if (i===0) week.plan=load;
        const key=day.rows[0].key;
        const weight=overrides[index+':'+j+':'+keys[i]];
        const differences=Object.fromEntries(Object.entries(load).filter(([field,n])=>week.plan[field]!==n));
        if (weight!=null && weight!=='') differences.weight=Number(weight);
        if (Object.keys(differences).length) week.rules[key]=differences;
      });
    });
    return d;
  }

  function resizeLegacy(d) {
    const f=d.cfg;
    const end=f.end || (M.dateOK(f.start) && M.num(f.work,1,52,true) ? M.addDays(f.start,f.work*7-1) : '');
    const count=M.weekCount(f.start,end);
    if (!count || f.competition && (!M.dateOK(f.competition)||f.competition<f.start))
      throw Error('Проверь даты цикла и соревнований. Допустимо до 52 недель.');
    if (!f.name.trim()) throw Error('Укажи название цикла.');
    const {step,targetRir,extraReps,increase}=d.compat;
    if ([M.num(step,.01,100),M.num(targetRir,0,10,true),M.num(extraReps,1,10,true),M.num(increase,.5,10)].includes(null))
      throw Error('Проверь шаг веса, запас, дополнительные повторы и процент повышения.');
    return {end,weeks:Array.from({length:count},(_,i)=>d.weeks[i]||{kind:null,loads:{}})};
  }

  // Keep the V1 row/group IDs and original template arithmetic. Newly selected
  // programs are assigned fresh IDs once, so toggling a checkbox is reversible.
  function addLegacyProgram(d,p) {
    const c=d.legacy;
    if (M.includesProgram(c,p.id)) return;
    const extra=M.createCycle(p,c.start,c.id,M.endDate(c));
    const pins=Object.values(c.locks||{});
    const oldDays=pins.map(pin=>({id:pin.dayId}));
    const oldRows=pins.flatMap(pin=>pin.rows.map(row=>({id:row.rowId})));
    const seq=(items,key)=>Math.max(-1,...items.map(r=>Number(r[key].slice(1))))+1;
    let dayId=seq([...c.days,...oldDays],'id'),rowId=seq([...rows(c),...oldRows],'id'),groupId=seq(rows(c),'group');
    const groups=new Map();
    for (const day of extra.days) {
      day.id='d'+dayId++;
      for (const row of day.rows) {
        row.id='e'+rowId++;
        if (!groups.has(row.group)) groups.set(row.group,'b'+groupId++);
        row.group=groups.get(row.group);
      }
    }
    c.programs=[...title(c),{id:p.id,name:p.name}];
    c.days.push(...extra.days);
  }
  function legacyPlan(d) {
    const c=clone(d.legacy);
    const list=title(c);
    c.id=d.id;
    c.name=d.cfg.name.trim();
    c.programs=d.programs.map(id=>list.find(p=>p.id===id)).filter(Boolean);
    c.days=c.days.filter(day=>d.programs.includes(day.programId||c.programId));
    c.programId=c.programs[0]?.id;
    if (!c.days.length) throw Error('Выбери программу с упражнениями.');
    c.start=d.cfg.start;
    if (c.end!==undefined || d.end!==M.endDate(d.legacy) || c.start!==d.legacy.start) c.end=d.end;
    c.competition=d.cfg.competition;
    Object.assign(c,d.compat);
    c.days.forEach(day=>{day.weekday=d.days[day.id]??day.weekday;});
    const ids=new Set(rows(c).map(row=>row.id));
    const groups=new Set(rows(c).map(row=>row.group));
    c.weeks=clone(d.weeks);
    c.week=Math.min(d.weekIndex||0,c.weeks.length-1);
    for(const week of c.weeks) for(const map of [week.loads,week.manualWeights||{},week.excluded||{}])
      for(const key of Object.keys(map)) if(!ids.has(key))delete map[key];
    for(const key of Object.keys(c.bases)) if(!ids.has(key)&&!groups.has(key)) delete c.bases[key];
    if (!d.editing) { c.schedule={}; delete c.locks; delete c.cutoff; }
    for (const [k,v] of Object.entries(c.schedule)) {
      const [week,day]=k.split(':');
      if(!c.weeks[+week]||!c.days.some(d=>d.id===day)) delete c.schedule[k];
      else if(v.date&&(v.date<c.start||v.date>d.end)) delete v.date;
    }
    return c;
  }
  function legacyCopy(c,index) {
    const loads={};
    const {common,excluded}=c.weeks[index];
    for(const row of rows(c)){
      const plan=M.plannedLoad(c,index,row);
      const fields=['sets',M.durationKey(row),row.selected?'percent':'weight'];
      loads[row.id]=Object.fromEntries(fields.filter(k=>plan[k]!=null && (!row.selected ||
        common?.[k]==null || c.weeks[index].loads[row.id]?.[k]!=null)).map(k=>[k,plan[k]]));
    }
    const manualWeights=c.weeks[index].manualWeights;
    return {kind:M.weekKind(c,index),loads,...(manualWeights?{manualWeights:clone(manualWeights)}:{}),
      ...(common?{common:clone(common)}:{}),...(excluded?{excluded:clone(excluded)}:{})};
  }

  function pinLegacy(original,next,workouts,active,now) {
    if(original.status==='draft') return;
    if(original.start!==next.start) throw Error('Чтобы изменить начало, создай копию цикла.');
    const locks={};
    for(const item of M.sessions(original,workouts,active)){
      if (item.date>=now && !item.snapshot) continue;
      if (item.week>=next.weeks.length || item.date>M.endDate(next))
        throw Error('Сокращение затронет прошедшую или начатую тренировку.');
      locks[item.key]=clone(item.snapshot||M.snapshot(original,item));
      if(item.state==='skipped') locks[item.key].skipped=true;
    }
    next.locks=locks;
    next.cutoff=now;
  }
  // A transfer is self-contained. Never look up a local program by its name
  // or replace the user's live program with an older snapshot from the file.
  function transfer(c) {
    M.validateArchive({trainingCycles:[c],workouts:[]});
    return {format:'forge-cycle/1',programs:sources(c),trainingCycles:[c]};
  }
  function readTransfer(data) {
    const incoming=data?.trainingCycles;
    if(!Array.isArray(incoming)||!incoming.length)throw Error('В этом файле нет тренировочных циклов');
    M.validateArchive({trainingCycles:incoming,workouts:[]});
    const single=data.format==='forge-cycle/1';
    if(typeof data.format==='string' && data.format.startsWith('forge-cycle/') && !single)
      throw Error('Эта версия файла цикла не поддерживается.');
    // Key order in objects is immaterial, but days and exercises are ordered.
    const canonical=value=>JSON.stringify(value,(_,v)=>v && typeof v==='object' && !Array.isArray(v)
      ? Object.fromEntries(Object.keys(v).sort().map(key=>[key,v[key]])) : v);
    if(single && (incoming.length!==1 || canonical(data.programs)!==canonical(sources(incoming[0]))))
      throw Error('Снимок программ не совпадает с планом');
    for (const c of incoming) {
      if (c.cfg || sources(c).some(p=>!p.days.length)) throw Error('Проверь связь программ и дней цикла.');
      // Check the editor path before making the plan available to the user.
      read(c,c.id,1,c.week);
    }
    return incoming.map(cycle=>({cycle,reason:'Из JSON · добавить в архив',external:true,single}));
  }
  function restoreFuture(current,incoming,workouts,active,now) {
    if (current.version!==incoming.version || current.id!==incoming.id) throw Error('Для этого плана доступна архивная копия.');
    const next=clone(incoming);
    next.status=current.status;
    if(current.archived)next.archived=true;else delete next.archived;
    // Only the local diary may supply past and in-progress session snapshots.
    if(next.version===2){
      next.locks={};
      const planned=next.schedule;
      const oldKeys=new Map(next.days.map(d=>[d.id,d.key]));
      M.freezePast(current,next,workouts,active,now);
      // freezePast reassigns day IDs and carries the old local schedule.
      // Restore future reschedules from the file by stable day key.
      const byKey=new Map(next.days.map(d=>[d.key,d.id]));
      for (const [key,entry] of Object.entries(planned)) {
        const [week,day]=key.split(':');
        const remapped=week+':'+byKey.get(oldKeys.get(day));
        if(!next.locks[remapped] && (!entry.date || entry.date>=now))next.schedule[remapped]=entry;
      }
    } else {
      delete next.cutoff;delete next.locks;
      pinLegacy(current,next,workouts,active,now);
    }
    if(!M.validCycle(next))throw Error('Не удалось проверить изменения.');
    const after=new Map(M.sessions(next,workouts,active).map(item=>[item.key,item]));
    for(const item of M.sessions(current,workouts,active)) {
      if(item.date>=now && !item.snapshot)continue;
      const preserved=after.get(item.key);
      const expected=clone(item.snapshot||M.snapshot(current,item));
      if(item.state==='skipped')expected.skipped=true;
      if(!preserved || preserved.date!==item.date || preserved.state!==item.state ||
        JSON.stringify(preserved.snapshot)!==JSON.stringify(expected))
        throw Error('Изменения затрагивают прошедшее или начатое занятие.');
    }
    return next;
  }
  return Object.freeze({order,blank,sources,transfer,readTransfer,restoreFuture,library,selected,read,strength,resizeLegacy,addLegacyProgram,legacyPlan,legacyCopy,pinLegacy,
    reconcileWeeks,flag,resetRow,copyLoad});
});
