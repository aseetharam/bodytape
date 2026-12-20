/* History, Guide, Settings, sync pill. */
import { state, $, $$, SITES, VALUE_KEYS, MARK_FIELDS, SEED, APP_VERSION, sorted, esc, fmt, toDisp, wtDisp, niceDate, niceTime,
  markText, saveCfg, saveMarks, saveCache, saveQueue, call, pull, flush, emit, upsertLocal, deleteLocal, labelOfKey } from './state.js';
import { guideFigure } from './figure.js';

/* ---------- sync pill and connection state ---------- */
export function renderSync() {
  const p = $('#sync-pill'), q = state.queue.length;
  let t = 'synced', c = 'ok';
  if (!navigator.onLine) { t = q ? `offline · ${q} pending` : 'offline'; c = q ? 'warn' : ''; }
  else if (!state.cfg.url || !state.cfg.token) { t = 'not connected'; c = 'warn'; }
  else if (state.syncing) { t = 'syncing'; c = ''; }
  else if (q) { t = `${q} pending`; c = 'warn'; }
  p.textContent = t; p.className = 'pill ' + c;
  const conn = $('#conn-state');
  if (conn) {
    const configured = state.cfg.url && state.cfg.token;
    conn.className = 'conn ' + (!configured ? 'warn' : state.sync.error && q ? 'err' : 'ok');
    conn.innerHTML = !configured ? '<b>Not connected.</b> Sessions stay on this phone until you add the sheet URL and token.'
      : `<b>${state.sync.error && q ? 'Connected, last sync failed' : 'Connected'}.</b> Last successful sync: ${esc(niceTime(state.sync.last))}.` +
        (q ? ` ${q} change(s) waiting.` : '') + (state.sync.error && q ? ` Error: ${esc(state.sync.error)}.` : '');
  }
}

/* ---------- history ---------- */
const HIST_COLS = [['weight_lb', 'Wt'], ...VALUE_KEYS.map(k => [k, labelOfKey(k).replace('Upper thigh', 'U.thigh').replace('Forearm', 'Fore').replace('Biceps', 'Bic')])];
export function renderHistory() {
  const rows = sorted().reverse();
  const t = $('#hist-table');
  const pend = new Set(state.queue.filter(o => o.action === 'upsert').map(o => o.entry.id));
  $('#hist-count').textContent = `${rows.length} session(s)` + (state.queue.length ? `, ${state.queue.length} change(s) pending sync` : '');
  $('#hist-empty').hidden = !!rows.length; $('#hist-wrap').hidden = !rows.length;
  if (!rows.length) { t.innerHTML = ''; return; }
  t.innerHTML = `<thead><tr><th>Date</th>${HIST_COLS.map(([k, n]) => `<th>${n}${k === 'weight_lb' ? ` <small>${state.cfg.wt}</small>` : ''}</th>`).join('')}<th></th></tr></thead><tbody>` +
    rows.map(r => `<tr class="${pend.has(r.id) ? 'pending' : ''}" data-id="${esc(r.id)}"><td>${niceDate(r.date)}${r.note ? `<br><small>${esc(r.note)}</small>` : ''}${pend.has(r.id) ? '<br><small class="pend">pending</small>' : ''}</td>` +
      HIST_COLS.map(([k]) => r[k] == null ? '<td></td>' : `<td>${fmt(k === 'weight_lb' ? wtDisp(r[k]) : toDisp(r[k]))}</td>`).join('') +
      `<td class="acts"><button class="act" data-edit="${esc(r.id)}">Edit</button><button class="act del" data-del="${esc(r.id)}">Delete</button></td></tr>`).join('') + '</tbody>';
}

function exportCSV() {
  const keys = ['id', 'date', 'weight_lb', ...VALUE_KEYS, ...VALUE_KEYS.map(k => `${k}_reads`), 'note'];
  const lines = [keys.join(',')].concat(sorted().map(r => keys.map(k => r[k] == null ? '' : String(r[k]).replace(/,/g, ';')).join(',')));
  download('bodytape.csv', lines.join('\n'), 'text/csv');
}
function download(name, text, type) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function initHistory(onEdit) {
  $('#hist-table').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.edit) onEdit(b.dataset.edit);
    if (b.dataset.del) {
      const r = state.cache.find(x => x.id === b.dataset.del); if (!r) return;
      if (!confirm(`Delete the ${niceDate(r.date)} session? It is also removed from the sheet.`)) return;
      deleteLocal(r.id); emit('change'); flush();
    }
  });
  $('#hist-refresh').addEventListener('click', async () => {
    const s = $('#hist-status'); s.textContent = 'Pulling…'; s.className = 'status';
    try { await flush(); await pull(); s.textContent = `Up to date: ${state.cache.length} session(s).`; s.className = 'status ok'; }
    catch (err) { s.textContent = `Pull failed: ${err.message === 'not_configured' ? 'add the sheet in Settings' : err.message}`; s.className = 'status err'; }
  });
  $('#hist-csv').addEventListener('click', exportCSV);
}

/* ---------- marks form (rendered in both Guide and Settings, kept in step) ---------- */
function marksHTML(prefix) {
  return MARK_FIELDS.map(f => `<label class="field"><span>${f.label}</span><input type="text" inputmode="decimal" autocomplete="off" data-mark="${f.k}" id="${prefix}-${f.k}" value="${esc(state.marks[f.k] || '')}"></label>`).join('') +
    '<p class="hint" data-marks-status>Measured once with a ruler; pen-mark these spots each session. Stored on this phone and in the JSON export.</p>';
}
function wireMarks(root) {
  root.addEventListener('change', e => {
    const k = e.target.dataset.mark; if (!k) return;
    state.marks[k] = e.target.value.trim().replace(',', '.'); saveMarks();
    $$(`[data-mark="${k}"]`).forEach(i => { if (i !== e.target) i.value = state.marks[k]; });
    $$('[data-marks-status]').forEach(p => { p.textContent = 'Marks saved on this phone.'; p.classList.add('ok'); });
    emit('marks');
  });
}

/* ---------- guide ---------- */
export function initGuide() {
  $('#guide-figure').innerHTML = guideFigure();
  $('#guide-list').innerHTML = SITES.map((s, i) => `<li class="gi" data-fig="${s.key}">
    <button class="gi-h" aria-expanded="false"><span class="num">${i + 1}</span><span class="t">${s.name}${s.paired ? ' <small>right then left</small>' : ''}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>
    <div class="gi-b" hidden><div class="l">${esc(s.landmark)}</div><div class="p">${esc(s.posture)}</div>${s.mark ? `<div class="p mk" data-marktext="${s.key}">${esc(markText(s))}</div>` : ''}</div></li>`).join('');
  const hot = key => $$('#tab-guide [data-fig]').forEach(el => el.classList.toggle('hot', el.dataset.fig === key));
  $('#guide-list').addEventListener('click', e => {
    const h = e.target.closest('.gi-h'); if (!h) return;
    const li = h.closest('.gi'), open = h.getAttribute('aria-expanded') !== 'true';
    h.setAttribute('aria-expanded', String(open)); li.querySelector('.gi-b').hidden = !open;
    const stillOpen = $$('#guide-list .gi-h[aria-expanded="true"]').pop();
    hot(open ? li.dataset.fig : stillOpen ? stillOpen.closest('.gi').dataset.fig : '');
  });
  $('#guide-figure').addEventListener('click', e => {
    const el = e.target.closest('[data-fig]'); if (!el) return;
    const li = $(`#guide-list .gi[data-fig="${el.dataset.fig}"]`), h = li.querySelector('.gi-h');
    if (h.getAttribute('aria-expanded') !== 'true') h.click(); else hot(el.dataset.fig);
    const top = li.getBoundingClientRect().top + scrollY - $('#guide-sticky').offsetHeight - $('header.top').offsetHeight - 8;
    scrollTo({ top, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
  $('#guide-marks').innerHTML = marksHTML('gm');
  wireMarks($('#guide-marks'));
}
export function refreshMarkText() {
  SITES.forEach(s => { const a = $(`#guide-list [data-marktext="${s.key}"]`); if (a) a.textContent = markText(s); });
}

/* ---------- settings ---------- */
export function initSettings() {
  const cfg = state.cfg;
  $('#s-url').value = cfg.url; $('#s-token').value = cfg.token;
  $('#s-len').value = cfg.len; $('#s-wt').value = cfg.wt; $('#s-height').value = cfg.height;
  $('#settings-marks').innerHTML = marksHTML('sm');
  wireMarks($('#settings-marks'));
  const st = (msg, cls = '') => { const s = $('#s-status'); s.textContent = msg; s.className = 'status ' + cls; };
  $('#s-save').addEventListener('click', async () => {
    cfg.url = $('#s-url').value.trim(); cfg.token = $('#s-token').value.trim(); saveCfg();
    st('Testing…');
    try {
      await call('ping'); st('Connected. Pulling existing rows…', 'ok');
      await flush(); await pull();
      st(`Connected. ${state.cache.length} session(s) in the sheet.`, 'ok');
    } catch (err) { st(`Could not connect: ${err.message}`, 'err'); }
    renderSync();
  });
  ['s-len', 's-wt', 's-height'].forEach(id => $('#' + id).addEventListener('change', () => {
    cfg.len = $('#s-len').value; cfg.wt = $('#s-wt').value; cfg.height = parseFloat(String($('#s-height').value).replace(',', '.')) || 175.3; saveCfg();
    emit('units'); emit('change');
  }));
  const ds = (msg, cls = 'ok') => { const s = $('#d-status'); s.textContent = msg; s.className = 'status ' + cls; };
  $('#s-seed').addEventListener('click', () => ds(importSeed()));
  $('#s-export').addEventListener('click', () => download('bodytape.json', JSON.stringify({ version: APP_VERSION, cfg: { len: cfg.len, wt: cfg.wt, height: cfg.height }, marks: state.marks, sessions: sorted() }, null, 2), 'application/json'));
  $('#s-import').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const j = JSON.parse(await f.text()); let n = 0;
      (j.sessions || []).forEach(s => { if (s.id && s.date && !state.cache.some(x => x.id === s.id)) { upsertLocal(s); n++; } });
      if (j.marks) { Object.assign(state.marks, j.marks); saveMarks(); MARK_FIELDS.forEach(m => $$(`[data-mark="${m.k}"]`).forEach(i => { i.value = state.marks[m.k] || ''; })); emit('marks'); }
      ds(`Imported ${n} session(s).`); emit('change'); flush();
    } catch { ds('Not a valid export file.', 'err'); }
    e.target.value = '';
  });
  $('#s-wipe').addEventListener('click', () => {
    if (!confirm('Clear the local cache? Rows already in the sheet are kept and can be pulled again. Changes not yet synced are lost.')) return;
    state.cache = []; state.queue = []; saveCache(); saveQueue(); emit('change'); renderSync(); ds('Local cache cleared.');
  });
}

export function importSeed() {
  let n = 0;
  SEED.forEach(s => { if (!state.cache.some(e => e.id === s.id)) { upsertLocal(Object.assign({ logged_at: new Date().toISOString() }, s)); n++; } });
  emit('change'); flush();
  return n ? `Imported ${n} session(s).` : 'Already imported.';
}
