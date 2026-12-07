'use strict';
/* D3V Calculator — UI controller.
   All maths is delegated to the safe parser in calc-engine.js (no eval). */
(function () {
  const $ = id => document.getElementById(id);
  const display = $('mainDisplay');
  const preview = $('expressionPreview');
  const errorLine = $('errorLine');
  const angleChip = $('angleChip');
  const memChip = $('memChip');
  const toast = $('toast');

  const LS = { hist: 'd3vcalc.history', set: 'd3vcalc.settings', mem: 'd3vcalc.memory' };

  /* ---------- State ---------- */
  let expr = '';               // expression being typed (engine syntax)
  let justEvaluated = false;   // last action was "="
  let lastResult = 0;
  let memory = parseFloat(localStorage.getItem(LS.mem) || '0') || 0;
  let history = [];
  try { history = JSON.parse(localStorage.getItem(LS.hist) || '[]'); } catch (e) { history = []; }

  const settings = Object.assign(
    { theme: 'dark', angle: 'deg', precision: 10, haptics: true },
    JSON.parse(localStorage.getItem(LS.set) || '{}')
  );

  /* ---------- Helpers ---------- */
  function saveSettings() { localStorage.setItem(LS.set, JSON.stringify(settings)); }
  function saveHistory() { localStorage.setItem(LS.hist, JSON.stringify(history.slice(0, 100))); }
  function saveMemory() { localStorage.setItem(LS.mem, String(memory)); memChip.hidden = memory === 0; }
  function buzz() { if (settings.haptics && navigator.vibrate) navigator.vibrate(8); }
  function showToast(msg) {
    toast.textContent = msg;
    toast.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => toast.classList.remove('show'), 1600);
  }
  function pretty(s) {
    /* Display-friendly rendering of the engine expression */
    return s.replace(/\*/g, '×').replace(/\//g, '÷').replace(/-/g, '−')
            .replace(/sqrt\(/g, '√(').replace(/cbrt\(/g, '∛(')
            .replace(/pi/g, 'π').replace(/ mod /g, ' mod ');
  }

  /* ---------- Rendering ---------- */
  function render(errorMsg) {
    display.textContent = expr === '' ? '0' : pretty(expr);
    errorLine.textContent = errorMsg || '';
    if (!errorMsg && expr !== '') {
      try {
        const v = D3VCalc.evaluate(expr, settings.angle);
        preview.textContent = '= ' + D3VCalc.formatResult(v, settings.precision);
      } catch (e) {
        preview.textContent = justEvaluated ? '' : ' ';
      }
    } else if (expr === '') {
      preview.innerHTML = '&nbsp;';
    }
    display.scrollLeft = display.scrollWidth;
    preview.scrollLeft = preview.scrollWidth;
  }

  /* ---------- Input ---------- */
  function input(text) {
    buzz();
    if (justEvaluated) {
      /* After "=", a digit starts fresh; an operator continues from the result */
      if (/^[0-9.π(]$/.test(text) || /^(sin|cos|tan|asin|acos|atan|ln|log|sqrt|cbrt|pi|e)/.test(text)) {
        expr = '';
      }
      justEvaluated = false;
    }
    expr += text;
    render();
  }

  function doEquals() {
    buzz();
    if (expr === '') return;
    try {
      const v = D3VCalc.evaluate(expr, settings.angle);
      const shown = D3VCalc.formatResult(v, settings.precision);
      history.unshift({ expr: pretty(expr), raw: expr, result: shown, value: v, time: Date.now() });
      saveHistory(); renderHistory();
      lastResult = v;
      expr = String(v);
      justEvaluated = true;
      render();
      preview.textContent = ' ';
      display.textContent = shown;
    } catch (e) {
      render(e && e.isCalcError ? e.message : 'Invalid expression');
    }
  }

  function doClear() { buzz(); expr = ''; justEvaluated = false; render(); }
  function doBack() {
    buzz();
    if (justEvaluated) { expr = ''; justEvaluated = false; render(); return; }
    /* Remove a whole function name or " mod " as one unit */
    const m = expr.match(/(sin|cos|tan|asin|acos|atan|sqrt|cbrt|log|ln| mod )$/);
    expr = m ? expr.slice(0, expr.length - m[0].length) : expr.slice(0, -1);
    render();
  }
  function doNegate() {
    buzz();
    if (expr === '') { expr = '-'; render(); return; }
    try {
      const v = D3VCalc.evaluate(expr, settings.angle);
      expr = String(-v); justEvaluated = true; render();
      display.textContent = D3VCalc.formatResult(-v, settings.precision);
    } catch (e) {
      if (expr.startsWith('-(') && expr.endsWith(')')) expr = expr.slice(2, -1);
      else expr = '-(' + expr + ')';
      render();
    }
  }

  /* ---------- Memory ---------- */
  function currentValue() {
    try { return D3VCalc.evaluate(expr || '0', settings.angle); }
    catch (e) { return justEvaluated ? lastResult : null; }
  }
  function doMemory(kind) {
    buzz();
    if (kind === 'mc') { memory = 0; showToast('Memory cleared'); }
    else if (kind === 'mr') { expr = String(memory); justEvaluated = false; render(); return; }
    else {
      const v = currentValue();
      if (v === null) { render('Nothing to add to memory'); return; }
      memory = kind === 'mplus' ? memory + v : memory - v;
      showToast(kind === 'mplus' ? 'Added to memory' : 'Subtracted from memory');
    }
    saveMemory();
  }

  /* ---------- Wiring: keypad & panels ---------- */
  document.querySelectorAll('[data-num]').forEach(b =>
    b.addEventListener('click', () => input(b.dataset.num)));
  document.querySelectorAll('.keypad [data-op], .sci-panel [data-op]').forEach(b =>
    b.addEventListener('click', () => input(b.dataset.op)));
  document.querySelectorAll('[data-insert]').forEach(b =>
    b.addEventListener('click', () => input(b.dataset.insert)));
  document.querySelectorAll('[data-fn]').forEach(b =>
    b.addEventListener('click', () => input(b.dataset.fn + '(')));
  document.querySelectorAll('[data-mem]').forEach(b =>
    b.addEventListener('click', () => doMemory(b.dataset.mem)));
  document.querySelector('[data-action="clear"]').addEventListener('click', doClear);
  document.querySelector('[data-action="back"]').addEventListener('click', doBack);
  document.querySelector('[data-action="negate"]').addEventListener('click', doNegate);
  document.querySelector('[data-action="equals"]').addEventListener('click', doEquals);

  /* ---------- Angle mode ---------- */
  function applyAngle() {
    angleChip.textContent = settings.angle.toUpperCase();
    $('settingAngle').value = settings.angle;
    render();
  }
  function toggleAngle() {
    settings.angle = settings.angle === 'deg' ? 'rad' : 'deg';
    saveSettings(); applyAngle(); showToast('Angle mode: ' + settings.angle.toUpperCase());
  }
  angleChip.addEventListener('click', toggleAngle);
  angleChip.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') toggleAngle(); });

  /* ---------- Copy ---------- */
  $('btnCopy').addEventListener('click', async () => {
    const v = currentValue();
    if (v === null) { showToast('Nothing to copy'); return; }
    const text = D3VCalc.formatResult(v, settings.precision).replace(/,/g, '');
    try { await navigator.clipboard.writeText(text); showToast('Result copied'); }
    catch (e) { showToast('Copy not available'); }
  });

  /* ---------- Theme ---------- */
  function applyTheme() {
    document.documentElement.dataset.theme = settings.theme;
    $('settingTheme').value = settings.theme;
  }
  $('btnTheme').addEventListener('click', () => {
    settings.theme = settings.theme === 'dark' ? 'light' : 'dark';
    saveSettings(); applyTheme(); buzz();
  });

  /* ---------- Drawers ---------- */
  const scrim = $('scrim');
  function openDrawer(id) {
    $(id).classList.add('open'); scrim.hidden = false;
  }
  function closeDrawers() {
    document.querySelectorAll('.drawer').forEach(d => d.classList.remove('open'));
    scrim.hidden = true;
  }
  $('btnHistory').addEventListener('click', () => { renderHistory(); openDrawer('historyDrawer'); });
  $('btnSettings').addEventListener('click', () => openDrawer('settingsDrawer'));
  document.querySelectorAll('[data-close-drawer]').forEach(b => b.addEventListener('click', closeDrawers));
  scrim.addEventListener('click', closeDrawers);

  /* ---------- History ---------- */
  function renderHistory() {
    const list = $('historyList');
    list.innerHTML = '';
    $('historyEmpty').style.display = history.length ? 'none' : 'block';
    history.forEach(item => {
      const li = document.createElement('li');
      const d = new Date(item.time);
      li.innerHTML = '<div class="h-expr"></div><div class="h-result"></div><div class="h-time"></div>';
      li.querySelector('.h-expr').textContent = item.expr;
      li.querySelector('.h-result').textContent = '= ' + item.result;
      li.querySelector('.h-time').textContent =
        d.toLocaleDateString() + ' · ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      li.title = 'Tap to reuse this calculation';
      li.addEventListener('click', () => {
        expr = item.raw; justEvaluated = false; closeDrawers(); render(); buzz();
      });
      list.appendChild(li);
    });
  }
  $('btnClearHistory').addEventListener('click', () => {
    history = []; saveHistory(); renderHistory(); showToast('History cleared');
  });

  /* ---------- Settings ---------- */
  $('settingTheme').addEventListener('change', e => { settings.theme = e.target.value; saveSettings(); applyTheme(); });
  $('settingAngle').addEventListener('change', e => { settings.angle = e.target.value; saveSettings(); applyAngle(); });
  $('settingPrecision').addEventListener('change', e => { settings.precision = parseInt(e.target.value, 10); saveSettings(); render(); });
  $('settingHaptics').addEventListener('change', e => { settings.haptics = e.target.checked; saveSettings(); });
  $('settingPrecision').value = String(settings.precision);
  $('settingHaptics').checked = settings.haptics;

  /* ---------- Keyboard support ---------- */
  const keyMap = {
    'Enter': doEquals, '=': doEquals,
    'Escape': doClear, 'Backspace': doBack,
    '+': () => input('+'), '-': () => input('-'),
    '*': () => input('*'), '/': () => input('/'),
    '%': () => input('%'), '^': () => input('^'),
    '(': () => input('('), ')': () => input(')'),
    '.': () => input('.'), '!': () => input('!'),
    'p': () => input('pi'), 's': () => input('sin('),
    'c': () => input('cos('), 't': () => input('tan('),
    'l': () => input('log('), 'n': () => input('ln('),
    'r': () => input('sqrt(')
  };
  document.addEventListener('keydown', e => {
    if (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT') return;
    if (/^[0-9]$/.test(e.key)) { input(e.key); flashKey(e.key); return; }
    const fn = keyMap[e.key];
    if (fn) { e.preventDefault(); fn(); }
  });
  function flashKey(k) {
    const b = document.querySelector('[data-num="' + k + '"]');
    if (b) { b.classList.add('pressed'); setTimeout(() => b.classList.remove('pressed'), 110); }
  }

  /* ---------- Init ---------- */
  saveMemory();
  applyTheme();
  applyAngle();
  renderHistory();
  render();
})();
