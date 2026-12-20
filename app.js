/* Body Tape: monthly tape-measurement log, private Google Sheet backend, offline-first.
   Entry module: wires the tabs together. Modules live in js/. */
import { state, $, $$, on, flush, pull } from './js/state.js';
import { initMeasure, refreshMeasure, editSession, startSession } from './js/measure.js';
import { initTrends, renderTrends } from './js/trends.js';
import { initHistory, renderHistory, initGuide, refreshMarkText, initSettings, renderSync, importSeed } from './js/views.js';

let current = 'measure';
function go(tab) {
  current = tab;
  $$('.tab').forEach(s => { s.hidden = s.dataset.tab !== tab; });
  $$('#nav button').forEach(b => { const on = b.dataset.go === tab; b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  if (tab === 'trends') renderTrends();
  if (tab === 'history') renderHistory();
  window.scrollTo(0, 0);
}

function renderAll() {
  if (current === 'trends') renderTrends();
  renderHistory(); refreshMeasure(); renderSync();
}

function init() {
  initMeasure(); initTrends(); initHistory(id => { editSession(id); go('measure'); }); initGuide(); initSettings();
  on('change', renderAll);
  on('sync', renderSync);
  on('marks', () => { refreshMarkText(); refreshMeasure(); });
  on('units', () => { refreshMeasure(); });
  $('#nav').addEventListener('click', e => { const b = e.target.closest('button'); if (b) go(b.dataset.go); });
  // empty-state actions anywhere in the app
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-action]'); if (!b) return;
    if (b.dataset.action === 'start') { go('measure'); startSession(); }
    if (b.dataset.action === 'seed') importSeed();
  });
  window.addEventListener('online', () => flush());
  window.addEventListener('offline', renderSync);
  renderAll();
  if (state.cfg.url && state.cfg.token && navigator.onLine) flush().then(() => pull()).catch(() => {});
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
init();
