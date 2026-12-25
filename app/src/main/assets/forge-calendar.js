(() => {
  'use strict';

  const dates = ForgeCycleModel;
  const controlSelector = 'input[type="date"]';
  const dateLabel = value => value ? value.split('-').reverse().join('.') : 'Выбрать дату';
  const monthLabel = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const dayLabel = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'full', timeZone: 'UTC' });
  const controlButtons = new WeakMap();
  const dayCodes = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  const limitStart = '1900-01-01';
  const limitEnd = '9999-12-31';
  const dialog = document.createElement('dialog');
  dialog.id = 'forge-calendar';
  dialog.className = 'forge-calendar';
  dialog.setAttribute('aria-labelledby', 'forge-calendar-title');
  dialog.innerHTML = `
    <div class="forge-calendar-content">
      <h2 id="forge-calendar-title">Выбор даты</h2>
      <div class="forge-calendar-month">
        <button type="button" class="fp-btn quiet" data-calendar="previous" aria-label="Предыдущий месяц">‹</button>
        <strong data-calendar-month aria-live="polite"></strong>
        <button type="button" class="fp-btn quiet" data-calendar="next" aria-label="Следующий месяц">›</button>
      </div>
      <div class="forge-calendar-grid" aria-hidden="true">${dayCodes.map(day => `<span>${day}</span>`).join('')}</div>
      <div class="forge-calendar-grid" role="group" aria-label="Дни месяца" data-calendar-days></div>
      <div class="forge-calendar-actions">
        <button type="button" class="fp-btn quiet" data-calendar="clear" hidden>Очистить</button>
        <button type="button" class="fp-btn" data-calendar="cancel">Отмена</button>
        <button type="button" class="fp-btn primary" data-calendar="apply">Выбрать</button>
      </div>
    </div>`;
  document.body.append(dialog);

  const lookup = name => dialog.querySelector(`[data-calendar="${name}"]`);
  const heading = dialog.querySelector('h2');
  const daysContainer = dialog.querySelector('[data-calendar-days]');
  const firstInMonth = date => date.slice(0, 7) + '-01';
  const monthShift = (value, delta) => {
    const [year, month] = value.split('-').map(Number);
    const index = year * 12 + month - 1 + delta;
    return `${String(Math.floor(index / 12)).padStart(4, '0')}-${String(index % 12 + 1).padStart(2, '0')}-01`;
  };
  const lastInMonth = value =>
    value === '9999-12-01' ? limitEnd : dates.addDays(monthShift(value, 1), -1);

  let field = null;
  let month = '';
  let chosen = '';
  let minimum = '';
  let maximum = '';
  function fieldLabel(input) {
    return input.getAttribute('aria-label') ||
      [...input.labels || []].filter(label => !label.contains(controlButtons.get(input))).map(label => label.textContent.trim()).join(' ') ||
      input.closest('label')?.querySelector('span')?.textContent?.trim() || 'Дата';
  }

  function refresh(input) {
    const button = controlButtons.get(input);
    if (!button) return;
    const caption = button.querySelector('span');
    if (input.id === 'fp-nutrition-date' && dates.dateOK(input.value)) {
      const dt = new Date(input.value+'T12:00:00');
      const day = dt.toLocaleDateString('ru-RU',{weekday:'short'});
      const prefix = input.value===today() ? 'Сегодня' : day[0].toUpperCase()+day.slice(1);
      const full = prefix+', '+dt.toLocaleDateString('ru-RU',{day:'numeric', month:'long'});
      caption.textContent=full;
      const short=document.createElement('span');
      short.className='food-short';
      short.textContent=dt.toLocaleDateString('ru-RU',{day:'numeric', month:'short'});
      button.querySelector('.food-short')?.remove();
      button.insertBefore(short,caption.nextSibling);
      button.setAttribute('aria-label',full+' · '+dateLabel(input.value));
      button.disabled=input.disabled||input.readOnly;
      return;
    }
    caption.textContent = dateLabel(input.value);
    button.setAttribute('aria-label', `${fieldLabel(input)} · ${dateLabel(input.value)}`);
    button.disabled = input.disabled || input.readOnly;
  }

  function decorate(input) {
    if (controlButtons.has(input)) {
      refresh(input);
      return;
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'forge-date-trigger';
    button.setAttribute('aria-haspopup', 'dialog');
    button.innerHTML = '<span></span><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="3.5" y="5.5" width="17" height="15" rx="2.5"/><path d="M7.5 3.5v4m9-4v4M3.5 10.5h17"/></svg>';
    controlButtons.set(input, button);
    input.classList.add('forge-date-input');
    input.tabIndex = -1;
    input.setAttribute('aria-hidden', 'true');
    input.after(button);
    input.addEventListener('input', () => refresh(input));
    input.addEventListener('change', () => refresh(input));
    // Keep the original value, constraints and events for navigation and form code.
    button.addEventListener('click', event => {
      event.preventDefault();
      if (!input.disabled && !input.readOnly) open(input);
    });
    input.labels && [...input.labels].forEach(label => {
      label.addEventListener('click', event => {
        if (event.defaultPrevented || event.target.closest('button,input,select,a') || !input.isConnected || input.disabled || input.readOnly) return;
        event.preventDefault();
        open(input);
      });
    });
    refresh(input);
  }

  function allowed(value) {
    if (!dates.dateOK(value) || value < minimum || value > maximum) return false;
    const step = field.step === 'any' || !Number(field.step) ? 1 : Number(field.step);
    const base = dates.dateOK(field.min) ? field.min : dates.dateOK(field.defaultValue) ? field.defaultValue : '1970-01-01';
    return Math.abs((dates.dayNumber(value) - dates.dayNumber(base)) / step - Math.round((dates.dayNumber(value) - dates.dayNumber(base)) / step)) < 1e-8;
  }

  function paint() {
    const first = dates.dayNumber(month);
    const last = dates.dayNumber(lastInMonth(month));
    const offset = ((first + 3) % 7 + 7) % 7;
    dialog.querySelector('[data-calendar-month]').textContent = monthLabel.format(new Date(`${month}T00:00:00Z`));
    lookup('previous').disabled = month <= firstInMonth(minimum);
    lookup('next').disabled = month >= firstInMonth(maximum);
    lookup('apply').disabled = !allowed(chosen);
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < offset; i++) fragment.append(document.createElement('span'));
    for (let i = 0; first + i <= last; i++) {
      const value = dates.addDays(month, i);
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.day = value;
      button.textContent = i + 1;
      button.disabled = !allowed(value);
      button.setAttribute('aria-label', dayLabel.format(new Date(`${value}T00:00:00Z`)));
      button.setAttribute('aria-pressed', String(value === chosen));
      if (value === today()) button.setAttribute('aria-current', 'date');
      fragment.append(button);
    }
    daysContainer.replaceChildren(fragment);
  }

  function open(input) {
    if (dialog.open || !input.isConnected) return;
    field = input;
    minimum = dates.dateOK(input.min) ? input.min : limitStart;
    maximum = dates.dateOK(input.max) ? input.max : limitEnd;
    if (minimum > maximum) {
      field = null;
      toast('Нет доступных дат. Проверь ограничения.');
      return;
    }
    chosen = allowed(input.value) ? input.value : '';
    const initial = chosen || (today() < minimum ? minimum : today() > maximum ? maximum : today());
    month = firstInMonth(initial);
    heading.textContent = fieldLabel(input);
    lookup('clear').hidden = !input.hasAttribute('data-date-optional') || input.required;
    paint();
    dialog.showModal();
    (daysContainer.querySelector('[aria-pressed="true"],button:not(:disabled)') || lookup('cancel')).focus({ preventScroll: true });
    window.ForgeNavigation?.notify();
  }

  function dismiss() {
    if (!dialog.open) return false;
    const button = controlButtons.get(field);
    field = null;
    dialog.close();
    if (button?.isConnected) button.focus({ preventScroll: true });
    window.ForgeNavigation?.notify();
    return true;
  }

  function commit(value) {
    const input = field;
    dismiss();
    if (!input?.isConnected || input.value === value || input.disabled || input.readOnly) return;
    input.value = value;
    refresh(input);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    dismiss();
  });
  dialog.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || button.disabled) return;
    if (button.dataset.day) {
      if (!allowed(button.dataset.day)) return;
      daysContainer.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
      chosen = button.dataset.day;
      button.setAttribute('aria-pressed', 'true');
      lookup('apply').disabled = false;
      return;
    }
    switch (button.dataset.calendar) {
      case 'previous': month = monthShift(month, -1); paint(); break;
      case 'next': month = monthShift(month, 1); paint(); break;
      case 'cancel': dismiss(); break;
      case 'clear':
        if (field.hasAttribute('data-date-optional') && !field.required) commit('');
        break;
      case 'apply':
        if (allowed(chosen)) commit(chosen);
        break;
    }
  });

  function scan(root) {
    if (root.nodeType !== Node.ELEMENT_NODE) return;
    if (root.matches(controlSelector)) decorate(root);
    for (const input of root.querySelectorAll(controlSelector)) decorate(input);
  }

  const observer = new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'attributes' && record.target.matches(controlSelector)) refresh(record.target);
      for (const node of record.addedNodes) scan(node);
    }
    if (field && !field.isConnected) dismiss();
  });
  observer.observe(document.body, { childList: true, subtree: true, attributes: true,
    attributeFilter: ['disabled', 'readonly', 'value', 'min', 'max', 'required'] });
  scan(document.body);
  window.ForgeCalendar = { back: dismiss, isOpen: () => dialog.open, refresh };
})();
