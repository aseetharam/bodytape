/* Trends tab: summary tiles, overview grid, change bars, body heat map, grouped full charts. */
import { state, $, $$, SITES, PAIRED, keysOf, sorted, derived, defaultBaseline, toDisp, wtDisp, lenU, fmt, sgn, esc, niceDate, saveUi, NOISE_CM } from './state.js';
import { lineChart, sparkline, barChart } from './charts.js';
import { heatFigure } from './figure.js';

const RIGHT = 'var(--right)', LEFT = 'var(--left)';
const CAT = ['var(--cat-1)', 'var(--cat-2)', 'var(--cat-3)', 'var(--cat-4)', 'var(--cat-5)'];
const GROUPS = [
  { key: 'trunk', name: 'Trunk', sub: 'neck, chest, waist, hip' },
  { key: 'arms', name: 'Arms', sub: 'biceps, forearm' },
  { key: 'legs', name: 'Legs', sub: 'upper thigh, thigh, calf' },
  { key: 'ratios', name: 'Ratios', sub: 'weight, WHR, WHtR, Navy BF' },
  { key: 'asym', name: 'Asymmetry', sub: 'right minus left' },
];

function inRange(rows) {
  const months = state.ui.range;
  if (!months || !rows.length) return rows;
  const d = new Date(rows[rows.length - 1].date + 'T00:00:00Z');
  d.setUTCMonth(d.getUTCMonth() - months);
  const c = d.toISOString().slice(0, 10);
  return rows.filter(r => r.date >= c);
}

export function initTrends() {
  $('#range-seg').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    state.ui.range = Number(b.dataset.range); saveUi(); renderTrends();
  });
  $('#baseline-sel').addEventListener('change', e => { state.ui.baseline = e.target.value; saveUi(); renderTrends(); });
  $('#tab-trends').addEventListener('click', e => {
    const h = e.target.closest('.group-h');
    if (h) {
      const g = h.closest('.group'); const open = h.getAttribute('aria-expanded') !== 'true';
      h.setAttribute('aria-expanded', String(open)); g.querySelector('.group-body').hidden = !open;
      state.ui.open[g.dataset.group] = open; saveUi(); return;
    }
    const o = e.target.closest('.ov-tile');
    if (o) jumpTo(o.dataset.target, o.dataset.group);
  });
}

function jumpTo(id, group) {
  const g = $(`#tab-trends .group[data-group="${group}"]`);
  if (g && g.querySelector('.group-body').hidden) g.querySelector('.group-h').click();
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
}

export function renderTrends() {
  const rows = sorted().map(e => Object.assign({}, e, derived(e)));
  const root = $('#trends-body');
  $$('#range-seg button').forEach(b => b.classList.toggle('on', Number(b.dataset.range) === state.ui.range));
  const sel = $('#baseline-sel');
  sel.innerHTML = rows.map(r => `<option value="${esc(r.id)}">${niceDate(r.date)}${r.note ? ' · ' + esc(r.note) : ''}</option>`).join('');
  const baseId = rows.some(r => r.id === state.ui.baseline) ? state.ui.baseline : defaultBaseline(rows);
  sel.value = baseId;
  $('#trends-controls').hidden = !rows.length;
  if (!rows.length) {
    root.innerHTML = `<div class="card empty-state"><h3>No sessions yet</h3><p class="hint">Trends appear after your first session.</p>
      <div class="row wrap center"><button class="primary" data-action="start">Start session</button><button class="ghost" data-action="seed">Import 2026 sessions</button></div></div>`;
    return;
  }
  const base = rows.find(r => r.id === baseId) || null;
  const latest = rows[rows.length - 1];
  const vis = inRange(rows);
  const noise = toDisp(NOISE_CM);
  root.innerHTML = '';

  /* ---- summary strip ---- */
  const tiles = [
    { k: 'weight_lb', name: 'Weight', conv: wtDisp, unit: state.cfg.wt, dec: 1, flat: 1 },
    { k: 'waist', name: 'Waist', conv: toDisp, unit: lenU(), dec: 1, flat: noise },
    { k: 'hip', name: 'Hip', conv: toDisp, unit: lenU(), dec: 1, flat: noise },
    { k: 'whtr', name: 'Waist-to-height', conv: v => v, unit: '', dec: 3, flat: 0.003 },
    { k: 'navy', name: 'Navy body fat', conv: v => v, unit: '%', dec: 1, flat: 0.5 },
    { k: 'thigh_d', name: 'Thigh R − L', conv: toDisp, unit: lenU(), dec: 1, flat: noise, asym: true },
    { k: 'uthigh_d', name: 'Upper thigh R − L', conv: toDisp, unit: lenU(), dec: 1, flat: noise, asym: true },
  ];
  const strip = document.createElement('div'); strip.className = 'tiles';
  strip.innerHTML = tiles.map(T => {
    const withV = rows.filter(r => r[T.k] != null && !isNaN(r[T.k]));
    const lastRow = withV[withV.length - 1];
    if (!lastRow) return `<div class="tile"><div class="k">${T.name}</div><div class="v na">–</div><div class="d flat">no data</div></div>`;
    const v = T.conv(lastRow[T.k]);
    let d = '<div class="d flat">no baseline value</div>';
    if (base && base[T.k] != null && !isNaN(base[T.k]) && lastRow.id !== base.id) {
      const bv = T.conv(base[T.k]), diff = v - bv;
      let cls = 'flat', word = 'no change';
      if (Math.abs(diff) >= T.flat) {
        const better = T.asym ? Math.abs(v) < Math.abs(bv) : diff < 0;
        cls = better ? 'good' : 'bad'; word = T.asym ? (better ? 'more even' : 'less even') : (diff < 0 ? 'down' : 'up');
      }
      d = `<div class="d ${cls}">${sgn(diff, T.dec)} <span>${word}</span></div>`;
    } else if (base && lastRow.id === base.id) d = '<div class="d flat">this is the baseline</div>';
    const sp = sparkline([{ pts: rows.map(r => r[T.k] == null || isNaN(r[T.k]) ? null : T.conv(r[T.k])), color: 'var(--accent)' }]);
    return `<div class="tile"><div class="k">${T.name}</div><div class="v">${fmt(v, T.dec).replace('-', '−')}<small> ${T.unit}</small></div>${d}${sp}</div>`;
  }).join('');
  root.appendChild(section('Summary', `latest ${niceDate(latest.date)} vs baseline ${base ? niceDate(base.date) : '–'}`, strip));

  /* ---- overview small multiples ---- */
  const ov = document.createElement('div'); ov.className = 'overview';
  ov.innerHTML = SITES.map(s => {
    const sides = s.paired ? [['r', 'R', RIGHT], ['l', 'L', LEFT]] : [['', '', 'var(--accent)']];
    const series = sides.map(([sd, , c]) => ({ color: c, pts: vis.map(r => { const v = r[sd ? `${s.key}_${sd}` : s.key]; return v == null ? null : toDisp(v); }) }));
    const txt = sides.map(([sd, lab]) => {
      const k = sd ? `${s.key}_${sd}` : s.key; const w = vis.filter(r => r[k] != null);
      if (!w.length) return `<div class="fl">${lab ? `<b class="${sd}">${lab}</b> ` : ''}–</div>`;
      return `<div class="fl">${lab ? `<b class="${sd}">${lab}</b> ` : ''}${fmt(toDisp(w[0][k]))} → <strong>${fmt(toDisp(w[w.length - 1][k]))}</strong></div>`;
    }).join('');
    return `<button class="ov-tile" data-target="chart-${s.key}" data-group="${s.group}" aria-label="${s.name}: jump to full chart"><span class="ov-name">${s.name}</span>${sparkline(series, 160, 34)}${txt}</button>`;
  }).join('');
  root.appendChild(section('All sites', `${vis.length} session(s) in range, first → last, ${lenU()}`, ov));

  /* ---- change since baseline bars ---- */
  if (base && latest.id !== base.id) {
    const bars = SITES.map(s => {
      const ks = keysOf(s).filter(k => latest[k] != null && base[k] != null);
      if (!ks.length) return { label: s.name, v: null };
      const diffs = ks.map(k => toDisp(latest[k] - base[k]));
      return { label: s.name, v: diffs.reduce((a, b) => a + b, 0) / diffs.length, detail: s.paired ? ks.map((k, i) => `${k.slice(-1).toUpperCase()} ${sgn(diffs[i])}`).join(', ') : '' };
    });
    const bc = barChart(bars, { id: 'chart-bars', title: 'Change since baseline', sub: `${lenU()}, R/L sites averaged`, unit: lenU(), dec: 1, noise });
    root.appendChild(bc);

    /* ---- body-shape heat map ---- */
    const cells = {};
    SITES.forEach(s => keysOf(s).forEach(k => {
      if (latest[k] == null || base[k] == null) return;
      const dcm = latest[k] - base[k], a = Math.abs(dcm);
      const step = a < NOISE_CM ? 0 : a < 1 ? 1 : a < 2 ? 2 : a < 3 ? 3 : 4;
      cells[k] = { value: dcm, cls: step ? `heat-${dcm < 0 ? 'dn' : 'up'}${step}` : 'heat-0', label: sgn(toDisp(dcm)) };
    }));
    const u = lenU(), cv = c => fmt(toDisp(c), state.cfg.len === 'in' ? 2 : 1);
    const hm = document.createElement('div'); hm.className = 'chart card heat'; hm.id = 'chart-heat';
    const sw = c => `<i class="sw heat-${c}"></i>`;
    hm.innerHTML = `<h3><span>Body map</span><small>change since baseline, ${u}</small></h3>${heatFigure(cells, u)}
      <div class="heat-legend" aria-label="Legend: down in teal, up in orange, darker steps for larger change">
        <span class="hl-end">down</span>${['dn4', 'dn3', 'dn2', 'dn1'].map(sw).join('')}<span class="hl-mid">${sw('0')}</span>${['up1', 'up2', 'up3', 'up4'].map(sw).join('')}<span class="hl-end">up</span>
      </div>
      <p class="hint">${niceDate(base.date)} → ${niceDate(latest.date)}. Steps at ${cv(0.5)}, ${cv(1)}, ${cv(2)} and ${cv(3)} ${u}; stronger colour, bigger change. Grey is inside tape noise.</p>`;
    root.appendChild(hm);
  }

  /* ---- grouped full charts ---- */
  const groups = {};
  GROUPS.forEach(G => {
    const open = !!state.ui.open[G.key];
    const sec = document.createElement('section'); sec.className = 'group'; sec.dataset.group = G.key;
    sec.innerHTML = `<button class="group-h" aria-expanded="${open}"><span>${G.name}</span><small>${G.sub}</small><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button><div class="group-body"${open ? '' : ' hidden'}></div>`;
    root.appendChild(sec); groups[G.key] = sec.querySelector('.group-body');
  });
  const baseOf = (k, conv) => base && base[k] != null && !isNaN(base[k]) ? conv(base[k]) : null;
  const baseDate = base ? base.date : null;
  const ptsOf = (k, conv) => vis.filter(r => r[k] != null && !isNaN(r[k])).map(r => ({ x: r.date, y: conv(r[k]) }));

  SITES.forEach(s => {
    let series;
    if (s.paired) {
      series = [['r', 'Right', RIGHT, 'R'], ['l', 'Left', LEFT, 'L']].map(([sd, name, color, tag]) => ({ name, color, tag, pts: ptsOf(`${s.key}_${sd}`, toDisp), base: baseOf(`${s.key}_${sd}`, toDisp) }));
    } else series = [{ name: s.name, color: 'var(--accent)', pts: ptsOf(s.key, toDisp), base: baseOf(s.key, toDisp) }];
    groups[s.group].appendChild(lineChart(series, { id: `chart-${s.key}`, title: s.paired ? `${s.name}, right and left` : s.name, unit: lenU(), dec: 1, noise, baseDate }));
  });

  groups.ratios.appendChild(lineChart([{ name: 'Weight', color: 'var(--accent)', pts: ptsOf('weight_lb', wtDisp), base: baseOf('weight_lb', wtDisp) }],
    { id: 'chart-weight', title: 'Weight', unit: state.cfg.wt, dec: 1, baseDate, minSpan: 2 }));
  [['whr', 'Waist-to-hip ratio', '', 3, 0.90, 'risk threshold 0.90'], ['whtr', 'Waist-to-height ratio', '', 3, 0.50, 'risk threshold 0.50'], ['navy', 'Navy body-fat estimate', '%', 1, null, '']].forEach(([k, title, unit, dec, ref, refLabel]) => {
    groups.ratios.appendChild(lineChart([{ name: title, color: 'var(--accent)', pts: ptsOf(k, v => v), base: baseOf(k, v => v) }],
      { id: `chart-${k}`, title, unit, sub: unit || 'ratio', dec, ref, refLabel, baseDate, minSpan: dec >= 3 ? 0.02 : 1 }));
  });

  const asym = PAIRED.map((s, i) => ({ name: s.name, color: CAT[i], tag: '●', pts: ptsOf(`${s.key}_d`, toDisp), base: null }));
  groups.asym.appendChild(lineChart(asym, { id: 'chart-asym', title: 'Right minus left', unit: lenU(), dec: 1, zero: true, baseDate }));
  const note = document.createElement('p'); note.className = 'hint';
  note.textContent = `Above zero: right side larger. Tape noise is about ${fmt(noise, state.cfg.len === 'in' ? 2 : 1)} ${lenU()} per side.`;
  groups.asym.appendChild(note);
}

function section(title, sub, el) {
  const s = document.createElement('section'); s.className = 'block';
  s.innerHTML = `<h2 class="block-h">${title}<small>${esc(sub)}</small></h2>`;
  s.appendChild(el); return s;
}
