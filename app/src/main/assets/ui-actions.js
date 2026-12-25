/* Shared action sheet for cards, including keyboard, mouse and touch users. */
(function () {
  'use strict';
  const sheet = document.createElement('dialog');
  sheet.id = 'fp-program-sheet'; // Kept for the existing program order editor and accessibility tests.
  sheet.setAttribute('aria-labelledby', 'fp-sheet-heading');
  document.body.append(sheet);
  const routes = new Map();
  let options = {}, press, swipe, swallowClick = false;
  const isOpen = () => sheet.open;
  const notify = () => window.ForgeNavigation?.notify();
  function dismiss() {
    if (!sheet.open) return false;
    if(options.asking){options.asking();return true;}
    if(options.dirty?.() && options.save){
      const question=element('section','dirty-actions');
      const nodes=Array.from(sheet.childNodes);
      function resume(){sheet.replaceChildren(...nodes);delete options.asking;}
      options.asking=resume;
      question.append(heading('Сохранить изменения?'),
        button('Сохранить','primary',()=>{resume();options.save();}),
        button('Отменить изменения','remove',()=>{resume();options.dirty=null;dismiss();}),
        button('Продолжить редактирование','quiet',resume));
      sheet.replaceChildren(question);
      question.querySelector('button').focus();
      return true;
    }
    if (options.dirty?.() && !confirm('Закрыть без сохранения изменений?')) return true;
    const closed = options.onClose;
    options = {};
    sheet.close();
    closed?.();
    notify();
    return true;
  }
  function display(content, settings = {}) {
    options = settings;
    sheet.classList.toggle('ordering', !!settings.ordering);
    sheet.replaceChildren();
    if (typeof content === 'string') sheet.innerHTML = content;
    else sheet.append(content);
    if (!sheet.open) sheet.showModal();
    sheet.scrollTop = 0;
    notify();
  }
  function element(tag, className, label) {
    const node = document.createElement(tag);
    node.className = className;
    if (label != null) node.textContent = label;
    return node;
  }
  function heading(title, subtitle) {
    const root = document.createDocumentFragment(), h = element('h2', '', title);
    h.id = 'fp-sheet-heading';
    root.append(element('div', 'fp-grip'), h);
    if (subtitle) root.append(element('p', 'fp-caption', subtitle));
    return root;
  }
  function button(label, style, run, icon) {
    const b = element('button', 'fp-btn ' + style, label);
    b.type = 'button';
    if (icon) b.insertAdjacentHTML('afterbegin', window.ForgePerformance?.icon(icon==='edit'?'pen':icon) || '');
    b.onclick = run;
    return b;
  }
  function menu({title, subtitle, actions}) {
    const root = heading(title, subtitle);
    for (const action of actions.filter(Boolean)) {
      const b = button(action.label, action.danger ? 'remove' : '', () => {
        dismiss();
        action.run();
      }, action.icon);
      b.disabled = !!action.disabled;
      root.append(b);
    }
    root.append(button('Отмена', 'quiet', dismiss));
    display(root);
  }
  function edit({title, label, value = '', multiline, limit = 90, onSave}) {
    const root = heading(title), form = element('form', 'fa-input');
    const field = element(multiline ? 'textarea' : 'input', '');
    const caption = element('label', '', label);
    field.maxLength = Math.max(limit, value.length);
    field.value = value;
    if (multiline) field.rows = 4;
    else field.required = true;
    caption.append(field);
    const error = element('span', 'fa-error');
    error.setAttribute('role','alert');
    const save = button('Сохранить', 'primary');
    save.type = 'submit';
    form.append(caption, error, save, button('Отмена', 'quiet', dismiss));
    root.append(form);
    form.onsubmit = event => {
      event.preventDefault();
      const text = field.value.trim();
      if (!text && !multiline) {
        error.textContent = 'Укажи название';
        field.focus();
        return;
      }
      try {
        onSave(text);
        options.dirty = null;
        dismiss();
      } catch {
        error.textContent = 'Не удалось сохранить. Проверь свободное место и повтори.';
      }
    };
    display(root, {dirty: () => field.value !== value,save:()=>form.requestSubmit()});
    field.focus();
    if (!multiline) field.select();
  }
  sheet.oncancel = e => { e.preventDefault(); dismiss(); };
  function bind(selector, open) {
    routes.set(selector, open);
  }
  function match(target) {
    for (const [selector, open] of routes) {
      const card = target.closest(selector);
      if (card) return { card, open };
    }
  }
  function cancelPress() {
    clearTimeout(press?.timer);
    press = null;
  }
  const swipeHeader = '#fp-program-sheet:not(.ordering) :is(.fp-grip,#fp-sheet-heading), #modalback:not(.fp-fullscreen) .modalhead, #n9Modal.fp-sheet .n9-modalhead';
  document.addEventListener('pointerdown', e => {
    cancelPress();
    swallowClick = false;
    swipe = null;
    if (e.button !== 0 || !e.isPrimary || e.target.closest('input,textarea,select,a,[contenteditable=true]')) return;
    if (e.target.closest(swipeHeader) && !e.target.closest('button')) {
      swipe = { x:e.clientX, y:e.clientY, id:e.pointerId, header:e.target.closest(swipeHeader) };
      return;
    }
    if (sheet.open || e.target.closest('[data-forge-more],.dots')) return;
    const entry = match(e.target);
    if (!entry || e.target.closest('button[disabled]')) return;
    press = {x:e.clientX, y:e.clientY, timer:setTimeout(() => {
      cancelPress();
      if (!entry.card.isConnected || !entry.card.getClientRects().length) return;
      // The eventual pointerup can still generate a click on the original card or backdrop.
      swallowClick = true;
      entry.open(entry.card, e);
    }, 520)};
  }, true);
  document.addEventListener('pointermove', e => {
    if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 9) cancelPress();
  }, {passive:true});
  for (const type of ['pointercancel','scroll']) document.addEventListener(type, () => {
    cancelPress();
    swipe = null;
  }, true);
  window.addEventListener('blur', cancelPress);
  document.addEventListener('pointerup', e => {
    cancelPress();
    const drag = swipe;
    swipe = null;
    if (!drag || drag.id !== e.pointerId || !drag.header.isConnected) return;
    const dy = e.clientY - drag.y;
    if (dy > 64 && dy > 1.5 * Math.abs(e.clientX - drag.x)) {
      swallowClick = true;
      window.ForgeNavigation.back();
    }
  }, true);
  document.addEventListener('click', e => {
    if (swallowClick && e.detail) {
      swallowClick = false;
      e.stopImmediatePropagation();
      e.preventDefault();
      return;
    }
    const dialog = e.target;
    if (dialog === sheet || dialog.matches('#forge-calendar')) {
      const r = dialog.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) {
        e.stopImmediatePropagation();
        window.ForgeNavigation.back();
      }
      return;
    }
    if (!dialog.closest('[data-forge-more]')) return;
    const entry = match(dialog);
    if (entry) {
      e.preventDefault();
      e.stopImmediatePropagation();
      entry.open(entry.card, e);
    }
  }, true);
  document.addEventListener('contextmenu', e => {
    if (e.target.closest('input,textarea,select,a,[contenteditable=true]')) return;
    const entry = match(e.target);
    if (!entry) return;
    e.preventDefault();
    // Android dispatches contextmenu at a device-defined time on long press.
    if (!sheet.open && (e.button === 2 || !press)) {
      cancelPress();
      entry.open(entry.card, e);
    }
  });
  window.ForgeActions = {sheet, bind, menu, edit, display, dismiss, isOpen};
})();
