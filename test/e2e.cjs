/* Body Tape end-to-end test: headless Chromium at Pixel size against test/mock_server.py.
   Run:  python3 test/mock_server.py 8765 8766 &
         NODE_PATH=/path/to/node_modules CHROMIUM=/usr/bin/chromium node test/e2e.cjs
   Playwright is not a dependency of the app; install it anywhere and point NODE_PATH at it. */
const { chromium } = require('playwright');
const path = require('path');

const APP = 'http://127.0.0.1:8765/';
const MOCK = 'http://127.0.0.1:8766';
const OUT = __dirname;
const VIEW = { width: 412, height: 915 };
const NOW = new Date('2027-05-07T08:00:00');

const SYNTH = [
  ['2026-11-20', 'new protocol', 156.0, { neck: 37.8, chest: 94.0, waist: 79.6, hip: 91.0, uthigh_r: 56.2, uthigh_l: 57.4, bic_r: 31.0, bic_l: 30.2, fore_r: 27.9, fore_l: 27.1, thigh_r: 50.8, thigh_l: 52.4, calf_r: 37.6, calf_l: 37.7 }],
  ['2026-12-18', '', 155.1, { neck: 37.7, chest: 93.8, waist: 79.0, hip: 90.8, uthigh_r: 56.0, uthigh_l: 57.0, bic_r: 31.1, bic_l: 30.3, fore_r: 27.9, fore_l: 27.2, thigh_r: 50.9, thigh_l: 52.1, calf_r: 37.6, calf_l: 37.6 }],
  ['2027-01-15', '', 154.0, { neck: 37.7, chest: 93.5, waist: 78.4, hip: 90.5, uthigh_r: 55.7, uthigh_l: 56.6, bic_r: 31.3, bic_l: 30.5, fore_r: 28.0, fore_l: 27.3, thigh_r: 51.0, thigh_l: 51.9, calf_r: 37.7, calf_l: 37.7 }],
  ['2027-02-12', '', 153.2, { neck: 37.6, chest: 93.6, waist: 77.9, hip: 90.3, uthigh_r: 55.6, uthigh_l: 56.2, bic_r: 31.5, bic_l: 30.8, fore_r: 28.0, fore_l: 27.4, thigh_r: 51.2, thigh_l: 51.8, calf_r: 37.8, calf_l: 37.7 }],
  ['2027-03-12', '', 152.6, { neck: 37.5, chest: 93.4, waist: 77.2, hip: 90.0, uthigh_r: 55.3, uthigh_l: 55.8, bic_r: 31.6, bic_l: 31.0, fore_r: 28.1, fore_l: 27.5, thigh_r: 51.3, thigh_l: 51.6, calf_r: 37.8, calf_l: 37.8 }],
  ['2027-04-09', '', 151.9, { neck: 37.5, chest: 93.1, waist: 76.6, hip: 89.8, uthigh_r: 55.1, uthigh_l: 55.4, bic_r: 31.8, bic_l: 31.2, fore_r: 28.2, fore_l: 27.6, thigh_r: 51.5, thigh_l: 51.6, calf_r: 37.9, calf_l: 37.8 }],
].map(([date, note, w, v], i) => Object.assign({ id: `synth-${date}`, logged_at: `${date}T07:30:00.000Z`, date, note, weight_lb: w }, v));

const results = [];
function check(name, ok, detail = '') { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); }
const mockRows = async () => (await (await fetch(MOCK + '/rows')).json());

async function layoutChecks(page, label) {
  for (const tab of ['measure', 'trends', 'history', 'guide', 'settings']) {
    await page.click(`#nav [data-go="${tab}"]`);
    if (tab === 'trends') {
      // open every group so every chart is measured
      for (const h of await page.$$('.group-h[aria-expanded="false"]')) await h.click();
    }
    await page.waitForTimeout(300);
    const m = await page.evaluate(() => ({ sw: document.scrollingElement.scrollWidth, iw: innerWidth }));
    check(`[${label}] no horizontal overflow on ${tab}`, m.sw <= m.iw, `${m.sw} <= ${m.iw}`);
    if (tab === 'trends') {
      const hs = await page.$$eval('.chart', els => els.map(e => [e.id, Math.round(e.getBoundingClientRect().height)]));
      const max = VIEW.height * 0.6, bad = hs.filter(([, h]) => h >= max);
      check(`[${label}] all ${hs.length} chart cards under 60% of viewport`, hs.length === 16 && !bad.length, bad.length ? JSON.stringify(bad) : `tallest ${Math.max(...hs.map(x => x[1]))}px of ${max}px`);
      const tiles = await page.$$eval('.tiles .tile', e => e.length);
      check(`[${label}] summary strip has 7 tiles`, tiles === 7);
      const ov = await page.$$eval('.ov-tile', e => e.length);
      check(`[${label}] overview grid has 9 site tiles`, ov === 9);
    }
  }
}

async function shots(page, label) {
  const s = n => path.join(OUT, `${n}-${label}.png`);
  await page.click('#nav [data-go="measure"]'); await page.waitForTimeout(200);
  await page.screenshot({ path: s('measure') });
  await page.click('#mode-seg [data-mode="list"]'); await page.waitForTimeout(100);
  await page.screenshot({ path: s('measure-list') });
  await page.click('#mode-seg [data-mode="step"]');
  await page.click('#step-start'); await page.waitForTimeout(300);
  await page.screenshot({ path: s('step') });
  await page.click('#step-close'); await page.waitForTimeout(200);
  await page.click('#nav [data-go="trends"]'); await page.waitForTimeout(400);
  await page.screenshot({ path: s('trends') });
  await page.evaluate(() => document.getElementById('chart-bars').scrollIntoView()); await page.waitForTimeout(300);
  await page.screenshot({ path: s('trends-bars') });
  await page.evaluate(() => document.getElementById('chart-heat').scrollIntoView()); await page.waitForTimeout(300);
  await page.screenshot({ path: s('trends-bodymap') });
  await page.evaluate(() => document.getElementById('chart-thigh').scrollIntoView({ block: 'center' })); await page.waitForTimeout(400);
  const box = await (await page.$('#chart-thigh svg')).boundingBox();
  await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.5); await page.waitForTimeout(150);
  await page.screenshot({ path: s('trends-tooltip') });
  for (const h of await page.$$('.group-h[aria-expanded="false"]')) await h.click();
  await page.evaluate(() => document.getElementById('chart-asym').scrollIntoView({ block: 'center' })); await page.waitForTimeout(400);
  await page.screenshot({ path: s('trends-asym') });
  await page.screenshot({ path: s('trends-full'), fullPage: true });
  await page.click('#nav [data-go="history"]'); await page.waitForTimeout(200);
  await page.screenshot({ path: s('history') });
  await page.click('#nav [data-go="guide"]'); await page.waitForTimeout(200);
  await page.click('#guide-list .gi[data-fig="uthigh"] .gi-h');
  await page.evaluate(() => scrollTo(0, 420)); await page.waitForTimeout(200);
  await page.screenshot({ path: s('guide') });
  await page.click('#nav [data-go="settings"]'); await page.waitForTimeout(200);
  await page.screenshot({ path: s('settings') });
}

(async () => {
  await fetch(MOCK + '/reset', { method: 'POST' });
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  const errors = [];
  const mkCtx = async scheme => {
    const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true, colorScheme: scheme });
    const page = await ctx.newPage();
    await page.clock.setFixedTime(NOW);
    page.on('console', m => { if (m.type() === 'error') errors.push(`${scheme}: ${m.text()}`); });
    page.on('pageerror', e => errors.push(`${scheme}: ${e.message}`));
    page.on('dialog', d => d.accept());
    return { ctx, page };
  };

  /* ---------- functional flow (light) ---------- */
  const { ctx, page } = await mkCtx('light');
  await page.goto(APP); await page.waitForTimeout(300);

  // empty states
  await page.click('#nav [data-go="trends"]');
  check('empty Trends shows Start session + Import actions', await page.isVisible('#trends-body [data-action="start"]') && await page.isVisible('#trends-body [data-action="seed"]'));

  // connect to the mock sheet
  await page.click('#nav [data-go="settings"]');
  await page.fill('#s-url', MOCK + '/exec'); await page.fill('#s-token', 'test-token');
  await page.click('#s-save');
  await page.waitForFunction(() => /Connected\. \d+ session/.test(document.getElementById('s-status').textContent));
  check('Settings connects and shows last sync time', /Last successful sync: \d/.test(await page.textContent('#conn-state')), await page.textContent('#conn-state'));

  // seed the three 2026 sessions, import the six synthetic sessions
  await page.click('#s-seed');
  await page.setInputFiles('#s-import', { name: 'synth.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ sessions: SYNTH })) });
  await page.waitForFunction(() => document.getElementById('sync-pill').textContent === 'synced');
  let m = await mockRows();
  check('9 sessions reach the mock sheet', m.rows.length === 9, `${m.rows.length} rows`);
  check('sheet gained uthigh columns dynamically', ['uthigh_r', 'uthigh_l'].every(k => m.headers.includes(k)));

  // baseline default: first session not marked old protocol
  await page.click('#nav [data-go="trends"]'); await page.waitForTimeout(300);
  check('default baseline is first non-"old protocol" session', await page.$eval('#baseline-sel', s => s.value) === 'synth-2026-11-20');
  for (const r of ['3', '6', '0', '12']) { await page.click(`#range-seg [data-range="${r}"]`); await page.waitForTimeout(80); }
  check('range selector re-renders', await page.$eval('#range-seg .on', b => b.dataset.range) === '12');
  // tooltip on tap stays until next tap
  await page.evaluate(() => document.getElementById('chart-waist').scrollIntoView({ block: 'center' }));
  const wb = await (await page.$('#chart-waist svg')).boundingBox();
  await page.touchscreen.tap(wb.x + wb.width * 0.5, wb.y + wb.height * 0.5); await page.waitForTimeout(100);
  const tipVisible = await page.isVisible('#chart-waist .chart-tip');
  await page.waitForTimeout(1200);
  check('chart tooltip appears on tap and stays', tipVisible && await page.isVisible('#chart-waist .chart-tip'), await page.textContent('#chart-waist .chart-tip'));
  // overview tile jumps to the full chart and opens its group
  await page.evaluate(() => scrollTo(0, 0));
  await page.click('.ov-tile[data-target="chart-bic"]'); await page.waitForTimeout(700);
  const bicTop = await page.$eval('#chart-bic', e => e.getBoundingClientRect().top);
  check('overview tile scrolls to its chart (and opens Arms)', bicTop > 0 && bicTop < 300, `top ${Math.round(bicTop)}`);

  // weight prefill on a date that has a weight in the cache
  await page.click('#nav [data-go="measure"]');
  await page.fill('#m-date', '2027-04-09'); await page.dispatchEvent('#m-date', 'change');
  check('weight prefilled from same-date session', await page.inputValue('#m-weight') === '151.9');
  await page.fill('#m-date', '2027-05-07'); await page.dispatchEvent('#m-date', 'change');
  check('prefill clears when the date changes', await page.inputValue('#m-weight') === '');
  // a draft in progress blocks the prefill
  await page.click('#mode-seg [data-mode="list"]');
  await page.fill('#sites input[data-k="neck"][data-n="a"]', '37.4');
  await page.fill('#m-date', '2027-04-09'); await page.dispatchEvent('#m-date', 'change');
  check('no prefill while a draft has reads', await page.inputValue('#m-weight') === '');
  await page.fill('#sites input[data-k="neck"][data-n="a"]', '');
  await page.fill('#m-date', '2027-05-07'); await page.dispatchEvent('#m-date', 'change');
  await page.fill('#m-weight', '151.2');

  // step-through: all 9 sites
  await page.click('#mode-seg [data-mode="step"]');
  await page.click('#step-start'); await page.waitForTimeout(250);
  const last = SYNTH[SYNTH.length - 1];
  const sites = ['neck', 'chest', 'waist', 'hip', 'uthigh', 'bic', 'fore', 'thigh', 'calf'];
  let focusOk = true, swipeOk = false, checkFlag = false;
  for (let i = 0; i < sites.length; i++) {
    const s = sites[i];
    const cnt = await page.textContent('#step-count');
    if (cnt !== `Site ${i + 1} of 9`) check(`progress shows Site ${i + 1} of 9`, false, cnt);
    focusOk = focusOk && await page.evaluate(() => document.activeElement && document.activeElement.matches('#step-body input[inputmode="decimal"]'));
    const keys = ['neck', 'chest', 'waist', 'hip'].includes(s) ? [s] : [`${s}_r`, `${s}_l`];
    for (const k of keys) {
      let v = last[k] - 0.3;
      if (k === 'waist') v = last[k] + 2.6;        // trips the "check this" flag
      await page.fill(`#step-body input[data-k="${k}"][data-n="a"]`, v.toFixed(1));
      await page.fill(`#step-body input[data-k="${k}"][data-n="b"]`, (v + 0.2).toFixed(1));
    }
    if (s === 'waist') checkFlag = /Check this/.test(await page.textContent('#step [data-flags]'));
    if (s === 'hip') {
      // swipe right goes back, swipe left goes forward again
      const swipe = (x0, x1) => page.evaluate(([a, b]) => {
        const el = document.getElementById('step-body');
        const t = x => new Touch({ identifier: 1, target: el, clientX: x, clientY: 400 });
        el.dispatchEvent(new TouchEvent('touchstart', { changedTouches: [t(a)], touches: [t(a)], bubbles: true }));
        el.dispatchEvent(new TouchEvent('touchend', { changedTouches: [t(b)], touches: [], bubbles: true }));
      }, [x0, x1]);
      await swipe(100, 300); const back = await page.textContent('#step-count');
      await swipe(300, 100); const fwd = await page.textContent('#step-count');
      swipeOk = back === 'Site 3 of 9' && fwd === 'Site 4 of 9';
    }
    await page.click('#step-next'); await page.waitForTimeout(60);
  }
  check('step inputs autofocus with numeric keyboard (inputmode=decimal)', focusOk);
  check('swipe left/right moves between sites', swipeOk);
  check('"check this" flag for >2 cm change vs last session', checkFlag);
  await page.waitForSelector('#summary:not([hidden])');
  await page.waitForFunction(() => /Saved to sheet/.test(document.getElementById('sum-sync').textContent), null, { timeout: 5000 });
  check('summary sheet shows sync confirmation', true, await page.textContent('#sum-sync'));
  check('summary flags the waist row', await page.$$eval('#sum-table tr.chk', r => r.length) === 1);
  await page.waitForTimeout(350); await page.screenshot({ path: path.join(OUT, 'summary-light.png') });
  await page.click('#sum-done');
  check('weight of the session just saved is not prefilled', await page.inputValue('#m-date') === '2027-05-07' && await page.inputValue('#m-weight') === '', `weight="${await page.inputValue('#m-weight')}"`);
  // body map: diverging classes carry the sign
  await page.click('#nav [data-go="trends"]'); await page.waitForTimeout(300);
  const heat = await page.$$eval('#chart-heat .heat-tape', els => els.map(e => e.getAttribute('class')));
  const legend = await page.textContent('#chart-heat .heat-legend');
  check('body map uses down/up colours and legend', heat.some(c => /heat-dn/.test(c)) && heat.some(c => /heat-up/.test(c)) && /down/.test(legend) && /up/.test(legend), heat.join(' | '));
  await page.click('#nav [data-go="measure"]');
  m = await mockRows();
  const newRow = m.rows.find(r => r.date === '2027-05-07');
  const allKeys = ['neck', 'chest', 'waist', 'hip', 'uthigh_r', 'uthigh_l', 'bic_r', 'bic_l', 'fore_r', 'fore_l', 'thigh_r', 'thigh_l', 'calf_r', 'calf_l'];
  check('step-through session saved with all 9 sites', newRow && allKeys.every(k => newRow[k] !== '' && newRow[k] != null) && newRow.uthigh_r_reads, newRow ? `uthigh_r=${newRow.uthigh_r} reads=${newRow.uthigh_r_reads}` : 'missing');
  check('10 rows on the mock', m.rows.length === 10);

  // edit round-trip: same id, new value
  await page.click('#nav [data-go="history"]');
  await page.click(`button[data-edit="${newRow.id}"]`);
  check('edit opens Measure with editing banner', /Editing the/.test(await page.textContent('#draft-text')));
  await page.click('#mode-seg [data-mode="list"]');
  await page.fill('#sites input[data-k="waist"][data-n="a"]', '76.0'); await page.fill('#sites input[data-k="waist"][data-n="b"]', '76.2');
  await page.click('#m-save');
  await page.waitForFunction(() => /Saved to sheet/.test(document.getElementById('sum-sync').textContent));
  await page.click('#sum-done');
  m = await mockRows();
  const edited = m.rows.find(r => r.id === newRow.id);
  check('edit upserts the same row id on the sheet', m.rows.length === 10 && edited && Math.abs(edited.waist - 76.1) < 0.01, edited ? `waist=${edited.waist}` : '');

  // delete round-trip
  await page.click('#nav [data-go="history"]');
  await page.click('button[data-del="synth-2026-12-18"]');
  await page.waitForFunction(() => document.getElementById('sync-pill').textContent === 'synced');
  m = await mockRows();
  check('delete removes the row from the sheet', m.rows.length === 9 && !m.rows.some(r => r.id === 'synth-2026-12-18'));

  // pull from sheet agrees
  await page.click('#hist-refresh');
  await page.waitForFunction(() => /Up to date: 9/.test(document.getElementById('hist-status').textContent));
  check('pull from sheet keeps 9 sessions', true);

  // marks: upper thigh mark mirrored between Guide and Settings and shown in the how panel
  await page.click('#nav [data-go="settings"]');
  await page.fill('#sm-uthigh', '9'); await page.dispatchEvent('#sm-uthigh', 'change');
  check('marks mirrored Settings → Guide', await page.inputValue('#gm-uthigh') === '9');
  check('mark text in upper-thigh how panel', /9 cm below the gluteal fold/.test(await page.textContent('#sites .site[data-key="uthigh"] .site-guide')));

  // JSON export includes uthigh
  await page.click('#nav [data-go="settings"]');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#s-export')]);
  const exp = JSON.parse(require('fs').readFileSync(await dl.path(), 'utf8'));
  check('JSON export has uthigh mark and values', exp.marks.uthigh === '9' && exp.sessions.some(s => s.uthigh_r != null));

  // draft autosave + banner
  await page.click('#nav [data-go="measure"]');
  await page.fill('#sites input[data-k="neck"][data-n="a"]', '37.4');
  await page.reload(); await page.waitForTimeout(300);
  check('draft banner after reload', await page.isVisible('#draft-banner') && /Draft from/.test(await page.textContent('#draft-text')));
  check('draft value restored', await page.inputValue('#sites input[data-k="neck"][data-n="a"]') === '37.4');
  await page.click('#draft-discard');
  check('Discard clears the draft', !(await page.isVisible('#draft-banner')) && await page.inputValue('#sites input[data-k="neck"][data-n="a"]') === '');

  // cache survives reload, and the app loads offline from the service worker
  await page.click('#nav [data-go="history"]');
  const before = await page.$$eval('#hist-table tbody tr', r => r.length);
  await page.reload(); await page.waitForTimeout(300);
  await page.click('#nav [data-go="history"]');
  check('cache survives reload', await page.$$eval('#hist-table tbody tr', r => r.length) === before, `${before} rows`);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await ctx.setOffline(true);
  await page.reload(); await page.waitForTimeout(400);
  await page.click('#nav [data-go="trends"]');
  check('app loads offline from the service worker with data', await page.$$eval('.chart', e => e.length) > 10 && /offline/.test(await page.textContent('#sync-pill')));
  await ctx.setOffline(false);
  const localState = await page.evaluate(() => ({ cache: localStorage.getItem('bt.cache'), marks: localStorage.getItem('bt.marks'), cfg: localStorage.getItem('bt.cfg') }));
  await ctx.close();

  /* ---------- layout checks and screenshots, both schemes ---------- */
  for (const scheme of ['light', 'dark']) {
    const { ctx: c, page: p } = await mkCtx(scheme);
    await p.addInitScript(s => { if (!localStorage.getItem('bt.cache')) { for (const k in s) if (s[k]) localStorage.setItem('bt.' + k, s[k]); localStorage.setItem('bt.ui', JSON.stringify({ mode: 'step', range: 12, open: { trunk: true, legs: true } })); } }, localState);
    await p.goto(APP); await p.waitForTimeout(400);
    await shots(p, scheme);
    await layoutChecks(p, scheme);
    await c.close();
  }

  check('no console errors', !errors.length, errors.join(' | '));
  await browser.close();
  const failed = results.filter(r => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  process.exit(failed.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
