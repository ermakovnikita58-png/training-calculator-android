(function (root, factory) {
  const model = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = model;
  else root.ForgeCycleModel = model;
})(globalThis, function () {
  'use strict';

  const DAY = 86_400_000;
  const weekdays = ['ПН', 'ВТ', 'СР', 'ЧТ', 'ПТ', 'СБ', 'ВС'];
  const kinds = ['work', 'deload', 'heavy', 'taper'];
  const types = ['trainingMax', 'fiveRM', 'threeRM', 'oneRM', 'estimatedOneRM', 'hold'];
  const sources = ['known', 'journal', 'measurement'];
  const presets = Object.freeze({
    general: { label: 'Общая силовая', description: 'От большего числа повторов к тяжёлым коротким подходам, с разгрузкой.' },
    power: { label: 'Пауэрлифтинг', description: 'Меньше повторов в силовых упражнениях. Верхняя автоматическая нагрузка — 85% известного или расчётного 1ПМ.' },
    arm: { label: 'Армрестлинг', description: 'Небольшое число рабочих подходов. Удержания используют свой контрольный вес и время в секундах.' },
    custom: { label: 'Своя схема', description: 'Дни и исходные нагрузки берутся из программы. Для упражнений с максимумом можно задать свои проценты.' }
  });
  // Percentages refer directly to the selected base. 1RM has its own progression.
  const templates = {
    trainingMax: [65, 72, 80, 65, 87, 92, 95, 100],
    fiveRM: [60, 67, 74, 60, 83, 90, 95, 100],
    oneRM: [50, 55, 62, 50, 70, 75, 80, 85],
    hold: [55, 60, 65, 55, 70, 75, 80, 85],
  };
  const volume = [[3, 15], [3, 12], [4, 10], [2, 8], [4, 6], [4, 4], [4, 3], [5, 2]];
  const progressionWeeks = [0, 1, 2, 4, 5, 6, 7];
  const limits = Object.freeze({ weeks: 52, sets: 30, reps: 100, seconds: 1800, weight: 1500, step: 100, days: 28, rows: 160 });
  const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const text = (value, length = 200) => typeof value === 'string' && value.trim().length > 0 && value.length <= length;
  const range = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
  const integer = (value, min, max) => Number.isInteger(value) && range(value, min, max);
  const tidy = value => Number(value.toFixed(6));
  const sameName = (a, b) => a.normalize('NFC').trim().toLocaleLowerCase('ru') === b.normalize('NFC').trim().toLocaleLowerCase('ru');

  function dayNumber(date) {
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return NaN;
    const time = Date.parse(date + 'T00:00:00Z');
    return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === date ? time / DAY : NaN;
  }

  function dateOK(date) {
    return range(dayNumber(date), dayNumber('1900-01-01'), dayNumber('9999-12-31'));
  }

  function addDays(date, count) {
    return new Date((dayNumber(date) + count) * DAY).toISOString().slice(0, 10);
  }

  function num(value, min, max, whole = false) {
    if (typeof value === 'string' && !/^\d+(?:[.,]\d+)?$/.test(value.trim())) return null;
    if (!['string', 'number'].includes(typeof value)) return null;
    const n = typeof value === 'string' ? Number(value.replace(',', '.')) : value;
    return (whole ? integer : range)(n, min, max) ? n : null;
  }

  function weekCount(start, end) {
    if (!dateOK(start) || !dateOK(end) || end < start) return 0;
    const weeks = Math.floor((dayNumber(end) - dayNumber(start)) / 7) + 1;
    return weeks <= limits.weeks ? weeks : 0;
  }

  function endDate(cycle) {
    return cycle.end ?? addDays(cycle.start, cycle.weeks.length * 7 - 1);
  }

  function durationKey(exercise) {
    return exercise.unit === 'seconds' ? 'seconds' : 'reps';
  }

  function validLoad(load) {
    if (!record(load) || !(load.unit === undefined || load.unit === 'seconds')) return false;
    const duration = durationKey(load);
    return (load.sets === null || integer(load.sets, 1, limits.sets)) &&
      (load[duration] === null || integer(load[duration], 1, limits[duration])) &&
      (load.weight === null || range(load.weight, 0, limits.weight));
  }

  function basisKey(row) { return row.separate ? row.id : row.group; }

  function includesProgram(cycle, id) {
    return cycle.programs ? cycle.programs.some(program => program.id === id) : cycle.programId === id;
  }

  function createCycle(selection, start, id, end = dateOK(start) ? addDays(start, 55) : '', preset) {
    const programs = Array.isArray(selection) ? selection : [selection];
    const count = weekCount(start, end);
    if (!count) throw Error('Укажи корректные даты цикла до 52 недель');
    if (!programs.length || programs.some(program => !text(program?.id) || !text(program?.name) ||
        !program.days?.some(day => day.exercises?.length))) throw Error('Выбери хотя бы одну программу с упражнениями');
    const groups = new Map();
    let sequence = 0;
    let dayIndex = 0;
    const days = programs.flatMap(program => program.days.flatMap(day => {
      const rows = (day.exercises || []).map((exercise, index) => {
        const name = typeof exercise === 'string' ? exercise : exercise.name;
        if (!text(name)) throw Error('У каждого упражнения должно быть название');
        const saved = Object.hasOwn(day.exerciseConfig || {}, name) ? day.exerciseConfig[name] : {};
        const config = { ...(typeof exercise === 'object' ? exercise : {}), ...saved };
        const exerciseId = [day.exerciseRefs?.[index]?.exerciseId, config.exerciseId, config.id].find(value => text(value));
        const duration = durationKey(config);
        const identity = duration + '/' + (exerciseId ? 'id:' + exerciseId : 'name:' + name.normalize('NFC').trim().toLocaleLowerCase('ru'));
        if (!groups.has(identity)) groups.set(identity, 'b' + groups.size);
        const unit = duration === 'seconds' ? { unit: 'seconds' } : {};
        return {
          id: 'e' + sequence++, group: groups.get(identity), name, ...(exerciseId ? { exerciseId } : {}),
          ...unit, selected: false, separate: false,
          original: {
            ...unit,
            sets: config.sets === null ? null : num(config.sets, 1, limits.sets, true) ?? (day.importSource ? null : 3),
            [duration]: config[duration] === null ? null : num(config[duration], 1, limits[duration], true) ?? (day.importSource ? null : 10),
            // A missing working weight is not a measurement.
            weight: num(config.weight, 0, limits.weight),
          },
          rest: num(config.rest, 10, 1800, true) ?? null,
        };
      });
      if (!rows.length) return [];
      return [{ id: 'd' + dayIndex++, programId: program.id, weekday: weekdays.indexOf(day.day), name: day.name || 'Тренировка', rows }];
    }));
    if (!days.length) throw Error('Сначала добавь упражнения в программу');
    if (days.length > limits.days || sequence > limits.rows) throw Error('Слишком много дней или упражнений для одного цикла');
    const cycle = {
      version: 1, id, programId: programs[0].id, programs: programs.map(({ id, name }) => ({ id, name })),
      name: programs.map(program => program.name).join(' + ').slice(0, 200), start, end, competition: '', days,
      ...(preset !== undefined ? { preset } : {}),
      status: 'draft', stage: 0, week: 0, mode: 'fixed', step: 2.5, targetRir: 2, extraReps: 1,
      increase: num(programs[0].progression?.step, 0.5, 10) ?? 2.5,
      weeks: Array.from({ length: count }, () => ({ kind: null, loads: {} })),
      bases: {}, schedule: {},
    };
    if (!validCycle(cycle)) throw Error('Некорректные данные программы');
    return cycle;
  }

  function automaticDeload(count) {
    return count < 5 ? -1 : Math.round((count - 1) * 3 / 7);
  }

  function weekKind(cycle, index) {
    const count = cycle.weeks.length;
    if (cycle.end === undefined) return cycle.weeks[index].kind || (index > 0 && index === count - 1 ? 'heavy' : index === 3 ? 'deload' : 'work');
    return cycle.weeks[index].kind || (index === count - 1 && count > 1 ? 'heavy' :
      index === automaticDeload(count) ? 'deload' : 'work');
  }

  function defaultVolume(cycle, index, type) {
    const kind = weekKind(cycle, index);
    const percentages = templates[type === 'estimatedOneRM' ? 'oneRM' : type || 'trainingMax'];
    if (cycle.end === undefined) {
      if (kind === 'taper') return { sets: 2, reps: 3, percent: type === 'oneRM' || type === 'estimatedOneRM' ? 55 : 65 };
      const original = kind === 'heavy' ? 7 : kind === 'deload' ? 3 : Math.min(6, index === 3 ? 4 : index);
      const [sets, reps] = volume[original];
      return { sets, reps, percent: percentages[original] };
    }
    if (kind === 'taper') return { sets: 2, reps: 3, percent: percentages[0] };
    if (kind === 'heavy') return { sets: 5, reps: 2, percent: percentages.at(-1) };
    const count = cycle.weeks.length;
    const deload = automaticDeload(count);
    const workingCount = count - Number(deload >= 0);
    const phase = Math.max(0, index - Number(deload >= 0 && index >= deload)) / Math.max(1, workingCount - 1) * 6;
    const low = progressionWeeks[Math.floor(phase)];
    const high = progressionWeeks[Math.ceil(phase)];
    const percent = Math.round(percentages[low] + (percentages[high] - percentages[low]) * (phase % 1));
    if (kind === 'deload') return { sets: 2, reps: 8, percent: Math.min(percentages[3], percent) };
    const [sets, reps] = volume[progressionWeeks[Math.round(phase)]];
    return { sets, reps, percent };
  }

  function calculate(base, percent, step) {
    if (!range(base, 0.001, limits.weight) || !range(percent, 1, 100) || !range(step, 0.01, limits.step)) return null;
    const raw = tidy(base * percent / 100);
    const weight = tidy(Math.round((base * percent / 100) / step + 1e-10) * step);
    return range(weight, 0, limits.weight) ? { raw, weight } : null;
  }

  function presetVolume(cycle, index, type, original) {
    const plan = defaultVolume(cycle, index, type);
    if (cycle.preset === undefined) return plan;
    const kind = weekKind(cycle, index);
    const oneRM = type === 'oneRM' || type === 'estimatedOneRM';
    const hold = type === 'hold';
    const cap = oneRM ? 85 : hold ? 85 : 95;
    const percent = Math.min(plan.percent, cap);
    if (cycle.preset === 'custom' && kind !== 'deload' && kind !== 'taper') {
      return { sets: original.sets ?? 3, reps: original.reps ?? 8, percent: hold ? 65 : 60 };
    }
    if (cycle.preset === 'power' && !hold) {
      return { sets: kind === 'deload' || kind === 'taper' ? 2 : Math.min(plan.sets, 4),
        reps: kind === 'heavy' ? 2 : Math.min(plan.reps, 6), percent };
    }
    if (cycle.preset === 'arm') {
      return { sets: Math.min(plan.sets, 3), reps: Math.min(plan.reps, 8),
        percent: Math.min(percent, oneRM || hold ? 80 : 90) };
    }
    return { ...plan, percent };
  }

  // V2 keeps the original program snapshot, session IDs, journal and archive.
  // Calendar days are integer UTC days, never 24-hour increments in local time.
  const phases = {adapt:'Адаптационная', light:'Лёгкая', volume:'Объёмная', medium:'Средняя',
    strength:'Силовая', heavy:'Тяжёлая', test:'Контрольная', deload:'Разгрузка',
    rest:'Отдых', taper:'Подводка', work:'Рабочая', custom:'Своя'};
  const arm = [
    [50,55,3,15,20,3,3,20,25], [60,60,4,12,15,3,3,20,20],
    [65,65,4,10,12,3,4,15,20], [70,70,4,8,10,3,4,12,15],
    [75,80,4,6,8,3,3,10,12], [80,85,3,5,6,3,3,6,10],
    [85,90,3,3,5,2,3,5,8], [40,50,2,12,15]
  ];
  function armPlan(i) {
    const [percent,high,sets,reps,upper,holds,holdsMax,seconds,longest] = arm[i];
    return {percent,high,sets,reps,upper,...(holds ? {holds,holdsMax,seconds,longest} : {})};
  }
  function calendar(config) {
    const {mode,start,end,competition,weigh,work,off,taper,repeats,tail,rest} = config;
    const meet = mode === 'meet', single = mode === 'single';
    if (!['single','repeat','meet'].includes(mode) || !dateOK(start) ||
        !integer(work,1,52) || !integer(off,0,51) || !integer(taper,0,51) || !integer(repeats,1,52))
      throw Error('Проверь начало и длительность блоков. Максимум — 52 недели.');
    if (meet && (!dateOK(competition) || competition <= start ||
        (weigh && (!dateOK(weigh) || weigh < start || weigh > competition))))
      throw Error('Проверь дату соревнований и взвешивания.');
    const length = single ? work : work + off;
    const last = meet ? addDays(competition,-1) : end || addDays(start, length * (single ? 1 : repeats) * 7 - 1);
    const count = weekCount(start,last);
    const available = count - (meet ? taper : 0);
    if (!count || available < 1) throw Error('Нужна хотя бы одна рабочая неделя. Проверь конец и подводку (до 52 недель).');
    const full = single ? 1 : Math.floor(available / length);
    const left = single ? 0 : available % length;
    if (left && !['short','deload','taper','manual'].includes(tail))
      throw Error('Остаток — ' + left + ' нед. Выбери, как его распределить.');
    const weeks = [];
    function add(kind, block, local, slot, size) {
      const plan = kind === 'deload' ? armPlan(7) : kind === 'taper' ? {percent:45,high:45,sets:2,reps:3,upper:3}
        : {percent:60,high:60,sets:3,reps:8,upper:8};
      weeks.push({kind,block,local,size,slot,plan,overrides:{},rules:{},loads:{}});
    }
    const blockSize = single ? count : work;
    for (let b=1;b<=full;b++) {
      for (let i=1;i<=blockSize;i++) add('work',b,i,'w'+i,blockSize);
      if (!single) for (let i=1;i<=off;i++) add(rest?'rest':'deload',b,i,'d'+i,off);
    }
    const extra = ['short','manual'].includes(tail);
    for (let i=1;i<=left;i++) {
      const kind = !extra ? tail : tail==='manual' ? 'custom' : i<=work ? 'work' : rest?'rest':'deload';
      add(kind,Math.max(1,full + Number(extra)),i,tail==='short' && i<=work?'w'+i:'x'+i,left);
    }
    if (meet) for (let i=1;i<=taper;i++) add('taper',Math.max(1,full+Number(extra && left>0)),i,'t'+i,taper);
    return {end:last,full,left,weeks};
  }
  const fields = {
    percent:[1,100],high:[1,100],sets:[1,30,1],reps:[1,100,1],upper:[1,100,1],
    rpe:[1,10],rir:[0,10,1],rest:[10,1800,1],holds:[1,30,1],holdsMax:[1,30,1],
    seconds:[1,1800,1],longest:[1,1800,1],effort:[1,100],tempo:[1,120],weight:[0,1500]
  };
  function validParams(p) {
    return record(p) && Object.entries(p).every(([k,v])=> k==='notes' ? typeof v==='string' && v.length<=500 :
      Object.hasOwn(fields,k) && typeof v==='number' && num(v,...fields[k])!==null) &&
      [['percent','high'],['reps','upper'],['holds','holdsMax'],['seconds','longest']].every(([a,b])=>
        p[a]===undefined || p[b]===undefined || p[a]<=p[b]);
  }
  const loadFields = new Set(['sets','reps','upper','percent','high','weight','holds','holdsMax','seconds','longest','effort']);
  function validFlags(week, legacyRows) {
    return ['excluded','inherit'].every(k => week[k]===undefined || record(week[k]) &&
      Object.entries(week[k]).every(([id,on])=>on===true && (legacyRows ? legacyRows.has(id) : text(id,3000) && id.startsWith('p:'))));
  }
  function validWeek(w) {
    return record(w) && Object.hasOwn(phases,w.kind) && text(w.slot,20) &&
      [w.block,w.local,w.size].every(n=>integer(n,1,52)) && (!w.name || text(w.name,100)) &&
      validParams(w.plan) && ['sets','percent','reps'].every(k=>w.plan[k]!=null) && validParams(w.overrides) && record(w.rules) &&
      Object.values(w.rules).every(validParams) && validFlags(w) &&
      (w.shareWithHolds===undefined || record(w.shareWithHolds) && Object.entries(w.shareWithHolds).every(([k,v])=>['percent','sets'].includes(k) && v===true)) &&
      record(w.loads) && !Object.keys(w.loads).length;
  }
  function applyWeek(weeks,index,change,scope='week',from=0) {
    const source=weeks[index];
    return weeks.map((w,i)=>{
      const matches=scope==='block' ? w.block===source.block :
        scope==='future' ? i>=index && w.slot===source.slot : i===index;
      return i>=from && matches ? {...w,...structuredClone(change)} : w;
    });
  }
  function rounded(base,pct,step,rule) {
    const raw=calculate(base,pct,step)?.raw;
    if (raw===undefined || !['down','up','nearest'].includes(rule)) return null;
    const n=raw/step;
    const weight=tidy(step*(rule==='down'?Math.floor(n+1e-9):rule==='up'?Math.ceil(n-1e-9):Math.round(n+1e-9)));
    return {raw,weight:range(weight,0.001,limits.weight)?weight:null};
  }
  function parameters(c,w,row) {
    const values={}, origins={};
    // Resetting one row for this week must not clear its profile or affect other weeks.
    const inherit=w.inherit?.[row.key];
    const inherited=params=>inherit && params ? Object.fromEntries(Object.entries(params).filter(([k])=>!loadFields.has(k))) : params;
    const layers=[
      ['Шаблон',w.plan],['Блок',c.blocks[w.block]],['Неделя',w.overrides],
      ['Программа',inherited(c.programLoads[row.programKey])],['Программа на неделе',inherited(w.rules[row.programKey])],
      ['Упражнение',inherited(row.spec.params)],['Упражнение на неделе',w.rules[row.key]]
    ];
    for (const [source,params] of layers) {
      if (!params) continue;
      for (const [lo,hi] of [['percent','high'],['reps','upper'],['holds','holdsMax'],['seconds','longest']]) {
        if (params[lo]!=null && params[hi]==null) {values[hi]=params[lo]; origins[hi]=source;}
      }
      for (const [key,value] of Object.entries(params)) {values[key]=value;origins[key]=source;}
    }
    // Older plans never prescribed a hold from a dynamic percentage alone.
    // Opt in only on a deliberate weekly edit, and keep explicit static rules.
    if (w.shareWithHolds && row.spec.motion==='hold') {
      if (w.shareWithHolds.percent && values.effort==null && w.overrides.percent!=null) {
        values.effort=w.overrides.percent;
        origins.effort='Неделя';
      }
      if (w.shareWithHolds.sets && values.holds==null && w.overrides.sets!=null) {
        values.holds=w.overrides.sets;
        origins.holds='Неделя';
      }
    }
    if (!validParams(values)) throw Error('Проверь диапазон нагрузки для «'+row.name+'».');
    return {values,origins};
  }
  const sensitive = name => /бок|кист|пальц|пальч|луч|пронат|супинат/i.test(name);
  function loadV2(c,index,row) {
    const w=c.weeks[index], s=row.spec;
    const {values:p,origins}=parameters(c,w,row);
    const timed=s.motion==='hold' || (['band','body'].includes(s.motion) && s.timed);
    const basis=s.history.filter(b=>b.side===s.side && b.block<=w.block &&
      (s.motion==='hold'?b.type==='hold':s.motion==='dynamic' && b.type!=='hold'))
      .sort((a,b)=>a.block-b.block).at(-1);
    const result={motion:s.motion,side:s.side,sets:timed?p.holds??row.original.sets??3:p.sets,
      ...(timed?{unit:'seconds',seconds:p.seconds??basis?.seconds??row.original.seconds??null,
        longest:p.longest,holdsMax:p.holdsMax,effort:p.effort}:{reps:p.reps,upper:p.upper}),
      ...(s.motion==='eccentric'?{tempo:p.tempo}:{}), rest:p.rest??row.rest,notes:p.notes,
       rpe:p.rpe,rir:p.rir,origins,weight:p.weight??(w.inherit?.[row.key]?null:s.manual)??null,percent:null,raw:null,basis:null};
    if (['band','body'].includes(s.motion) && result.weight===null) result.weight=0;
    // Test weeks record attempts in the same journal. No work percentage is prescribed.
    if (w.kind==='test' && ['test5','test1','competition'].includes(w.event)) {
      result.weight=p.weight??null;
      return result;
    }
    const inherit=w.inherit?.[row.key];
    if (w.excluded?.[row.key]) return {...result,effort:undefined};
    const pct=s.motion==='hold'?p.effort:s.motion==='dynamic'?p.percent:null;
    const high=s.motion==='hold'?pct:p.high??pct;
    if (!basis || !pct || !inherit && s.pick==='manual' || p.weight!=null || s.motion==='hold' && result.seconds!==basis.seconds) return result;
    result.range=[tidy(basis.value*pct/100),tidy(basis.value*high/100)];
    result.percent=s.pick==='low'||s.pick==='manual'?pct:s.pick==='high'?high:tidy((pct+high)/2);
    const calc=rounded(basis.value,result.percent,s.step,s.round);
    return {...result,step:s.step,round:s.round,basis,raw:calc?.raw??null,weight:calc?.weight??null};
  }
  function v2DayKeys(day,index) {
    const programKey='p:'+encodeURIComponent(day.programId);
    return {programKey,key:programKey+'/'+index};
  }
  function buildCycle(programs,draft) {
    const {cfg,weeks}=draft;
    const cycle=createCycle(programs,cfg.start,draft.id,draft.end);
    if (weeks.length!==cycle.weeks.length || !text(cfg.name)) throw Error('Проверь название и количество недель.');
    const counters=new Map();
    for (const day of cycle.days) {
      const pos=counters.get(day.programId)||0;
      counters.set(day.programId,pos+1);
      const {key,programKey}=v2DayKeys(day,pos);
      day.key=key;
      day.weekday=draft.days[key]??(day.weekday<0?pos%7:day.weekday);
      day.rows.forEach((row,i)=>{
        row.programKey=programKey;
        row.key=key+'/'+i+'/'+encodeURIComponent(row.exerciseId||row.name);
        row.separate=true;
        const spec=draft.profiles[row.key] || {motion:row.unit?'hold':'dynamic',side:'both',
          step:sensitive(row.name) ? .25 : 2.5,round:sensitive(row.name)?'down':'nearest',pick:'low',
          history:[],params:{},timed:false};
        row.spec=structuredClone(spec);
      });
    }
    // Repeat a program day without creating a second program in the diary.
    let serial=cycle.days.reduce((n,d)=>n+d.rows.length,0);
    for (const [sourceKey,slots] of Object.entries(draft.extraDays||{})) {
      const source=cycle.days.find(d=>d.key===sourceKey);
      if (!source) continue;
      for (const slot of slots) {
        const day=structuredClone(source);
        day.key=sourceKey+'@'+slot.id;
        day.id='d'+cycle.days.length;
        day.weekday=draft.days[day.key]??slot.weekday;
        day.copyOf=sourceKey;
        for (const row of day.rows) {
          row.id='e'+serial++;
          row.key=day.key+row.key.slice(sourceKey.length);
          if (draft.profiles[row.key]) row.spec=structuredClone(draft.profiles[row.key]);
        }
        cycle.days.push(day);
      }
    }
    return Object.assign(cycle,{version:2,status:'active',name:cfg.name,config:structuredClone(cfg),
      competition:cfg.mode==='meet'?cfg.competition:'',weeks:structuredClone(weeks),
      blocks:structuredClone(draft.blocks),programLoads:structuredClone(draft.programLoads),
      schedule:structuredClone(draft.schedule||{}),locks:{},cutoff:''});
  }
  function validControl(b) {
    return validBasis(b) && ['left','right','both'].includes(b.side) && integer(b.block,1,52) &&
      ['gear','technique'].every(k=>b[k]===undefined || typeof b[k]==='string' && b[k].length<=300);
  }
  function validSpec(s) {
    return record(s) && ['dynamic','hold','eccentric','body','band'].includes(s.motion) &&
      ['left','right','both'].includes(s.side) && ['low','mid','high','manual'].includes(s.pick) &&
      ['up','down','nearest'].includes(s.round) && range(s.step,.01,100) && typeof s.timed==='boolean' &&
      (s.manual==null || range(s.manual,.001,1500)) && validParams(s.params) &&
      Array.isArray(s.history) && s.history.every(validControl);
  }
  function validBuilder(c) {
    try {
      if (!record(c.config) || c.start!==c.config.start || !['fixed','results','measure','manual'].includes(c.config.progression) ||
          c.competition!==(c.config.mode==='meet'?c.config.competition:'') || c.competition && c.end>=c.competition ||
          !c.weeks.every(validWeek) || !record(c.locks) || !(c.cutoff==='' || dateOK(c.cutoff)) ||
          ![c.blocks,c.programLoads].every(map=>record(map)&&Object.values(map).every(validParams))) return false;
      if (calendar(c.config).end!==c.end || !Array.isArray(c.programs) || !text(c.config.name) ||
          c.config.name!==c.name || typeof c.config.rest!=='boolean') return false;
      const keys=new Set();
      for (const d of c.days) {
        if (!text(d.key,1500) || keys.has(d.key) || !integer(d.weekday,0,6) || (d.copyOf!=null && (!text(d.copyOf,1500) || !c.days.some(src=>!src.copyOf && src.key===d.copyOf && d.key.startsWith(src.key+'@'))))) return false;
        keys.add(d.key);
        for (const r of d.rows) {
          if (!text(r.key,3000) || !text(r.programKey,1500) || keys.has(r.key) || !validSpec(r.spec)) return false;
          keys.add(r.key);
          for (const w of c.weeks) parameters(c,w,r);
        }
      }
      return Object.entries(c.locks).every(([k,v])=>validSnapshot(v) && v.version===2 && v.cycleId===c.id &&
        v.week<c.weeks.length && v.date<=c.end && v.date>=c.start && k===sessionKey(v.week,v.dayId));
    } catch { return false; }
  }
  function freezePast(original,next,workouts,active,now) {
    if (original.start!==next.start || !dateOK(now)) throw Error('Для смены старта создай копию цикла.');
    next.cutoff=now;
    const before=sessions(original,workouts,active);
    // Keep a stable day ID across reordering/replacement. A different program never inherits a result.
    let serial=Math.max(...original.days.map(d=>+d.id.slice(1)),...Object.values(original.locks).map(v=>+v.dayId.slice(1)))+1;
    const previousRows = new Map(original.days.flatMap(day=>day.rows.map(row=>[row.key,row.id])));
    const pinnedRows=Object.values(original.locks).flatMap(pin=>pin.rows.map(r=>+r.rowId.slice(1)));
    let nextRow = Math.max(-1,...pinnedRows,...Array.from(previousRows.values(),id=>+id.slice(1)))+1;
    for (const d of next.days) {
      d.id=original.days.find(old=>old.key===d.key)?.id??'d'+serial++;
      for (const row of d.rows) row.id=previousRows.get(row.key)??'e'+nextRow++;
    }
    next.schedule={};
    for (const item of before) {
      const currentDay=next.days.some(d=>d.id===item.day.id);
      if (item.date < now || item.snapshot) {
        if (item.week>=next.weeks.length || item.date>next.end) throw Error('Сокращение затронет прошедшую или начатую тренировку.');
        next.locks[item.key]=item.snapshot ? structuredClone(item.snapshot) : snapshot(original,item);
      }
      if (original.schedule[item.key] && currentDay && item.week<next.weeks.length &&
          !(original.schedule[item.key].date>next.end)) next.schedule[item.key]=original.schedule[item.key];
      if (item.state==='skipped' && next.locks[item.key]) next.locks[item.key].skipped=true;
    }
    return next;
  }
  function validPlanRow(row) {
    if (!['dynamic','hold','body','band','eccentric'].includes(row.motion) ||
        !['left','right','both'].includes(row.side) || !text(row.key,3000) ||
        (row.motion==='hold' && row.unit!=='seconds') ||
        (['dynamic','eccentric'].includes(row.motion) && row.unit==='seconds') ||
        (row.notes!=null && (typeof row.notes!=='string' || row.notes.length>500))) return false;
    for (const k of ['upper','longest','holdsMax','tempo','effort','rest','rpe','rir']) {
      if (row[k]!=null && !validParams({[k]:row[k]})) return false;
    }
    if (!validParams(Object.fromEntries(['sets','reps','upper','seconds','longest'].filter(k=>row[k]!=null).map(k=>[k,row[k]])))) return false;
    if (row.range!==undefined && (!Array.isArray(row.range) || row.range.length!==2 || !row.range.every(n=>range(n,0,1500)) || row.range[1]<row.range[0])) return false;
    if (row.basis===null) return row.percent===null && row.raw===null && row.basisKey===null;
    if (!validControl(row.basis) || row.basis.side!==row.side || !['hold','dynamic'].includes(row.motion) ||
        (row.basis.type==='hold')!==(row.motion==='hold') || row.motion==='hold' && row.seconds!==row.basis.seconds ||
        row.basisKey!==row.rowId) return false;
    const calc=rounded(row.basis.value,row.percent,row.step,row.round);
    return !!calc && row.weight===calc.weight && row.raw===calc.raw;
  }
  function feedback(cycle,workouts,row,block) {
    const logs=workouts.filter(w=>w.trainingCycle?.cycleId===cycle.id &&
      w.trainingCycle.block===block &&
      !['rest','taper','deload'].includes(w.trainingCycle.kind))
      .map(w=>({w,p:w.trainingCycle.rows.find(r=>r.key===row.key && r.motion==='dynamic' && r.side===row.spec.side)}))
      .filter(x=>x.p).sort((a,b)=>b.w.date.localeCompare(a.w.date)).slice(0,2);
    if (row.spec.motion!=='dynamic' || !logs.length) return null;
    if (logs.some(({w})=>['pain','poor'].includes(w.recovery)))
      return {message:'Боль или плохое восстановление. Не повышай нагрузку. Можно снизить вес или повторить неделю.'};
    const scores=logs.map(({w,p})=>{
      const sets=w.sets.filter(s=>s.cycleRowId===p.rowId && matches(s,p) && s.type!=='warmup' && s.done!==false);
      if (!p.weight || !p.basis || sets.length<p.sets ||
          sets.some(s=>s.weight<p.weight || s.reps<p.reps || s.rir===0 || s.rpe>=10)) return -1;
      return Number(sets.every(s=>(s.rir??(s.rpe!=null?10-s.rpe:2))>=2 &&
        (s.reps>=(p.upper??p.reps)+1 || s.weight>p.weight)));
    });
    if (scores.includes(-1)) return {message:'Оставь текущую нагрузку, снизь её или повтори неделю. План выполнен не полностью или без запаса.'};
    if (logs.length<2 || logs[0].w.date.slice(0,10)===logs[1].w.date.slice(0,10) ||
        !scores.every(Boolean) || logs.some(({w})=>w.recovery!=='good') ||
        logs[0].p.basis.value!==logs[1].p.basis.value) return {message:'Сохрани текущий план. Для роста нужны два уверенных занятия в разные дни и отметки восстановления.'};
    const before=logs[0].p.basis.value;
    const value=tidy(before+Math.min(row.spec.step,before*.025));
    if (value>limits.weight || logs[0].p.basis.type!=='trainingMax') return {message:'План перевыполнен дважды. Можно провести новый контрольный замер.'};
    return {value,before,message:'Два занятия выше цели с запасом. На следующий блок можно повысить тренировочный максимум на один шаг, до 2,5%.'};
  }

  const presetLimit = base => ['oneRM', 'estimatedOneRM', 'hold'].includes(base.type) ? 85 : 95;
  function presetWeight(base, step, calculated) {
    const cap = (base.adjustedValue ?? base.value) * (presetLimit(base) / 100);
    return calculated.weight > cap ? tidy(Math.floor(cap / step) * step) : calculated.weight;
  }

  function plannedLoad(cycle, index, row) {
    if (cycle.version===2) return loadV2(cycle,index,row);
    const savedBase = row.selected ? cycle.bases[basisKey(row)] : null;
    const seconds = durationKey(row) === 'seconds';
    const base = savedBase && (savedBase.type === 'hold') === seconds ? savedBase : null;
    const week=cycle.weeks[index], common=week.common||{};
    const saved = week.loads[row.id] || {};
    const field = durationKey(row);
    if (!row.selected) return { ...row.original, sets: saved.sets ?? row.original.sets,
      [field]: saved[field] ?? row.original[field], weight: saved.weight ?? row.original.weight, percent: null, raw: null, basis: null };
    // An explicit one-week weight is independent of the stored maximum.
    const manual=cycle.weeks[index].manualWeights?.[row.id];
    const plan = presetVolume(cycle, index, base?.type || (seconds ? 'hold' : 'trainingMax'), row.original);
    const percent = saved.percent ?? common.percent ?? plan.percent;
    const result = { sets: saved.sets ?? common.sets ?? plan.sets, percent, ...(seconds
      ? { unit: 'seconds', seconds: saved.seconds ?? common.seconds ?? base?.seconds ?? null }
      : { reps: saved.reps ?? common.reps ?? plan.reps }) };
    if(manual!=null || week.excluded?.[row.id])return {...result,percent:null,raw:null,weight:manual??null,basis:null};
    const value = base?.adjustedValue ?? base?.value;
    const calc = base && calculate(value, percent, cycle.step);
    const weight = calc && cycle.preset && saved.percent === undefined && common.percent === undefined
      ? presetWeight(base, cycle.step, calc) : calc?.weight;
    return { ...result, raw: calc?.raw ?? null, weight: weight ?? null, basis: base || null };
  }

  function basisFromSet(source, date, weight, reps, estimate) {
    const kg = num(weight, 0.001, limits.weight);
    const count = num(reps, 1, 15, true);
    if (!dateOK(date) || kg === null || count === null || !['measurement', 'journal'].includes(source)) return null;
    // A real single is an observed result. Repeated sets use the existing FORGE estimator.
    const value = count === 1 ? kg : tidy(estimate(kg, count));
    if (!range(value, 0.001, limits.weight)) return null;
    return { type: count === 1 ? 'oneRM' : 'estimatedOneRM', value, source, date, weight: kg, reps: count };
  }

  function holdBasis(source, date, weight, seconds) {
    const value = num(weight, 0.001, limits.weight);
    const duration = num(seconds, 1, limits.seconds, true);
    return value !== null && duration !== null && dateOK(date) && sources.includes(source)
      ? { type: 'hold', value, seconds: duration, source, date } : null;
  }

  function trainingMaxFrom(base, percentage) {
    const percent = num(percentage, 70, 95);
    if (percent === null || !base || !['oneRM', 'estimatedOneRM'].includes(base.type) || !validBasis(base)) return null;
    return { ...base, type: 'trainingMax', value: tidy(base.value * percent / 100),
      origin: { type: base.type, value: base.value, percent } };
  }

  function matches(set, row) {
    if (typeof set.exerciseId === 'string' && row.exerciseId) return row.exerciseId === set.exerciseId;
    return text(set.exercise) && sameName(set.exercise, row.name);
  }

  function journalSets(workouts, row, key, cycleId) {
    const pool = [];
    for (const workout of workouts) {
      const date = typeof workout.date === 'string' ? workout.date.slice(0, 10) : '';
      if (!dateOK(date)) continue;
      const snapshot = workout.trainingCycle;
      for (const set of workout.sets || []) {
        const original = snapshot?.rows?.find(item => item.rowId === set.cycleRowId);
        if (!matches(set, row) || (snapshot?.cycleId === cycleId && original && original.basisKey !== key)) continue;
        const weight = num(set.weight, 0.001, limits.weight);
        const countKey = durationKey(row);
        if (set.motion && !['dynamic','hold'].includes(set.motion)) continue;
        if (durationKey(set) !== countKey) continue;
        const count = num(set[countKey], 1, countKey === 'seconds' ? limits.seconds : 15, true);
        if (weight !== null && count !== null) pool.push({ date, weight, [countKey]: count, name: set.exercise });
      }
    }
    return pool.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30);
  }

  function sessionKey(week, dayId) { return week + ':' + dayId; }

  function scheduledDays(cycle, week) {
    const remaining = dayNumber(endDate(cycle)) - dayNumber(cycle.start) - week * 7 + 1;
    const from = ((dayNumber(cycle.start) + 3) % 7 + 7) % 7; // Thursday, January 1, 1970.
    const days = cycle.days.map((day, index) => ({ day, offset: day.weekday < 0 ? Math.min(index, 6) : (day.weekday - from + 7) % 7 }));
    if (cycle.version===2) {
      const w=cycle.weeks[week];
      if (w.kind==='rest')return [];
      if (w.kind==='test'&&w.event==='competition'&&dateOK(cycle.config.eventDate)) {
        const meet=dayNumber(cycle.config.eventDate)-dayNumber(cycle.start)-week*7;
        if(meet>=0 && meet<7 && meet<remaining) {
          for(const d of days)if(d.day.programId.startsWith('strength-'))d.offset=meet;
        }
      }
      return days.filter(d=>d.offset<remaining);
    }
    if (remaining >= 7) return days;
    const available = days.filter(item => item.offset < remaining);
    // A short final week still schedules one day per selected program.
    for (const program of cycle.programs || [{ id: cycle.programId }]) {
      if (available.some(item => (item.day.programId || cycle.programId) === program.id)) continue;
      const next = days.filter(item => (item.day.programId || cycle.programId) === program.id).sort((a, b) => a.offset - b.offset)[0];
      if (next) available.push({ ...next, offset: remaining - 1 });
    }
    return available;
  }

  function sessions(cycle, workouts = [], active = null) {
    const completed = new Map();
    for (const work of workouts) {
      const snap = work.trainingCycle;
      if (snap?.cycleId === cycle.id) completed.set(sessionKey(snap.week, snap.dayId), work);
    }
    const live = active?.trainingCycle;
    const activeKey = live?.cycleId === cycle.id ? sessionKey(live.week, live.dayId) : null;
    const pinned=cycle.version===2 || (cycle.locks && cycle.cutoff);
    const planned=cycle.weeks.flatMap((_, week) => {
      const scheduled = scheduledDays(cycle, week);
      for (const day of cycle.days) {
        const key = sessionKey(week, day.id);
        if (scheduled.some(item => item.day === day)) continue;
        if (cycle.version!==2 && (completed.has(key) || activeKey === key || cycle.schedule[key]?.date)) scheduled.push({ day, offset: 0 });
      }
      return scheduled.map(({ day, offset }) => {
        const key = sessionKey(week, day.id);
        const entry = cycle.schedule[key];
        const workout = completed.get(key);
        const snapshot = workout?.trainingCycle || (activeKey === key ? live : null);
        return {
          key, week, day, date: snapshot?.date || entry?.date || addDays(cycle.start, week * 7 + offset),
          state: workout ? 'done' : activeKey === key ? 'started' : entry?.skipped ? 'skipped' : 'pending',
          snapshot, workout,
        };
      });
    }).filter(s=>!pinned || (!cycle.locks[s.key] && s.date>=cycle.cutoff));
    if (pinned) for (const [key,pin] of Object.entries(cycle.locks)) {
      const workout=completed.get(key);
      const snap=workout?.trainingCycle || (activeKey===key ? live : pin);
      planned.push({key,week:snap.week,date:snap.date,day:{id:snap.dayId,name:snap.dayName,programId:snap.programId,rows:snap.rows},
        state:workout?'done':activeKey===key?'started':pin.skipped?'skipped':'pending',snapshot:snap,workout,locked:true});
    }
    return planned.sort((a,b)=>a.date.localeCompare(b.date) || a.week-b.week);
  }

  function readiness(cycle, pending = sessions(cycle)) {
    if (cycle.version===2) return []; // Missing weights remain blank until recorded in the workout.
    const missing = new Set();
    for (const session of pending) {
      if (session.state !== 'pending') continue;
      for (const row of session.day.rows) {
        if (!session.snapshot && row.selected && !cycle.weeks[session.week].excluded?.[row.id] &&
            !(plannedLoad(cycle, session.week, row).weight > 0)) missing.add(row.name);
      }
    }
    return [...missing];
  }

  function snapshot(cycle, session) {
    return {
      version: cycle.version, ...(cycle.version===2?{block:cycle.weeks[session.week].block,kind:weekKind(cycle,session.week)}:{}), cycleId: cycle.id, programId: session.day.programId || cycle.programId, name: cycle.name,
      week: session.week, dayId: session.day.id, dayName: session.day.name, date: session.date,
      rows: session.day.rows.map(row => {
        const load = plannedLoad(cycle, session.week, row);
        return {
          rowId: row.id, name: row.name, ...(row.exerciseId ? { exerciseId: row.exerciseId } : {}),
          ...(cycle.version===2?{key:row.key}:{}),
          basisKey: cycle.version===2 ? (load.basis?row.id:null) : load.basis ? basisKey(row) : null,
          ...load, ...(load.basis ? { basis: { ...load.basis }, step: load.step??cycle.step } : {}),
        };
      }),
    };
  }

  function progress(cycle, workout, pending, date) {
    const snapshot = workout.trainingCycle;
    if (cycle.mode !== 'flexible' || !snapshot ||
      (cycle.preset && ['deload', 'taper'].includes(weekKind(cycle, snapshot.week)))) return [];
    const checked = snapshot.rows.filter(plan => plan.sets !== null && plan[durationKey(plan)] !== null && plan.weight !== null).map(plan => ({
      plan,
      sets: (workout.sets || []).filter(set => set.cycleRowId === plan.rowId).slice(0, plan.sets),
    }));
    if (checked.some(({ plan, sets }) => sets.length !== plan.sets || sets.some(set =>
      !range(set.weight, plan.weight, limits.weight) ||
      !integer(set[durationKey(plan)], plan[durationKey(plan)], limits[durationKey(plan)])))) return [];
    const byBasis = new Map();
    for (const item of checked) {
      const key = item.plan.basisKey;
      if (!key || item.plan.unit === 'seconds') continue;
      if (!byBasis.has(key)) byBasis.set(key, []);
      byBasis.get(key).push(item);
    }
    const changes = [];
    for (const [key, rows] of byBasis) {
      if (!rows.every(({ plan, sets }) => sets.every(set =>
        (integer(set.rir, 0, 10) && set.rir > cycle.targetRir) || set.reps >= plan.reps + cycle.extraReps))) continue;
      const base = cycle.bases[key];
      if (!base) continue;
      if (rows.some(({ plan }) => JSON.stringify(plan.basis) !== JSON.stringify(base))) continue;
      if (cycle.preset) {
        const reserve = set => Number.isInteger(set.rir) ? set.rir :
          range(set.rpe, 1, 10) ? 10 - set.rpe : null;
        if (!rows.every(({ plan, sets }) => sets.every(set => set.reps >= plan.reps &&
          reserve(set) !== null && reserve(set) >= cycle.targetRir))) continue;
        const prior = pending.some(session => session.state === 'done' && session.workout?.id !== workout.id &&
          session.workout?.date?.slice(0, 10) < date && session.snapshot?.rows?.some(plan =>
            plan.basisKey === key && plan.unit !== 'seconds' && rows.some(item =>
              Math.abs(item.plan.reps - plan.reps) <= 3 && item.plan.weight > 0 &&
              Math.abs(item.plan.weight - plan.weight) / item.plan.weight <= .15) &&
            session.workout.sets?.some(set => set.cycleRowId === plan.rowId && set.reps >= plan.reps && set.weight >= plan.weight)));
        if (!prior) continue;
      }
      const currentBase = base.adjustedValue ?? base.value;
      const value = tidy(currentBase * (1 + (cycle.preset ? Math.min(cycle.increase, 5) : cycle.increase) / 100));
      if (!range(value, 0.001, limits.weight)) continue;
      const previews = [];
      let valid = true;
      for (const session of pending) {
        if (session.state !== 'pending') continue;
        for (const row of session.day.rows) {
          if (!row.selected || basisKey(row) !== key) continue;
          const load = plannedLoad(cycle, session.week, row);
          const changed = { ...cycle, bases: { ...cycle.bases, [key]: { ...base, adjustedValue: value } } };
          const next = plannedLoad(changed, session.week, row);
          if (!(next.weight > 0) || !(load.weight > 0)) valid = false;
          else if (next.weight > load.weight) previews.push({ name: session.day.name, date: session.date, from: load.weight, to: next.weight });
        }
      }
      if (valid && previews.length) changes.push({ key, name: rows[0].plan.name, before: currentBase,
        base: { ...base, adjustedValue: value, adjustedOn: date }, previews });
    }
    return changes;
  }

  function validBasis(base) {
    if (!record(base) || !types.includes(base.type) || !sources.includes(base.source) ||
        !dateOK(base.date) || !range(base.value, 0.001, limits.weight)) return false;
    if (base.type === 'hold') return integer(base.seconds, 1, limits.seconds);
    if (base.origin !== undefined) {
      const { type, value, percent } = base.origin || {};
      if (base.type !== 'trainingMax' || !['oneRM', 'estimatedOneRM'].includes(type) ||
          !range(percent, 70, 95) || !range(value, 0.001, limits.weight) || base.value !== tidy(value * percent / 100) ||
          !validBasis({ ...base, type, value, origin: undefined })) return false;
    } else if (base.source === 'known' ? base.type === 'estimatedOneRM' :
      (!range(base.weight, 0.001, limits.weight) || !integer(base.reps, 1, 15) ||
      base.type !== (base.reps === 1 ? 'oneRM' : 'estimatedOneRM'))) return false;
    return base.adjustedValue === undefined
      ? base.adjustedOn === undefined
      : range(base.adjustedValue, 0.001, limits.weight) && dateOK(base.adjustedOn);
  }

  function validCycle(cycle) {
    if (!record(cycle) || (cycle.archived!==undefined && typeof cycle.archived!=='boolean') || ![1,2].includes(cycle.version) || !text(cycle.id) || !text(cycle.programId) || !text(cycle.name) ||
      !dateOK(cycle.start) || !(cycle.competition === '' || dateOK(cycle.competition) && cycle.competition >= cycle.start) ||
      !(cycle.version===2 ? ['active','paused','finished'].includes(cycle.status) : ['draft','active'].includes(cycle.status)) || !integer(cycle.stage, 0, 2) ||
      !['fixed', 'flexible'].includes(cycle.mode) || !range(cycle.step, 0.01, limits.step) ||
      !integer(cycle.targetRir, 0, 10) || !integer(cycle.extraReps, 1, 10) || !range(cycle.increase, 0.5, 10) ||
      !Array.isArray(cycle.days) || !integer(cycle.days.length, 1, limits.days) ||
      !Array.isArray(cycle.weeks) || !integer(cycle.weeks.length, 1, limits.weeks) || !integer(cycle.week, 0, cycle.weeks.length - 1) ||
      !record(cycle.bases) || !record(cycle.schedule)) return false;
    if (cycle.end !== undefined && weekCount(cycle.start, cycle.end) !== cycle.weeks.length) return false;
    if (cycle.preset !== undefined && !Object.hasOwn(presets, cycle.preset)) return false;
    if (cycle.programs !== undefined && (!Array.isArray(cycle.programs) || !cycle.programs.every(program =>
      record(program) && text(program.id) && text(program.name)) || cycle.programs[0]?.id !== cycle.programId ||
      new Set(cycle.programs.map(program => program.id)).size !== cycle.programs.length)) return false;
    const rows = new Map();
    const groups = new Set();
    const days = new Set();
    for (const day of cycle.days) {
      if (!record(day) || !/^d\d+$/.test(day.id) || days.has(day.id) || !text(day.name) ||
          (day.programId !== undefined && !includesProgram(cycle, day.programId)) ||
          !integer(day.weekday, -1, 6) || !Array.isArray(day.rows) || !day.rows.length) return false;
      days.add(day.id);
      for (const row of day.rows) {
        if (!record(row) || !/^e\d+$/.test(row.id) || rows.has(row.id) || !/^b\d+$/.test(row.group) ||
          !text(row.name) || (row.exerciseId !== undefined && !text(row.exerciseId)) ||
          typeof row.selected !== 'boolean' || typeof row.separate !== 'boolean' ||
          !validLoad(row.original) || row.unit !== row.original.unit || !(row.rest === null || integer(row.rest, 10, 1800))) return false;
        rows.set(row.id, row);
        groups.add(row.group);
      }
    }
    if (rows.size > limits.rows) return false;
    if (!Object.entries(cycle.bases).every(([key, base]) => (rows.has(key) || groups.has(key)) && validBasis(base))) return false;
    if (cycle.version===2 && !validBuilder(cycle)) return false;
    if (cycle.version===1 && (cycle.locks!==undefined || cycle.cutoff!==undefined)) {
      if (!dateOK(cycle.cutoff) || !record(cycle.locks) || !Object.entries(cycle.locks).every(([key,v])=>
        validSnapshot(v) && v.version===1 && v.cycleId===cycle.id && key===sessionKey(v.week,v.dayId) &&
        v.week<cycle.weeks.length && v.date>=cycle.start && v.date<=endDate(cycle))) return false;
    }
    if (cycle.version===1 && !cycle.weeks.every(week => record(week) && (week.kind === null || kinds.includes(week.kind)) &&
      validFlags(week,rows) && (week.common===undefined || validParams(week.common) &&
        Object.keys(week.common).every(k=>['percent','sets','reps','seconds','notes'].includes(k))) &&
      (week.manualWeights===undefined || record(week.manualWeights) && Object.entries(week.manualWeights).every(([id,n])=>rows.has(id)&&range(n,0,limits.weight))) &&
      record(week.loads) && Object.entries(week.loads).every(([key, update]) => rows.has(key) && record(update) &&
        Object.entries(update).every(([field, value]) => {
          if (field === 'sets') return integer(value, 1, limits.sets);
          if (field === durationKey(rows.get(key))) return integer(value, 1, limits[field]);
          if (field === 'percent') return range(value, 1, 100);
          if (field === 'weight') return range(value, 0, limits.weight);
          return false;
        })))) return false;
    return Object.entries(cycle.schedule).every(([key, entry]) => {
      const [, week, day] = /^(\d+):(d\d+)$/.exec(key) || [];
      return week !== undefined && String(Number(week)) === week && integer(Number(week), 0, cycle.weeks.length - 1) &&
        days.has(day) && record(entry) && (entry.skipped === undefined || typeof entry.skipped === 'boolean') &&
        (entry.date === undefined || dateOK(entry.date) && entry.date >= cycle.start && (cycle.end === undefined || entry.date <= cycle.end));
    });
  }

  function validSnapshot(value) {
    if (!record(value) || ![1,2].includes(value.version) || !text(value.cycleId) || !text(value.programId) ||
        !text(value.name) || !integer(value.week, 0, limits.weeks - 1) || !/^d\d+$/.test(value.dayId) ||
        !text(value.dayName) || !dateOK(value.date) || !Array.isArray(value.rows) ||
        !integer(value.rows.length, 1, limits.rows)) return false;
    const ids = new Set();
    return value.rows.every(row => {
      if (!validLoad(row) || !/^e\d+$/.test(row.rowId) || ids.has(row.rowId) || !text(row.name) ||
          (row.exerciseId !== undefined && !text(row.exerciseId))) return false;
      ids.add(row.rowId);
      if (value.version===2) return integer(value.block,1,52) && Object.hasOwn(phases,value.kind) && validPlanRow(row);
      if (row.basis === null) return row.basisKey === null && row.percent === null && row.raw === null;
      if (!/^[be]\d+$/.test(row.basisKey) || !validBasis(row.basis) ||
          (row.basis.type === 'hold') !== (row.unit === 'seconds')) return false;
      const calculated = calculate(row.basis.adjustedValue ?? row.basis.value, row.percent, row.step);
      // V1 stored the effective weight without storing whether the percentage
      // came from a preset. Recognize its exact capped rounding, not a tolerance.
      return calculated !== null && row.weight > 0 && row.raw === calculated.raw &&
        (row.weight === calculated.weight ||
          (row.percent <= presetLimit(row.basis) &&
            row.weight === presetWeight(row.basis, row.step, calculated)));
    });
  }

  function validateArchive(data) {
    const saved=data.cycleTemplates===undefined?[]:data.cycleTemplates;
    if (!Array.isArray(saved) || new Set(saved.map(t=>t?.id)).size!==saved.length ||
        !saved.every(t=>text(t?.id)&&text(t.name)&&Array.isArray(t.weeks)&&integer(t.weeks.length,1,52)&&t.weeks.every(validWeek)))
      throw Error('Некорректный шаблон нагрузки');
    const cycles = data.trainingCycles === undefined ? [] : data.trainingCycles;
    if (!Array.isArray(cycles) || !cycles.every(validCycle) || new Set(cycles.map(cycle => cycle.id)).size !== cycles.length) {
      throw Error('Некорректный план тренировочного цикла');
    }
    const ids = new Set();
    for (const workout of [...data.workouts, ...(data.active ? [data.active] : [])]) {
      if (workout.trainingCycle === undefined) continue;
      const value = workout.trainingCycle;
      if (!validSnapshot(value) || !text(workout.id)) throw Error('Некорректный снимок занятия цикла');
      const key = value.cycleId + '/' + sessionKey(value.week, value.dayId);
      if (ids.has(key)) throw Error('Повторяющееся занятие цикла');
      ids.add(key);
      if ([...(workout.sets || []), ...(workout.exercises || []).flatMap(item => item.sets)].some(set =>
        set.rir !== undefined && !integer(set.rir, 0, 10))) throw Error('Некорректный запас повторений');
    }
  }

  return Object.freeze({ limits, weekdays, kinds, types, presets, dayNumber, dateOK, addDays, num, tidy, createCycle, weekCount, endDate,
    durationKey, includesProgram, holdBasis, sessionKey,
    basisKey, weekKind, calculate, plannedLoad, basisFromSet, trainingMaxFrom, journalSets, sessions, readiness, snapshot, progress,
    validBasis, validCycle, validateArchive, phases, armPlan, calendar, validWeek, fields, validParams, applyWeek,
    rounded, parameters, isLoadField:key=>loadFields.has(key), sensitive, buildCycle, freezePast, validSpec, feedback, validSnapshot });
});
