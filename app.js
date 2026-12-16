/* Body Tape: monthly tape-measurement log, private Google Sheet backend, offline-first. */
'use strict';

const APP_VERSION = '1.0.0';
const LS = { cfg: 'bt.cfg', cache: 'bt.cache', queue: 'bt.queue', draft: 'bt.draft', marks: 'bt.marks' };

/* ---------- measurement sites (the protocol) ---------- */
const SITES = [
  { key: 'neck', name: 'Neck', paired: false, fig: 'neck',
    landmark: 'Just below the larynx (Adam\'s apple), tape sloping slightly down toward the front. Perpendicular to the long axis of the neck, not level with the floor.',
    posture: 'Head level, eyes forward, shoulders down.' },
  { key: 'chest', name: 'Chest', paired: false, fig: 'chest',
    landmark: 'At nipple level, tape level all the way round, across the widest part of the shoulder blades at the back.',
    posture: 'Lift arms to place the tape, lower them, read at the end of a normal exhale.' },
  { key: 'waist', name: 'Waist', paired: false, fig: 'waist',
    landmark: 'At the umbilicus (navel), tape level. Not the narrowest point: that drifts with posture; the navel does not.',
    posture: 'End of a normal exhale, abdomen relaxed, not pulled in.' },
  { key: 'hip', name: 'Hip', paired: false, fig: 'hip',
    landmark: 'Widest point of the glutes, tape level. Check the level in a side mirror.',
    posture: 'Feet together for this one.' },
  { key: 'bic', name: 'Biceps', paired: true, fig: 'bic', mark: 'bic',
    landmark: 'Midpoint between the acromion (bony tip of the shoulder) and the olecranon (point of the elbow). Pen-mark the midpoint each session.',
    posture: 'Arm hanging, relaxed, palm forward. Never flexed, never the largest value.' },
  { key: 'fore', name: 'Forearm', paired: true, fig: 'fore', mark: 'fore',
    landmark: 'Widest point, about 3 to 5 cm below the elbow crease. Use the same distance every time.',
    posture: 'Arm hanging, relaxed, palm forward.' },
  { key: 'thigh', name: 'Thigh', paired: true, fig: 'thigh', mark: 'thigh',
    landmark: 'Fixed distance above the top edge of the kneecap, measured with a ruler and pen-marked. Tape level round the thigh, not angled.',
    posture: 'Standing, weight even on both feet, leg relaxed.' },
  { key: 'calf', name: 'Calf', paired: true, fig: 'calf', mark: 'calf',
    landmark: 'Widest point of the calf. Find it once, record its height from the floor, reuse that height.',
    posture: 'Standing, weight even, heel down.' },
];
const SIDES = [['r', 'R'], ['l', 'L']];
const VALUE_KEYS = SITES.flatMap(s => s.paired ? SIDES.map(([sd]) => `${s.key}_${sd}`) : [s.key]);
const MARK_DEFAULT = { bic_r: '', bic_l: '', fore: '', thigh: '15', calf: '' };

/* Arun's three 2026 sessions under the old protocol (largest-value method). Kept as reference rows. */
const SEED = [
  { id: 'seed-2026-07-16', date: '2026-07-16', weight_lb: 157.9, neck: 37.9, chest: 95.2, waist: 80.8, hip: 91.3, bic_r: 34, bic_l: 33.1, fore_r: 29.1, fore_l: 28, thigh_r: 51.6, thigh_l: 54.2, calf_r: 37.5, calf_l: 37.5, note: 'old protocol' },
  { id: 'seed-2026-09-27', date: '2026-09-27', weight_lb: 153.8, neck: 37, chest: 93.5, waist: 79.3, hip: 90.2, bic_r: 31.5, bic_l: 30, fore_r: 27.8, fore_l: 26.9, thigh_r: 50.5, thigh_l: 52.5, calf_r: 36.9, calf_l: 36.9, note: 'old protocol' },
  { id: 'seed-2026-10-23', date: '2026-10-23', weight_lb: 155.4, neck: 38.1, chest: 93.5, waist: 78.2, hip: 90.7, bic_r: 31.4, bic_l: 30.1, fore_r: 28.1, fore_l: 27.3, thigh_r: 51, thigh_l: 52.5, calf_r: 38.2, calf_l: 38.3, note: 'old protocol' },
];

/* ---------- storage ---------- */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const load = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } };

let cfg = Object.assign({ url: '', token: '', len: 'cm', wt: 'lb', height: 175.3 }, load(LS.cfg, {}));
let cache = load(LS.cache, []);          // [{id,date,weight_lb,neck,...}]
let queue = load(LS.queue, []);          // [{action:'upsert',entry}|{action:'delete',id}]
let marks = Object.assign({}, MARK_DEFAULT, load(LS.marks, {}));
let range = 12;
let baselineId = '';

const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now() + '-' + Math.random().toString(16).slice(2));
const todayISO = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const fmt = (v, n = 1) => (v === null || v === undefined || isNaN(v)) ? '' : Number(v).toFixed(n);
const toDisp = (cm) => cfg.len === 'in' ? cm / 2.54 : cm;
const fromDisp = (v) => cfg.len === 'in' ? v * 2.54 : v;
const wtDisp = (lb) => cfg.wt === 'kg' ? lb * 0.45359237 : lb;
const wtFrom = (v) => cfg.wt === 'kg' ? v / 0.45359237 : v;
const lenU = () => cfg.len;
const sorted = () => cache.slice().sort((a, b) => (a.date > b.date ? 1 : a.date < b.date ? -1 : 0));

/* ---------- derived metrics ---------- */
function derived(e) {
  const h = Number(cfg.height) || 0;
  const out = {};
  if (e.waist && e.hip) out.whr = e.waist / e.hip;
  if (e.waist && h) out.whtr = e.waist / h;
  if (e.waist && e.neck && h && e.waist > e.neck) {
    out.navy = 495 / (1.0324 - 0.19077 * Math.log10(e.waist - e.neck) + 0.15456 * Math.log10(h)) - 450;
  }
  SITES.filter(s => s.paired).forEach(s => {
    const r = e[`${s.key}_r`], l = e[`${s.key}_l`];
    if (r != null && l != null) out[`${s.key}_d`] = r - l;
  });
  return out;
}

/* ---------- network ---------- */
async function call(action, payload = {}) {
  if (!cfg.url || !cfg.token) throw new Error('not_configured');
  const res = await fetch(cfg.url, {
    method: 'POST', redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },  // text/plain avoids a CORS preflight that Apps Script cannot answer
    body: JSON.stringify(Object.assign({ token: cfg.token, action }, payload)),
  });
  const j = await res.json();
  if (!j.ok) throw new Error(j.error || 'server_error');
  return j;
}

let syncing = false;
async function flush() {
  if (syncing || !queue.length || !navigator.onLine) { pill(); return; }
  syncing = true; pill();
  try {
    while (queue.length) {
      const op = queue[0];
      if (op.action === 'upsert') await call('upsert', { entry: op.entry });
      else await call('delete', { id: op.id });
      queue.shift(); save(LS.queue, queue);
    }
    setStatus($('#m-status'), 'All sessions synced to the sheet.', 'ok');
  } catch (err) {
    if (err.message === 'not_configured') setStatus($('#m-status'), `${queue.length} session(s) waiting: add the sheet URL and token in Settings.`, 'warn');
    else setStatus($('#m-status'), `Sync failed (${err.message}); will retry.`, 'warn');
  } finally { syncing = false; pill(); renderHistory(); }
}

async function pull() {
  const j = await call('list');
  const byId = new Map(cache.map(e => [e.id, e]));
  j.rows.forEach(r => {
    const e = { id: r.id, date: String(r.date).slice(0, 10), logged_at: r.logged_at, note: r.note || '' };
    e.weight_lb = r.weight_lb === undefined ? null : Number(r.weight_lb);
    VALUE_KEYS.forEach(k => { e[k] = r[k] === undefined || r[k] === '' ? null : Number(r[k]); });
    VALUE_KEYS.forEach(k => { if (r[`${k}_reads`]) e[`${k}_reads`] = r[`${k}_reads`]; });
    byId.set(e.id, e);
  });
  // keep local rows that have not reached the sheet yet
  const pendingIds = new Set(queue.filter(o => o.action === 'upsert').map(o => o.entry.id));
  cache = Array.from(byId.values()).filter(e => !queue.some(o => o.action === 'delete' && o.id === e.id) || pendingIds.has(e.id));
  save(LS.cache, cache);
  renderAll();
}

function pill() {
  const p = $('#sync-pill');
  if (!navigator.onLine) { p.textContent = 'offline'; p.className = 'pill'; return; }
  if (!cfg.url) { p.textContent = 'not connected'; p.className = 'pill warn'; return; }
  if (syncing) { p.textContent = 'syncing'; p.className = 'pill'; return; }
  if (queue.length) { p.textContent = `${queue.length} pending`; p.className = 'pill warn'; return; }
  p.textContent = 'synced'; p.className = 'pill ok';
}

function setStatus(el, msg, cls = '') { el.textContent = msg; el.className = 'status ' + cls; }

/* ---------- measure form ---------- */
function markText(site) {
  if (!site.mark) return '';
  if (site.mark === 'bic') {
    const r = marks.bic_r, l = marks.bic_l;
    return (r || l) ? `Your mark: midpoint of ${r || '?'} cm (R) / ${l || '?'} cm (L), i.e. ${r ? fmt(r / 2) : '?'} / ${l ? fmt(l / 2) : '?'} cm from the acromion.` : 'Set your acromion-to-olecranon length in Guide > Your marks.';
  }
  if (site.mark === 'fore') return marks.fore ? `Your mark: ${marks.fore} cm below the elbow crease.` : 'Set your forearm offset in Guide > Your marks.';
  if (site.mark === 'thigh') return marks.thigh ? `Your mark: ${marks.thigh} cm above the top of the kneecap.` : 'Set your thigh offset in Guide > Your marks.';
  if (site.mark === 'calf') return marks.calf ? `Your mark: ${marks.calf} cm above the floor.` : 'Set your calf height in Guide > Your marks.';
  return '';
}

function buildForm() {
  const ol = $('#sites'); ol.innerHTML = '';
  SITES.forEach((s, i) => {
    const li = document.createElement('li'); li.className = 'site'; li.dataset.key = s.key;
    const rows = (s.paired ? SIDES : [['', '']]).map(([sd, lab]) => `
      <div class="pair" data-side="${sd}">
        <span class="lbl ${sd}">${lab || '&nbsp;'}</span>
        <input type="number" step="0.1" inputmode="decimal" placeholder="read 1" aria-label="${s.name} ${lab} read 1" data-k="${s.key}${sd ? '_' + sd : ''}" data-n="a">
        <input type="number" step="0.1" inputmode="decimal" placeholder="read 2" aria-label="${s.name} ${lab} read 2" data-k="${s.key}${sd ? '_' + sd : ''}" data-n="b">
      </div>`).join('');
    li.innerHTML = `
      <div class="site-head">
        <span class="num">${i + 1}</span><span class="site-name">${s.name}</span>
        <span class="site-mean" data-mean></span>
        <button class="site-help" type="button" aria-expanded="false">how</button>
      </div>
      <div class="site-body">${rows}<div class="site-flag" data-flag hidden></div></div>
      <div class="site-guide" hidden><b>Landmark</b>${s.landmark}<div class="posture">${s.posture}</div><div class="mark">${markText(s)}</div></div>`;
    ol.appendChild(li);
  });
  ol.addEventListener('input', onRead);
  ol.addEventListener('click', e => {
    const b = e.target.closest('.site-help'); if (!b) return;
    const g = b.closest('.site').querySelector('.site-guide');
    g.hidden = !g.hidden; b.setAttribute('aria-expanded', String(!g.hidden));
  });
  restoreDraft();
}

function readsFor(li, k) {
  const a = parseFloat(li.querySelector(`input[data-k="${k}"][data-n="a"]`).value);
  const b = parseFloat(li.querySelector(`input[data-k="${k}"][data-n="b"]`).value);
  const vals = [a, b].filter(v => !isNaN(v));
  if (!vals.length) return { mean: null, spread: 0, raw: '' };
  const mean = vals.reduce((x, y) => x + y, 0) / vals.length;
  return { mean, spread: vals.length === 2 ? Math.abs(a - b) : 0, raw: vals.map(v => fmt(v)).join('/') };
}

function onRead(e) {
  const li = e.target.closest('.site'); if (!li) return;
  const s = SITES.find(x => x.key === li.dataset.key);
  const keys = s.paired ? SIDES.map(([sd]) => `${s.key}_${sd}`) : [s.key];
  const parts = [], flags = [];
  keys.forEach(k => {
    const r = readsFor(li, k);
    if (r.mean != null) parts.push((s.paired ? k.slice(-1).toUpperCase() + ' ' : '') + fmt(r.mean));
    if (r.spread > fromDisp(0.5) + 1e-9) flags.push(`${s.paired ? k.slice(-1).toUpperCase() + ': ' : ''}reads differ by ${fmt(r.spread)} ${lenU()}, take a third`);
  });
  li.querySelector('[data-mean]').textContent = parts.join(' · ');
  const f = li.querySelector('[data-flag]'); f.textContent = flags.join('; '); f.hidden = !flags.length;
  saveDraft();
}

function collect() {
  const e = { id: uuid(), logged_at: new Date().toISOString(), date: $('#m-date').value || todayISO(), note: '' };
  const w = parseFloat($('#m-weight').value);
  e.weight_lb = isNaN(w) ? null : Math.round(wtFrom(w) * 100) / 100;
  let n = 0;
  $$('#sites .site').forEach(li => {
    const s = SITES.find(x => x.key === li.dataset.key);
    (s.paired ? SIDES.map(([sd]) => `${s.key}_${sd}`) : [s.key]).forEach(k => {
      const r = readsFor(li, k);
      e[k] = r.mean == null ? null : Math.round(fromDisp(r.mean) * 100) / 100;
      if (r.raw) { e[`${k}_reads`] = r.raw + (cfg.len === 'in' ? ' in' : ''); n++; }
    });
  });
  return { entry: e, n };
}

function saveDraft() {
  const d = { date: $('#m-date').value, weight: $('#m-weight').value, reads: {} };
  $$('#sites input').forEach(i => { if (i.value) d.reads[`${i.dataset.k}:${i.dataset.n}`] = i.value; });
  save(LS.draft, d);
}
function restoreDraft() {
  const d = load(LS.draft, null);
  $('#m-date').value = (d && d.date) || todayISO();
  if (d) {
    $('#m-weight').value = d.weight || '';
    Object.entries(d.reads || {}).forEach(([kk, v]) => {
      const [k, n] = kk.split(':'); const i = $(`#sites input[data-k="${k}"][data-n="${n}"]`); if (i) i.value = v;
    });
    $$('#sites .site').forEach(li => onRead({ target: li.querySelector('input') }));
  }
}
function clearForm() {
  $$('#sites input').forEach(i => { i.value = ''; });
  $('#m-weight').value = ''; $('#m-date').value = todayISO();
  $$('#sites [data-mean]').forEach(x => { x.textContent = ''; });
  $$('#sites [data-flag]').forEach(x => { x.hidden = true; });
  localStorage.removeItem(LS.draft);
}

function enqueue(op) { queue.push(op); save(LS.queue, queue); }

function saveSession() {
  const { entry, n } = collect();
  if (!n && entry.weight_lb == null) { setStatus($('#m-status'), 'Nothing entered yet.', 'warn'); return; }
  cache.push(entry); save(LS.cache, cache);
  enqueue({ action: 'upsert', entry });
  clearForm();
  setStatus($('#m-status'), `Saved ${entry.date} (${n} site reads). Syncing…`, 'ok');
  renderAll(); flush();
}

/* ---------- trends ---------- */
const SERIES = {
  weight_lb: { name: 'Weight', unit: () => cfg.wt, conv: wtDisp, dec: 1 },
  waist: { name: 'Waist', unit: lenU, conv: toDisp, dec: 1 },
  hip: { name: 'Hip', unit: lenU, conv: toDisp, dec: 1 },
  chest: { name: 'Chest', unit: lenU, conv: toDisp, dec: 1 },
  neck: { name: 'Neck', unit: lenU, conv: toDisp, dec: 1 },
  whr: { name: 'Waist-to-hip ratio', unit: () => '', conv: v => v, dec: 3, ref: 0.90, refLabel: 'risk threshold 0.90' },
  whtr: { name: 'Waist-to-height ratio', unit: () => '', conv: v => v, dec: 3, ref: 0.50, refLabel: 'risk threshold 0.50' },
  navy: { name: 'Navy body-fat estimate', unit: () => '%', conv: v => v, dec: 1 },
};

function inRange(rows) {
  if (!range) return rows;
  const cut = new Date(); cut.setMonth(cut.getMonth() - range);
  const c = cut.toISOString().slice(0, 10);
  return rows.filter(r => r.date >= c);
}

function renderTrends() {
  const rows = sorted().map(e => Object.assign({}, e, derived(e)));
  const sel = $('#baseline-sel');
  const prev = sel.value || baselineId;
  sel.innerHTML = rows.map(r => `<option value="${r.id}">${r.date}</option>`).join('');
  if (rows.some(r => r.id === prev)) sel.value = prev; else sel.value = rows.length ? rows[0].id : '';
  baselineId = sel.value;
  const base = rows.find(r => r.id === baselineId) || null;
  const latest = rows[rows.length - 1] || null;
  const vis = inRange(rows);

  // tiles
  const tiles = [];
  const tile = (k, label, v, bv, unit, dec, invertGood) => {
    if (v == null || isNaN(v)) return;
    let d = '';
    if (bv != null && !isNaN(bv)) {
      const diff = v - bv;
      // invertGood: growth is good (biceps). 'asym': closer to zero is good.
      let cls = 'flat';
      if (Math.abs(diff) >= (dec >= 3 ? 0.005 : 0.5)) {
        if (invertGood === 'asym') cls = Math.abs(v) < Math.abs(bv) ? 'down' : 'up';
        else cls = (diff < 0) === !invertGood ? 'down' : 'up';
      }
      d = `<div class="d ${cls}">${diff >= 0 ? '+' : ''}${fmt(diff, dec)} vs baseline</div>`;
    }
    tiles.push(`<div class="tile"><div class="k">${label}</div><div class="v">${fmt(v, dec)}<small> ${unit}</small></div>${d}</div>`);
  };
  if (latest) {
    tile('weight', 'Weight', latest.weight_lb == null ? null : wtDisp(latest.weight_lb), base && base.weight_lb != null ? wtDisp(base.weight_lb) : null, cfg.wt, 1);
    tile('waist', 'Waist', latest.waist == null ? null : toDisp(latest.waist), base && base.waist != null ? toDisp(base.waist) : null, lenU(), 1);
    tile('whtr', 'Waist-to-height', latest.whtr, base ? base.whtr : null, '', 3);
    tile('navy', 'Navy body fat', latest.navy, base ? base.navy : null, '%', 1);
    tile('thigh_d', 'Thigh R minus L', latest.thigh_d == null ? null : toDisp(latest.thigh_d), base && base.thigh_d != null ? toDisp(base.thigh_d) : null, lenU(), 1, 'asym');
    tile('bic', 'Biceps R', latest.bic_r == null ? null : toDisp(latest.bic_r), base && base.bic_r != null ? toDisp(base.bic_r) : null, lenU(), 1, true);
  }
  $('#tiles').innerHTML = tiles.join('') || '<div class="empty">No sessions yet. Save one on the Measure tab, or import the 2026 sessions from Settings.</div>';

  // charts
  const ch = $('#charts'); ch.innerHTML = '';
  if (vis.length < 1) return;
  ['weight_lb', 'waist', 'hip', 'chest', 'neck'].forEach(k => {
    const S = SERIES[k];
    const pts = vis.filter(r => r[k] != null).map(r => ({ x: r.date, y: S.conv(r[k]) }));
    if (!pts.length) return;
    const bandAt = base && base[k] != null ? S.conv(base[k]) : null;
    ch.appendChild(chartCard(`${S.name}`, S.unit(), [{ pts, color: 'var(--accent)', name: S.name }], { band: bandAt, bandHalf: k === 'weight_lb' ? null : toDisp(0.5), dec: S.dec }));
  });
  SITES.filter(s => s.paired).forEach(s => {
    const series = SIDES.map(([sd, lab]) => ({
      name: lab === 'R' ? 'Right' : 'Left', color: sd === 'r' ? 'var(--right)' : 'var(--left)',
      pts: vis.filter(r => r[`${s.key}_${sd}`] != null).map(r => ({ x: r.date, y: toDisp(r[`${s.key}_${sd}`]) })),
    })).filter(x => x.pts.length);
    if (!series.length) return;
    ch.appendChild(chartCard(`${s.name} right vs left`, lenU(), series, { dec: 1 }));
  });
  // asymmetry
  const asym = SITES.filter(s => s.paired).map((s, i) => ({
    name: s.name, color: ['var(--s4)', 'var(--s2)', 'var(--left)', 'var(--muted)'][i],
    pts: vis.filter(r => r[`${s.key}_d`] != null).map(r => ({ x: r.date, y: toDisp(r[`${s.key}_d`]) })),
  })).filter(x => x.pts.length);
  if (asym.length) ch.appendChild(chartCard('Asymmetry, right minus left', lenU(), asym, { zero: true, dec: 1 }));
  // ratios
  ['whr', 'whtr', 'navy'].forEach(k => {
    const S = SERIES[k];
    const pts = vis.filter(r => r[k] != null && !isNaN(r[k])).map(r => ({ x: r.date, y: r[k] }));
    if (!pts.length) return;
    ch.appendChild(chartCard(S.name, S.unit(), [{ pts, color: 'var(--accent)', name: S.name }], { ref: S.ref, refLabel: S.refLabel, dec: S.dec }));
  });
}

function chartCard(title, unit, series, opt = {}) {
  const W = 680, H = 220, L = 46, R = 12, T = 14, B = 34;
  const all = series.flatMap(s => s.pts);
  const xs = Array.from(new Set(all.map(p => p.x))).sort();
  const t0 = new Date(xs[0]).getTime(), t1 = new Date(xs[xs.length - 1]).getTime();
  const span = Math.max(t1 - t0, 86400000 * 30);
  const X = d => L + ((new Date(d).getTime() - t0) / span) * (W - L - R);
  let ys = all.map(p => p.y);
  if (opt.band != null) ys.push(opt.band - (opt.bandHalf || 0), opt.band + (opt.bandHalf || 0));
  if (opt.ref != null) ys.push(opt.ref);
  if (opt.zero) ys.push(0);
  let lo = Math.min(...ys), hi = Math.max(...ys);
  const pad = Math.max((hi - lo) * 0.15, opt.dec >= 3 ? 0.01 : 0.6); lo -= pad; hi += pad;
  const Y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const ticks = 4; let g = '';
  for (let i = 0; i <= ticks; i++) {
    const v = lo + (hi - lo) * i / ticks, y = Y(v);
    g += `<line class="ax" x1="${L}" x2="${W - R}" y1="${y}" y2="${y}"/><text class="tick" x="${L - 6}" y="${y + 4}" text-anchor="end">${fmt(v, opt.dec >= 3 ? 2 : 1)}</text>`;
  }
  // x labels: first, last, and up to 3 between
  const lab = xs.length <= 5 ? xs : [0, 0.25, 0.5, 0.75, 1].map(f => xs[Math.round(f * (xs.length - 1))]);
  const labs = Array.from(new Set(lab));
  labs.forEach((d, i) => { const anc = i === 0 ? 'start' : i === labs.length - 1 ? 'end' : 'middle'; g += `<text class="tick" x="${X(d)}" y="${H - 10}" text-anchor="${anc}">${d.slice(2)}</text>`; });
  let body = '';
  if (opt.band != null) {
    const h = opt.bandHalf || 0;
    body += `<rect class="band" x="${L}" y="${Y(opt.band + h)}" width="${W - L - R}" height="${Math.max(Y(opt.band - h) - Y(opt.band + h), 1)}"/>`;
    body += `<line class="ref" x1="${L}" x2="${W - R}" y1="${Y(opt.band)}" y2="${Y(opt.band)}"/><text class="tt" x="${W - R}" y="${Y(opt.band) - 4}" text-anchor="end">baseline ${fmt(opt.band, opt.dec)}</text>`;
  }
  if (opt.ref != null) body += `<line class="ref" x1="${L}" x2="${W - R}" y1="${Y(opt.ref)}" y2="${Y(opt.ref)}"/><text class="tt" x="${W - R}" y="${Y(opt.ref) - 4}" text-anchor="end">${opt.refLabel || ''}</text>`;
  if (opt.zero) body += `<line class="ref" x1="${L}" x2="${W - R}" y1="${Y(0)}" y2="${Y(0)}"/>`;
  series.forEach(s => {
    const d = s.pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join(' ');
    body += `<path class="ln" d="${d}" stroke="${s.color}"/>`;
    s.pts.forEach(p => {
      body += `<circle class="pt" cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="4" fill="var(--panel)" stroke="${s.color}"><title>${s.name} ${p.x}: ${fmt(p.y, opt.dec)} ${unit}</title></circle>`;
    });
    if (s.pts.length) {
      const p = s.pts[s.pts.length - 1];
      body += `<text class="tt" x="${Math.min(X(p.x) + 6, W - R - 30)}" y="${Y(p.y) - 7}" fill="${s.color}">${fmt(p.y, opt.dec)}</text>`;
    }
  });
  const div = document.createElement('div'); div.className = 'chart';
  const legend = series.length > 1 ? `<div class="legend">${series.map(s => `<span><i style="background:${s.color}"></i>${s.name}</span>`).join('')}</div>` : '';
  div.innerHTML = `<h3>${title}<small>${unit}</small></h3><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${title}">${g}${body}</svg>${legend}`;
  return div;
}

/* ---------- history ---------- */
function renderHistory() {
  const rows = sorted().reverse();
  $('#hist-count').textContent = `${rows.length} session(s)` + (queue.length ? `, ${queue.length} pending sync` : '');
  const cols = [['date', 'Date'], ['weight_lb', `Wt (${cfg.wt})`], ['neck', 'Neck'], ['chest', 'Chest'], ['waist', 'Waist'], ['hip', 'Hip'], ['bic_r', 'Bic R'], ['bic_l', 'Bic L'], ['fore_r', 'Fore R'], ['fore_l', 'Fore L'], ['thigh_r', 'Thigh R'], ['thigh_l', 'Thigh L'], ['calf_r', 'Calf R'], ['calf_l', 'Calf L']];
  const pend = new Set(queue.filter(o => o.action === 'upsert').map(o => o.entry.id));
  const t = $('#hist-table');
  t.innerHTML = `<thead><tr>${cols.map(c => `<th>${c[1]}</th>`).join('')}<th></th></tr></thead><tbody>` +
    rows.map(r => `<tr class="${pend.has(r.id) ? 'pending' : ''}" data-id="${r.id}">` + cols.map(([k]) => {
      let v = r[k];
      if (k === 'date') return `<td>${v}${r.note ? ` <small>${r.note}</small>` : ''}</td>`;
      if (v == null) return '<td></td>';
      v = k === 'weight_lb' ? wtDisp(v) : toDisp(v);
      return `<td>${fmt(v, 1)}</td>`;
    }).join('') + `<td><button class="act" data-edit="${r.id}">edit</button><button class="act del" data-del="${r.id}">delete</button></td></tr>`).join('') + '</tbody>';
  if (!rows.length) t.innerHTML = '<tbody><tr><td class="empty">No sessions yet.</td></tr></tbody>';
}

function editRow(id) {
  const e = cache.find(x => x.id === id); if (!e) return;
  clearForm();
  $('#m-date').value = e.date;
  if (e.weight_lb != null) $('#m-weight').value = fmt(wtDisp(e.weight_lb), 1);
  VALUE_KEYS.forEach(k => {
    const raw = (e[`${k}_reads`] || '').replace(/ in$/, '').split('/').filter(Boolean);
    const a = $(`#sites input[data-k="${k}"][data-n="a"]`), b = $(`#sites input[data-k="${k}"][data-n="b"]`);
    if (raw.length) { a.value = raw[0]; b.value = raw[1] || ''; }
    else if (e[k] != null) { a.value = fmt(toDisp(e[k]), 1); b.value = ''; }
  });
  $$('#sites .site').forEach(li => onRead({ target: li.querySelector('input') }));
  // editing replaces the row: remove old, the save creates a fresh id
  cache = cache.filter(x => x.id !== id); save(LS.cache, cache);
  queue = queue.filter(o => !(o.action === 'upsert' && o.entry.id === id)); enqueue({ action: 'delete', id });
  go('measure'); setStatus($('#m-status'), `Editing ${e.date}. Save to store the corrected session.`, 'warn');
  renderAll();
}
function deleteRow(id) {
  const e = cache.find(x => x.id === id); if (!e) return;
  if (!confirm(`Delete the ${e.date} session?`)) return;
  cache = cache.filter(x => x.id !== id); save(LS.cache, cache);
  queue = queue.filter(o => !(o.action === 'upsert' && o.entry.id === id)); enqueue({ action: 'delete', id });
  renderAll(); flush();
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

/* ---------- guide ---------- */
const FIG = {
  neck: 'M110 64 H140', chest: 'M82 128 H168', waist: 'M76 196 H174', hip: 'M78 236 H172',
  bic: 'M52 156 L68 152 M182 152 L198 156', fore: 'M46 222 L58 220 M192 220 L204 222',
  thigh: 'M84 316 H124 M126 316 H166', calf: 'M88 396 H118 M132 396 H162',
};
const FIG_NUM = { neck: [160, 64], chest: [186, 128], waist: [192, 196], hip: [190, 236], bic: [34, 150], fore: [26, 222], thigh: [60, 316], calf: [60, 396] };
function buildGuide() {
  const tapes = SITES.map(s => `<path class="fig-tape" data-fig="${s.fig}" d="${FIG[s.fig]}"/>`).join('');
  const nums = SITES.map((s, i) => `<g class="fig-num" data-fig="${s.fig}"><circle cx="${FIG_NUM[s.fig][0]}" cy="${FIG_NUM[s.fig][1]}" r="9"/><text x="${FIG_NUM[s.fig][0]}" y="${FIG_NUM[s.fig][1] + 4}">${i + 1}</text></g>`).join('');
  $('#guide-figure').innerHTML = `<svg viewBox="0 0 250 470" role="img" aria-label="Standing body with eight numbered measurement sites">
    <g class="fig-outline"><ellipse cx="125" cy="34" rx="19" ry="24"/><path d="M116 57 V70 M134 57 V70"/>
    <path d="M116 70 C96 76 84 86 78 104 L68 180 C66 196 70 212 78 220 L80 300 C80 320 82 340 86 352 L90 438 L116 438 L120 352 L124 300 L126 300 L130 352 L134 438 L160 438 L164 352 C168 340 170 320 170 300 L172 220 C180 212 184 196 182 180 L172 104 C166 86 154 76 134 70 Z"/>
    <path d="M78 104 L60 112 C48 130 44 170 42 200 L36 262 L48 266 L62 206 L68 180"/><path d="M172 104 L190 112 C202 130 206 170 208 200 L214 262 L202 266 L188 206 L182 180"/>
    <path d="M90 438 L88 452 H118 L116 438 M134 438 L132 452 H162 L160 438"/></g>${tapes}${nums}
    <text class="fig-cap" x="125" y="466">Stand relaxed, feet hip-width, weight even, arms hanging</text></svg>`;
  $('#guide-list').innerHTML = SITES.map((s, i) => `<li class="gi" data-fig="${s.fig}" tabindex="0"><span class="num">${i + 1}</span><div><div class="t">${s.name}${s.paired ? ' <small>right then left</small>' : ''}</div><div class="l">${s.landmark}</div><div class="p">${s.posture}</div><div class="p" data-mark="${s.key}">${markText(s)}</div></div></li>`).join('');
  const hot = fig => {
    $$('#tab-guide [data-fig]').forEach(el => el.classList.toggle('hot', el.dataset.fig === fig));
  };
  $('#guide-list').addEventListener('click', e => { const li = e.target.closest('.gi'); if (li) hot(li.dataset.fig); });
  $('#guide-figure').addEventListener('click', e => { const el = e.target.closest('[data-fig]'); if (el) hot(el.dataset.fig); });
  // marks
  const map = { 'mark-bic-r': 'bic_r', 'mark-bic-l': 'bic_l', 'mark-fore': 'fore', 'mark-thigh': 'thigh', 'mark-calf': 'calf' };
  Object.entries(map).forEach(([id, k]) => {
    const i = $('#' + id); i.value = marks[k] || '';
    i.addEventListener('change', () => { marks[k] = i.value; save(LS.marks, marks); refreshMarkText(); setStatus($('#marks-status'), 'Marks saved on this device.', 'ok'); });
  });
}
function refreshMarkText() {
  SITES.forEach(s => {
    const t = markText(s);
    const a = $(`#guide-list [data-mark="${s.key}"]`); if (a) a.textContent = t;
    const b = $(`#sites .site[data-key="${s.key}"] .mark`); if (b) b.textContent = t;
  });
}

/* ---------- settings ---------- */
function buildSettings() {
  $('#s-url').value = cfg.url; $('#s-token').value = cfg.token;
  $('#s-len').value = cfg.len; $('#s-wt').value = cfg.wt; $('#s-height').value = cfg.height;
  $('#s-save').addEventListener('click', async () => {
    cfg.url = $('#s-url').value.trim(); cfg.token = $('#s-token').value.trim(); save(LS.cfg, cfg);
    setStatus($('#s-status'), 'Testing…');
    try { await call('ping'); setStatus($('#s-status'), 'Connected. Pulling existing rows…', 'ok'); await pull(); setStatus($('#s-status'), `Connected. ${cache.length} session(s) in the sheet.`, 'ok'); flush(); }
    catch (err) { setStatus($('#s-status'), `Could not connect: ${err.message}`, 'err'); }
    pill();
  });
  ['s-len', 's-wt', 's-height'].forEach(id => $('#' + id).addEventListener('change', () => {
    cfg.len = $('#s-len').value; cfg.wt = $('#s-wt').value; cfg.height = parseFloat($('#s-height').value) || 175.3; save(LS.cfg, cfg);
    $('#wt-unit').textContent = cfg.wt; renderAll();
  }));
  $('#s-seed').addEventListener('click', () => {
    let n = 0;
    SEED.forEach(s => { if (!cache.some(e => e.id === s.id)) { const e = Object.assign({ logged_at: new Date().toISOString() }, s); cache.push(e); enqueue({ action: 'upsert', entry: e }); n++; } });
    save(LS.cache, cache); setStatus($('#d-status'), n ? `Imported ${n} session(s).` : 'Already imported.', 'ok'); renderAll(); flush();
  });
  $('#s-export').addEventListener('click', () => download('bodytape.json', JSON.stringify({ version: APP_VERSION, cfg: { len: cfg.len, wt: cfg.wt, height: cfg.height }, marks, sessions: sorted() }, null, 2), 'application/json'));
  $('#s-import').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const j = JSON.parse(await f.text()); let n = 0;
      (j.sessions || []).forEach(s => { if (s.id && s.date && !cache.some(x => x.id === s.id)) { cache.push(s); enqueue({ action: 'upsert', entry: s }); n++; } });
      if (j.marks) { marks = Object.assign(marks, j.marks); save(LS.marks, marks); }
      save(LS.cache, cache); setStatus($('#d-status'), `Imported ${n} session(s).`, 'ok'); renderAll(); flush();
    } catch { setStatus($('#d-status'), 'Not a valid export file.', 'err'); }
    e.target.value = '';
  });
  $('#s-wipe').addEventListener('click', () => {
    if (!confirm('Clear the local cache? Rows already in the sheet are kept and can be pulled again.')) return;
    cache = []; queue = []; save(LS.cache, cache); save(LS.queue, queue); renderAll(); setStatus($('#d-status'), 'Local cache cleared.', 'ok');
  });
  $('#wt-unit').textContent = cfg.wt;
}

/* ---------- nav ---------- */
function go(tab) {
  $$('.tab').forEach(s => { s.hidden = s.dataset.tab !== tab; });
  $$('#nav button').forEach(b => b.classList.toggle('on', b.dataset.go === tab));
  if (tab === 'trends') renderTrends();
  if (tab === 'history') renderHistory();
  window.scrollTo(0, 0);
}
function renderAll() { renderTrends(); renderHistory(); refreshMarkText(); pill(); }

/* ---------- init ---------- */
function init() {
  buildForm(); buildGuide(); buildSettings();
  $('#nav').addEventListener('click', e => { const b = e.target.closest('button'); if (b) go(b.dataset.go); });
  $('#m-save').addEventListener('click', saveSession);
  $('#m-clear').addEventListener('click', () => { clearForm(); setStatus($('#m-status'), ''); });
  $('#m-date').addEventListener('change', saveDraft); $('#m-weight').addEventListener('input', saveDraft);
  $('#range-seg').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; range = Number(b.dataset.range); $$('#range-seg button').forEach(x => x.classList.toggle('on', x === b)); renderTrends(); });
  $('#baseline-sel').addEventListener('change', e => { baselineId = e.target.value; renderTrends(); });
  $('#hist-table').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.edit) editRow(b.dataset.edit); if (b.dataset.del) deleteRow(b.dataset.del); });
  $('#hist-refresh').addEventListener('click', async () => { try { await pull(); setStatus($('#m-status'), ''); } catch (err) { alert('Pull failed: ' + err.message); } });
  $('#hist-csv').addEventListener('click', exportCSV);
  window.addEventListener('online', flush); window.addEventListener('offline', pill);
  renderAll();
  if (cfg.url && cfg.token && navigator.onLine) { flush(); pull().catch(() => {}); }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
document.addEventListener('DOMContentLoaded', init);
