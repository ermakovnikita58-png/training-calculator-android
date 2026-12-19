(() => {
  'use strict';
  const model = window.ForgeReviewModel;
  const bases = { oneRM:'1ПМ', estimatedOneRM:'расчётного 1ПМ', fiveRM:'5ПМ', threeRM:'3ПМ',
    trainingMax:'тренировочного максимума', hold:'максимума удержания' };
  const labels = { weight:'Вес, кг', reps:'Повторы', seconds:'Секунды' };
  const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits:2 });
  const fmt = (n, suffix = '') => Number.isFinite(n) ? number.format(n) + suffix : '—';
  const pct = n => fmt(n,'%');
  const kg = n => fmt(n,' кг');
  const range = (values, suffix) => {
    const valid = values.filter(Number.isFinite);
    if (!valid.length) return '—';
    const min = Math.min(...valid), max = Math.max(...valid);
    return (min === max ? '' : fmt(min)+'–') + fmt(max,suffix) + (valid.length === values.length ? '' : ' *');
  };
  const metric = (label, fact, plan) => `<div class="wr-line"><span>${label}</span><b>${fact}</b><span>${plan}</span></div>`;
  const legend = metric('','Факт','План');
  const tone=n=>n===100?'complete':n==null?'unknown':'partial';
  const completionBar=n=>n==null?'':`<progress value="${n}" max="100" data-result="${tone(n)}" aria-label="Выполнение плана"></progress>`;
  function elapsed(seconds){
    if(seconds==null)return '—';
    const pad=n=>String(n).padStart(2,'0');
    const base=pad(Math.floor(seconds/60)%60)+':'+pad(seconds%60);
    return seconds>=3600?Math.floor(seconds/3600)+':'+base:base;
  }
  function overview(data,seconds) {
    return `<div class="wr-metrics">
      <article><span>Время</span><strong>${elapsed(seconds)}</strong></article>
      <article class="wr-value" data-result="${tone(data.completion)}"><span>Выполнение</span><strong>${pct(data.completion)}</strong></article>
      <article><span>Подходы</span><strong>${fmt(data.sets)}<small> / ${fmt(data.plannedSets)}</small></strong></article>
      <article><span>Интенсивность по плану</span><strong>${range(data.rows.map(row=>row.percent),'%')}</strong></article>
      </div>`;
  }
  function totals(data){
    const records=data.rows.filter(row=>row.record);
    return `
      <p class="fp-caption">Интенсивность указана для известных баз. Звёздочка означает, что для части упражнений она не определена.</p>
      <p>Выполнено упражнений · <b>${data.exercises}</b></p>
      ${legend}
      ${metric('Подходы',fmt(data.sets),fmt(data.plannedSets))}
      ${data.reps ? metric('Повторения',fmt(data.reps.actual),fmt(data.reps.planned)) : ''}
      ${data.seconds ? metric('Удержания, с',fmt(data.seconds.actual),fmt(data.seconds.planned)) : ''}
      ${data.volume || data.plannedVolume ? metric('Объём, кг',fmt(data.volume),fmt(data.plannedVolume)) : ''}
      ${data.hasExtras ? '<p>Дополнительная работа входит только в факт.</p>' : ''}
      ${records.length ? '<h3>Личные рекорды по весу</h3>' + records.map(row =>
        `<p>${esc(row.name)}${side(row)} · ${kg(row.record.previous)} → <b>${kg(row.record.weight)}</b></p>`).join('') : ''}`;
  }
  const side = row => row.side === 'left' ? ' · слева' : row.side === 'right' ? ' · справа' : '';
  function comparison(row) {
    const time = row.unit === 'seconds';
    const basis = row.basis;
    const target = row.upper > row.target && row.target ?
      `<p>План на подход · ${fmt(row.target)}–${fmt(row.upper, time ? ' с' : ' повт.')}</p>` : '';
    return `${legend}
      ${metric('Подходы',fmt(row.done),fmt(row.plannedSets))}
      ${metric(time ? 'Удержания, с' : 'Повторения',fmt(row.total),fmt(row.plannedTotal))}
      ${metric('Вес, кг',range(row.weights,''),fmt(row.plannedWeight))}
      ${metric('Нагрузка',range(row.intensities,'%'),pct(row.percent))}
      ${target}
      <p>${basis ? `Нагрузка от ${bases[basis.type]} · ${kg(basis.value)}${basis.seconds ? ' × ' + fmt(basis.seconds,' с') : ''}` :
        'Нет сопоставимого максимума для расчёта нагрузки.'}</p>
      ${basis?.type === 'hold' && row.intensities.includes(null) ? '<p>* Сравниваем только удержания той же длительности.</p>' : ''}`;
  }
  function editor(exercise,i) {
    const unit = ForgeProductCore.unitOf(exercise);
    const field = (set, key, index) => `<label>${labels[key]}<input inputmode="${key === 'weight' ? 'decimal' : 'numeric'}"
      data-key="${key}" aria-label="${labels[key]}, подход ${index+1}" value="${esc(String(set[key] ?? ''))}"></label>`;
    return exercise.sets.map((set,index) => `<div class="wr-set" data-set="${index}" data-exercise="${i}">
      <label class="wr-check"><input type="checkbox" data-key="done" ${set.done ? 'checked' : ''}>
        Подход ${index+1} · выполнен</label>
      ${field(set,'weight',index)}${field(set,unit,index)}
      <span class="wr-error" role="alert"></span></div>`).join('');
  }

  function updateSet(node, draft) {
    const exercise = draft.exercises[node.dataset.exercise];
    const set = exercise.sets[node.dataset.set];
    const next = { ...set, done:node.querySelector('[data-key=done]').checked };
    let message = '';
    for (const input of node.querySelectorAll('input:not([type=checkbox])')) {
      const key = input.dataset.key, value = input.value.trim().replace(',','.');
      const max = ForgeCycleModel.limits[key], min = key === 'weight' || !next.done ? 0 : 1;
      const valid = (!value && !next.done) || (/^\d+(?:\.\d+)?$/.test(value) && Number(value) >= min &&
        Number(value) <= max && (key === 'weight' || Number.isInteger(Number(value))));
      input.setAttribute('aria-invalid',String(!valid));
      if (!valid) message = labels[key] + ' · ' + (key === 'weight' ? '' : 'целое число ') + 'от ' + min + ' до ' + max;
      else next[key] = value ? Number(value) : null;
    }
    node.querySelector('.wr-error').textContent = message;
    if (message) return false;
    Object.assign(set, next);
    return true;
  }

  let reviewSurface;

  function open(commit) {
    const source = state.active;
    if (!source || document.querySelector('#n9Modal.show #forgeReview')) return;
    const draft = structuredClone(source);
    const ended = Date.now();
    const duration = draft.start && ended >= draft.start ? Math.floor((ended-draft.start)/1000) : null;
    const best = model.previousBest(draft,state.workouts);
    // A measured strength 1RM may supplement ordinary workouts. Cycle percentages
    // always use the snapshot, never a more recent or unrelated maximum.
    const measured = draft.exercises.map(exercise => {
      if (draft.trainingCycle || (exercise.side && exercise.side !== 'both')) return null;
      const key = PL_KEYS.find(k => PL_LIFTS[k].exercise === exercise.name);
      return key ? {type:'oneRM',value:state.strength?.one?.[key]} : null;
    });
    let data = model.review(draft,best,measured);
    window.n9Open('Итоги тренировки',`<div id="forgeReview">
      <header><div class="wr-checkmark">${ForgePerformance.icon('check')}</div><h2>Проверь результаты</h2>
        <p>${esc(draft.name)}${draft.trainingCycle?' · неделя '+(draft.trainingCycle.week+1):''}</p></header>
      <div id="wrOverview">${overview(data,duration)}</div>
      <h3>Выполнение по упражнениям</h3>
      ${data.rows.map((row,i) => `<section class="wr-exercise">
        <details data-review-summary="${i}"><summary>
          <div class="forge-inline"><strong>${esc(row.name)}${side(row)}</strong><span data-review-percent="${i}" data-result="${tone(row.completion)}">${pct(row.completion)}</span></div>
          <div data-review-meter="${i}">${completionBar(row.completion)}</div>
        </summary><div data-comparison="${i}">${comparison(row)}</div>
        ${draft.exercises[i]?.sets.length ? `<details data-review-edit="${i}"><summary>Исправить подходы</summary></details>` : ''}
        </details>
      </section>`).join('')}
      <section class="wr-method">
        <details><summary>Общий объём и подходы</summary><div id="wrTotals">${totals(data)}</div></details>
        <details><summary>Как считается результат</summary>
          <p>Упражнение учитывается с первого отмеченного рабочего подхода. Разминка исключена.</p>
          <p>Для каждого подхода делим повторы или секунды на план. При работе с отягощением умножаем на долю планового веса. Каждую долю ограничиваем 100%. Пропуск даёт 0. Для диапазона берём нижнюю границу.</p>
          <p>Выполнение — среднее по запланированным подходам. Нагрузка — доля веса от указанного максимума. Объём — сумма веса × повторы без удержаний, резинок и упражнений со своим весом.</p>
          <p>Указан диапазон, если подходы различаются. Прочерк означает отсутствие данных.</p>
        </details>
      </section>
      <label>Заметка<textarea id="wrNote" maxlength="2000" rows="2" placeholder="Как прошла тренировка?">${esc(state.activeNote||'')}</textarea></label>
      <footer><span role="alert" class="wr-error" id="wrError"></span>
        <button type="button" class="fp-btn primary" id="forgeReviewSave">Сохранить тренировку</button>
      </footer></div>`);
    const root = document.getElementById('forgeReview');
    const error = root.querySelector('#wrError');
    const save = root.querySelector('#forgeReviewSave');
    function populate(panel) {
      const i = panel.dataset.reviewEdit;
      if (i !== undefined && !panel.querySelector('.wr-set')) {
        panel.insertAdjacentHTML('beforeend',editor(draft.exercises[i],i));
      }
    }
    reviewSurface = {root,populate};
    root.addEventListener('toggle',event => {
      const panel = event.target;
      if (panel.open) populate(panel);
    },true);
    root.addEventListener('input',event => {
      const node = event.target.closest('.wr-set');
      if (!node) return;
      if (updateSet(node,draft)) {
        data = model.review(draft,best,measured);
        root.querySelector('#wrOverview').innerHTML = overview(data,duration);
        root.querySelector('#wrTotals').innerHTML=totals(data);
        const i=node.dataset.exercise, row=data.rows[i];
        root.querySelector('[data-comparison="'+i+'"]').innerHTML=comparison(row);
        const percent=root.querySelector('[data-review-percent="'+i+'"]');
        percent.textContent=pct(row.completion);
        percent.dataset.result=tone(row.completion);
        root.querySelector('[data-review-meter="'+i+'"]').innerHTML=completionBar(row.completion);
      }
      error.textContent = root.querySelector('[aria-invalid=true]') ? 'Исправь значения в подходах.' : '';
    });
    save.addEventListener('click',() => {
      if (state.active !== source) {
        error.textContent = 'Тренировка изменилась. Открой итоги заново.';
        return;
      }
      const invalid = root.querySelector('[aria-invalid=true]');
      if (invalid) {
        invalid.closest('details').open = true;
        invalid.focus();
        return;
      }
      if (!data.sets && !confirm('Нет отмеченных подходов. Завершить без результатов?')) return;
      save.disabled = true;
      const success = commit(draft,root.querySelector('#wrNote').value,ended);
      if (success) {
        window.ForgeNavigation?.markSaved('n9Modal');
        root.remove();
        return;
      }
      save.disabled = false;
      if (success === false) error.textContent = 'Не удалось сохранить. Проверь свободное место и повтори попытку. Черновик доступен.';
    });
  }

  const current = () => document.querySelector('#n9Modal.show #forgeReview');
  window.ForgeWorkoutReview = {
    open,
    panels() {
      const root = current();
      if (root) return [...root.querySelectorAll('details')].map(panel => ({
        open:panel.open, rendered:!!panel.querySelector('.wr-set')
      }));
    },
    restorePanels(panels) {
      if (!current() || reviewSurface.root !== current()) return;
      current().querySelectorAll('details').forEach((panel,index) => {
        if (panels[index]?.rendered) reviewSurface.populate(panel);
        panel.open=!!panels[index]?.open;
      });
    },
    refreshEdits() {
      // Recalculate the preview from restored input values without writing sets.
      current()?.querySelectorAll('.wr-set input[data-key=done]').forEach(input=>
        input.dispatchEvent(new Event('input',{bubbles:true})));
    }
  };
})();
