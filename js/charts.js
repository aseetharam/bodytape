/* SVG charts: full line chart with tooltip, sparkline, diverging bar chart. No libraries. */
import { fmt, sgn, esc, niceDate, monthName } from './state.js';

const DAY = 86400000;
const t = iso => Date.parse(iso + 'T00:00:00Z');

function niceStep(span, n) {
  const raw = span / n, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
  return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p;
}

/* y domain that always leaves air above and below the data */
function yDomain(vals, minSpan) {
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi - lo < minSpan) { const m = (hi + lo) / 2; lo = m - minSpan / 2; hi = m + minSpan / 2; }
  const pad = (hi - lo) * 0.14;
  return [lo - pad, hi + pad];
}

/* One tooltip open at a time across the page; it stays until the next tap. */
let openTip = null;
function closeTip() { if (openTip) { openTip(); openTip = null; } }
document.addEventListener('pointerdown', e => { if (!e.target.closest('.chart-hit, .chart-tip')) closeTip(); });

/**
 * Line chart.
 * series: [{ name, color (css), pts: [{x: iso, y}], base (number|null) }]
 * opt: { id, title, unit, dec, noise (half-width of the band around base), ref, refLabel, zero, baseDate, minSpan, sub }
 */
export function lineChart(series, opt) {
  const W = 360, H = 212, L = 38, R = 40, T = 12, B = 26, IN = 8;
  const dec = opt.dec == null ? 1 : opt.dec;
  const card = document.createElement('div');
  card.className = 'chart card'; if (opt.id) card.id = opt.id;
  const head = `<h3><span>${esc(opt.title)}</span><small>${esc(opt.sub || opt.unit || '')}</small></h3>`;
  series = series.filter(s => s.pts.length);
  if (!series.length) { card.innerHTML = head + '<p class="empty small">No data in this range.</p>'; return card; }

  const xs = Array.from(new Set(series.flatMap(s => s.pts.map(p => p.x)))).sort();
  let t0 = t(xs[0]), t1 = t(xs[xs.length - 1]);
  if (t1 - t0 < 20 * DAY) { const m = (t0 + t1) / 2; t0 = m - 10 * DAY; t1 = m + 10 * DAY; }
  const x0 = L + IN, x1 = W - R - IN;
  const X = iso => x0 + (t(iso) - t0) / (t1 - t0) * (x1 - x0);

  const ys = series.flatMap(s => s.pts.map(p => p.y));
  series.forEach(s => { if (s.base != null) { ys.push(s.base); if (opt.noise) ys.push(s.base - opt.noise, s.base + opt.noise); } });
  if (opt.ref != null) ys.push(opt.ref);
  if (opt.zero) ys.push(0);
  const [lo, hi] = yDomain(ys, opt.minSpan || (dec >= 3 ? 0.02 : 1));
  const Y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);

  let g = '';
  // gridlines on nice values inside the padded domain
  const step = niceStep(hi - lo, 4), tdec = step < 0.01 ? 3 : step < 0.1 ? 2 : step < 1 ? 1 : 0;
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
    const y = Y(v).toFixed(1);
    g += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y}" y2="${y}"/><text class="tick" x="${L - 5}" y="${+y + 3.5}" text-anchor="end">${fmt(v, tdec)}</text>`;
  }
  // x axis: first and last session dates pinned to the ends, month ticks between
  const yAx = H - B;
  g += `<line class="axis" x1="${L}" x2="${W - R}" y1="${yAx}" y2="${yAx}"/>`;
  const first = xs[0], last = xs[xs.length - 1];
  const fx = X(first), lx = X(last);
  g += `<text class="tick" x="${Math.max(fx - 4, 2)}" y="${H - 8}" text-anchor="start">${niceDate(first)}</text>`;
  if (last !== first) g += `<text class="tick" x="${Math.min(lx + 4, W - 2)}" y="${H - 8}" text-anchor="end">${niceDate(last)}</text>`;
  const d0 = new Date(t0);
  let m = new Date(Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() + 1, 1)).getTime();
  const months = [];
  while (m <= t1) { months.push(m); const d = new Date(m); m = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1); }
  const every = Math.max(1, Math.ceil(months.length / 5));
  let prevX = fx + 44;
  months.forEach((mt, i) => {
    const x = x0 + (mt - t0) / (t1 - t0) * (x1 - x0);
    g += `<line class="axis" x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${yAx}" y2="${yAx + 3}"/>`;
    if (i % every || x < prevX || x > lx - 44) return;
    const d = new Date(mt);
    g += `<text class="tick" x="${x.toFixed(1)}" y="${H - 8}" text-anchor="middle">${monthName(d.getUTCMonth())}${d.getUTCMonth() === 0 ? ' ' + String(d.getUTCFullYear()).slice(2) : ''}</text>`;
    prevX = x + 30;
  });

  let body = '';
  // baseline value line and the tape-noise band around it, per series
  series.forEach(s => {
    if (s.base == null) return;
    if (opt.noise) {
      const yt = Y(s.base + opt.noise), yb = Y(s.base - opt.noise);
      body += `<rect class="band" x="${L}" y="${yt.toFixed(1)}" width="${W - R - L}" height="${Math.max(yb - yt, 1).toFixed(1)}" style="fill:${s.color}"/>`;
    }
    body += `<line class="base" x1="${L}" x2="${W - R}" y1="${Y(s.base).toFixed(1)}" y2="${Y(s.base).toFixed(1)}" style="stroke:${s.color}"/>`;
  });
  if (opt.baseDate && t(opt.baseDate) >= t0 && t(opt.baseDate) <= t1) {
    const bx = X(opt.baseDate).toFixed(1);
    body += `<line class="basemark" x1="${bx}" x2="${bx}" y1="${T}" y2="${yAx}"/><text class="tick" x="${+bx + 3}" y="${T + 8}">base</text>`;
  }
  if (opt.ref != null) body += `<line class="ref" x1="${L}" x2="${W - R}" y1="${Y(opt.ref)}" y2="${Y(opt.ref)}"/><text class="tick" x="${L + 4}" y="${Y(opt.ref) - 4}">${esc(opt.refLabel || '')}</text>`;
  if (opt.zero) body += `<line class="zero" x1="${L}" x2="${W - R}" y1="${Y(0)}" y2="${Y(0)}"/>`;

  // lines, points, and end labels (pushed apart so they never overlap)
  const ends = [];
  series.forEach(s => {
    const d = s.pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join(' ');
    if (s.pts.length > 1) body += `<path class="ln" pathLength="1" d="${d}" style="stroke:${s.color}"/>`;
    s.pts.forEach(p => { body += `<circle class="pt" cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="3.5" style="stroke:${s.color}"/>`; });
    const p = s.pts[s.pts.length - 1];
    ends.push({ x: X(p.x), y: Y(p.y), text: fmt(p.y, dec), color: s.color, tag: s.tag || '' });
  });
  ends.sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 12) ends[i].y = ends[i - 1].y + 12;
  ends.forEach(e => {
    body += `<text class="endlbl" x="${(e.x + 7).toFixed(1)}" y="${(e.y + 4).toFixed(1)}">${e.tag ? `<tspan style="fill:${e.color}">${e.tag}</tspan> ` : ''}${e.text}</text>`;
  });

  const hl = `<g class="hl" hidden><line class="hl-line" y1="${T}" y2="${yAx}"/></g>`;
  const hit = `<rect class="chart-hit" x="0" y="0" width="${W}" height="${H}"/>`;
  const legend = series.length > 1 ? `<div class="legend">${series.map(s => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>` : '';
  card.innerHTML = `${head}<div class="plot"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opt.title)} over time">${g}${body}${hl}${hit}</svg><div class="chart-tip" hidden></div></div>${legend}`;

  // tooltip: nearest session date to the pointer; tap keeps it until the next tap
  const svg = card.querySelector('svg'), tip = card.querySelector('.chart-tip'), hlG = card.querySelector('.hl'), plot = card.querySelector('.plot');
  const show = ev => {
    const pt = svg.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY;
    const ctm = svg.getScreenCTM(); if (!ctm) return;
    const u = pt.matrixTransform(ctm.inverse());
    let best = xs[0], bd = Infinity;
    xs.forEach(x => { const dd = Math.abs(X(x) - u.x); if (dd < bd) { bd = dd; best = x; } });
    const bx = X(best);
    hlG.removeAttribute('hidden');
    hlG.innerHTML = `<line class="hl-line" x1="${bx}" x2="${bx}" y1="${T}" y2="${yAx}"/>` + series.map(s => {
      const p = s.pts.find(q => q.x === best); return p ? `<circle class="hl-pt" cx="${bx}" cy="${Y(p.y)}" r="5.5" style="stroke:${s.color}"/>` : '';
    }).join('');
    const rows = series.map(s => { const p = s.pts.find(q => q.x === best); return p ? `<div><i style="background:${s.color}"></i>${esc(s.name)} <b>${fmt(p.y, dec)}</b>${opt.unit ? ' ' + esc(opt.unit) : ''}</div>` : ''; }).join('');
    tip.innerHTML = `<div class="tip-date">${niceDate(best)}</div>${rows}`;
    tip.hidden = false;
    const sr = svg.getBoundingClientRect(), pr = plot.getBoundingClientRect();
    const px = sr.left - pr.left + (bx / W) * sr.width;
    const tw = tip.offsetWidth;
    tip.style.left = Math.min(Math.max(px - tw / 2, 0), pr.width - tw) + 'px';
    tip.style.top = '0px';
    if (openTip && openTip.card !== card) closeTip();
    const close = () => { tip.hidden = true; hlG.setAttribute('hidden', ''); };
    close.card = card; openTip = close;
  };
  const hitEl = card.querySelector('.chart-hit');
  hitEl.addEventListener('click', show);
  hitEl.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') show(e); });
  return card;
}

/* Sparkline for tiles: fixed aspect, last point dotted. series: [{pts:[y...], color}] */
export function sparkline(series, w = 160, h = 30) {
  const all = series.flatMap(s => s.pts).filter(v => v != null);
  if (all.length < 2) return `<svg class="spark" viewBox="0 0 ${w} ${h}" aria-hidden="true"></svg>`;
  let lo = Math.min(...all), hi = Math.max(...all);
  if (hi - lo < 1e-9) { lo -= 1; hi += 1; }
  const pad = 3;
  const n = Math.max(...series.map(s => s.pts.length));
  const X = i => pad + (n > 1 ? i / (n - 1) : 0.5) * (w - 2 * pad);
  const Y = v => pad + (1 - (v - lo) / (hi - lo)) * (h - 2 * pad);
  const paths = series.map(s => {
    let d = '', pen = false, lastI = -1;
    s.pts.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`; pen = true; lastI = i; });
    if (lastI < 0) return '';
    return `<path class="sp-ln" d="${d}" style="stroke:${s.color}"/><circle class="sp-pt" cx="${X(lastI).toFixed(1)}" cy="${Y(s.pts[lastI]).toFixed(1)}" r="2.6" style="fill:${s.color}"/>`;
  }).join('');
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" aria-hidden="true">${paths}</svg>`;
}

/* Diverging horizontal bars around zero, sorted by magnitude. rows: [{label, v, detail}] */
export function barChart(rows, opt) {
  const card = document.createElement('div');
  card.className = 'chart card'; if (opt.id) card.id = opt.id;
  const head = `<h3><span>${esc(opt.title)}</span><small>${esc(opt.sub || '')}</small></h3>`;
  rows = rows.filter(r => r.v != null && !isNaN(r.v)).sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
  if (!rows.length) { card.innerHTML = head + '<p class="empty small">Needs a baseline and a later session.</p>'; return card; }
  const W = 360, RH = 24, T = 18, B = 6, LBL = 92, VAL = 40;
  const H = T + rows.length * RH + B;
  const maxAbs = Math.max(...rows.map(r => Math.abs(r.v)), opt.noise * 2, 0.5);
  const lo = Math.min(0, ...rows.map(r => r.v)) < 0 ? -maxAbs : -opt.noise * 2;
  const hi = Math.max(0, ...rows.map(r => r.v)) > 0 ? maxAbs : opt.noise * 2;
  const a = LBL + VAL, b = W - VAL;
  const X = v => a + (v - lo) / (hi - lo) * (b - a);
  let s = `<rect class="band" x="${X(-opt.noise)}" y="${T - 4}" width="${X(opt.noise) - X(-opt.noise)}" height="${rows.length * RH + 4}" style="fill:var(--muted)"/>`;
  s += `<text class="tick" x="${X(0)}" y="${T - 7}" text-anchor="middle">0</text>`;
  s += `<text class="tick" x="${b}" y="${T - 7}" text-anchor="end">larger →</text><text class="tick" x="${a}" y="${T - 7}" text-anchor="start">← smaller</text>`;
  rows.forEach((r, i) => {
    const y = T + i * RH, x0 = X(0), xv = X(r.v);
    const cls = Math.abs(r.v) < opt.noise ? 'bar-noise' : r.v < 0 ? 'bar-neg' : 'bar-pos';
    const bx = Math.min(x0, xv), bw = Math.max(Math.abs(xv - x0), 1.5);
    s += `<g class="bar-row"><title>${esc(r.label)}: ${sgn(r.v, opt.dec)} ${esc(opt.unit)}${r.detail ? ' (' + esc(r.detail) + ')' : ''}</title>`;
    s += `<text class="bar-lbl" x="${LBL - 4}" y="${y + RH / 2 + 4}" text-anchor="end">${esc(r.label)}</text>`;
    s += `<rect class="${cls} bar" x="${bx.toFixed(1)}" y="${y + 5}" width="${bw.toFixed(1)}" height="${RH - 10}" rx="3"/>`;
    const lx = r.v < 0 ? bx - 4 : bx + bw + 4;
    s += `<text class="bar-val" x="${lx.toFixed(1)}" y="${y + RH / 2 + 4}" text-anchor="${r.v < 0 ? 'end' : 'start'}">${sgn(r.v, opt.dec)}</text></g>`;
  });
  s += `<line class="zero" x1="${X(0)}" x2="${X(0)}" y1="${T - 4}" y2="${H - B}"/>`;
  card.innerHTML = `${head}<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opt.title)}">${s}</svg>
    <div class="legend"><span><i class="sw bar-neg"></i>smaller</span><span><i class="sw bar-pos"></i>larger</span><span><i class="sw bar-noise"></i>within ±${fmt(opt.noise, opt.dec)} noise</span></div>`;
  return card;
}
