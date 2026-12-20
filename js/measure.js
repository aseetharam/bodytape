/* Measure tab: one draft model shared by the all-sites list and the step-through overlay. */
import { state, $, $$, LS, SITES, SIDES, keysOf, load, save, saveUi, esc, uuid, todayISO, fmt, sgn, num, toDisp, fromDisp, wtDisp, wtFrom, lenU,
  lastBefore, markText, upsertLocal, flush, emit, on, niceDate, niceTime, NOISE_CM, CHECK_CM } from './state.js';

let draft = null;          // { date, weight, reads: {'waist:a': '78.2'}, editId, note, savedAt }
let stepIdx = 0;
let stepOpen = false;
let summaryId = null;      // id of the session shown in the summary sheet

const emptyDraft = () => ({ date: todayISO(), weight: '', reads: {}, editId: '', note: '', savedAt: '' });
const hasContent = d => d && (d.weight || Object.keys(d.reads || {}).length);
const persist = () => { draft.savedAt = new Date().toISOString(); save(LS.draft, draft); };

/* ---------- reads and checks ---------- */
function reads(k) {
  const a = num(draft.reads[`${k}:a`]), b = num(draft.reads[`${k}:b`]);
  const vals = [a, b].filter(v => v != null);
  if (!vals.length) return { mean: null, spread: 0, raw: '' };
  return { mean: vals.reduce((x, y) => x + y, 0) / vals.length, spread: vals.length === 2 ? Math.abs(a - b) : 0, raw: vals.map(v => fmt(v)).join('/') };
}
const prevSession = () => lastBefore(draft.date, draft.editId);

/* Per-site status: means, spread warnings, and "check this" against the last session. */
function siteInfo(s) {
  const last = prevSession();
  const sides = keysOf(s).map(k => {
    const r = reads(k), lab = s.paired ? k.slice(-1).toUpperCase() : '';
    const lastV = last && last[k] != null ? toDisp(last[k]) : null;
    const spreadBad = r.spread > toDisp(NOISE_CM) + 1e-9;
    const diff = r.mean != null && lastV != null ? r.mean - lastV : null;
    const check = diff != null && Math.abs(fromDisp(diff)) > CHECK_CM;
    return { k, lab, ...r, lastV, spreadBad, diff, check };
  });
  return { sides, last };
}
function lastText(info) {
  const v = info.sides.filter(x => x.lastV != null);
  if (!v.length) return '';
  return 'last ' + info.sides.map(x => x.lastV == null ? '–' : fmt(x.lastV)).join(' / ');
}
function flagText(info) {
  const f = [];
  info.sides.forEach(x => {
    if (x.spreadBad) f.push({ cls: 'warn', t: `${x.lab ? x.lab + ': ' : ''}reads differ by ${fmt(x.spread)} ${lenU()}, take a third and keep the closest pair` });
    if (x.check) f.push({ cls: 'check', t: `Check this${x.lab ? ' (' + x.lab + ')' : ''}: ${sgn(x.diff)} ${lenU()} from last session` });
  });
  return f;
}

/* ---------- input markup shared by both views ---------- */
function inputsHTML(s, big) {
  return (s.paired ? SIDES : [['', '']]).map(([sd, lab]) => {
    const k = sd ? `${s.key}_${sd}` : s.key;
    const inp = n => `<input type="text" inputmode="decimal" enterkeyhint="next" autocomplete="off" placeholder="read ${n === 'a' ? 1 : 2}" aria-label="${s.name}${lab ? ' ' + lab : ''} read ${n === 'a' ? 1 : 2}" data-k="${k}" data-n="${n}" value="${esc(draft.reads[`${k}:${n}`] || '')}">`;
    return big
      ? `<div class="side-block"><div class="side-h"><span class="lbl ${sd}">${lab ? (sd === 'r' ? 'Right' : 'Left') : 'Reads'}</span><span class="side-mean" data-mean="${k}"></span></div><div class="pair2">${inp('a')}${inp('b')}</div></div>`
      : `<div class="pair" data-side="${sd}"><span class="lbl ${sd}">${lab || '&nbsp;'}</span>${inp('a')}${inp('b')}</div>`;
  }).join('');
}
function guideHTML(s) {
  return `<b>Landmark</b>${esc(s.landmark)}<div class="posture">${esc(s.posture)}</div>${s.mark ? `<div class="mark">${esc(markText(s))}</div>` : ''}`;
}

/* ---------- list view ---------- */
function buildList() {
  $('#sites').innerHTML = SITES.map((s, i) => `
    <li class="site" data-key="${s.key}">
      <div class="site-head">
        <span class="num">${i + 1}</span><span class="site-name">${s.name}</span>
        <span class="site-last" data-last></span>
        <button class="site-help" type="button" aria-expanded="false">how</button>
      </div>
      <div class="site-guide" hidden>${guideHTML(s)}</div>
      <div class="site-body">${inputsHTML(s, false)}<div class="site-mean" data-mean></div><div class="flags" data-flags></div></div>
    </li>`).join('');
  SITES.forEach(updateSite);
}

function updateSite(s) {
  const info = siteInfo(s), flags = flagText(info);
  const li = $(`#sites .site[data-key="${s.key}"]`);
  const means = info.sides.filter(x => x.mean != null).map(x => (x.lab ? x.lab + ' ' : '') + fmt(x.mean));
  const flagHTML = flags.map(f => `<div class="flag ${f.cls}">${esc(f.t)}</div>`).join('');
  if (li) {
    li.querySelector('[data-last]').textContent = lastText(info);
    li.querySelector('[data-mean]').textContent = means.length ? 'mean ' + means.join(' · ') + ' ' + lenU() : '';
    li.querySelector('[data-flags]').innerHTML = flagHTML;
    li.classList.toggle('done', info.sides.every(x => x.mean != null));
  }
  if (stepOpen && SITES[stepIdx] === s) {
    info.sides.forEach(x => {
      const m = $(`#step [data-mean="${x.k}"]`);
      if (m) m.innerHTML = x.mean != null ? `mean <b>${fmt(x.mean)}</b> ${lenU()}` : '';
    });
    $('#step [data-flags]').innerHTML = flagHTML;
  }
}

function syncInputs() {
  $$('#sites input[data-k], #step input[data-k]').forEach(i => { i.value = draft.reads[`${i.dataset.k}:${i.dataset.n}`] || ''; });
}

/* ---------- step-through overlay ---------- */
function renderStep() {
  const s = SITES[stepIdx], info = siteInfo(s);
  $('#step-count').textContent = `Site ${stepIdx + 1} of ${SITES.length}`;
  $('#step-bar').style.width = `${((stepIdx + 1) / SITES.length) * 100}%`;
  $('#step-body').innerHTML = `
    <div class="step-title"><span class="num big">${stepIdx + 1}</span><h2>${s.name}</h2><span class="site-last">${lastText(info)}</span></div>
    <div class="site-guide step-guide">${guideHTML(s)}</div>
    <div class="step-inputs">${inputsHTML(s, true)}</div>
    <div class="flags" data-flags></div>`;
  $('#step-back').disabled = stepIdx === 0;
  $('#step-next').textContent = stepIdx === SITES.length - 1 ? 'Review and save' : 'Next';
  updateSite(s);
  const ins = $$('#step-body input');
  (ins.find(i => !i.value) || ins[0]).focus({ preventScroll: true });
}
function openStep(at) {
  if (at == null) { at = SITES.findIndex(s => keysOf(s).some(k => reads(k).mean == null)); if (at < 0) at = 0; }
  stepIdx = at; stepOpen = true;
  $('#step').hidden = false; document.body.classList.add('locked');
  history.pushState({ step: true }, '');
  renderStep();
}
function closeStep(fromPop) {
  if (!stepOpen) return;
  stepOpen = false; $('#step').hidden = true; document.body.classList.remove('locked');
  syncInputs(); SITES.forEach(updateSite); renderStepSummary();
  if (!fromPop && history.state && history.state.step) history.back();
}
function stepMove(d) {
  const n = stepIdx + d;
  if (n < 0) return;
  if (n >= SITES.length) { saveSession(); return; }
  stepIdx = n; renderStep();
}

function renderStepSummary() {
  const done = SITES.filter(s => keysOf(s).every(k => reads(k).mean != null)).length;
  const any = SITES.some(s => keysOf(s).some(k => reads(k).mean != null));
  $('#step-start').textContent = any ? `Resume session (${done} of ${SITES.length} sites done)` : 'Start session';
  $('#step-summary').innerHTML = SITES.map((s, i) => {
    const ms = keysOf(s).map(k => reads(k).mean);
    const txt = ms.every(v => v == null) ? '' : ms.map(v => v == null ? '–' : fmt(v)).join(' / ');
    return `<li><button class="chip${txt ? ' done' : ''}" data-step="${i}"><span class="num">${i + 1}</span>${s.name}<span class="v">${txt}</span></button></li>`;
  }).join('');
}

/* ---------- mode, draft banner, weight prefill ---------- */
function applyMode() {
  const step = state.ui.mode === 'step';
  $$('#mode-seg button').forEach(b => { const on = b.dataset.mode === state.ui.mode; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  $('#step-wrap').hidden = !step; $('#sites').hidden = step;
  if (step) renderStepSummary();
}
function banner() {
  const b = $('#draft-banner');
  if (draft.editId) { $('#draft-text').textContent = `Editing the ${niceDate(draft.date)} session. Save replaces it.`; $('#draft-discard').textContent = 'Cancel edit'; b.hidden = false; }
  else if (draft.restored && hasContent(draft)) { $('#draft-text').textContent = `Draft from ${niceTime(draft.savedAt)} restored.`; $('#draft-discard').textContent = 'Discard'; b.hidden = false; }
  else b.hidden = true;
}
function prefillWeight() {
  const hint = $('#wt-prefill');
  if (draft.weight) { if (!draft.weightPrefilled) hint.textContent = ''; return; }
  // only into a blank form, and never on the date of the session saved most recently
  // (that would just echo back the weight you entered a moment ago)
  const noDraft = !draft.editId && !Object.keys(draft.reads).length;
  const newest = state.cache.find(e => e.id === state.ui.lastSaved) ||
    state.cache.reduce((a, e) => (!a || (e.logged_at || '') >= (a.logged_at || '') ? e : a), null);
  const same = noDraft && !(newest && newest.date === draft.date)
    ? state.cache.filter(e => e.date === draft.date && e.weight_lb != null) : [];
  if (same.length) {
    draft.weight = fmt(wtDisp(same[same.length - 1].weight_lb), 1); draft.weightPrefilled = true;
    $('#m-weight').value = draft.weight; hint.textContent = 'from the sheet, same date';
  } else hint.textContent = '';
}
function loadDraftIntoForm() {
  $('#m-date').value = draft.date; $('#m-weight').value = draft.weight || '';
  $('#wt-unit').textContent = state.cfg.wt;
  syncInputs(); SITES.forEach(updateSite); prefillWeight(); banner(); applyMode();
}
export function clearForm() {
  draft = emptyDraft(); localStorage.removeItem(LS.draft);
  $('#wt-prefill').textContent = '';
  loadDraftIntoForm(); setStatus('');
}

/* ---------- save and summary ---------- */
function collect() {
  const old = draft.editId ? state.cache.find(x => x.id === draft.editId) : null;
  const e = { id: draft.editId || uuid(), logged_at: new Date().toISOString(), date: draft.date || todayISO(), note: old ? old.note || '' : draft.note || '' };
  const w = num(draft.weight);
  e.weight_lb = w == null ? null : Math.round(wtFrom(w) * 100) / 100;
  let n = 0;
  SITES.forEach(s => keysOf(s).forEach(k => {
    const r = reads(k);
    e[k] = r.mean == null ? null : Math.round(fromDisp(r.mean) * 100) / 100;
    if (r.raw) { e[`${k}_reads`] = r.raw + (state.cfg.len === 'in' ? ' in' : ''); n++; }
  }));
  return { entry: e, n };
}

export function saveSession() {
  const { entry, n } = collect();
  if (!n && entry.weight_lb == null) { setStatus('Nothing entered yet.', 'warn'); if (stepOpen) closeStep(); return; }
  const last = lastBefore(entry.date, entry.id);
  upsertLocal(entry);
  state.ui.lastSaved = entry.id; saveUi();
  if (stepOpen) closeStep();
  draft = emptyDraft(); localStorage.removeItem(LS.draft); loadDraftIntoForm();
  setStatus(`Saved ${niceDate(entry.date)} (${n} site reads).`, 'ok');
  showSummary(entry, last);
  emit('change');
  flush();
}

function showSummary(e, last) {
  summaryId = e.id;
  const rows = [['Weight', e.weight_lb == null ? null : wtDisp(e.weight_lb), last && last.weight_lb != null ? wtDisp(last.weight_lb) : null, state.cfg.wt, false]];
  SITES.forEach(s => keysOf(s).forEach(k => {
    const v = e[k] == null ? null : toDisp(e[k]), l = last && last[k] != null ? toDisp(last[k]) : null;
    rows.push([s.paired ? `${s.name} ${k.slice(-1).toUpperCase()}` : s.name, v, l, lenU(), v != null && l != null && Math.abs(fromDisp(v - l)) > CHECK_CM]);
  }));
  $('#sum-title').textContent = `Session ${niceDate(e.date)}`;
  $('#sum-sub').textContent = last ? `compared with ${niceDate(last.date)}` : 'first session, nothing to compare yet';
  $('#sum-table').innerHTML = `<thead><tr><th>Site</th><th>This</th><th>Last</th><th>Δ</th></tr></thead><tbody>` + rows.map(([name, v, l, u, chk]) => {
    const d = v != null && l != null ? v - l : null;
    const noise = u === state.cfg.wt ? 0 : toDisp(NOISE_CM);
    const dcls = d == null ? '' : Math.abs(d) < noise ? 'flat' : '';
    return `<tr class="${chk ? 'chk' : ''}"><td>${name}${chk ? ' <span class="tag">check</span>' : ''}</td><td>${v == null ? '–' : fmt(v)}</td><td class="muted">${l == null ? '–' : fmt(l)}</td><td class="${dcls}">${d == null ? '' : sgn(d)}</td></tr>`;
  }).join('') + '</tbody>';
  $('#summary').hidden = false; document.body.classList.add('locked');
  updateSummarySync();
  $('#sum-done').focus({ preventScroll: true });
}
function updateSummarySync(res) {
  if (!summaryId || $('#summary').hidden) return;
  const el = $('#sum-sync');
  const pending = state.queue.some(o => o.action === 'upsert' && o.entry.id === summaryId);
  let cls = 'pending', t;
  if (!pending) { cls = 'ok'; t = `Saved to sheet ✓ ${niceTime(state.sync.last)}`; }
  else if (!state.cfg.url || !state.cfg.token) t = 'Saved on this phone. Connect a sheet in Settings to sync it.';
  else if (!navigator.onLine) t = 'Saved on this phone. Offline: it will sync when you reconnect.';
  else if (state.syncing) t = 'Saving to sheet…';
  else if (res && res.error) { cls = 'err'; t = `Saved on this phone. Sheet sync failed (${res.error}); it will retry.`; }
  else t = 'Saving to sheet…';
  el.className = `sync-state ${cls}`; el.textContent = t;
}
function closeSummary() { $('#summary').hidden = true; document.body.classList.remove('locked'); summaryId = null; }

function setStatus(msg, cls = '') { const el = $('#m-status'); el.textContent = msg; el.className = 'status ' + cls; }

/* ---------- edit from History ---------- */
export function editSession(id) {
  const e = state.cache.find(x => x.id === id); if (!e) return;
  draft = emptyDraft(); draft.editId = id; draft.date = e.date; draft.note = e.note || '';
  if (e.weight_lb != null) draft.weight = fmt(wtDisp(e.weight_lb), 1);
  SITES.forEach(s => keysOf(s).forEach(k => {
    const rs = String(e[`${k}_reads`] || ''); const inIn = / in$/.test(rs);
    const raw = rs.replace(/ in$/, '').split('/').map(num).filter(v => v != null)
      .map(v => state.cfg.len === 'in' ? (inIn ? v : v / 2.54) : (inIn ? v * 2.54 : v));
    if (raw.length) { draft.reads[`${k}:a`] = fmt(raw[0]); if (raw[1] != null) draft.reads[`${k}:b`] = fmt(raw[1]); }
    else if (e[k] != null) draft.reads[`${k}:a`] = fmt(toDisp(e[k]));
  }));
  persist(); loadDraftIntoForm();
  setStatus('');
}

export function refreshMeasure() {
  // units, marks, or cache changed: re-render guides and references without touching typed values
  $$('#sites .site').forEach(li => { const s = SITES.find(x => x.key === li.dataset.key); li.querySelector('.site-guide').innerHTML = guideHTML(s); });
  $('#wt-unit').textContent = state.cfg.wt;
  SITES.forEach(updateSite);
  if (state.ui.mode === 'step') renderStepSummary();
  prefillWeight();
}

/* ---------- init ---------- */
export function initMeasure() {
  const d = load(LS.draft, null);
  draft = Object.assign(emptyDraft(), d || {});
  draft.restored = hasContent(d);
  buildList();
  loadDraftIntoForm();

  const onInput = e => {
    const i = e.target; if (!i.dataset || !i.dataset.k) return;
    draft.reads[`${i.dataset.k}:${i.dataset.n}`] = i.value;
    if (!i.value) delete draft.reads[`${i.dataset.k}:${i.dataset.n}`];
    persist(); updateSite(SITES.find(s => keysOf(s).includes(i.dataset.k)));
  };
  const onEnter = e => {
    if (e.key !== 'Enter' || !e.target.dataset || !e.target.dataset.k) return;
    e.preventDefault();
    const scope = stepOpen ? $$('#step-body input') : $$('#sites input');
    const i = scope.indexOf(e.target);
    if (i >= 0 && i < scope.length - 1) scope[i + 1].focus();
    else if (stepOpen) stepMove(1);
  };
  ['#sites', '#step'].forEach(sel => { $(sel).addEventListener('input', onInput); $(sel).addEventListener('keydown', onEnter); });
  $('#sites').addEventListener('click', e => {
    const b = e.target.closest('.site-help'); if (!b) return;
    const g = b.closest('.site').querySelector('.site-guide');
    g.hidden = !g.hidden; b.setAttribute('aria-expanded', String(!g.hidden));
  });
  $('#m-date').addEventListener('change', e => { draft.date = e.target.value || todayISO(); if (draft.weightPrefilled) { draft.weight = ''; $('#m-weight').value = ''; draft.weightPrefilled = false; } persist(); prefillWeight(); SITES.forEach(updateSite); });
  $('#m-weight').addEventListener('input', e => { draft.weight = e.target.value; draft.weightPrefilled = false; $('#wt-prefill').textContent = ''; persist(); });
  $('#m-save').addEventListener('click', saveSession);
  $('#m-clear').addEventListener('click', () => { if (!hasContent(draft) || confirm('Clear everything entered in this form?')) clearForm(); });
  $('#draft-discard').addEventListener('click', () => clearForm());
  $('#mode-seg').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; state.ui.mode = b.dataset.mode; saveUi(); applyMode(); });
  $('#step-start').addEventListener('click', () => openStep());
  $('#step-summary').addEventListener('click', e => { const b = e.target.closest('[data-step]'); if (b) openStep(Number(b.dataset.step)); });
  $('#step-close').addEventListener('click', () => closeStep());
  $('#step-back').addEventListener('click', () => stepMove(-1));
  $('#step-next').addEventListener('click', () => stepMove(1));
  window.addEventListener('popstate', () => { if (stepOpen) closeStep(true); });
  // swipe left = next, swipe right = back
  let sx = null, sy = 0;
  $('#step-body').addEventListener('touchstart', e => { const p = e.changedTouches[0]; sx = p.clientX; sy = p.clientY; }, { passive: true });
  $('#step-body').addEventListener('touchend', e => {
    if (sx == null) return; const p = e.changedTouches[0]; const dx = p.clientX - sx, dy = p.clientY - sy; sx = null;
    if (Math.abs(dx) > 60 && Math.abs(dy) < Math.abs(dx) * 0.6) stepMove(dx < 0 ? 1 : -1);
  }, { passive: true });
  $('#sum-done').addEventListener('click', closeSummary);
  $('#summary').addEventListener('click', e => { if (e.target.id === 'summary') closeSummary(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('#summary').hidden) closeSummary(); else if (stepOpen) closeStep(); } });
  on('sync', updateSummarySync);
}

export const startSession = () => { state.ui.mode = 'step'; saveUi(); applyMode(); openStep(); };
