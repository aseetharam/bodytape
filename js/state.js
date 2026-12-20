/* Body Tape: protocol, local state, units, derived metrics, sheet sync. */

export const APP_VERSION = '2.0.0';
export const LS = { cfg: 'bt.cfg', cache: 'bt.cache', queue: 'bt.queue', draft: 'bt.draft', marks: 'bt.marks', ui: 'bt.ui', sync: 'bt.sync' };

/* ---------- measurement sites (the protocol), top to bottom ---------- */
export const SITES = [
  { key: 'neck', name: 'Neck', paired: false, group: 'trunk',
    landmark: 'Just below the larynx (Adam\'s apple), tape sloping slightly down toward the front. Perpendicular to the long axis of the neck, not level with the floor.',
    posture: 'Head level, eyes forward, shoulders down.' },
  { key: 'chest', name: 'Chest', paired: false, group: 'trunk',
    landmark: 'At nipple level, tape level all the way round, across the widest part of the shoulder blades at the back.',
    posture: 'Lift arms to place the tape, lower them, read at the end of a normal exhale.' },
  { key: 'waist', name: 'Waist', paired: false, group: 'trunk',
    landmark: 'At the umbilicus (navel), tape level. Not the narrowest point: that drifts with posture; the navel does not.',
    posture: 'End of a normal exhale, abdomen relaxed, not pulled in.' },
  { key: 'hip', name: 'Hip', paired: false, group: 'trunk',
    landmark: 'Widest point of the glutes, tape level. Check the level in a side mirror.',
    posture: 'Feet together for this one.' },
  { key: 'uthigh', name: 'Upper thigh', paired: true, group: 'legs', mark: 'uthigh',
    landmark: 'Fixed distance below the gluteal fold (the crease where the buttock meets the thigh), default 8 cm (about 3 to 3.5 in), measured with a ruler and pen-marked. Tape level round the thigh.',
    posture: 'Standing, feet hip-width, weight even, leg relaxed.' },
  { key: 'bic', name: 'Biceps', paired: true, group: 'arms', mark: 'bic',
    landmark: 'Midpoint between the acromion (bony tip of the shoulder) and the olecranon (point of the elbow). Pen-mark the midpoint each session.',
    posture: 'Arm hanging, relaxed, palm forward. Never flexed, never the largest value.' },
  { key: 'fore', name: 'Forearm', paired: true, group: 'arms', mark: 'fore',
    landmark: 'Widest point, about 3 to 5 cm below the elbow crease. Use the same distance every time.',
    posture: 'Arm hanging, relaxed, palm forward.' },
  { key: 'thigh', name: 'Thigh', paired: true, group: 'legs', mark: 'thigh',
    landmark: 'Fixed distance above the top edge of the kneecap, measured with a ruler and pen-marked. Tape level round the thigh, not angled.',
    posture: 'Standing, weight even on both feet, leg relaxed.' },
  { key: 'calf', name: 'Calf', paired: true, group: 'legs', mark: 'calf',
    landmark: 'Widest point of the calf. Find it once, record its height from the floor, reuse that height.',
    posture: 'Standing, weight even, heel down.' },
];
export const SIDES = [['r', 'R'], ['l', 'L']];
export const keysOf = s => s.paired ? SIDES.map(([sd]) => `${s.key}_${sd}`) : [s.key];
export const VALUE_KEYS = SITES.flatMap(keysOf);
export const PAIRED = SITES.filter(s => s.paired);
export const siteOfKey = k => SITES.find(s => keysOf(s).includes(k));
export const labelOfKey = k => { const s = siteOfKey(k); return s.paired ? `${s.name} ${k.slice(-1).toUpperCase()}` : s.name; };

export const MARK_FIELDS = [
  { k: 'bic_r', label: 'Biceps: acromion to olecranon, R (cm)' },
  { k: 'bic_l', label: 'Biceps: acromion to olecranon, L (cm)' },
  { k: 'fore', label: 'Forearm: cm below elbow crease' },
  { k: 'uthigh', label: 'Upper thigh: cm below gluteal fold' },
  { k: 'thigh', label: 'Thigh: cm above top of kneecap' },
  { k: 'calf', label: 'Calf: cm above floor' },
];
const MARK_DEFAULT = { bic_r: '', bic_l: '', fore: '', uthigh: '8', thigh: '15', calf: '' };

/* Arun's three 2026 sessions under the old protocol (largest-value method). Kept as reference rows. */
export const SEED = [
  { id: 'seed-2026-07-16', date: '2026-07-16', weight_lb: 157.9, neck: 37.9, chest: 95.2, waist: 80.8, hip: 91.3, bic_r: 34, bic_l: 33.1, fore_r: 29.1, fore_l: 28, thigh_r: 51.6, thigh_l: 54.2, calf_r: 37.5, calf_l: 37.5, note: 'old protocol' },
  { id: 'seed-2026-09-27', date: '2026-09-27', weight_lb: 153.8, neck: 37, chest: 93.5, waist: 79.3, hip: 90.2, bic_r: 31.5, bic_l: 30, fore_r: 27.8, fore_l: 26.9, thigh_r: 50.5, thigh_l: 52.5, calf_r: 36.9, calf_l: 36.9, note: 'old protocol' },
  { id: 'seed-2026-10-23', date: '2026-10-23', weight_lb: 155.4, neck: 38.1, chest: 93.5, waist: 78.2, hip: 90.7, bic_r: 31.4, bic_l: 30.1, fore_r: 28.1, fore_l: 27.3, thigh_r: 51, thigh_l: 52.5, calf_r: 38.2, calf_l: 38.3, note: 'old protocol' },
];

/* ---------- storage ---------- */
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
export const load = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
export const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } };

export const state = {
  cfg: Object.assign({ url: '', token: '', len: 'cm', wt: 'lb', height: 175.3 }, load(LS.cfg, {})),
  cache: load(LS.cache, []),       // [{id,date,weight_lb,neck,...}]
  queue: load(LS.queue, []),       // [{action:'upsert',entry}|{action:'delete',id}]
  marks: Object.assign({}, MARK_DEFAULT, load(LS.marks, {})),
  ui: Object.assign({ mode: 'list', range: 12, baseline: '', open: { trunk: true, legs: true } }, load(LS.ui, {})),
  sync: load(LS.sync, { last: '', error: '' }),   // last successful sheet round-trip
  syncing: false,
};
export const saveCfg = () => save(LS.cfg, state.cfg);
export const saveCache = () => save(LS.cache, state.cache);
export const saveQueue = () => save(LS.queue, state.queue);
export const saveMarks = () => save(LS.marks, state.marks);
export const saveUi = () => save(LS.ui, state.ui);

/* tiny event bus so modules re-render without importing each other */
const handlers = {};
export const on = (ev, fn) => { (handlers[ev] = handlers[ev] || []).push(fn); };
export const emit = (ev, arg) => (handlers[ev] || []).forEach(fn => fn(arg));

/* ---------- formatting and units ---------- */
export const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now() + '-' + Math.random().toString(16).slice(2));
export const todayISO = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
export const fmt = (v, n = 1) => (v === null || v === undefined || isNaN(v)) ? '' : Number(v).toFixed(n);
export const sgn = (v, n = 1) => (v === null || v === undefined || isNaN(v)) ? '' : (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(v).toFixed(n);
export const toDisp = cm => state.cfg.len === 'in' ? cm / 2.54 : cm;
export const fromDisp = v => state.cfg.len === 'in' ? v * 2.54 : v;
export const wtDisp = lb => state.cfg.wt === 'kg' ? lb * 0.45359237 : lb;
export const wtFrom = v => state.cfg.wt === 'kg' ? v / 0.45359237 : v;
export const lenU = () => state.cfg.len;
export const num = s => { const v = parseFloat(String(s == null ? '' : s).replace(',', '.')); return isNaN(v) ? null : v; };
export const sorted = () => state.cache.slice().sort((a, b) => (a.date > b.date ? 1 : a.date < b.date ? -1 : (a.logged_at || '') > (b.logged_at || '') ? 1 : -1));
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const monthName = i => MON[i];
export const niceDate = iso => { if (!iso) return ''; const [y, m, d] = iso.split('-').map(Number); return `${d} ${MON[m - 1]} ${String(y).slice(2)}`; };
export const niceTime = iso => { if (!iso) return 'never'; const d = new Date(iso); return `${d.getDate()} ${MON[d.getMonth()]}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
export const NOISE_CM = 0.5;      // tape noise
export const CHECK_CM = 2;        // "check this" threshold vs last session

/* ---------- derived metrics ---------- */
export function derived(e) {
  const h = Number(state.cfg.height) || 0;
  const out = {};
  if (e.waist && e.hip) out.whr = e.waist / e.hip;
  if (e.waist && h) out.whtr = e.waist / h;
  if (e.waist && e.neck && h && e.waist > e.neck) {
    out.navy = 495 / (1.0324 - 0.19077 * Math.log10(e.waist - e.neck) + 0.15456 * Math.log10(h)) - 450;
  }
  PAIRED.forEach(s => {
    const r = e[`${s.key}_r`], l = e[`${s.key}_l`];
    if (r != null && l != null) out[`${s.key}_d`] = r - l;
  });
  return out;
}

/* The latest session strictly before a given date (excluding one id), for "last" references. */
export function lastBefore(date, excludeId) {
  const rows = sorted().filter(r => r.id !== excludeId && (!date || r.date < date));
  return rows[rows.length - 1] || null;
}

/* Default baseline: the first session not marked "old protocol", else the first session. */
export function defaultBaseline(rows) {
  const r = rows.find(x => (x.note || '').trim().toLowerCase() !== 'old protocol');
  return (r || rows[0] || {}).id || '';
}

/* ---------- network ---------- */
export async function call(action, payload = {}) {
  const { url, token } = state.cfg;
  if (!url || !token) throw new Error('not_configured');
  const res = await fetch(url, {
    method: 'POST', redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },  // text/plain avoids a CORS preflight that Apps Script cannot answer
    body: JSON.stringify(Object.assign({ token, action }, payload)),
  });
  const j = await res.json();
  if (!j.ok) throw new Error(j.error || 'server_error');
  return j;
}

function markSynced(err) {
  if (err) state.sync.error = err;
  else { state.sync.last = new Date().toISOString(); state.sync.error = ''; }
  save(LS.sync, state.sync);
}

export function enqueue(op) {
  // collapse repeated upserts of the same id; a delete supersedes queued upserts
  const id = op.action === 'upsert' ? op.entry.id : op.id;
  state.queue = state.queue.filter(o => (o.action === 'upsert' ? o.entry.id : o.id) !== id);
  state.queue.push(op); saveQueue();
}

export async function flush() {
  const q = state.queue;
  if (state.syncing || !q.length || !navigator.onLine) { emit('sync'); return { ok: !q.length, pending: q.length }; }
  state.syncing = true; emit('sync');
  let result;
  try {
    while (state.queue.length) {
      const op = state.queue[0];
      if (op.action === 'upsert') await call('upsert', { entry: op.entry });
      else await call('delete', { id: op.id });
      state.queue.shift(); saveQueue();
    }
    markSynced();
    result = { ok: true, pending: 0 };
  } catch (err) {
    if (err.message !== 'not_configured') markSynced(err.message);
    result = { ok: false, pending: state.queue.length, error: err.message };
  } finally { state.syncing = false; }
  emit('sync', result); emit('change');
  return result;
}

export async function pull() {
  const j = await call('list');
  const byId = new Map(state.cache.map(e => [e.id, e]));
  const deleting = new Set(state.queue.filter(o => o.action === 'delete').map(o => o.id));
  const pending = new Set(state.queue.filter(o => o.action === 'upsert').map(o => o.entry.id));
  j.rows.forEach(r => {
    if (deleting.has(r.id) || pending.has(r.id)) return;   // local change not yet on the sheet wins
    const e = { id: r.id, date: String(r.date).slice(0, 10), logged_at: r.logged_at, note: r.note || '' };
    e.weight_lb = r.weight_lb === undefined || r.weight_lb === '' ? null : Number(r.weight_lb);
    VALUE_KEYS.forEach(k => { e[k] = r[k] === undefined || r[k] === '' ? null : Number(r[k]); });
    VALUE_KEYS.forEach(k => { if (r[`${k}_reads`]) e[`${k}_reads`] = String(r[`${k}_reads`]); });
    byId.set(e.id, e);
  });
  const sheetIds = new Set(j.rows.map(r => r.id));
  // rows gone from the sheet are dropped unless they are still waiting to upload
  state.cache = Array.from(byId.values()).filter(e => !deleting.has(e.id) && (sheetIds.has(e.id) || pending.has(e.id)));
  saveCache(); markSynced(); emit('change'); emit('sync');
}

/* Save (insert or replace) a session locally and queue it for the sheet. */
export function upsertLocal(entry) {
  state.cache = state.cache.filter(x => x.id !== entry.id).concat([entry]);
  saveCache(); enqueue({ action: 'upsert', entry });
}
export function deleteLocal(id) {
  state.cache = state.cache.filter(x => x.id !== id); saveCache();
  enqueue({ action: 'delete', id });
}

/* ---------- personal marks text ---------- */
export function markText(site) {
  const m = state.marks;
  switch (site.mark) {
    case 'bic': {
      const r = m.bic_r, l = m.bic_l;
      return (r || l) ? `Your mark: midpoint of ${r || '?'} cm (R) / ${l || '?'} cm (L), i.e. ${r ? fmt(r / 2) : '?'} / ${l ? fmt(l / 2) : '?'} cm from the acromion.` : 'Set your acromion-to-olecranon length in Settings > Marks.';
    }
    case 'fore': return m.fore ? `Your mark: ${m.fore} cm below the elbow crease.` : 'Set your forearm offset in Settings > Marks.';
    case 'uthigh': return m.uthigh ? `Your mark: ${m.uthigh} cm below the gluteal fold.` : 'Set your upper-thigh offset in Settings > Marks.';
    case 'thigh': return m.thigh ? `Your mark: ${m.thigh} cm above the top of the kneecap.` : 'Set your thigh offset in Settings > Marks.';
    case 'calf': return m.calf ? `Your mark: ${m.calf} cm above the floor.` : 'Set your calf height in Settings > Marks.';
    default: return '';
  }
}
