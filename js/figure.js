/* Standing-body figure with one tape line per site. Used by the Guide and, recoloured, by the Trends heat map. */
import { SITES } from './state.js';

/* Tape segments per site. Paired sites have the person's right (viewer's left) first. */
const TAPE = {
  neck: { y: 62, seg: [[113, 64, 137, 60]] },
  chest: { y: 128, seg: [[84, 128, 166, 128]] },
  waist: { y: 186, seg: [[88, 186, 162, 186]] },
  hip: { y: 226, seg: [[80, 226, 170, 226]] },
  uthigh: { y: 282, seg: [[84, 282, 122, 282], [128, 282, 166, 282]] },
  bic: { y: 140, seg: [[58, 140, 76, 140], [174, 140, 192, 140]] },
  fore: { y: 200, seg: [[52, 200, 69, 200], [181, 200, 198, 200]] },
  thigh: { y: 330, seg: [[88, 330, 121, 330], [129, 330, 162, 330]] },
  calf: { y: 385, seg: [[88, 385, 121, 385], [129, 385, 162, 385]] },
};
/* Number badges: unpaired sites in the right margin, paired sites in the left margin. */
const BADGE = { neck: [222, 62], chest: [222, 128], waist: [222, 186], hip: [222, 226], bic: [28, 140], fore: [28, 200], uthigh: [28, 282], thigh: [28, 330], calf: [28, 385] };

const OUTLINE = `<g class="fig-outline">
  <ellipse cx="125" cy="34" rx="18" ry="23"/><path d="M116 56 V68 M134 56 V68"/>
  <path d="M116 68 C100 72 88 76 82 86 L84 112 C84 125 85 140 88 160 C90 175 91 180 90 186 C86 200 82 212 82 226 C82 245 84 262 86 285 L94 358 C90 375 90 390 94 405 L100 440 L116 440 L118 405 C120 390 120 375 118 358 L122 290 L125 268 L128 290 L132 358 C130 375 130 390 132 405 L134 440 L150 440 L156 405 C160 390 160 375 156 358 L164 285 C166 262 168 245 168 226 C168 212 164 200 160 186 C159 180 160 175 162 160 C165 140 166 125 166 112 L168 86 C162 76 150 72 134 68"/>
  <path d="M82 86 C70 90 64 102 62 120 L58 172 L50 250 L62 252 L70 174 L76 128 L84 112"/>
  <path d="M168 86 C180 90 186 102 188 120 L192 172 L200 250 L188 252 L180 174 L174 128 L166 112"/>
  <ellipse cx="55" cy="262" rx="6" ry="10"/><ellipse cx="195" cy="262" rx="6" ry="10"/>
  <path d="M100 440 L96 452 H118 L116 440 M134 440 L132 452 H154 L150 440"/></g>`;

const segPath = ([x1, y1, x2, y2]) => `M${x1} ${y1} L${x2} ${y2}`;

/* Guide figure: dashed tape lines and numbered badges, one highlightable at a time. */
export function guideFigure() {
  const tapes = SITES.map(s => `<path class="fig-tape" data-fig="${s.key}" d="${TAPE[s.key].seg.map(segPath).join(' ')}"/>`).join('');
  const leaders = SITES.map(s => {
    const [bx, by] = BADGE[s.key], seg = TAPE[s.key].seg;
    const end = bx > 125 ? seg[seg.length - 1][2] : seg[0][0];
    return `<path class="fig-lead" data-fig="${s.key}" d="M${end + (bx > 125 ? 3 : -3)} ${by} H${bx + (bx > 125 ? -10 : 10)}"/>`;
  }).join('');
  const nums = SITES.map((s, i) => `<g class="fig-num" data-fig="${s.key}"><circle cx="${BADGE[s.key][0]}" cy="${BADGE[s.key][1]}" r="9"/><text x="${BADGE[s.key][0]}" y="${BADGE[s.key][1] + 4}">${i + 1}</text></g>`).join('');
  return `<svg viewBox="0 0 250 470" role="img" aria-label="Standing body with nine numbered measurement sites">
    ${OUTLINE}${leaders}${tapes}${nums}
    <text class="fig-cap" x="125" y="466">Stand relaxed, feet hip-width, weight even, arms hanging</text></svg>`;
}

/* Heat-map figure. cells: { key: { value, cls, label } } where key is a sheet key (waist, thigh_r, ...).
   Labels sit in the side margins with leader lines; collisions are pushed apart vertically. */
export function heatFigure(cells, unit) {
  const tapes = [], left = [], right = [];
  SITES.forEach(s => {
    const seg = TAPE[s.key].seg;
    if (s.paired) {
      ['r', 'l'].forEach((sd, i) => {
        const c = cells[`${s.key}_${sd}`];
        tapes.push(`<path class="heat-tape ${c ? c.cls : 'heat-na'}" d="${segPath(seg[i])}"><title>${s.name} ${sd.toUpperCase()}: ${c ? c.label : 'no data'}</title></path>`);
        const item = { y: seg[i][1], x: i ? seg[i][2] : seg[i][0], text: `${s.name} ${sd.toUpperCase()}`, val: c ? c.label : '–' };
        (i ? right : left).push(item);
      });
    } else {
      const c = cells[s.key];
      tapes.push(`<path class="heat-tape ${c ? c.cls : 'heat-na'}" d="${segPath(seg[0])}"><title>${s.name}: ${c ? c.label : 'no data'}</title></path>`);
      // unpaired labels alternate sides to keep each column readable
      const side = ['neck', 'waist'].includes(s.key) ? left : right;
      side.push({ y: (seg[0][1] + seg[0][3]) / 2, x: side === left ? seg[0][0] : seg[0][2], text: s.name, val: c ? c.label : '–' });
    }
  });
  const place = (items, isLeft) => {
    items.sort((a, b) => a.y - b.y);
    let prev = -Infinity;
    items.forEach(it => { it.ly = Math.max(it.y, prev + 31); prev = it.ly; });
    // if pushed past the bottom, shift the column up
    const over = items.length ? items[items.length - 1].ly - 440 : 0;
    if (over > 0) items.forEach(it => { it.ly -= over; });
    const tx = isLeft ? -6 : 256, anc = isLeft ? 'end' : 'start';
    return items.map(it => {
      const lx = isLeft ? -2 : 252;
      return `<path class="heat-lead" d="M${it.x + (isLeft ? -2 : 2)} ${it.y} L${isLeft ? 30 : 220} ${it.y} L${lx} ${it.ly}"/>` +
        `<text class="heat-lbl" x="${tx}" y="${it.ly - 2}" text-anchor="${anc}">${it.text}</text>` +
        `<text class="heat-val" x="${tx}" y="${it.ly + 10}" text-anchor="${anc}">${it.val}</text>`;
    }).join('');
  };
  return `<svg viewBox="-92 0 434 462" role="img" aria-label="Body figure coloured by change since baseline, in ${unit}">
    ${OUTLINE}${tapes.join('')}${place(left, true)}${place(right, false)}</svg>`;
}
